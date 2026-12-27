#!/usr/bin/env python3
"""Deterministic Roblox API metadata generator for DARKZ. Metadata is not implementation."""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST = ROOT / "docs/roblox-api-manifest.json"
DEFAULT_OUT = ROOT / "roblox/api/generated"
DEFAULT_DIFF_JSON = ROOT / "docs/api-diff.json"
DEFAULT_DIFF_MD = ROOT / "docs/api-diff.md"
DEFAULT_SOURCE = {
    "repository": "MaximumADHD/Roblox-Client-Tracker",
    "revision": "5537d49416ca9ad4093ad21ab29392dd435c92c6",
    "path": "API-Dump.json",
}

def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"cannot read JSON {path}: {exc}") from exc

def type_ref(value: Any) -> dict | None:
    if not isinstance(value, dict):
        return None
    result = {k.lower(): value[k] for k in ("Category", "Name") if isinstance(value.get(k), str)}
    return result or None

def normalize_member(member: dict) -> dict:
    result = {"name": member.get("Name", ""), "kind": member.get("MemberType", "Unknown")}
    for source, target in (("Category","category"),("Security","security"),
        ("ThreadSafety","thread_safety"),("Tags","tags"),
        ("Serialization","serialization"),("Default","default")):
        if source in member:
            result[target] = member[source]
    value = type_ref(member.get("ValueType"))
    if value:
        result["value_type"] = value
    if isinstance(member.get("Parameters"), list):
        result["parameters"] = [
            {"name": p.get("Name", ""), "type": type_ref(p.get("Type"))}
            for p in member["Parameters"] if isinstance(p, dict)
        ]
    returns = member.get("ReturnType")
    if isinstance(returns, list):
        result["return_types"] = [type_ref(x) for x in returns]
    else:
        value = type_ref(returns)
        if value:
            result["return_type"] = value
    return result

def normalize_dump(dump: dict, source: dict) -> tuple[dict, dict]:
    if not isinstance(dump.get("Classes"), list) or not isinstance(dump.get("Enums"), list):
        raise ValueError("API dump must contain Classes[] and Enums[]")
    classes, signatures, enums = {}, {}, {}
    for raw in dump["Classes"]:
        if not isinstance(raw, dict) or not isinstance(raw.get("Name"), str):
            continue
        name = raw["Name"]
        members = [normalize_member(x) for x in raw.get("Members", []) if isinstance(x, dict)]
        members.sort(key=lambda x: (x["name"], x["kind"]))
        classes[name] = {"name": name, "superclass": raw.get("Superclass"),
                         "tags": sorted(raw.get("Tags", [])), "members": members}
        for member in members:
            if member["kind"] in ("Function", "Event", "Callback"):
                signatures[f'{name}:{member["name"]}'] = {
                    "class": name, "member": member["name"], "kind": member["kind"],
                    "parameters": member.get("parameters", []),
                    "return_type": member.get("return_type"),
                    "return_types": member.get("return_types"),
                    "security": member.get("security"),
                    "thread_safety": member.get("thread_safety"),
                    "tags": member.get("tags", []),
                }
    for raw in dump["Enums"]:
        if not isinstance(raw, dict) or not isinstance(raw.get("Name"), str):
            continue
        items = [{"name": x["Name"], "value": x.get("Value")}
                 for x in raw.get("Items", []) if isinstance(x, dict) and isinstance(x.get("Name"), str)]
        items.sort(key=lambda x: (str(x["value"]), x["name"]))
        enums[raw["Name"]] = {"name": raw["Name"], "items": items}
    return {"schema_version": 1, "source": source, "source_dump_version": dump.get("Version"),
            "classes": classes, "enums": enums}, signatures

def effective_members(classes: dict, name: str) -> set[str]:
    result, visited = set(), set()
    while name and name not in visited and name in classes:
        visited.add(name)
        entry = classes[name]
        result.update(x["name"] for x in entry["members"] if x.get("name"))
        name = entry.get("superclass")
    return result

def build_diff(metadata: dict, signatures: dict, manifest: dict) -> dict:
    upstream = metadata["classes"]
    merged = {}
    for item in manifest.get("classes", []):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            continue
        entry = merged.setdefault(item["name"], {"tested_members": set()})
        entry["tested_members"].update(item.get("tested_members", []))
    missing = sorted(set(merged) - set(upstream))
    new = sorted(set(upstream) - set(merged))
    superclass, tested_missing, test_labels = [], [], []
    for name, item in sorted(merged.items()):
        if name not in upstream:
            continue
        expected = next((x.get("inherits") for x in manifest.get("classes", [])
                         if isinstance(x, dict) and x.get("name") == name and x.get("inherits")), None)
        actual = upstream[name].get("superclass")
        if expected and actual and expected != actual:
            superclass.append({"class": name, "manifest": expected, "upstream": actual})
        available = effective_members(upstream, name)
        for member in sorted(item["tested_members"]):
            api_name = member.split(" (", 1)[0]
            if api_name in available:
                continue
            if " " in member and ":" not in member:
                test_labels.append({"class": name, "label": member})
            else:
                tested_missing.append({"class": name, "member": api_name})
    unsupported_missing = []
    for value in manifest.get("unsupported_apis", []):
        if isinstance(value, str) and ":" in value:
            cls, members = value.split(":", 1)
            for member in members.split("/"):
                if cls not in upstream or member not in effective_members(upstream, cls):
                    unsupported_missing.append({"class": cls, "member": member})
    counts = {x: 0 for x in ("Property", "Function", "Event", "Callback")}
    for entry in upstream.values():
        for member in entry["members"]:
            if member["kind"] in counts:
                counts[member["kind"]] += 1
    return {
        "schema_version": 1, "source": metadata["source"],
        "source_dump_version": metadata.get("source_dump_version"),
        "upstream": {"class_count": len(upstream), "enum_count": len(metadata["enums"]),
                     "signature_count": len(signatures), "member_counts": counts},
        "manifest": {"class_count": len(merged), "classes_found_upstream": len(merged)-len(missing),
                     "missing_class_count": len(missing), "new_upstream_class_count": len(new),
                     "tested_member_count": sum(len(x["tested_members"]) for x in merged.values())},
        "differences": {"manifest_classes_missing_upstream": missing,
            "manifest_superclass_mismatches": superclass,
            "manifest_tested_members_missing_upstream": tested_missing,
            "manifest_test_descriptors_not_api_names": test_labels,
            "manifest_unsupported_apis_missing_upstream": unsupported_missing,
            "upstream_classes_not_in_manifest": new},
        "notes": ["Upstream presence is metadata, not evidence of DARKZ implementation.",
            "Inherited members are considered when validating manifest member names.",
            "The hand-maintained manifest remains authoritative for tested/partial/unsupported status."]
    }

def lua(value: Any) -> str:
    if value is None: return "nil"
    if value is True: return "true"
    if value is False: return "false"
    if isinstance(value, (int, float)): return repr(value)
    if isinstance(value, str): return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list): return "{" + ",".join(lua(x) for x in value) + "}"
    if isinstance(value, dict):
        return "{" + ",".join("[" + lua(str(k)) + "]=" + lua(value[k])
            for k in sorted(value) if value[k] is not None) + "}"
    raise TypeError(f"unsupported Luau metadata value: {type(value).__name__}")

def render_luau(metadata: dict, manifest: dict) -> str:
    # Runtime-facing metadata stays limited to manifest classes plus ancestors.
    # The complete catalog remains available in the JSON shards.
    wanted = {x.get("name") for x in manifest.get("classes", []) if isinstance(x, dict)}
    pending = list(wanted)
    while pending:
        name = pending.pop()
        parent = metadata["classes"].get(name, {}).get("superclass")
        if parent and parent not in wanted and parent in metadata["classes"]:
            wanted.add(parent)
            pending.append(parent)
    selected = {name: metadata["classes"][name] for name in sorted(wanted) if name in metadata["classes"]}
    class_table = {}
    for name, item in selected.items():
        class_table[name] = {
            "Superclass": item.get("superclass"),
            "Tags": item["tags"],
            "Members": [
                {"Name": m["name"], "Kind": m["kind"],
                 "ValueType": m.get("value_type"), "Parameters": m.get("parameters"),
                 "ReturnType": m.get("return_type"), "ReturnTypes": m.get("return_types"),
                 "Tags": m.get("tags")}
                for m in item["members"]
            ],
        }
    payload = {
        "Source": metadata["source"],
        "SourceDumpVersion": metadata.get("source_dump_version"),
        "Classes": class_table,
        "Enums": metadata["enums"],
    }
    return "-- Generated by tools/api_generator/generate.py; do not edit.\nreturn " + lua(payload) + "\n"

def split_mapping(mapping: dict, max_bytes: int = 650_000) -> list[dict]:
    chunks, current = [], {}
    for key in sorted(mapping):
        candidate = dict(current)
        candidate[key] = mapping[key]
        encoded = json.dumps(candidate, ensure_ascii=False, indent=2, sort_keys=True)
        if current and len(encoded.encode("utf-8")) > max_bytes:
            chunks.append(current)
            current = {key: mapping[key]}
        else:
            current = candidate
    if current:
        chunks.append(current)
    return chunks

def render_markdown(diff: dict) -> str:
    d, u, m = diff["differences"], diff["upstream"], diff["manifest"]
    rows = [("Upstream classes",u["class_count"]),("Upstream enums",u["enum_count"]),
        ("Callable signatures",u["signature_count"]),("Properties",u["member_counts"]["Property"]),
        ("Functions",u["member_counts"]["Function"]),("Events",u["member_counts"]["Event"]),
        ("Callbacks",u["member_counts"]["Callback"]),("DARKZ manifest classes",m["class_count"]),
        ("Manifest classes found upstream",m["classes_found_upstream"]),
        ("Tested member names in manifest",m["tested_member_count"])]
    lines = ["# DARKZ API metadata diff","",
        "Source: " + diff["source"]["repository"] + " at " + diff["source"]["revision"],
        "API dump schema version: " + str(diff.get("source_dump_version")),"","## Inventory","","| Metric | Count |","|---|---:|"]
    lines += [f"| {name} | {count} |" for name,count in rows]
    groups = [
        ("Manifest classes missing upstream",d["manifest_classes_missing_upstream"]),
        ("Superclass mismatches",d["manifest_superclass_mismatches"]),
        ("Tested member names missing upstream",d["manifest_tested_members_missing_upstream"]),
        ("Test descriptors (not literal API names)",d["manifest_test_descriptors_not_api_names"]),
        ("Unsupported API names missing upstream",d["manifest_unsupported_apis_missing_upstream"]),
    ]
    lines += ["","## Differences",""]
    for title, values in groups:
        lines += ["### " + title,""]
        if not values: lines.append("- None")
        for value in values:
            lines.append("- " + (value if isinstance(value,str) else json.dumps(value,sort_keys=True)))
        lines.append("")
    lines += ["Upstream classes not represented in manifest: " + str(len(d["upstream_classes_not_in_manifest"])),
        "","This is a metadata/name comparison only. It does not prove runtime implementation and never",
        "changes the tested/partial/unsupported status in docs/roblox-api-manifest.json.",""]
    return "\n".join(lines)

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-dump", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--source-revision", default=DEFAULT_SOURCE["revision"])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = dict(DEFAULT_SOURCE, revision=args.source_revision)
    try:
        dump, manifest = read_json(args.api_dump), read_json(args.manifest)
        metadata, signatures = normalize_dump(dump, source)
        diff = build_diff(metadata, signatures, manifest)
        # Shard large catalogs below GitHub's per-file contents limit.
        class_chunks = split_mapping(metadata["classes"])
        class_index = {"schema_version":1,"source":source,"shards":[]}
        signature_shards = []
        for number, chunk in enumerate(class_chunks):
            filename = f"part-{number:02d}.json"
            class_index["shards"].append({"file":filename,"class_count":len(chunk),"classes":sorted(chunk)})
            class_names = set(chunk)
            sig_chunk = {key:value for key,value in signatures.items() if value["class"] in class_names}
            signature_shards.append((filename,sig_chunk))
        enum_payload = {"schema_version":1,"source":source,"enums":metadata["enums"]}
        luau_manifest = read_json(args.manifest)
        outputs = {
            DEFAULT_OUT/"classes/index.json": json.dumps(class_index,ensure_ascii=False,indent=2,sort_keys=True)+"\n",
            DEFAULT_OUT/"enums.json": json.dumps(enum_payload,ensure_ascii=False,indent=2,sort_keys=True)+"\n",
            DEFAULT_OUT/"api_metadata.luau": render_luau(metadata,luau_manifest),
            DEFAULT_DIFF_JSON: json.dumps(diff,ensure_ascii=False,indent=2,sort_keys=True)+"\n",
            DEFAULT_DIFF_MD: render_markdown(diff),
        }
        signature_index = {"schema_version":1,"source":source,"shards":[]}
        for number, chunk in enumerate(class_chunks):
            filename, sig_chunk = signature_shards[number]
            outputs[DEFAULT_OUT/"classes"/filename] = json.dumps(
                {"schema_version":1,"source":source,"classes":chunk},
                ensure_ascii=False,indent=2,sort_keys=True)+"\n"
            outputs[DEFAULT_OUT/"signatures"/filename] = json.dumps(
                {"schema_version":1,"source":source,"signatures":sig_chunk},
                ensure_ascii=False,indent=2,sort_keys=True)+"\n"
            signature_index["shards"].append({"file":filename,"signature_count":len(sig_chunk)})
        outputs[DEFAULT_OUT/"signatures/index.json"] = json.dumps(
            signature_index,ensure_ascii=False,indent=2,sort_keys=True)+"\n"
        stale = []
        for path, content in outputs.items():
            if args.check:
                if not path.exists() or path.read_text(encoding="utf-8") != content:
                    stale.append(str(path.relative_to(ROOT)))
            else:
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_text(content,encoding="utf-8",newline="\n")
                print(f"generated {path.relative_to(ROOT)} ({len(content)} bytes)")
        if stale:
            print("generated files are stale: "+", ".join(stale),file=sys.stderr)
            return 1
        if args.check: print(f"API metadata reproducible: {len(outputs)} files")
        return 0
    except (ValueError, TypeError, KeyError) as exc:
        print(f"api generator: {exc}",file=sys.stderr)
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
