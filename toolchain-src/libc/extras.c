/* What programs in a page need beside wasi-libc. Compiled with clang. */
#include <stdarg.h>
#include <stddef.h>
#include <time.h>
#include <unistd.h>

/* ---- memory: one instruction each instead of loops ---- */
void *memcpy(void *restrict d, const void *restrict s, size_t n) { return __builtin_memcpy(d, s, n); }
void *memmove(void *d, const void *s, size_t n) { return __builtin_memmove(d, s, n); }
void *memset(void *d, int c, size_t n) { return __builtin_memset(d, c, n); }

/* ---- calendar time: the browser knows the visitor's time zone ---- */
/* Fills the nine ints of struct tm; utc = 1 for UTC (src/js/runtime.js). */
__attribute__((import_module("env"), import_name("bw_calendar"))) extern void bw_calendar(double seconds, int utc, int *out);
__attribute__((import_module("env"), import_name("bw_seconds"))) extern double bw_seconds(const int *tm, int utc);

static struct tm shared;

struct tm *localtime_r(const time_t *restrict t, struct tm *restrict out) { bw_calendar((double)*t, 0, (int *)out); return out; }
struct tm *localtime(const time_t *t) { return localtime_r(t, &shared); }
time_t mktime(struct tm *tm) { time_t t = (time_t)bw_seconds((int *)tm, 0); localtime_r(&t, tm); return t; }

/* ---- random bytes, see syscall.h ---- */
long syscall(long number, ...) {
  if (number != 318) return -1;
  va_list args;
  va_start(args, number);
  void *to = va_arg(args, void *);
  int size = va_arg(args, int);
  va_end(args);
  if (size > 256) size = 256;                    /* the most that getentropy gives at once */
  return getentropy(to, size) == 0 ? size : -1;
}

/* ---- things a page's files do not have ---- */
int chmod(const char *path, unsigned mode) { (void)path; (void)mode; return 0; }
unsigned umask(unsigned mode) { (void)mode; return 022; }
int getpid(void) { return 1; }
unsigned getuid(void) { return 0; }
unsigned geteuid(void) { return 0; }
