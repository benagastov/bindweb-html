## bwturn - every turn of a loop has its own variables (BindWeb's addition).
##
## In a page most closures are event handlers, and many are made in loops:
##
##   for name in names:
##     let button = html.button(name)
##     button.onClick: echo name
##
## In plain Nim all of these handlers share one `name` and one `button`. At the
## top level of a module they are even destroyed when the loop goes on, while
## the handlers still use them. Here the body of such a loop becomes a small
## closure that is called once per turn, what `closureScope` does by hand:
##
##   for name in names:
##     (proc (name: string) = body)(name)
##
## `result`, `var` parameters and the like, which closures may not capture, are
## handed over the same way. Loops without closures stay as they are, and so do
## those with a `yield` or `await`, which cannot be inside a closure.

import ast, idents, lineinfos, modulegraphs, semdata, lookups, options, msgs, pathutils, trees, types, bwkept
import std/[intsets, strutils]

proc noteUse*(c: PContext; s: PSym) =
  ## Called for every use of a variable. A routine may run after the block that
  ## made the variable is over, so the variable has to stay.
  if s.owner != nil and s.owner.kind == skModule and c.p != nil and c.p.owner != nil and
      c.p.owner.kind != skModule and sfGlobal in s.flags:
    kept.incl s.id

proc newIntNodeI(i: int; info: TLineInfo): PNode =
  result = newIntNode(nkIntLit, i)
  result.info = info

proc nameOf(n: PNode): string =
  case n.kind
  of nkIdent: n.ident.s
  of nkSym: n.sym.name.s
  of nkAccQuoted: (if n.len > 0: nameOf(n[0]) else: "")
  else: ""

proc fromNim(c: PContext; info: TLineInfo): bool =
  ## Whether something is from the standard library.
  toFullPath(c.config, info).startsWith(c.config.libpath.string)

proc makesClosure(c: PContext; n: PNode; seen: var IntSet): bool

proc hidesClosure(c: PContext; s: PSym; seen: var IntSet): bool =
  ## Whether a template or macro may write a closure into the loop.
  if s.kind notin {skTemplate, skMacro} or fromNim(c, s.info) or seen.containsOrIncl(s.id): return false
  s.kind == skMacro or (s.ast != nil and s.ast.safeLen > bodyPos and makesClosure(c, s.ast[bodyPos], seen))

proc makesClosure(c: PContext; n: PNode; seen: var IntSet): bool =
  ## Whether the code looks like it creates a closure.
  case n.kind
  of nkLambda, nkDo, nkProcDef, nkFuncDef, nkMethodDef: return true
  of nkTemplateDef, nkMacroDef, nkIteratorDef, nkConverterDef, nkTypeSection, nkConstSection: return false
  of nkCall, nkCommand:
    # name args: block
    if n.len > 1 and n[^1].kind == nkStmtList: return true
  of nkExprEqExpr:
    # button("+", on_click = count += 1)
    if nameOf(n[0]).startsWith("on"): return true
  of nkInfix:
    if nameOf(n[0]) == "=>": return true
  of nkSym: return hidesClosure(c, n.sym, seen)
  of nkIdent:
    for s in searchInScopesAllCandidatesFilterBy(c, n.ident, {skTemplate, skMacro}):
      if hidesClosure(c, s, seen): return true
    return false
  of nkDotExpr:
    # module.name
    if n.len == 2 and n[0].kind == nkIdent and n[1].kind == nkIdent:
      var ambiguous = false
      let m = searchInScopes(c, n[0].ident, ambiguous)
      if m != nil and m.kind == skModule:
        var it: ModuleIter
        var s = initModuleIter(it, c.graph, m, n[1].ident)
        while s != nil:
          if hidesClosure(c, s, seen): return true
          s = nextModuleIter(it, c.graph)
        return false
  else: discard
  for i in 0 ..< n.safeLen:
    if makesClosure(c, n[i], seen): return true

type Ways = object
  outs: seq[PNode]           # each different `break` or `return` that leaves the loop
  passed: seq[PSym]          # what a closure may not capture: it becomes a parameter
  stays: bool                # something here cannot be in a closure at all

proc way(w: Ways; n: PNode): int =
  ## The number of a way out, counted from 1; 0 when it is not one of these.
  for i, o in w.outs:
    if o.kind == n.kind and o[0].kind == n[0].kind and nameOf(o[0]) == nameOf(n[0]) and
        (n[0].kind notin nkLiterals or exprStructuralEquivalent(o[0], n[0])): return i + 1

proc isFixed(n: PNode): bool =
  ## A value that is the same everywhere.
  n.kind in nkLiterals + {nkEmpty} or (n.kind == nkIdent and n.ident.s in ["true", "false"])

proc plainReturn(info: TLineInfo): PNode = newTreeI(nkReturnStmt, info, newNodeI(nkEmpty, info))

const closures = {nkLambda, nkDo, nkProcDef, nkFuncDef, nkMethodDef, nkConverterDef, nkIteratorDef, nkTemplateDef, nkMacroDef}

proc usesResult(c: PContext; w: var Ways) =
  let r = c.p.resultSym
  if r == nil or r.typ == nil or r.typ.kind in {tyNone, tyUntyped, tyTyped, tyAnything, tyGenericParam, tyError, tyVar, tyLent, tyOpenArray}: w.stays = true
  elif r notin w.passed: w.passed.add r

proc examine(c: PContext; n: PNode; inLoop, inBlock: bool; labels: seq[string]; w: var Ways) =
  case n.kind
  of closures: discard
  of nkYieldStmt, nkAsmStmt: w.stays = true
  of nkReturnStmt:
    let what = if isFixed(n[0]): n else: plainReturn(n.info)
    if w.way(what) == 0: w.outs.add what
    if not isFixed(n[0]):                # result = value; return
      usesResult(c, w)
      examine(c, n[0], inLoop, inBlock, labels, w)
  of nkBreakStmt:
    let leaves = if n[0].kind == nkEmpty: not inLoop and not inBlock else: nameOf(n[0]) notin labels
    if leaves and w.way(n) == 0: w.outs.add n
  of nkForStmt, nkWhileStmt, nkParForStmt:
    for i in 0 ..< n.len: examine(c, n[i], true, true, labels, w)
  of nkBlockStmt, nkBlockExpr:
    examine(c, n[1], inLoop, true, labels & nameOf(n[0]), w)
  of nkDotExpr: examine(c, n[0], inLoop, inBlock, labels, w)
  of nkExprEqExpr, nkExprColonExpr: examine(c, n[1], inLoop, inBlock, labels, w)
  of nkIdentDefs, nkVarTuple:
    for i in 0 ..< n.len - 2: (if nameOf(n[i]) == "result": w.stays = true)
    for i in max(0, n.len - 2) ..< n.len: examine(c, n[i], inLoop, inBlock, labels, w)
  of nkIdent, nkSym:
    var ambiguous = false
    let s = if n.kind == nkSym: n.sym else: searchInScopes(c, n.ident, ambiguous)
    if n.kind == nkIdent and n.ident.s == "await": w.stays = true
    elif (n.kind == nkIdent and n.ident.s == "result") or (s != nil and s.kind == skResult): usesResult(c, w)
    elif s == nil: discard
    elif s.kind == skVar and sfGenSym in s.flags and s.name.s == "collectResult":
      w.stays = true         # std/sugar's collect: the type of its list is settled already
    elif s.kind in {skParam, skVar, skLet, skForVar, skTemp} and s.typ != nil and s.owner != nil and
        s.owner.kind != skModule and s notin w.passed:
      case s.typ.skipTypes({tyGenericInst, tyAlias, tySink}).kind
      of tyVar, tyLent, tyOpenArray: w.passed.add s
      of tyVarargs: w.stays = true
      else: discard
  else:
    for i in 0 ..< n.safeLen: examine(c, n[i], inLoop, inBlock, labels, w)

type Names = seq[(PSym, PIdent)]

proc renamed(n: PNode; names: Names): PNode =
  ## The same code with other names for some symbols.
  result = n
  if n.kind == nkSym:
    for (s, name) in names: (if s == n.sym: result = newIdentNode(name, n.info))
  elif n.safeLen > 0:
    result = shallowCopy(n)
    for i in 0 ..< n.len: result[i] = renamed(n[i], names)

proc rewrite(c: PContext; n: PNode; w: Ways; inLoop, inBlock: bool; names: Names): PNode =
  ## The body as the closure's code. Every way out becomes a `return` with its
  ## number; `continue` has the number 0.
  template leave(number: int): PNode =
    newTreeI(nkReturnStmt, n.info, if w.outs.len > 0: newIntNodeI(number, n.info) else: newNodeI(nkEmpty, n.info))
  template again(x: PNode): PNode = rewrite(c, x, w, inLoop, inBlock, names)
  case n.kind
  of nkSym, nkIdent:
    result = n
    for (s, name) in names:
      if (if n.kind == nkSym: s == n.sym else: s.kind == skResult and n.ident.s == "result"): result = newIdentNode(name, n.info)
  of nkContinueStmt: result = if inLoop: n else: leave(0)
  of nkBreakStmt:
    let number = if n[0].kind == nkEmpty and inBlock: 0 else: w.way(n)
    result = if number == 0: n else: leave(number)
  of nkReturnStmt:
    if isFixed(n[0]): return leave(w.way(n))
    result = newTreeI(nkStmtList, n.info, newTreeI(nkAsgn, n.info, again(newIdentNode(getIdent(c.cache, "result"), n.info)), again(n[0])),
      leave(w.way(plainReturn(n.info))))
  of closures:
    # Their `return`, `break` and `result` are their own.
    result = n
    var inner: Names
    for x in names: (if x[0].kind != skResult: inner.add x)
    if n.safeLen > 0 and inner.len > 0:
      result = shallowCopy(n)
      for i in 0 ..< n.len: result[i] = renamed(n[i], inner)
  of nkDotExpr:
    result = shallowCopy(n)
    for i in 0 ..< n.len: result[i] = if i == 1 and n[i].kind == nkIdent: n[i] else: again(n[i])
  of nkExprEqExpr, nkExprColonExpr:
    result = shallowCopy(n)
    for i in 0 ..< n.len: result[i] = if i == 0: n[i] else: again(n[i])
  else:
    if n.safeLen == 0: return n
    let loop = n.kind in {nkForStmt, nkWhileStmt, nkParForStmt}
    result = shallowCopy(n)
    for i in 0 ..< n.len:
      result[i] = rewrite(c, n[i], w, inLoop or loop, inBlock or loop or n.kind in {nkBlockStmt, nkBlockExpr}, names)

proc atRunTime(c: PContext): bool =
  if c.inStaticContext > 0: return false
  var o = c.p.owner
  if o == nil or o.kind notin {skModule, skProc, skFunc, skMethod, skConverter}: return false
  while o != nil and o.kind != skModule:
    if o.kind in {skMacro, skTemplate, skIterator} or sfCompileTime in o.flags: return false
    o = o.owner
  result = true

proc ownTurn*(c: PContext; vars: openArray[PSym]; body: PNode): PNode =
  ## The body of a loop, before it is checked. `vars` are the loop's variables.
  result = body
  # The standard library keeps the rules it was written for.
  if not atRunTime(c) or fromNim(c, body.info): return
  var seen = initIntSet()
  if not makesClosure(c, body, seen): return
  var w: Ways
  for v in vars:
    if v.name.s != "_" and v.typ != nil: w.passed.add v
  examine(c, body, false, false, @[], w)
  if w.stays: return

  let info = body.info
  let params = newNodeI(nkFormalParams, info)
  params.add(if w.outs.len > 0: newIdentNode(getIdent(c.cache, "int"), info) else: newNodeI(nkEmpty, info))
  let call = newNodeI(nkCall, info)
  call.add nil
  var names: Names
  for v in w.passed:
    var typ = v.typ
    if v.kind == skResult:                # result.add x changes the real one
      typ = newTypeS(tyVar, c)
      typ.add v.typ
    else:
      let kind = typ.skipTypes({tyGenericInst, tyAlias, tySink}).kind
      if kind == tyError: return
      if kind notin {tyVar, tyOpenArray}:
        typ = typ.skipTypes({tyLent, tySink})
        let copy = getAttachedOp(c.graph, typ, attachedAsgn)
        if copy != nil and sfError in copy.flags: continue
    let name = if v.kind == skResult or sfGenSym in v.flags: getIdent(c.cache, v.name.s & "`turn" & $v.id) else: v.name
    names.add (v, name)
    params.add newTreeI(nkIdentDefs, info, newIdentNode(name, v.info), newNodeIT(nkType, info, typ), newNodeI(nkEmpty, info))
    call.add newSymNode(v, info)
  let code = newTreeI(nkStmtList, info, rewrite(c, body, w, false, false, names), newTreeI(nkDiscardStmt, info, newNodeI(nkEmpty, info)))
  template none: PNode = newNodeI(nkEmpty, info)
  call[0] = newTreeI(nkPar, info, newTreeI(nkLambda, info, none, none, none, params, none, none, code))
  if w.outs.len == 0: return newTreeI(nkStmtList, info, call)
  let choose = newTreeI(nkCaseStmt, info, call)
  for i, o in w.outs: choose.add newTreeI(nkOfBranch, info, newIntNodeI(i + 1, info), newTreeI(nkStmtList, info, copyTree(o)))
  choose.add newTreeI(nkElse, info, newTreeI(nkStmtList, info, newTreeI(nkDiscardStmt, info, none)))
  result = newTreeI(nkStmtList, info, choose)
