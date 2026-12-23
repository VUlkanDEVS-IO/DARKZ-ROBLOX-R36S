#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <limits.h>
#include <arpa/inet.h>
#include <linux/wireless.h>
#include <linux/if.h>
#include <sys/socket.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <sys/sysmacros.h>
#include <sys/utsname.h>
#include <unistd.h>

static char root_dir[PATH_MAX] = "";
static int custom_root = 0;

static void target_path(char *out, size_t cap, const char *path) {
    if (custom_root) snprintf(out, cap, "%s%s", root_dir, path);
    else snprintf(out, cap, "%s", path);
}

static int read_text(const char *path, char *out, size_t cap) {
    char full[PATH_MAX];
    target_path(full, sizeof(full), path);
    int fd = open(full, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return -1;
    ssize_t n = read(fd, out, cap - 1);
    int saved = errno;
    close(fd);
    errno = saved;
    if (n < 0) return -1;
    out[n] = '\0';
    for (ssize_t i = 0; i < n; ++i) if (out[i] == '\0') out[i] = ' ';
    while (n > 0 && (out[n - 1] == '\n' || out[n - 1] == '\r' || out[n - 1] == ' ' || out[n - 1] == '\t')) out[--n] = '\0';
    return (int)n;
}

static int exists(const char *path) {
    char full[PATH_MAX];
    struct stat st;
    target_path(full, sizeof(full), path);
    return stat(full, &st) == 0;
}

static void print_file_value(const char *label, const char *path) {
    char value[512];
    if (read_text(path, value, sizeof(value)) >= 0 && value[0]) printf("%s: %s\n", label, value);
    else printf("%s: unavailable\n", label);
}

static unsigned long long mem_kb(const char *key) {
    char data[8192];
    if (read_text("/proc/meminfo", data, sizeof(data)) < 0) return 0;
    char *line = data;
    while (line && *line) {
        char *next = strchr(line, '\n');
        if (next) *next = '\0';
        size_t k = strlen(key);
        if (strncmp(line, key, k) == 0 && line[k] == ':') {
            char *p = line + k + 1;
            while (*p == ' ' || *p == '\t') ++p;
            return strtoull(p, NULL, 10);
        }
        line = next ? next + 1 : NULL;
    }
    return 0;
}

static void report_device(const char *path) {
    char full[PATH_MAX];
    struct stat st;
    target_path(full, sizeof(full), path);
    if (stat(full, &st) == 0) {
        if (S_ISCHR(st.st_mode)) printf("  %s: present (char %u:%u)\n", path, major(st.st_rdev), minor(st.st_rdev));
        else printf("  %s: present (not a character device; fixture or unexpected node)\n", path);
    } else printf("  %s: absent\n", path);
}

static void report_wireless_details(const char *ifname) {
    char ssid[IW_ESSID_MAX_SIZE + 1] = {0};
    char address[INET_ADDRSTRLEN] = "unavailable";

    if (custom_root) {
        printf("    SSID: not queried in fixture; IPv4: not queried in fixture\n");
        return;
    }

    int fd = socket(AF_INET, SOCK_DGRAM | SOCK_CLOEXEC, 0);
    if (fd < 0) {
        printf("    SSID: unavailable (socket: %s)\n", strerror(errno));
        printf("    IPv4: unavailable\n");
        return;
    }

    struct iwreq wireless;
    memset(&wireless, 0, sizeof(wireless));
    size_t ifname_len = strnlen(ifname, sizeof(wireless.ifr_name) - 1);
    memcpy(wireless.ifr_name, ifname, ifname_len);
    wireless.ifr_name[ifname_len] = '\0';
    wireless.u.essid.pointer = ssid;
    wireless.u.essid.length = IW_ESSID_MAX_SIZE;
    wireless.u.essid.flags = 0;
    int ssid_ok = ioctl(fd, SIOCGIWESSID, &wireless) == 0;
    if (ssid_ok) {
        size_t length = wireless.u.essid.length;
        if (length > IW_ESSID_MAX_SIZE) length = IW_ESSID_MAX_SIZE;
        ssid[length] = '\0';
        if (length > 0) printf("    SSID: %s\n", ssid);
        else puts("    SSID: not associated or hidden");
    } else {
        printf("    SSID: unavailable (Wireless Extensions ioctl: %s)\n", strerror(errno));
    }

    struct ifreq interface_request;
    memset(&interface_request, 0, sizeof(interface_request));
    size_t ifname_len2 = strnlen(ifname, sizeof(interface_request.ifr_name) - 1);
    memcpy(interface_request.ifr_name, ifname, ifname_len2);
    interface_request.ifr_name[ifname_len2] = '\0';
    if (ioctl(fd, SIOCGIFADDR, &interface_request) == 0) {
        struct sockaddr_in *ipv4 = (struct sockaddr_in *)&interface_request.ifr_addr;
        if (inet_ntop(AF_INET, &ipv4->sin_addr, address, sizeof(address)) == NULL) {
            strcpy(address, "unavailable");
        }
    }
    printf("    IPv4: %s\n", address);
    if (ssid_ok && ssid[0] && strcmp(address, "unavailable") != 0) {
        puts("    link assessment: associated with IPv4 address");
    } else {
        puts("    link assessment: not fully connected or driver details unavailable");
    }
    close(fd);
}

static void report_network(void) {
    char dirpath[PATH_MAX];
    target_path(dirpath, sizeof(dirpath), "/sys/class/net");
    DIR *dir = opendir(dirpath);
    int wireless_seen = 0, active_seen = 0;
    printf("\n[NETWORK - READ ONLY]\n");
    if (!dir) printf("  /sys/class/net: unavailable\n");
    else {
        struct dirent *entry;
        while ((entry = readdir(dir)) != NULL) {
            if (entry->d_name[0] == '.' || strcmp(entry->d_name, "lo") == 0) continue;
            char p[PATH_MAX], value[128];
            snprintf(p, sizeof(p), "/sys/class/net/%s/operstate", entry->d_name);
            if (read_text(p, value, sizeof(value)) < 0) strcpy(value, "unknown");
            snprintf(p, sizeof(p), "/sys/class/net/%s/wireless", entry->d_name);
            int wireless = exists(p);
            if (wireless) wireless_seen++;
            if (strcmp(value, "up") == 0) active_seen++;
            printf("  interface %s: state=%s, wireless=%s\n", entry->d_name, value, wireless ? "yes" : "no");
            if (wireless) report_wireless_details(entry->d_name);
        }
        closedir(dir);
    }

    char routes[4096];
    int default_route = 0;
    if (read_text("/proc/net/route", routes, sizeof(routes)) >= 0) {
        char *line = strchr(routes, '\n');
        if (line) ++line;
        while (line && *line) {
            char iface[IFNAMSIZ] = {0};
            unsigned long dest = 1, gateway = 0, flags = 0;
            if (sscanf(line, "%15s %lx %lx %lx", iface, &dest, &gateway, &flags) == 4 && dest == 0 && (flags & 1UL)) {
                default_route = 1;
                printf("  default IPv4 route: %s\n", iface);
                break;
            }
            line = strchr(line, '\n');
            if (line) ++line;
        }
    }
    printf("  wireless interfaces: %d; active non-loopback interfaces: %d\n", wireless_seen, active_seen);
    printf("  default route: %s\n", default_route ? "present" : "not detected");
    puts("  No Wi-Fi credentials or network settings were read or changed.");
}

static void report_input(void) {
    char dirpath[PATH_MAX];
    target_path(dirpath, sizeof(dirpath), "/dev/input");
    DIR *dir = opendir(dirpath);
    printf("\n[INPUT - EVDEV READ ONLY]\n");
    if (!dir) {
        puts("  /dev/input: unavailable");
        return;
    }
    int count = 0;
    struct dirent *entry;
    while ((entry = readdir(dir)) != NULL) {
        if (strncmp(entry->d_name, "event", 5) != 0) continue;
        char logical[PATH_MAX], full[PATH_MAX];
        snprintf(logical, sizeof(logical), "/dev/input/%s", entry->d_name);
        target_path(full, sizeof(full), logical);
        struct stat st;
        if (stat(full, &st) != 0 || !S_ISCHR(st.st_mode)) continue;
        int fd = open(full, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
        if (fd < 0) continue;
        char name[256] = "unknown";
        unsigned long evbits[(EV_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
        unsigned long keybits[(KEY_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
        unsigned long absbits[(ABS_MAX + 8 * sizeof(unsigned long)) / (8 * sizeof(unsigned long))] = {0};
        (void)ioctl(fd, EVIOCGNAME(sizeof(name)), name);
        (void)ioctl(fd, EVIOCGBIT(0, sizeof(evbits)), evbits);
        (void)ioctl(fd, EVIOCGBIT(EV_KEY, sizeof(keybits)), keybits);
        (void)ioctl(fd, EVIOCGBIT(EV_ABS, sizeof(absbits)), absbits);
#define HAS_BIT(bits, bit) (((bits)[(bit) / (8 * sizeof(unsigned long))] >> ((bit) % (8 * sizeof(unsigned long)))) & 1UL)
        int gamepad = HAS_BIT(evbits, EV_KEY) &&
            (HAS_BIT(keybits, BTN_GAMEPAD) || HAS_BIT(keybits, BTN_JOYSTICK) ||
             HAS_BIT(keybits, BTN_SOUTH) || HAS_BIT(keybits, BTN_A));
        int analog = HAS_BIT(evbits, EV_ABS) && (HAS_BIT(absbits, ABS_X) || HAS_BIT(absbits, ABS_Y));
#undef HAS_BIT
        printf("  %s: %s; gamepad=%s; analog_axes=%s\n", entry->d_name, name,
               gamepad ? "yes" : "no", analog ? "yes" : "no");
        count++;
        close(fd);
    }
    closedir(dir);
    printf("  readable event devices: %d\n", count);
}

static void report_storage(void) {
    char path[PATH_MAX];
    struct statvfs fs;
    target_path(path, sizeof(path), "/roms/ports");
    printf("\n[PORT STORAGE]\n");
    if (statvfs(path, &fs) == 0) {
        unsigned long long free_mb = ((unsigned long long)fs.f_bavail * (unsigned long long)fs.f_frsize) / (1024ULL * 1024ULL);
        printf("  /roms/ports: available=%llu MiB; writable=%s\n", free_mb, access(path, W_OK) == 0 ? "yes" : "no");
    } else puts("  /roms/ports: not found or inaccessible");
}

static void report_graphics(void) {
    static const char *nodes[] = {
        "/dev/mali0", "/dev/mali", "/dev/dri/card0", "/dev/dri/renderD128", "/dev/fb0", "/dev/graphics/fb0"
    };
    static const char *libs[] = {
        "/usr/lib/libEGL.so.1", "/usr/lib/aarch64-linux-gnu/libEGL.so.1",
        "/usr/lib/libGLESv2.so.2", "/usr/lib/aarch64-linux-gnu/libGLESv2.so.2",
        "/usr/lib/libmali.so.1", "/usr/lib/aarch64-linux-gnu/libmali.so.1",
        "/usr/lib/aarch64-linux-gnu/libmali-bifrost-g31-rxp0-gbm.so", "/usr/lib/libgbm.so.1"
    };
    printf("\n[GRAPHICS - NO DRIVER CHANGES]\n");
    for (size_t i = 0; i < sizeof(nodes) / sizeof(nodes[0]); ++i) report_device(nodes[i]);
    print_file_value("  mali_kbase version", "/sys/module/mali_kbase/version");
    print_file_value("  panfrost version", "/sys/module/panfrost/version");
    print_file_value("  framebuffer virtual size", "/sys/class/graphics/fb0/virtual_size");
    print_file_value("  DRM card0 driver", "/sys/class/drm/card0/device/uevent");
    puts("  candidate userspace libraries:");
    for (size_t i = 0; i < sizeof(libs) / sizeof(libs[0]); ++i)
        printf("    %s: %s\n", libs[i], exists(libs[i]) ? "present" : "absent");
    char compatible[512];
    if (read_text("/proc/device-tree/compatible", compatible, sizeof(compatible)) >= 0 ||
        read_text("/sys/firmware/devicetree/base/compatible", compatible, sizeof(compatible)) >= 0)
        printf("  device-tree compatible: %s\n", compatible);
    else puts("  device-tree compatible: unavailable");
}

int main(int argc, char **argv) {
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--root") == 0 && i + 1 < argc) {
            if (argv[i + 1][0] != '/') {
                fprintf(stderr, "--root must be an absolute path\n");
                return 2;
            }
            snprintf(root_dir, sizeof(root_dir), "%s", argv[++i]);
            size_t n = strlen(root_dir);
            while (n > 1 && root_dir[n - 1] == '/') root_dir[--n] = '\0';
            custom_root = 1;
        } else if (strcmp(argv[i], "--help") == 0) {
            puts("Usage: darkz-ar-r36s-probe [--root ABSOLUTE_FIXTURE_ROOT]");
            puts("Read-only probe; never changes Wi-Fi, GPU drivers, kernel or controls.");
            return 0;
        } else {
            fprintf(stderr, "unknown argument: %s\n", argv[i]);
            return 2;
        }
    }

    struct utsname u;
    memset(&u, 0, sizeof(u));
    long page_size = sysconf(_SC_PAGESIZE);
    (void)uname(&u);

    puts("DARKZ-AR / R36S PLATFORM PROBE 0.1");
    puts("Mode: read-only; no network or driver configuration changes");
    puts("\n[PLATFORM]");
    printf("  machine: %s\n", u.machine[0] ? u.machine : "unknown");
    printf("  kernel: %s %s\n", u.sysname, u.release);
    printf("  runtime page size: %ld bytes\n", page_size);
    printf("  MemTotal: %llu MiB\n", mem_kb("MemTotal") / 1024ULL);
    printf("  MemAvailable: %llu MiB\n", mem_kb("MemAvailable") / 1024ULL);
    print_file_value("  CPU info", "/proc/cpuinfo");

    puts("\n[ANDROID ABI GATE]");
    if (page_size == 4096) {
        puts("  target page size is 4 KiB; build/test a 4 KiB-compatible ART/Bionic/linker set.");
        puts("  do not install Vinix's 16 KiB runtime payload unchanged.");
    } else if (page_size == 16384) {
        puts("  target page size is 16 KiB; validate ELF LOAD alignment and ART page support.");
    } else {
        puts("  unusual page size; Android runtime compatibility is not qualified.");
    }
    if (strncmp(u.machine, "aarch64", 7) != 0) puts("  WARNING: this is not an AArch64 execution environment.");

    report_graphics();
    report_input();
    report_network();
    report_storage();

    puts("\n[RESULT]");
    puts("  Probe completed. This report does not prove ART, Android Framework or Roblox compatibility.");
    return 0;
}
