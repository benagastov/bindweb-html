## bwdots - JavaScript names after a dot (BindWeb's addition).
##
## In Nim, `x.Response` turns x into a `Response` when there is a type of that
## name. For a JavaScript value this can never work, and JavaScript is full of
## names that are Nim types as well: `window.Event`, `window.Element`,
## `window.Response`. There it means the property. So does `event.type`, which
## would otherwise be `typeof(event)`.

import ast, idents, semdata, lookups

proc isProperty*(c: PContext; n: PNode): bool =
  ## Whether `n` (a.b, with a checked already) is a property of a JavaScript value.
  if n.len != 2 or n[0].typ == nil: return false
  let t = n[0].typ.skipTypes({tyVar, tyLent, tyAlias, tySink, tyGenericInst})
  if t.kind != tyObject or t.sym == nil or t.sym.name.s != "JsValue": return false
  if n[1].kind == nkIdent and n[1].ident.s == "type": return true
  var ambiguous = false
  let s =
    case n[1].kind
    of nkIdent: searchInScopes(c, n[1].ident, ambiguous)
    of nkSym: n[1].sym
    else: nil
  s != nil and s.kind == skType and s.name.s[0] in {'A' .. 'Z'}

proc propertyCall*(c: PContext; n: PNode): PNode =
  ## `.`(a, b)
  let name = if n[1].kind == nkSym: n[1].sym.name else: n[1].ident
  newTreeI(nkDotCall, n.info, newIdentNode(getIdent(c.cache, "."), n.info), copyTree(n[0]), newIdentNode(name, n[1].info))
