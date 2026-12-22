import hashlib
import pathlib
import struct
import sys
import tempfile
import unittest
import uuid
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "android"))
import sparse_image
import extract_gpt_partition
import extract_logical_partition


class SparseImageTests(unittest.TestCase):
    def test_raw_fill_dontcare_and_crc_chunks(self):
        block = 4096
        chunks = [
            struct.pack("<2H2I", sparse_image.RAW, 0, 1, 12 + block) + b"A" * block,
            struct.pack("<2H2I", sparse_image.FILL, 0, 1, 16) + b"BBBB",
            struct.pack("<2H2I", sparse_image.DONT_CARE, 0, 1, 12),
            struct.pack("<2H2I", sparse_image.CRC32, 0, 0, 16) + b"\0\0\0\0",
        ]
        header = struct.pack(
            "<I4H4I", sparse_image.MAGIC, 1, 0, 28, 12, block, 3, len(chunks), 0
        )
        with tempfile.TemporaryDirectory() as tmp:
            source = pathlib.Path(tmp) / "input.sparse"
            output = pathlib.Path(tmp) / "output.raw"
            source.write_bytes(header + b"".join(chunks))
            size = sparse_image.convert(str(source), str(output))
            data = output.read_bytes()

        self.assertEqual(size, 3 * block)
        self.assertEqual(data[:block], b"A" * block)
        self.assertEqual(data[block : 2 * block], b"BBBB" * (block // 4))
        self.assertEqual(data[2 * block :], b"\0" * block)

    def test_rejects_bad_magic(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = pathlib.Path(tmp) / "bad.img"
            output = pathlib.Path(tmp) / "out.img"
            source.write_bytes(b"not-a-sparse-image")
            with self.assertRaises(ValueError):
                sparse_image.convert(str(source), str(output))


class GptPartitionTests(unittest.TestCase):
    def test_extracts_named_system_partition(self):
        sector = 512
        total_sectors = 64
        entry_size = 128
        entries = bytearray(4 * entry_size)

        def entry(index, name, first, last):
            off = index * entry_size
            entries[off:off+16] = uuid.UUID("ebd0a0a2-b9e5-4433-87c0-68b6b72699c7").bytes_le
            entries[off+16:off+32] = uuid.UUID(int=index+1).bytes_le
            struct.pack_into("<QQQ", entries, off+32, first, last, 0)
            entries[off+56:off+128] = name.encode("utf-16le").ljust(72, b"\0")

        entry(0, "system", 8, 15)
        entry(1, "userdata", 16, 23)
        entries_crc = zlib.crc32(entries) & 0xFFFFFFFF

        header = struct.pack(
            extract_gpt_partition.GPT_HEADER_FORMAT,
            extract_gpt_partition.GPT_SIGNATURE, 0x00010000, 92, 0, 0,
            1, total_sectors-1, 4, total_sectors-4,
            uuid.UUID(int=99).bytes_le, 2, 4, entry_size, entries_crc
        )
        header = bytearray(header)
        struct.pack_into("<I", header, 16, zlib.crc32(header) & 0xFFFFFFFF)

        disk = bytearray(total_sectors * sector)
        disk[sector:sector+len(header)] = header
        disk[2*sector:2*sector+len(entries)] = entries
        disk[8*sector:16*sector] = b"S" * (8 * sector)

        with tempfile.TemporaryDirectory() as tmp:
            source = pathlib.Path(tmp) / "disk.img"
            output = pathlib.Path(tmp) / "system.img"
            source.write_bytes(disk)
            part = extract_gpt_partition.extract(str(source), str(output), "system")
            self.assertEqual(part["first_lba"], 8)
            self.assertEqual(output.read_bytes(), b"S" * (8 * sector))


class LogicalPartitionTests(unittest.TestCase):
    def test_extracts_system_from_super_logical_partition(self):
        sector = 512
        metadata_max = 4096
        slot_count = 1
        super_bytes = bytearray(96 * sector)
        payload = b"DARKZ-LINUX-ANDROID-ROOTFS".ljust(4 * sector, b"\0")
        extent_sector = 64

        geom = bytearray(struct.pack(
            "<II32sIII", extract_logical_partition.LP_GEOMETRY_MAGIC,
            extract_logical_partition.GEOMETRY.size, b"\0"*32,
            metadata_max, slot_count, sector
        ))
        geom[8:40] = hashlib.sha256(geom).digest()
        super_bytes[4096:4096+len(geom)] = geom
        super_bytes[8192:8192+len(geom)] = geom

        part_table = extract_logical_partition.PARTITION.pack(
            b"system".ljust(36, b"\0"), 0, 0, 1, 0
        )
        extent_table = extract_logical_partition.EXTENT.pack(
            len(payload)//sector, extract_logical_partition.LP_TARGET_LINEAR,
            extent_sector, 0
        )
        group_table = extract_logical_partition.GROUP.pack(
            b"default".ljust(36, b"\0"), 0, 0
        )
        device_table = extract_logical_partition.BLOCK_DEVICE.pack(
            extent_sector, sector, 0, len(super_bytes),
            b"super".ljust(36, b"\0"), 0
        )
        tables = part_table + extent_table + group_table + device_table
        descriptors = b"".join((
            extract_logical_partition.TABLE_DESC.pack(0, 1, extract_logical_partition.PARTITION.size),
            extract_logical_partition.TABLE_DESC.pack(len(part_table), 1, extract_logical_partition.EXTENT.size),
            extract_logical_partition.TABLE_DESC.pack(len(part_table)+len(extent_table), 1, extract_logical_partition.GROUP.size),
            extract_logical_partition.TABLE_DESC.pack(len(part_table)+len(extent_table)+len(group_table), 1, extract_logical_partition.BLOCK_DEVICE.size),
        ))
        header = bytearray(struct.pack(
            "<IHHI32sI32s",
            extract_logical_partition.LP_HEADER_MAGIC, 10, 0, 128,
            b"\0"*32, len(tables), hashlib.sha256(tables).digest()
        ) + descriptors)
        header[12:44] = hashlib.sha256(header).digest()
        meta_offset = 4096 + 2*4096
        super_bytes[meta_offset:meta_offset+len(header)] = header
        super_bytes[meta_offset+len(header):meta_offset+len(header)+len(tables)] = tables
        start = extent_sector * sector
        super_bytes[start:start+len(payload)] = payload

        with tempfile.TemporaryDirectory() as tmp:
            src = pathlib.Path(tmp) / "super.img"
            out = pathlib.Path(tmp) / "system.img"
            src.write_bytes(super_bytes)
            info = extract_logical_partition.extract(str(src), str(out), "system")
            self.assertEqual(info["size"], len(payload))
            self.assertEqual(out.read_bytes(), payload)


if __name__ == "__main__":
    unittest.main()
