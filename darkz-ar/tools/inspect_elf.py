#!/usr/bin/env python3
"""Read-only ELF64/AArch64 loader and page-alignment inspection."""

import argparse
import json
import pathlib
import struct
import sys

ELF_HEADER = struct.Struct("<16sHHIQQQIHHHHHH")
PROGRAM_HEADER = struct.Struct("<IIQQQQQQ")
DYNAMIC_ENTRY = struct.Struct("<qQ")

ET_EXEC = 2
ET_DYN = 3
EM_AARCH64 = 183
PT_LOAD = 1
PT_DYNAMIC = 2
PT_INTERP = 3
DT_NULL = 0
DT_NEEDED = 1
DT_STRTAB = 5
DT_STRSZ = 10
DT_SONAME = 14


class ELFError(ValueError):
    pass


def c_string(data: bytes, offset: int) -> str:
    if offset < 0 or offset >= len(data):
        raise ELFError(f"string offset {offset} is outside the ELF file")
    end = data.find(b"\0", offset)
    if end < 0:
        raise ELFError("unterminated ELF string")
    return data[offset:end].decode("utf-8", errors="replace")


def inspect(path: pathlib.Path, page_size: int) -> dict:
    data = path.read_bytes()
    if len(data) < ELF_HEADER.size:
        raise ELFError("file is shorter than an ELF64 header")

    fields = ELF_HEADER.unpack_from(data, 0)
    ident, e_type, machine, version, entry, phoff, shoff, flags, ehsize, phentsize, phnum, shentsize, shnum, shstrndx = fields
    if ident[:4] != b"\x7fELF":
        raise ELFError("ELF magic is missing")
    if ident[4] != 2:
        raise ELFError("only ELF64 is supported")
    if ident[5] != 1:
        raise ELFError("only little-endian ELF is supported")
    if machine != EM_AARCH64:
        raise ELFError(f"expected EM_AARCH64 (183), got machine={machine}")
    if version != 1 or ehsize < ELF_HEADER.size:
        raise ELFError("invalid ELF version or header size")
    if phentsize < PROGRAM_HEADER.size:
        raise ELFError("program-header entry is too small")
    if phnum > 4096:
        raise ELFError("unreasonable program-header count")
    ph_end = phoff + phentsize * phnum
    if ph_end > len(data):
        raise ELFError("program-header table extends beyond end of file")

    segments = []
    for index in range(phnum):
        off = phoff + index * phentsize
        p_type, p_flags, p_offset, p_vaddr, p_paddr, p_filesz, p_memsz, p_align = PROGRAM_HEADER.unpack_from(data, off)
        if p_offset + p_filesz > len(data):
            raise ELFError(f"program header {index} payload extends beyond end of file")
        if p_memsz < p_filesz:
            raise ELFError(f"program header {index} has p_memsz smaller than p_filesz")
        segments.append({
            "type": p_type, "flags": p_flags, "offset": p_offset, "vaddr": p_vaddr,
            "filesz": p_filesz, "memsz": p_memsz, "align": p_align
        })

    interp = None
    load_segments = [segment for segment in segments if segment["type"] == PT_LOAD]
    for segment in segments:
        if segment["type"] == PT_INTERP:
            interp_data = data[segment["offset"]:segment["offset"] + segment["filesz"]]
            if not interp_data.endswith(b"\0"):
                raise ELFError("PT_INTERP is not NUL-terminated")
            interp = interp_data[:-1].decode("utf-8", errors="replace")

    dynamic = next((segment for segment in segments if segment["type"] == PT_DYNAMIC), None)
    needed = []
    soname = None
    if dynamic:
        entries = []
        start = dynamic["offset"]
        end = start + dynamic["filesz"]
        if dynamic["filesz"] % DYNAMIC_ENTRY.size:
            raise ELFError("PT_DYNAMIC size is not a multiple of Elf64_Dyn")
        for offset in range(start, end, DYNAMIC_ENTRY.size):
            tag, value = DYNAMIC_ENTRY.unpack_from(data, offset)
            if tag == DT_NULL:
                break
            entries.append((tag, value))
        string_address = next((value for tag, value in entries if tag == DT_STRTAB), None)
        string_size = next((value for tag, value in entries if tag == DT_STRSZ), None)
        if string_address is not None and string_size is not None:
            string_offset = None
            for segment in load_segments:
                begin = segment["vaddr"]
                finish = begin + segment["filesz"]
                if begin <= string_address < finish:
                    string_offset = segment["offset"] + string_address - begin
                    break
            if string_offset is None or string_offset + string_size > len(data):
                raise ELFError("DT_STRTAB does not map to a valid file range")
            strings = data[string_offset:string_offset + string_size]
            for tag, value in entries:
                if tag == DT_NEEDED:
                    needed.append(c_string(strings, value))
                elif tag == DT_SONAME:
                    soname = c_string(strings, value)

    alignment_ok = bool(load_segments)
    warnings = []
    for index, segment in enumerate(load_segments):
        align = segment["align"]
        if align not in (0, 1) and align & (align - 1):
            alignment_ok = False
            warnings.append(f"PT_LOAD[{index}] p_align={align} is not a power of two")
        if (segment["offset"] - segment["vaddr"]) % page_size != 0:
            alignment_ok = False
            warnings.append(f"PT_LOAD[{index}] p_offset and p_vaddr are not congruent at {page_size}-byte pages")
        if align not in (0, 1) and (segment["offset"] - segment["vaddr"]) % align != 0:
            alignment_ok = False
            warnings.append(f"PT_LOAD[{index}] p_offset and p_vaddr are not congruent at p_align={align}")
        if align < page_size:
            alignment_ok = False
            warnings.append(f"PT_LOAD[{index}] p_align={align} is below target page size {page_size}")
    if not load_segments:
        warnings.append("no PT_LOAD segments found")

    return {
        "file": str(path),
        "size": len(data),
        "class": "ELF64",
        "machine": "AArch64",
        "type": e_type,
        "entry": entry,
        "page_size": page_size,
        "interpreter": interp,
        "soname": soname,
        "needed": needed,
        "load_segments": load_segments,
        "page_compatible": alignment_ok,
        "warnings": warnings,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target-page-size", type=int, required=True, choices=(4096, 16384))
    parser.add_argument("elf", type=pathlib.Path)
    args = parser.parse_args()
    try:
        result = inspect(args.elf, args.target_page_size)
    except (OSError, ELFError, struct.error) as exc:
        print(json.dumps({"file": str(args.elf), "error": str(exc)}, indent=2))
        return 2
    print(json.dumps(result, indent=2))
    return 0 if result["page_compatible"] else 1


if __name__ == "__main__":
    sys.exit(main())
