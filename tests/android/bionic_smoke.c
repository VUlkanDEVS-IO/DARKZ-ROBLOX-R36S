#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <sys/auxv.h>
#include <unistd.h>

typedef double (*cos_fn)(double);

int main(void) {
    void* libm = dlopen("libm.so", RTLD_NOW | RTLD_LOCAL);
    cos_fn cosine = libm ? (cos_fn)dlsym(libm, "cos") : NULL;
    puts("DARKZ BIONIC ARM64 LINKER TEST");
    printf("pid=%ld\n", (long)getpid());
    printf("page_size=%ld\n", sysconf(_SC_PAGESIZE));
    printf("pointer_bits=%zu\n", sizeof(void*) * 8);
    printf("AT_PAGESZ=%lu\n", getauxval(AT_PAGESZ));
    printf("dlopen_libm=%s\n", libm ? "PASS" : "FAIL");
    printf("dlsym_cos=%s\n", cosine ? "PASS" : "FAIL");
    if (cosine) {
        double value = cosine(0.0);
        printf("cos(0)=%.6f\n", value);
        if (value < 0.999999 || value > 1.000001) return 3;
    }
    if (libm) dlclose(libm);
    if (!cosine) return 2;
    puts("RESULT: Android Bionic linker resolved libm and executed its ARM64 code.");
    return 0;
}
