from __future__ import annotations
import io
import struct
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[2] / "tools"
sys.path.insert(0, str(TOOLS))
from android_sparse import (
    convert, MAGIC, SPARSE_HEADER, CHUNK_HEADER,
    CHUNK_RAW, CHUNK_FILL, CHUNK_DONT_CARE, CHUNK_CRC32,
)
from extract_android_apex import extract_payload, find_archive, find_flattened

BLOCK = 4096

def chunk(kind: int, blocks: int, payload: bytes = b"") -> bytes:
    return CHUNK_HEADER.pack(kind, 0, blocks, CHUNK_HEADER.size + len(payload)) + payload

class AndroidSparseTests(unittest.TestCase):
    def test_raw_fill_dontcare_and_crc_chunks(self) -> None:
        raw = b"A" * BLOCK
        fill = b"WXYZ"
        body = b"".join([
            chunk(CHUNK_RAW, 1, raw),
            chunk(CHUNK_FILL, 1, fill),
            chunk(CHUNK_DONT_CARE, 1),
            chunk(CHUNK_CRC32, 0, struct.pack("<I", 0)),
        ])
        header = SPARSE_HEADER.pack(
            MAGIC, 1, 0, SPARSE_HEADER.size, CHUNK_HEADER.size, BLOCK, 3, 4, 0
        )
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "input.sparse"
            destination = Path(tmp) / "output.raw"
            source.write_bytes(header + body)
            result = convert(source, destination)
            data = destination.read_bytes()
        self.assertIn("converted sparse", result)
        self.assertEqual(len(data), BLOCK * 3)
        self.assertEqual(data[:BLOCK], raw)
        self.assertEqual(data[BLOCK:2 * BLOCK], fill * (BLOCK // len(fill)))
        self.assertEqual(data[2 * BLOCK:], bytes(BLOCK))

    def test_raw_image_is_preserved_without_conversion(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "input.img"
            destination = Path(tmp) / "output.img"
            source.write_bytes(b"ext4-test-image")
            result = convert(source, destination)
            self.assertIn("raw image", result)
            self.assertEqual(destination.read_bytes(), source.read_bytes())

class ApexExtractionTests(unittest.TestCase):
    def test_plain_apex_payload_is_extracted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "com.android.runtime.apex"
            output = Path(tmp) / "payload.img"
            with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_STORED) as z:
                z.writestr("apex_payload.img", b"fake-ext4-payload")
            extract_payload(source, output)
            self.assertEqual(output.read_bytes(), b"fake-ext4-payload")

    def test_compressed_apex_original_is_unwrapped(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "com.android.art.capex"
            output = Path(tmp) / "payload.img"
            inner = io.BytesIO()
            with zipfile.ZipFile(inner, "w", compression=zipfile.ZIP_STORED) as z:
                z.writestr("apex_payload.img", b"fake-art-payload")
            with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_STORED) as z:
                z.writestr("original_apex", inner.getvalue())
            extract_payload(source, output)
            self.assertEqual(output.read_bytes(), b"fake-art-payload")

class ApexDiscoveryTests(unittest.TestCase):
    def test_archive_discovery_is_recursive(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            nested = root / "system" / "apex" / "com.android.runtime.capex"
            nested.parent.mkdir(parents=True)
            nested.write_bytes(b"placeholder")
            self.assertEqual(find_archive(root, "com.android.runtime"), nested)

    def test_flattened_apex_tree_is_discovered_recursively(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            flattened = root / "system" / "apex" / "com.android.runtime"
            (flattened / "bin").mkdir(parents=True)
            (flattened / "bin" / "linker64").write_bytes(b"placeholder")
            self.assertEqual(find_flattened(root, "com.android.runtime"), flattened)

if __name__ == "__main__":
    unittest.main(verbosity=2)
