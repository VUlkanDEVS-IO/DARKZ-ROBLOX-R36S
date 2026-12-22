#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <sys/auxv.h>
#include <unistd.h>

int main(void) {
    void* libc = dlopen("libc.so", RTLD_NOW | RTLD_LOCAL);
    void* getpid_symbol = libc ? dlsym(libc, "getpid") : NULL;
    puts("DARKZ BIONIC ARM64 SMOKE TEST");
    printf("pid=%ld\n", (long)getpid());
    printf("page_size=%ld\n", sysconf(_SC_PAGESIZE));
    printf("pointer_bits=%zu\n", sizeof(void*) * 8);
    printf("AT_PAGESZ=%lu\n", getauxval(AT_PAGESZ));
    printf("libc_dlopen=%s\n", libc ? "PASS" : "FAIL");
    printf("libc_dlsym_getpid=%s\n", getpid_symbol ? "PASS" : "FAIL");
    if (libc) dlclose(libc);
    if (!getpid_symbol) return 2;
    puts("RESULT: Android/Bionic executable reached main() and resolved libc.");
    return 0;
}
