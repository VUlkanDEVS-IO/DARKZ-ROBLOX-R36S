#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <sys/auxv.h>
#include <unistd.h>

typedef double (*cos_fn)(double);

static void test_art_jni_provider(void) {
    const char* library = "/apex/com.android.art/lib64/libart.so";
    dlerror();
    void* art = dlopen(library, RTLD_NOW | RTLD_LOCAL);
    const char* error = dlerror();
    printf("dlopen_libart=%s\n", art ? "PASS" : "FAIL");
    if (!art) {
        printf("dlopen_libart_error=%s\n", error ? error : "(no dlerror text)");
        return;
    }

    const char* symbols[] = {
        "JNI_GetDefaultJavaVMInitArgs",
        "JNI_CreateJavaVM",
        "JNI_GetCreatedJavaVMs"
    };
    for (size_t i = 0; i < sizeof(symbols) / sizeof(symbols[0]); ++i) {
        dlerror();
        void* symbol = dlsym(art, symbols[i]);
        error = dlerror();
        printf("jni_symbol_%s=%s\n", symbols[i], symbol ? "PASS" : "FAIL");
        if (!symbol && error) {
            printf("jni_symbol_%s_error=%s\n", symbols[i], error);
        }
    }
    dlclose(art);
}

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

    test_art_jni_provider();
    puts("RESULT: Android Bionic linker resolved libm and executed ARM64 code.");
    return 0;
}
