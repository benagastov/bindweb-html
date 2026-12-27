/* The one system call that Nim's library makes itself: random bytes for
   randomize(). extras.c answers it with the browser's random numbers. */
#pragma once
#define SYS_getrandom 318
long syscall(long number, ...);
