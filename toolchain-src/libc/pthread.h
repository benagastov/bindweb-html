#pragma once

/* A page's program has one thread: locks are always free. */
#include <sys/types.h>

#define PTHREAD_MUTEX_RECURSIVE 1

static int pthread_mutexattr_init(pthread_mutexattr_t *a) { (void)a; return 0; }
static int pthread_mutexattr_settype(pthread_mutexattr_t *a, int t) { (void)a; (void)t; return 0; }
static int pthread_mutexattr_destroy(pthread_mutexattr_t *a) { (void)a; return 0; }
static int pthread_mutex_init(pthread_mutex_t *m, const pthread_mutexattr_t *a) { (void)m; (void)a; return 0; }
static int pthread_mutex_destroy(pthread_mutex_t *m) { (void)m; return 0; }
static int pthread_mutex_lock(pthread_mutex_t *m) { (void)m; return 0; }
static int pthread_mutex_trylock(pthread_mutex_t *m) { (void)m; return 0; }
static int pthread_mutex_unlock(pthread_mutex_t *m) { (void)m; return 0; }
static int pthread_cond_init(pthread_cond_t *c, const pthread_condattr_t *a) { (void)c; (void)a; return 0; }
static int pthread_cond_destroy(pthread_cond_t *c) { (void)c; return 0; }
static int pthread_cond_signal(pthread_cond_t *c) { (void)c; return 0; }
static int pthread_cond_broadcast(pthread_cond_t *c) { (void)c; return 0; }
