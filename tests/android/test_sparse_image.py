import pathlib
import struct
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "android"))
import sparse_image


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


if __name__ == "__main__":
    unittest.main()
