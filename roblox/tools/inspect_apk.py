#!/usr/bin/env python3
"""Read-only APK inventory: ABI folders, native libraries, file sizes, SHA-256."""
import argparse, hashlib, json, pathlib, sys, zipfile
def main():
    p=argparse.ArgumentParser()
    p.add_argument("apk",type=pathlib.Path)
    p.add_argument("--out",type=pathlib.Path)
    a=p.parse_args()
    if not a.apk.is_file(): p.error(f"APK not found: {a.apk}")
    h=hashlib.sha256()
    with a.apk.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""): h.update(chunk)
    r={"file":a.apk.name,"size_bytes":a.apk.stat().st_size,"sha256":h.hexdigest(),"abis":{},"android_native_libraries":[],"dex_files":[],"assets_count":0,"notes":["Read-only ZIP inventory; no decompilation or modification.","arm64-v8a does not imply Linux/glibc compatibility.","Inventory does not establish that APK runs on ArkOS."]}
    with zipfile.ZipFile(a.apk) as z:
        for i in z.infolist():
            parts=i.filename.split("/")
            if len(parts)>=3 and parts[0]=="lib" and i.filename.endswith(".so"):
                abi=parts[1]; r["abis"][abi]=r["abis"].get(abi,0)+1
                r["android_native_libraries"].append({"abi":abi,"path":i.filename,"size_bytes":i.file_size})
            if i.filename.endswith(".dex"): r["dex_files"].append(i.filename)
            if i.filename.startswith("assets/"): r["assets_count"]+=1
    out=json.dumps(r,indent=2)
    if a.out: a.out.parent.mkdir(parents=True,exist_ok=True); a.out.write_text(out+"\n",encoding="utf-8")
    print(out); return 0
if __name__=="__main__": sys.exit(main())
