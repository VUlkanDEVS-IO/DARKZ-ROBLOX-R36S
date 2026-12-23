#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <linux/fb.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#define VSF1_MAGIC 0x31534656u
#define VSF1_HEADER_BYTES 48u

static volatile sig_atomic_t running = 1;
static void stop_signal(int n) { (void)n; running = 0; }

static uint32_t load_u32(const volatile uint32_t *p) {
    return __atomic_load_n(p, __ATOMIC_ACQUIRE);
}

static uint32_t pack_component(uint32_t value, struct fb_bitfield field) {
    if (field.length == 0 || field.length > 32 || field.offset >= 32 ||
        field.length + field.offset > 32) return 0;
    uint32_t max = field.length == 32 ? 0xffffffffu : ((1u << field.length) - 1u);
    uint32_t scaled = (uint32_t)(((uint64_t)value * (uint64_t)max + 127u) / 255u);
    if (field.msb_right) {
        uint32_t reversed = 0;
        for (uint32_t i = 0; i < field.length; ++i) {
            reversed = (reversed << 1) | ((scaled >> i) & 1u);
        }
        scaled = reversed;
    }
    return scaled << field.offset;
}

static uint32_t pack_pixel(uint32_t xrgb, const struct fb_var_screeninfo *v) {
    uint32_t r = (xrgb >> 16) & 255u;
    uint32_t g = (xrgb >> 8) & 255u;
    uint32_t b = xrgb & 255u;
    uint32_t out = 0;
    out |= pack_component(r, v->red);
    out |= pack_component(g, v->green);
    out |= pack_component(b, v->blue);
    out |= pack_component(255u, v->transp);
    return out;
}

static uint32_t claim_reader(volatile uint32_t *active, volatile uint32_t *reader) {
    for (;;) {
        uint32_t current = __atomic_load_n(active, __ATOMIC_ACQUIRE);
        __atomic_store_n(reader, current, __ATOMIC_RELEASE);
        if (__atomic_load_n(active, __ATOMIC_ACQUIRE) == current) return current;
    }
}

static void release_reader(volatile uint32_t *reader) {
    __atomic_store_n(reader, UINT32_MAX, __ATOMIC_RELEASE);
}

static int present_frame(const uint32_t *source, uint32_t sw, uint32_t sh,
                         uint32_t stride, uint8_t *destination,
                         const struct fb_fix_screeninfo *fix,
                         const struct fb_var_screeninfo *var) {
    const uint32_t bpp = var->bits_per_pixel;
    if (bpp != 16 && bpp != 24 && bpp != 32) return -1;
    const uint32_t bytes_per_pixel = (bpp + 7u) / 8u;
    for (uint32_t y = 0; y < var->yres; ++y) {
        uint32_t sy = (uint64_t)y * sh / var->yres;
        uint8_t *row = destination + (uint64_t)(y + var->yoffset) * fix->line_length +
                       (uint64_t)var->xoffset * bytes_per_pixel;
        for (uint32_t x = 0; x < var->xres; ++x) {
            uint32_t sx = (uint64_t)x * sw / var->xres;
            const uint32_t pixel = source[(uint64_t)sy * (stride / 4u) + sx];
            const uint32_t packed = pack_pixel(pixel, var);
            uint8_t *out = row + (uint64_t)x * bytes_per_pixel;
            out[0] = (uint8_t)(packed & 255u);
            if (bytes_per_pixel > 1) out[1] = (uint8_t)((packed >> 8) & 255u);
            if (bytes_per_pixel > 2) out[2] = (uint8_t)((packed >> 16) & 255u);
            if (bytes_per_pixel > 3) out[3] = (uint8_t)((packed >> 24) & 255u);
        }
    }
    return 0;
}

int main(int argc, char **argv) {
    const char *surface = NULL;
    const char *framebuffer = "/dev/fb0";
    int timeout_seconds = 30;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--surface") == 0 && i + 1 < argc) surface = argv[++i];
        else if (strcmp(argv[i], "--framebuffer") == 0 && i + 1 < argc) framebuffer = argv[++i];
        else if (strcmp(argv[i], "--timeout") == 0 && i + 1 < argc) timeout_seconds = atoi(argv[++i]);
        else if (strcmp(argv[i], "--help") == 0) {
            puts("Usage: darkz-ar-fb-surface --surface PATH [--framebuffer /dev/fb0] [--timeout SECONDS]");
            puts("Reads the Vinix VSF1 640x480 shared surface and blits XRGB8888 to the existing fbdev mode.");
            puts("Only FBIOGET* ioctls are used; this program never changes framebuffer mode.");
            return 0;
        } else return 2;
    }
    if (!surface) return 2;
    signal(SIGINT, stop_signal);
    signal(SIGTERM, stop_signal);

    struct stat st;
    int waits = 0;
    while (running && stat(surface, &st) != 0) {
        if (waits++ >= timeout_seconds * 10) {
            fprintf(stderr, "surface did not appear: %s\n", surface);
            return 3;
        }
        struct timespec ts = { .tv_sec = 0, .tv_nsec = 100000000 };
        nanosleep(&ts, NULL);
    }
    int sfd = open(surface, O_RDWR | O_CLOEXEC);
    if (sfd < 0) { perror("open surface"); return 3; }
    if (fstat(sfd, &st) != 0 || st.st_size < VSF1_HEADER_BYTES) {
        fprintf(stderr, "invalid VSF1 shared surface file\n");
        close(sfd);
        return 4;
    }
    size_t length = (size_t)st.st_size;
    void *mapping = mmap(NULL, length, PROT_READ | PROT_WRITE, MAP_SHARED, sfd, 0);
    close(sfd);
    if (mapping == MAP_FAILED) { perror("mmap surface"); return 4; }
    volatile uint32_t *header = (volatile uint32_t *)mapping;
    if (load_u32(&header[0]) != VSF1_MAGIC || load_u32(&header[1]) != 1 ||
        load_u32(&header[2]) != VSF1_HEADER_BYTES || load_u32(&header[6]) != 1) {
        fprintf(stderr, "unsupported VSF1 surface header\n");
        munmap(mapping, length);
        return 5;
    }
    uint32_t width = load_u32(&header[3]);
    uint32_t height = load_u32(&header[4]);
    uint32_t stride = load_u32(&header[5]);
    uint32_t buffer_size = load_u32(&header[10]);
    uint64_t expected_buffer_size = (uint64_t)stride * (uint64_t)height;
    if (!width || !height || width > 8192 || height > 8192 ||
        stride < width * 4u || (stride & 3u) != 0 ||
        expected_buffer_size > UINT32_MAX || buffer_size != expected_buffer_size ||
        (uint64_t)VSF1_HEADER_BYTES + (uint64_t)buffer_size * 2u > length ||
        load_u32(&header[7]) > 1u) {
        fprintf(stderr, "invalid VSF1 dimensions or buffer size\n");
        munmap(mapping, length);
        return 5;
    }

    int ffd = open(framebuffer, O_RDWR | O_CLOEXEC);
    if (ffd < 0) { perror("open framebuffer"); munmap(mapping, length); return 6; }
    struct fb_fix_screeninfo fix;
    struct fb_var_screeninfo var;
    memset(&fix, 0, sizeof(fix));
    memset(&var, 0, sizeof(var));
    if (ioctl(ffd, FBIOGET_FSCREENINFO, &fix) != 0 ||
        ioctl(ffd, FBIOGET_VSCREENINFO, &var) != 0) {
        perror("read framebuffer mode");
        close(ffd); munmap(mapping, length); return 6;
    }
    uint64_t visible_rows = (uint64_t)var.yoffset + (uint64_t)var.yres;
    uint64_t visible_columns = (uint64_t)var.xoffset +
        ((uint64_t)var.xres * ((uint64_t)var.bits_per_pixel + 7u) / 8u + 3u) / 4u;
    uint64_t bytes_per_pixel = ((uint64_t)var.bits_per_pixel + 7u) / 8u;
    if (!var.xres || !var.yres || fix.smem_len == 0 ||
        (var.bits_per_pixel != 16 && var.bits_per_pixel != 24 && var.bits_per_pixel != 32) ||
        visible_rows * (uint64_t)fix.line_length > fix.smem_len ||
        ((uint64_t)var.xoffset * bytes_per_pixel) + ((uint64_t)var.xres * bytes_per_pixel) > fix.line_length) {
        fprintf(stderr, "framebuffer memory geometry is invalid\n");
        close(ffd); munmap(mapping, length); return 6;
    }
    uint8_t *fb = mmap(NULL, fix.smem_len, PROT_READ | PROT_WRITE, MAP_SHARED, ffd, 0);
    if (fb == MAP_FAILED) { perror("mmap framebuffer"); close(ffd); munmap(mapping, length); return 6; }

    fprintf(stderr, "DARKZ-AR fbdev: VSF1 %ux%u -> fb %ux%u %ubpp stride=%u\n",
            width, height, var.xres, var.yres, var.bits_per_pixel, fix.line_length);
    while (running) {
        volatile uint32_t *active_ptr = (volatile uint32_t *)&header[7];
        volatile uint32_t *reader_ptr = (volatile uint32_t *)&header[8];
        uint32_t active = claim_reader(active_ptr, reader_ptr);
        if (active > 1u) {
            release_reader(reader_ptr);
            fprintf(stderr, "invalid VSF1 active buffer index: %u\n", active);
            break;
        }
        const uint32_t *pixels = (const uint32_t *)((const uint8_t *)mapping +
            VSF1_HEADER_BYTES + (uint64_t)active * buffer_size);
        int result = present_frame(pixels, width, height, stride, fb, &fix, &var);
        release_reader(reader_ptr);
        if (result != 0) {
            fprintf(stderr, "unsupported framebuffer bits-per-pixel: %u\n", var.bits_per_pixel);
            break;
        }
        struct timespec ts = { .tv_sec = 0, .tv_nsec = 16000000 };
        nanosleep(&ts, NULL);
    }
    munmap(fb, fix.smem_len);
    close(ffd);
    munmap(mapping, length);
    return 0;
}
