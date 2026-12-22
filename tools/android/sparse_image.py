#!/usr/bin/env python3
"""Convert an Android sparse image to a raw image without external simg2img."""
import argparse
import os
import struct
import sys

MAGIC = 0xED26FF3A
RAW, FILL, DONT_CARE, CRC32 = 0xCAC1, 0xCAC2, 0xCAC3, 0xCAC4

def convert(src, dst):
    with open(src, "rb") as f:
        header = f.read(28)
        if len(header) != 28:
            raise ValueError("truncated Android sparse header")
        magic, major, minor, file_h, chunk_h, block, total_blocks, total_chunks, checksum = struct.unpack("<I4H4I", header)
        if magic != MAGIC or major != 1:
            raise ValueError("input is not a supported Android sparse image")
        if file_h < 28 or chunk_h < 12 or block == 0:
            raise ValueError("invalid sparse image header sizes")
        f.seek(file_h)
        expected = total_blocks * block
        written_blocks = 0
        with open(dst, "wb") as out:
            for index in range(total_chunks):
                ch = f.read(chunk_h)
                if len(ch) != chunk_h:
                    raise ValueError(f"truncated chunk header {index}")
                kind, _reserved, chunk_blocks, total_sz = struct.unpack("<2H2I", ch[:12])
                payload_sz = total_sz - chunk_h
                if payload_sz < 0:
                    raise ValueError("invalid chunk size")
                out_bytes = chunk_blocks * block
                if kind == RAW:
                    if payload_sz != out_bytes:
                        raise ValueError(f"raw chunk {index} length mismatch")
                    remaining = payload_sz
                    while remaining:
                        data = f.read(min(1024 * 1024, remaining))
                        if not data:
                            raise ValueError(f"truncated raw chunk {index}")
                        out.write(data)
                        remaining -= len(data)
                elif kind == FILL:
                    if payload_sz != 4:
                        raise ValueError(f"fill chunk {index} must contain four bytes")
                    pattern = f.read(4)
                    if len(pattern) != 4:
                        raise ValueError("truncated fill pattern")
                    unit = pattern * (min(1024 * 1024, out_bytes) // 4)
                    remaining = out_bytes
                    while remaining:
                        part = unit[:min(len(unit), remaining)]
                        out.write(part)
                        remaining -= len(part)
                elif kind == DONT_CARE:
                    if payload_sz != 0:
                        raise ValueError(f"don't-care chunk {index} has payload")
                    out.seek(out.tell() + out_bytes)
                elif kind == CRC32:
                    if chunk_blocks != 0 or payload_sz != 4:
                        raise ValueError("invalid CRC32 chunk")
                    f.seek(4, os.SEEK_CUR)
                else:
                    raise ValueError(f"unknown sparse chunk type 0x{kind:04x}")
                written_blocks += chunk_blocks
            if written_blocks != total_blocks:
                raise ValueError(f"block count mismatch: {written_blocks} != {total_blocks}")
            out.truncate(expected)
    return expected

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("output")
    args = parser.parse_args()
    with open(args.input, "rb") as f:
        magic = f.read(4)
    if magic != struct.pack("<I", MAGIC):
        raise SystemExit("Input is not Android sparse format; copy it unchanged.")
    size = convert(args.input, args.output)
    print(f"SPARSE_IMAGE_CONVERTED bytes={size} output={args.output}")

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, struct.error) as exc:
        print(f"sparse_image: ERROR: {exc}", file=sys.stderr)
        raise SystemExit(2)
