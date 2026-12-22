#include <stdio.h>
#include <unistd.h>
#include <sys/utsname.h>
int main(void) {
  struct utsname u;
  puts("DARKZ Android ABI Layer - native Linux ARM64 test");
  printf("PID: %ld\n", (long)getpid());
  if (uname(&u) == 0) printf("Kernel: %s %s (%s)\n", u.sysname, u.release, u.machine);
#if defined(__aarch64__)
  puts("Compile target: AArch64");
#else
  puts("Compile target: NOT AArch64");
#endif
  puts("This is a glibc/Linux baseline, NOT a Bionic test.");
  return 0;
}
