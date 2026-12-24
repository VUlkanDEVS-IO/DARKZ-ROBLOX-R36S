import pathlib
import tempfile
import unittest

from importlib.util import module_from_spec, spec_from_file_location

ROOT = pathlib.Path(__file__).resolve().parents[1]
SPEC = spec_from_file_location("inspect_elf", ROOT / "tools" / "inspect_elf.py")
MODULE = module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


def make_elf(machine=183, load_align=4096, load_offset=0, load_vaddr=0):
    interp = b"/system/bin/linker64\0"
    total = 0x500
    load_filesz = total - load_offset
    ident = bytearray(16)
    ident[:4] = b"\x7fELF"
    ident[4] = 2
    ident[5] = 1
    ident[6] = 1
    header = MODULE.ELF_HEADER.pack(
        bytes(ident), 3, machine, 1, 0, 64, 0, 0, 64, 56, 2, 0, 0, 0
    )
    load = MODULE.PROGRAM_HEADER.pack(
        MODULE.PT_LOAD, 5, load_offset, load_vaddr, 0, load_filesz, load_filesz, load_align
    )
    interp_ph = MODULE.PROGRAM_HEADER.pack(
        MODULE.PT_INTERP, 4, 0x200, 0x200, 0, len(interp), len(interp), 1
    )
    data = bytearray(total)
    data[:len(header)] = header
    data[64:64 + 56] = load
    data[120:120 + 56] = interp_ph
    data[0x200:0x200 + len(interp)] = interp
    return bytes(data)


class ELFInspectionTests(unittest.TestCase):
    def test_aarch64_4k_elf_and_interpreter(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "libsample.so"
            path.write_bytes(make_elf())
            result = MODULE.inspect(path, 4096)
            self.assertEqual(result["machine"], "AArch64")
            self.assertEqual(result["interpreter"], "/system/bin/linker64")
            self.assertTrue(result["page_compatible"])

    def test_4k_elf_is_not_qualified_for_16k_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "libsample.so"
            path.write_bytes(make_elf(load_align=4096))
            result = MODULE.inspect(path, 16384)
            self.assertFalse(result["page_compatible"])
            self.assertTrue(any("below target page size" in item for item in result["warnings"]))

    def test_rejects_non_aarch64(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "wrong.so"
            path.write_bytes(make_elf(machine=62))
            with self.assertRaises(MODULE.ELFError):
                MODULE.inspect(path, 4096)

    def test_rejects_misaligned_load_segment(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "misaligned.so"
            path.write_bytes(make_elf(load_offset=0x100, load_vaddr=0))
            result = MODULE.inspect(path, 4096)
            self.assertFalse(result["page_compatible"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
