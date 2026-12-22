#!/usr/bin/env python3
"""Extract a logical Android partition (for example system) from a super image.

Implements the read-only Android liblp metadata subset needed for linear and
zero extents. No partition metadata is modified.
"""
import argparse
import hashlib
import os
import struct
import sys

SECTOR_SIZE = 512
LP_RESERVED_BYTES = 4096
LP_GEOMETRY_SIZE = 4096
LP_GEOMETRY_MAGIC = 0x616C4467
LP_HEADER_MAGIC = 0x414C5030
LP_TARGET_LINEAR = 0
LP_TARGET_ZERO = 1
LP_ATTR_SLOT_SUFFIXED = 1 << 1

GEOMETRY = struct.Struct("<II32sIII")
TABLE_DESC = struct.Struct("<III")
PARTITION = struct.Struct("<36sIIII")
EXTENT = struct.Struct("<QIQI")
GROUP = struct.Struct("<36sIQ")
BLOCK_DEVICE = struct.Struct("<QIIQ36sI")


def _decode_name(raw):
    return raw.split(b"\0", 1)[0].decode("ascii", errors="strict")


def _read_geometry(src):
    errors = []
    for offset in (LP_RESERVED_BYTES, LP_RESERVED_BYTES + LP_GEOMETRY_SIZE):
        src.seek(offset)
        raw = src.read(GEOMETRY.size)
        if len(raw) != GEOMETRY.size:
            errors.append("truncated geometry")
            continue
        magic, struct_size, checksum, metadata_max_size, slot_count, block_size = GEOMETRY.unpack(raw)
        if magic != LP_GEOMETRY_MAGIC:
            errors.append(f"invalid geometry magic at offset {offset}")
            continue
        if struct_size != GEOMETRY.size:
            errors.append(f"unsupported geometry struct size: {struct_size}")
            continue
        check = bytearray(raw[:struct_size])
        check[8:40] = b"\0" * 32
        if hashlib.sha256(check).digest() != checksum:
            errors.append(f"geometry SHA-256 mismatch at offset {offset}")
            continue
        if not slot_count or metadata_max_size % SECTOR_SIZE:
            errors.append("invalid metadata size or slot count")
            continue
        if block_size < SECTOR_SIZE or block_size % SECTOR_SIZE:
            errors.append("invalid logical block size")
            continue
        return {
            "metadata_max_size": metadata_max_size,
            "metadata_slot_count": slot_count,
            "logical_block_size": block_size,
        }
    raise ValueError("; ".join(errors))


def _read_metadata(src, geometry, slot):
    if slot < 0 or slot >= geometry["metadata_slot_count"]:
        raise ValueError("invalid metadata slot number")
    base = LP_RESERVED_BYTES + 2 * LP_GEOMETRY_SIZE
    offsets = (
        base + geometry["metadata_max_size"] * slot,
        base + geometry["metadata_max_size"] * geometry["metadata_slot_count"]
        + geometry["metadata_max_size"] * slot,
    )
    failures = []
    for meta_offset in offsets:
        try:
            src.seek(meta_offset)
            fixed = src.read(128)
            if len(fixed) != 128:
                raise ValueError("truncated LP metadata header")
            magic, major, minor, header_size = struct.unpack_from("<IHHI", fixed, 0)
            if magic != LP_HEADER_MAGIC:
                raise ValueError("invalid LP metadata header magic")
            if major != 10 or minor > 2:
                raise ValueError(f"unsupported LP metadata version {major}.{minor}")
            expected_header_size = 256 if minor >= 2 else 128
            if header_size != expected_header_size:
                raise ValueError(f"invalid LP metadata header size {header_size}")
            if header_size > 128:
                extra = src.read(header_size - 128)
                if len(extra) != header_size - 128:
                    raise ValueError("truncated expanded LP metadata header")
                header = bytearray(fixed + extra)
            else:
                header = bytearray(fixed)
            tables_size = struct.unpack_from("<I", header, 44)[0]
            expected_header_hash = bytes(header[12:44])
            header[12:44] = b"\0" * 32
            if hashlib.sha256(header).digest() != expected_header_hash:
                raise ValueError("LP metadata header SHA-256 mismatch")
            descriptors = [TABLE_DESC.unpack_from(header, 80 + i * 12) for i in range(4)]
            if tables_size > geometry["metadata_max_size"]:
                raise ValueError("LP metadata tables exceed metadata_max_size")
            src.seek(meta_offset + header_size)
            tables = src.read(tables_size)
            if len(tables) != tables_size:
                raise ValueError("truncated LP metadata tables")
            if hashlib.sha256(tables).digest() != fixed[48:80]:
                raise ValueError("LP metadata tables SHA-256 mismatch")

            table_specs = (
                ("partitions", descriptors[0], PARTITION),
                ("extents", descriptors[1], EXTENT),
                ("groups", descriptors[2], GROUP),
                ("block_devices", descriptors[3], BLOCK_DEVICE),
            )
            decoded = {}
            for name, (offset, count, entry_size), entry_struct in table_specs:
                if entry_size != entry_struct.size:
                    raise ValueError(f"unexpected {name} entry size {entry_size}")
                byte_count = count * entry_size
                if offset > tables_size or byte_count > tables_size - offset:
                    raise ValueError(f"{name} table is outside metadata tables")
                rows = []
                for i in range(count):
                    rows.append(entry_struct.unpack_from(tables, offset + i * entry_size))
                decoded[name] = rows
            return decoded
        except (ValueError, struct.error) as exc:
            failures.append(f"metadata at {meta_offset}: {exc}")
    raise ValueError("No valid LP metadata copy: " + " | ".join(failures))


def _select_partition(parts, requested):
    named = [p for p in parts if _decode_name(p[0]).casefold() == requested.casefold()]
    if named:
        return named[0]
    suffixed = [p for p in parts if _decode_name(p[0]).casefold() == (requested + "_a").casefold()]
    if suffixed:
        return suffixed[0]
    # A partition whose metadata has SLOT_SUFFIXED set is interpreted as _a
    for part in parts:
        if part[1] & LP_ATTR_SLOT_SUFFIXED and _decode_name(part[0]).casefold() == requested.casefold():
            return part
    names = ", ".join(p[0] for p in parts)
    raise ValueError(f"logical partition '{requested}' not found; available: {names}")


def extract(super_image, output, partition_name="system", slot=0):
    with open(super_image, "rb") as src:
        geometry = _read_geometry(src)
        metadata = _read_metadata(src, geometry, slot)
        partitions = metadata["partitions"]
        extents = metadata["extents"]
        block_devices = metadata["block_devices"]
        if not block_devices:
            raise ValueError("LP metadata has no block-device records")
        selected = _select_partition(partitions, partition_name)
        name, attributes, first_extent, extent_count, group_index = selected
        name = _decode_name(name)
        if first_extent + extent_count > len(extents):
            raise ValueError("logical partition references extents outside the table")
        if group_index >= len(metadata["groups"]):
            raise ValueError("logical partition references missing group")
        total_bytes = sum(extents[i][0] * SECTOR_SIZE
                          for i in range(first_extent, first_extent + extent_count))
        if total_bytes <= 0:
            raise ValueError("logical partition has no data extents")
        with open(output, "wb") as dst:
            written = 0
            for i in range(first_extent, first_extent + extent_count):
                sectors, target_type, target_data, target_source = extents[i]
                size = sectors * SECTOR_SIZE
                if target_type == LP_TARGET_LINEAR:
                    if target_source >= len(block_devices):
                        raise ValueError("extent references an unknown block device")
                    if target_source != 0:
                        raise ValueError(
                            "logical partition spans multiple source devices; "
                            "this extractor only accepts a single super image"
                        )
                    offset = target_data * SECTOR_SIZE
                    src.seek(offset)
                    remaining = size
                    while remaining:
                        chunk = src.read(min(1024 * 1024, remaining))
                        if not chunk:
                            raise ValueError("truncated linear extent in super image")
                        dst.write(chunk)
                        remaining -= len(chunk)
                elif target_type == LP_TARGET_ZERO:
                    remaining = size
                    zero = b"\0" * min(1024 * 1024, max(SECTOR_SIZE, size))
                    while remaining:
                        part = zero[:min(len(zero), remaining)]
                        dst.write(part)
                        remaining -= len(part)
                else:
                    raise ValueError(f"unsupported LP extent target type {target_type}")
                written += size
        actual = os.path.getsize(output)
        if actual != total_bytes or written != total_bytes:
            raise ValueError("extracted logical partition size does not match metadata")
    print(
        f"LP_PARTITION_EXTRACTED name={name} bytes={total_bytes} "
        f"extents={extent_count} output={output}"
    )
    return {"name": name, "size": total_bytes, "extents": extent_count}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("super_image")
    parser.add_argument("output")
    parser.add_argument("--partition", default="system")
    parser.add_argument("--slot", type=int, default=0)
    args = parser.parse_args()
    extract(args.super_image, args.output, args.partition, args.slot)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, struct.error) as exc:
        print(f"extract_logical_partition: ERROR: {exc}", file=sys.stderr)
        raise SystemExit(2)
