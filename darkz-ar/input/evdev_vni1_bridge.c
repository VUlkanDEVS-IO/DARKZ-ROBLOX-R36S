#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define VNI1_MAGIC 0x31494e56u
#define VNI1_GAMEPAD_KEY 6u
#define VNI1_GAMEPAD_AXIS 7u
#define ANDROID_KEYCODE_BUTTON_A 96
#define ANDROID_KEYCODE_BUTTON_B 97
#define ANDROID_KEYCODE_BUTTON_X 99
#define ANDROID_KEYCODE_BUTTON_Y 100
#define ANDROID_KEYCODE_BUTTON_START 108
#define ANDROID_KEYCODE_BUTTON_SELECT 109
#define ANDROID_KEYCODE_BUTTON_MODE 110
#define ANDROID_KEYCODE_BUTTON_L1 102
#define ANDROID_KEYCODE_BUTTON_R1 103
#define ANDROID_KEYCODE_BUTTON_L2 104
#define ANDROID_KEYCODE_BUTTON_R2 105
#define ANDROID_KEYCODE_BUTTON_THUMBL 106
#define ANDROID_KEYCODE_BUTTON_THUMBR 107
#define ANDROID_KEYCODE_DPAD_UP 19
#define ANDROID_KEYCODE_DPAD_DOWN 20
#define ANDROID_KEYCODE_DPAD_LEFT 21
#define ANDROID_KEYCODE_DPAD_RIGHT 22
#define ANDROID_SOURCE_DPAD 0x00000201
#define ANDROID_SOURCE_GAMEPAD 0x00000401
#define ANDROID_SOURCE_JOYSTICK 0x01000010

struct vni1_event {
    uint32_t magic;
    uint32_t kind;
    int32_t x;
    int32_t y;
    int32_t value;
    uint32_t length;
};

static volatile sig_atomic_t running = 1;

static void stop_signal(int signal_number) {
    (void)signal_number;
    running = 0;
}

static int write_all(int fd, const void *buffer, size_t length) {
    const uint8_t *p = (const uint8_t *)buffer;
    while (length) {
        ssize_t n = write(fd, p, length);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) return -1;
        p += (size_t)n;
        length -= (size_t)n;
    }
    return 0;
}

static int emit_event(int fd, uint32_t kind, int32_t x, int32_t y,
                      int32_t value, uint32_t length) {
    struct vni1_event event = {
        .magic = VNI1_MAGIC, .kind = kind,
        .x = x, .y = y, .value = value, .length = length
    };
    return write_all(fd, &event, sizeof(event));
}

static int key_mapping(unsigned int code, int *android_key, int *source) {
    *source = ANDROID_SOURCE_GAMEPAD;
    switch (code) {
        /* R36S provisional layout: BTN_SOUTH is the physical B/confirm key. */
        case BTN_SOUTH: *android_key = ANDROID_KEYCODE_BUTTON_A; return 1;
        case BTN_EAST: *android_key = ANDROID_KEYCODE_BUTTON_B; return 1;
        case BTN_WEST: *android_key = ANDROID_KEYCODE_BUTTON_X; return 1;
        case BTN_NORTH: *android_key = ANDROID_KEYCODE_BUTTON_Y; return 1;
        case BTN_START: *android_key = ANDROID_KEYCODE_BUTTON_START; return 1;
        case BTN_SELECT: *android_key = ANDROID_KEYCODE_BUTTON_SELECT; return 1;
        case BTN_MODE: *android_key = ANDROID_KEYCODE_BUTTON_MODE; return 1;
        case BTN_TL: *android_key = ANDROID_KEYCODE_BUTTON_L1; return 1;
        case BTN_TR: *android_key = ANDROID_KEYCODE_BUTTON_R1; return 1;
        case BTN_TL2: *android_key = ANDROID_KEYCODE_BUTTON_L2; return 1;
        case BTN_TR2: *android_key = ANDROID_KEYCODE_BUTTON_R2; return 1;
        case BTN_THUMBL: *android_key = ANDROID_KEYCODE_BUTTON_THUMBL; return 1;
        case BTN_THUMBR: *android_key = ANDROID_KEYCODE_BUTTON_THUMBR; return 1;
        case BTN_DPAD_UP: *android_key = ANDROID_KEYCODE_DPAD_UP; *source = ANDROID_SOURCE_DPAD; return 1;
        case BTN_DPAD_DOWN: *android_key = ANDROID_KEYCODE_DPAD_DOWN; *source = ANDROID_SOURCE_DPAD; return 1;
        case BTN_DPAD_LEFT: *android_key = ANDROID_KEYCODE_DPAD_LEFT; *source = ANDROID_SOURCE_DPAD; return 1;
        case BTN_DPAD_RIGHT: *android_key = ANDROID_KEYCODE_DPAD_RIGHT; *source = ANDROID_SOURCE_DPAD; return 1;
        case KEY_UP: *android_key = ANDROID_KEYCODE_DPAD_UP; *source = ANDROID_SOURCE_DPAD; return 1;
        case KEY_DOWN: *android_key = ANDROID_KEYCODE_DPAD_DOWN; *source = ANDROID_SOURCE_DPAD; return 1;
        case KEY_LEFT: *android_key = ANDROID_KEYCODE_DPAD_LEFT; *source = ANDROID_SOURCE_DPAD; return 1;
        case KEY_RIGHT: *android_key = ANDROID_KEYCODE_DPAD_RIGHT; *source = ANDROID_SOURCE_DPAD; return 1;
        default: return 0;
    }
}

struct axis_map {
    unsigned int linux_code;
    int android_axis;
    int invert;
    struct input_absinfo info;
    int present;
    int unipolar;
};

/* Android Gamepad axes: X/Y left stick, Z/RZ right stick. */
static struct axis_map axes[] = {
    { ABS_X, 0, 0, {0}, 0, 0 },
    { ABS_Y, 1, 1, {0}, 0, 0 },
    { ABS_RX, 11, 0, {0}, 0, 0 },
    { ABS_RY, 14, 0, {0}, 0, 0 },
    { ABS_Z, 17, 0, {0}, 0, 1 },
    { ABS_RZ, 18, 0, {0}, 0, 1 }
};

static int emit_key(int fd, const struct input_event *event) {
    int android_key = 0, source = ANDROID_SOURCE_GAMEPAD;
    if (!key_mapping(event->code, &android_key, &source)) return 0;
    if (event->value == 2) return 0; /* Ignore kernel key-repeat; Android owns repeat. */
    if (event->value != 0 && event->value != 1) return 0;
    return emit_event(fd, VNI1_GAMEPAD_KEY, event->value ? 0 : 1,
                      source, android_key, event->code);
}

static int normalize_axis(const struct axis_map *axis, int value) {
    long long min = axis->info.minimum;
    long long max = axis->info.maximum;
    if (max <= min) return 0;
    if (axis->unipolar) {
        long long delta = (long long)value - min;
        if (delta < 0) delta = 0;
        if (delta > max - min) delta = max - min;
        return (int)((delta * 32767LL) / (max - min));
    }
    long long center = (min + max) / 2;
    long long half = value >= center ? max - center : center - min;
    if (half <= 0) return 0;
    long long delta = (long long)value - center;
    long long scaled = (delta * 32767LL) / half;
    if (scaled > 32767) scaled = 32767;
    if (scaled < -32767) scaled = -32767;
    if (axis->invert) scaled = -scaled;
    if (scaled > -3900 && scaled < 3900) scaled = 0;
    return (int)scaled;
}

static int emit_axis(int fd, const struct input_event *event) {
    for (size_t i = 0; i < sizeof(axes) / sizeof(axes[0]); ++i) {
        if (!axes[i].present || axes[i].linux_code != event->code) continue;
        return emit_event(fd, VNI1_GAMEPAD_AXIS, axes[i].android_axis,
                          ANDROID_SOURCE_JOYSTICK,
                          normalize_axis(&axes[i], event->value), 0);
    }
    return 0;
}

static void describe_device(const char *path) {
    int fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) return;
    char name[256] = "unknown";
    unsigned long evbits[(EV_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
    unsigned long keybits[(KEY_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
    unsigned long absbits[(ABS_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
    (void)ioctl(fd, EVIOCGNAME(sizeof(name)), name);
    (void)ioctl(fd, EVIOCGBIT(0, sizeof(evbits)), evbits);
    (void)ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keybits)), keybits);
    (void)ioctl(fd, EVIOCGBIT(EV_ABS, sizeof(absbits)), absbits);
    int gamepad = (evbits[EV_KEY / (8 * sizeof(unsigned long))] &
        (1UL << (EV_KEY % (8 * sizeof(unsigned long))))) != 0 &&
        ((keybits[BTN_GAMEPAD / (8 * sizeof(unsigned long))] &
        (1UL << (BTN_GAMEPAD % (8 * sizeof(unsigned long))))) != 0 ||
         (keybits[BTN_JOYSTICK / (8 * sizeof(unsigned long))] &
        (1UL << (BTN_JOYSTICK % (8 * sizeof(unsigned long))))) != 0);
    int analog = (evbits[EV_ABS / (8 * sizeof(unsigned long))] &
        (1UL << (EV_ABS % (8 * sizeof(unsigned long))))) != 0 &&
        (absbits[ABS_X / (8 * sizeof(unsigned long))] &
        (1UL << (ABS_X % (8 * sizeof(unsigned long))))) != 0;
    printf("%s\t%s\tgamepad=%s\tanalog=%s\n", path, name,
           gamepad ? "yes" : "no", analog ? "yes" : "no");
    close(fd);
}

static int list_devices(void) {
    for (unsigned int i = 0; i < 64; ++i) {
        char path[64];
        snprintf(path, sizeof(path), "/dev/input/event%u", i);
        if (access(path, F_OK) == 0) describe_device(path);
    }
    return 0;
}

static void capture_event(const char *device, const struct input_event *event) {
    if (event->type == EV_KEY) {
        fprintf(stderr, "%s EV_KEY code=%u value=%d\n", device, event->code, event->value);
    } else if (event->type == EV_ABS) {
        fprintf(stderr, "%s EV_ABS code=%u value=%d\n", device, event->code, event->value);
    }
}

static int configure_axes(int fd) {
    for (size_t i = 0; i < sizeof(axes) / sizeof(axes[0]); ++i) {
        memset(&axes[i].info, 0, sizeof(axes[i].info));
        if (ioctl(fd, EVIOCGABS(axes[i].linux_code), &axes[i].info) == 0 &&
            axes[i].info.maximum > axes[i].info.minimum) {
            axes[i].present = 1;
            fprintf(stderr, "axis Linux ABS_%u -> Android axis %d min=%d max=%d invert=%d\n",
                    axes[i].linux_code, axes[i].android_axis,
                    axes[i].info.minimum, axes[i].info.maximum, axes[i].invert);
        } else {
            axes[i].present = 0;
        }
    }
    return 0;
}

int main(int argc, char **argv) {
    const char *device = NULL;
    int capture = 0, output_fd = STDOUT_FILENO;
    if (argc == 2 && strcmp(argv[1], "--list") == 0) return list_devices();
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--device") == 0 && i + 1 < argc) device = argv[++i];
        else if (strcmp(argv[i], "--capture") == 0) capture = 1;
        else if (strcmp(argv[i], "--output-fd") == 0 && i + 1 < argc) output_fd = atoi(argv[++i]);
        else if (strcmp(argv[i], "--help") == 0) {
            puts("Usage: darkz-ar-evdev-vni1 --list | --device /dev/input/eventN [--capture] [--output-fd N]");
            puts("--capture prints raw Linux EV_KEY/EV_ABS codes to stderr and sends no VNI1 events.");
            puts("Default button assumptions: BTN_SOUTH=physical B/Android BUTTON_A; BTN_EAST=physical A/BUTTON_B.");
            return 0;
        } else {
            fprintf(stderr, "unknown or incomplete option: %s\n", argv[i]);
            return 2;
        }
    }
    if (!device) {
        fputs("select a gamepad with --device; use --list first\n", stderr);
        return 2;
    }
    int fd = open(device, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) {
        fprintf(stderr, "cannot open %s: %s\n", device, strerror(errno));
        return 3;
    }
    signal(SIGINT, stop_signal);
    signal(SIGTERM, stop_signal);
    configure_axes(fd);
    fprintf(stderr, "DARKZ-AR input bridge ready: %s (%s)\n",
            device, capture ? "capture-only" : "VNI1 gamepad mode");
    struct pollfd pfd = { .fd = fd, .events = POLLIN };
    while (running) {
        int ready = poll(&pfd, 1, 250);
        if (ready < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (ready == 0) continue;
        if (pfd.revents & (POLLERR | POLLHUP | POLLNVAL)) break;
        if (!(pfd.revents & POLLIN)) continue;
        struct input_event event;
        ssize_t n = read(fd, &event, sizeof(event));
        if (n < 0 && (errno == EAGAIN || errno == EINTR)) continue;
        if (n != (ssize_t)sizeof(event)) continue;
        if (capture) {
            capture_event(device, &event);
            continue;
        }
        if (event.type == EV_KEY) {
            if (emit_key(output_fd, &event) != 0) break;
        } else if (event.type == EV_ABS) {
            if (emit_axis(output_fd, &event) != 0) break;
        }
    }
    close(fd);
    return 0;
}
