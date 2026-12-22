#!/usr/bin/env python3
"""Extract a named GPT partition from an Android SDK disk image."""
import argparse
import os
import struct
import sys
import zlib

SECTOR = 512
GPT_SIGNATURE = b"EFI PART"
GPT_HEADER_FORMAT = "<8sIIIIQQQQ16sQIII"
GPT_HEADER_SIZE = struct.calcsize(GPT_HEADER_FORMAT)

def read_partitions(image, sector_size=SECTOR):
    size = os.path.getsize(image)
    with open(image, "rb") as src:
        src.seek(sector_size)
        raw_header = src.read(sector_size)
        if raw_header[:8] != GPT_SIGNATURE:
            raise ValueError("GPT header not found at LBA 1")
        fields = struct.unpack(GPT_HEADER_FORMAT, raw_header[:GPT_HEADER_SIZE])
        (_sig, _rev, header_size, header_crc, _reserved, _current, _backup,
         _first, _last, _disk_guid, entries_lba, entry_count, entry_size,
         entries_crc) = fields
        if header_size < GPT_HEADER_SIZE or header_size > sector_size:
            raise ValueError(f"invalid GPT header size: {header_size}")
        header_copy = bytearray(raw_header[:header_size])
        header_copy[16:20] = b"\0\0\0\0"
        if zlib.crc32(header_copy) & 0xFFFFFFFF != header_crc:
            raise ValueError("GPT header CRC mismatch")
        if entry_count == 0 or entry_size < 128 or entry_size % 8:
            raise ValueError("invalid GPT partition entry geometry")
        table_bytes = entry_count * entry_size
        if entries_lba * sector_size + table_bytes > size:
            raise ValueError("GPT partition table extends beyond image")
        src.seek(entries_lba * sector_size)
        table = src.read(table_bytes)
        if len(table) != table_bytes:
            raise ValueError("truncated GPT partition table")
        if zlib.crc32(table) & 0xFFFFFFFF != entries_crc:
            raise ValueError("GPT partition table CRC mismatch")

    partitions = []
    for i in range(entry_count):
        entry = table[i * entry_size : (i + 1) * entry_size]
        type_guid = entry[:16]
        if type_guid == b"\0" * 16:
            continue
        first_lba, last_lba = struct.unpack_from("<QQ", entry, 32)
        name = entry[56:min(entry_size, 128)].decode("utf-16le", errors="ignore").rstrip("\0")
        if last_lba < first_lba:
            raise ValueError(f"invalid LBA range for partition {name or i}")
        end = (last_lba + 1) * sector_size
        if end > size:
            raise ValueError(f"partition {name or i} extends beyond image")
        partitions.append({
            "index": i + 1, "name": name, "first_lba": first_lba,
            "last_lba": last_lba, "offset": first_lba * sector_size,
            "length": (last_lba - first_lba + 1) * sector_size,
        })
    return partitions

def select_partition(partitions, label):
    exact = [p for p in partitions if p["name"].casefold() == label.casefold()]
    if exact:
        return exact[0]
    variants = [p for p in partitions if p["name"].casefold().startswith(label.casefold() + "_")]
    if variants:
        variants.sort(key=lambda p: (not p["name"].casefold().endswith("_a"), p["index"]))
        return variants[0]
    if len(partitions) == 1:
        return partitions[0]
    names = ", ".join(p["name"] or f"partition-{p['index']}" for p in partitions)
    raise ValueError(f"partition label '{label}' not found; image contains: {names}")

def extract(image, output, label="system", sector_size=SECTOR):
    partitions = read_partitions(image, sector_size)
    part = select_partition(partitions, label)
    with open(image, "rb") as src, open(output, "wb") as dst:
        src.seek(part["offset"])
        remaining = part["length"]
        while remaining:
            chunk = src.read(min(1024 * 1024, remaining))
            if not chunk:
                raise ValueError("truncated partition payload")
            dst.write(chunk)
            remaining -= len(chunk)
    print(
        f"GPT_PARTITION_EXTRACTED index={part['index']} name={part['name']!r} "
        f"offset={part['offset']} bytes={part['length']} output={output}"
    )
    return part

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("image")
    parser.add_argument("output")
    parser.add_argument("--label", default="system")
    args = parser.parse_args()
    extract(args.image, args.output, args.label)

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, struct.error) as exc:
        print(f"extract_gpt_partition: ERROR: {exc}", file=sys.stderr)
        raise SystemExit(2)
