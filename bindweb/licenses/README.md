# What BindWeb contains

BindWeb itself has the MIT licence (LICENSE). Its toolchain contains work of others:

| Part | From | Licence | Changes |
|---|---|---|---|
| `nim.wasm`, the standard library, `nimbase.h` | [Nim](https://nim-lang.org) 2.0.14 | MIT, `Nim.txt` | see `toolchain-src/nim` |
| `cc.wasm`, `prologue.h`, compiler headers | `wcc` of [xcc](https://github.com/tyfkda/xcc) | MIT, `xcc.txt` | `prologue.h` |
| `libc.a` and the C headers | [wasi-libc](https://github.com/WebAssembly/wasi-libc) (wasi-sdk 20) | Apache 2.0 with LLVM exceptions, or MIT: `wasi-libc*.txt`; parts from musl (`musl.txt`) and cloudlibc (`cloudlibc.txt`) | see `toolchain-src/libc` |
| arithmetic helpers in `libc.a` | compiler-rt of [LLVM](https://llvm.org) | Apache 2.0 with LLVM exceptions, `compiler-rt.txt` | none |
| the JavaScript around `nim.wasm` | [Emscripten](https://emscripten.org) | MIT, `Emscripten.txt` | none |

Programs made with BindWeb contain small parts of Nim's library, wasi-libc and compiler-rt.
All of these licences allow use in any project, also commercial ones.
