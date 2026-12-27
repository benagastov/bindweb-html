## bwnim - the Nim compiler as a WebAssembly library for BindWeb.
##
## The stock `nim` binary starts from nothing on every run: it reads the
## configuration, then parses and checks `system.nim` and every imported module
## again. In a browser that is most of the waiting time. This driver splits one
## `nim c` run into steps that JavaScript calls one by one:
##
##   bw_init      read the arguments (one per line, /project/args) and compile
##                `system`
##   bw_extend    compile one more module that later compiles can import
##                (its path is the text of /project/next)
##   bw_compile   compile the project's main file and write the C files
##
## Before bw_compile the whole compiler state lives in linear memory, so
## JavaScript can copy it once and put it back before every later compile: only
## the user's own code is compiled again.
##
## Every step returns 0 when it worked. A fatal error ends in `quit`, which
## Emscripten turns into a JavaScript exception; the caller then restores the
## copy (or throws the instance away).

import std/[os, parseopt, strutils]
import std/syncio
import compiler/[ast, astalgo, cgen, cgendata, cmdlinehelper, commands, condsyms,
  extccomp, idents, lineinfos, modulegraphs, modules, msgs, options, packages, pathutils,
  pipelineutils, platform]
import bwpipelines

# --noMain leaves these out, but std/cmdline refers to them.
{.emit: """
int cmdCount = 0;
char** cmdLine = 0;
""".}

const
  ArgsFile = "/project/args"
  NextFile = "/project/next"

var
  gConf: ConfigRef
  gGraph: ModuleGraph
  gCache: IdentCache

proc processArgs(pass: TCmdLinePass, cmd: string; config: ConfigRef) =
  var args: seq[string]
  for line in readFile(ArgsFile).splitLines:
    if line.len > 0: args.add line
  var p = parseopt.initOptParser(args)
  var argsCount = 0
  config.commandLine.setLen 0
  while true:
    parseopt.next(p)
    case p.kind
    of cmdEnd: break
    of cmdLongOption, cmdShortOption:
      processSwitch(pass, p, config)
    of cmdArgument:
      if processArgument(pass, p, argsCount, config): break

proc bw_init(): cint {.exportc, dynlib.} =
  gCache = newIdentCache()
  gConf = newConfigRef()
  let self = NimProg(supportsStdinFile: false, processCmdLine: processArgs)
  self.initDefinesProg(gConf, "nim_compiler")
  self.processCmdLineAndProjectPath(gConf)
  gGraph = newModuleGraph(gCache, gConf)
  if not self.loadConfigsAndProcessCmdLine(gCache, gConf, gGraph): return 1
  # What mainCommand does for `nim c` before it compiles the project.
  gConf.searchPaths.add(gConf.libpath)
  if gConf.backend == backendInvalid: gConf.backend = backendC
  defineSymbol(gConf.symbols, $gConf.backend)
  if gConf.exc == excNone: gConf.exc = excSetjmp
  extccomp.initVars(gConf)
  if not extccomp.ccHasSaneOverflow(gConf):
    gConf.symbols.defineSymbol("nimEmulateOverflowChecks")
  setPipeLinePass(gGraph, if gConf.cmd == cmdCheck: SemPass else: CgenPass)
  # What compilePipelineProject does before it reaches the main module.
  connectPipelineCallbacks(gGraph)
  wantMainModule(gConf)
  configComplete(gGraph)
  gConf.projectMainIdx2 = gConf.projectMainIdx
  let packSym = getPackage(gGraph, gConf.projectMainIdx)
  gConf.mainPackageId = packSym.getPackageId
  compilePipelineSystemModule(gGraph)
  result = cint(gConf.errorCounter)

proc bw_extend(): cint {.exportc, dynlib.} =
  let idx = fileInfoIdx(gConf, AbsoluteFile readFile(NextFile).strip)
  discard gGraph.compilePipelineModule(idx, {})
  result = cint(gConf.errorCounter)

proc bw_compile(): cint {.exportc, dynlib.} =
  let project = gConf.projectMainIdx
  gGraph.importStack.add project
  discard gGraph.compilePipelineModule(project, {sfMainModule})
  if gConf.errorCounter > 0: return cint(gConf.errorCounter)
  if gGraph.pipelinePass == CgenPass:
    cgenWriteModules(gGraph.backend, gConf)
  result = cint(gConf.errorCounter)

proc bw_mem(): cint {.exportc, dynlib.} =
  ## Bytes in use, for the tests.
  cint(getOccupiedMem())
