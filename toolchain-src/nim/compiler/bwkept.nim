## bwkept - variables that must outlive their block (BindWeb's addition, see
## bwturn.nim). A module of its own, because two far parts of the compiler use it.
import std/intsets

var kept* = initIntSet()
  ## Variables of a module that a routine uses.
