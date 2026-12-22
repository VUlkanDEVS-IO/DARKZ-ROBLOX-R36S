# R36S capture procedure

The PC is not currently connected to the R36S through Desktop Commander. This read-only collector is ready for ArkOS when SSH/SFTP access is available.

1. Copy darkz-r36s-capture.sh to the R36S.
2. Run: sh darkz-r36s-capture.sh
3. Retrieve /tmp/darkz-r36s-capture/report.txt and arkos-runtime-sysroot.tar.gz.

The archive includes runtime libraries, available headers and dynamic-linker configuration. It is not a full SD-card image and excludes private configuration/secrets. Check free space first.

Important:
- The ArkOS snapshot is the target's glibc/Linux userspace.
- The Android NDK sysroot contains Android headers, link-time stubs and CRT objects; it is not a complete Bionic runtime.
- A real Bionic runtime requires Android's Bionic libc and linker plus compatible kernel interfaces.
