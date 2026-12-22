#!/usr/bin/env python3
"""Convert Android sparse images to raw ext4 images without external tools."""
from __future__ import annotations
import argparse
import os
import struct
import sys
from pathlib import Path

MAGIC = 0xED26FF3A
CHUNK_RAW, CHUNK_FILL, CHUNK_DONT_CARE, CHUNK_CRC32 = 0xCAC1, 0xCAC2, 0xCAC3, 0xCAC4
SPARSE_HEADER = struct.Struct("<I4H4I")
CHUNK_HEADER = struct.Struct("<2H2I")

def convert(source: Path, destination: Path) -> str:
    with source.open("rb") as src:
        prefix = src.read(4)
        src.seek(0)
        if len(prefix) < 4 or struct.unpack("<I", prefix)[0] != MAGIC:
            destination.parent.mkdir(parents=True, exist_ok=True)
            if source.resolve() != destination.resolve():
                try:
                    destination.unlink()
                except FileNotFoundError:
                    pass
                os.link(source, destination)
            return "raw image (hard-linked; no conversion)"
        header = src.read(SPARSE_HEADER.size)
        if len(header) != SPARSE_HEADER.size:
            raise ValueError("Truncated Android sparse image header")
        (magic, major, minor, file_hdr_size, chunk_hdr_size, block_size,
         total_blocks, total_chunks, _checksum) = SPARSE_HEADER.unpack(header)
        if magic != MAGIC or major != 1:
            raise ValueError(f"Unsupported sparse image version {major}.{minor}")
        if file_hdr_size < SPARSE_HEADER.size or chunk_hdr_size < CHUNK_HEADER.size:
            raise ValueError("Invalid sparse image header sizes")
        if block_size == 0 or total_blocks == 0:
            raise ValueError("Invalid sparse image geometry")
        src.seek(file_hdr_size)
        destination.parent.mkdir(parents=True, exist_ok=True)
        with destination.open("wb") as out:
            out.truncate(total_blocks * block_size)
            current_block = 0
            for index in range(total_chunks):
                raw_hdr = src.read(chunk_hdr_size)
                if len(raw_hdr) != chunk_hdr_size:
                    raise ValueError(f"Truncated chunk header at index {index}")
                chunk_type, _reserved, chunk_blocks, total_size = CHUNK_HEADER.unpack(
                    raw_hdr[:CHUNK_HEADER.size])
                payload_size = total_size - chunk_hdr_size
                if payload_size < 0:
                    raise ValueError(f"Invalid chunk size at index {index}")
                offset = current_block * block_size
                byte_count = chunk_blocks * block_size
                if chunk_type == CHUNK_RAW:
                    if payload_size != byte_count:
                        raise ValueError(f"RAW chunk size mismatch at index {index}")
                    out.seek(offset)
                    remaining = byte_count
                    while remaining:
                        piece = src.read(min(1024 * 1024, remaining))
                        if not piece:
                            raise ValueError(f"Truncated RAW chunk at index {index}")
                        out.write(piece)
                        remaining -= len(piece)
                elif chunk_type == CHUNK_FILL:
                    if payload_size != 4:
                        raise ValueError(f"FILL chunk size mismatch at index {index}")
                    pattern = src.read(4)
                    if len(pattern) != 4:
                        raise ValueError(f"Truncated FILL chunk at index {index}")
                    out.seek(offset)
                    buffer = pattern * max(1, min(1024 * 1024, byte_count) // 4)
                    remaining = byte_count
                    while remaining:
                        take = min(len(buffer), remaining)
                        out.write(buffer[:take])
                        remaining -= take
                elif chunk_type == CHUNK_DONT_CARE:
                    if payload_size:
                        raise ValueError(f"Unexpected DONT_CARE payload at index {index}")
                    # The initially truncated output provides zero-filled skipped blocks.
                elif chunk_type == CHUNK_CRC32:
                    if payload_size != 4:
                        raise ValueError(f"CRC32 chunk size mismatch at index {index}")
                    src.seek(4, os.SEEK_CUR)
                    continue
                else:
                    raise ValueError(f"Unknown sparse chunk type 0x{chunk_type:04x}")
                current_block += chunk_blocks
            if current_block != total_blocks:
                raise ValueError(f"Block count mismatch: got {current_block}, expected {total_blocks}")
    return f"converted sparse v{major}.{minor}: {total_blocks} blocks x {block_size} bytes"

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        print(convert(args.input, args.output))
        print(f"output={args.output} size={args.output.stat().st_size}")
        return 0
    except (OSError, ValueError, struct.error) as exc:
        print(f"android_sparse: error: {exc}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
