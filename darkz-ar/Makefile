CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Werror
OUT ?= build/darkz-ar-r36s-probe
SOURCE := platform/r36s_probe.c

.PHONY: all clean test arm64
all: $(OUT)

$(OUT): $(SOURCE)
	mkdir -p "$(dir $(OUT))"
	$(CC) $(CFLAGS) "$<" -o "$@"

test: $(OUT)
	DARKZ_AR_PROBE="$(abspath $(OUT))" python3 -m unittest discover -s tests -p 'test_*.py' -v

arm64:
	$(MAKE) CC=aarch64-linux-gnu-gcc CFLAGS="-O2 -Wall -Wextra -Werror -static" OUT=build/aarch64/darkz-ar-r36s-probe

clean:
	rm -rf build
