# DARKZ API Generator

The generator converts a pinned public Roblox API dump into deterministic metadata for the existing DARKZ Luau runtime. It does not generate implementations and does not modify support classifications.

## Source

- Repository: MaximumADHD/Roblox-Client-Tracker
- Revision: 5537d49416ca9ad4093ad21ab29392dd435c92c6
- API dump: API-Dump.json
- Lock file: tools/api_generator/source-lock.json

The revision is pinned so CI and local runs use the same API snapshot.

## Run

```sh
curl --fail --location \
  https://raw.githubusercontent.com/MaximumADHD/Roblox-Client-Tracker/5537d49416ca9ad4093ad21ab29392dd435c92c6/API-Dump.json \
  --output /tmp/API-Dump.json
python3 tools/api_generator/generate.py --api-dump /tmp/API-Dump.json
python3 tools/api_generator/generate.py --api-dump /tmp/API-Dump.json --check
python3 -m unittest discover -s tests -p 'test_api_generator.py' -v
```

## Outputs

- roblox/api/generated/classes/index.json and part-XX.json: all upstream classes, inheritance and member metadata.
- roblox/api/generated/enums.json: enum names and numeric items.
- roblox/api/generated/signatures/index.json and part-XX.json: callable signatures, parameters, return types, security and thread-safety metadata.
- roblox/api/generated/api_metadata.luau: Luau module containing manifest classes plus their ancestors and the enum catalog.
- docs/api-diff.json and docs/api-diff.md: comparison against the hand-maintained DARKZ manifest.

Large catalogs are sharded to stay below GitHub's per-file contents limit. The indexes identify each shard.

## Status semantics

The upstream API dump is a description of Roblox's public API surface. It is not proof that DARKZ implements an API. The hand-maintained docs/roblox-api-manifest.json remains the authority for tested, partial and unsupported classifications. The diff reports missing class/member names and superclass differences but never upgrades statuses.

The generated Luau module is an available metadata module; it is not automatically loaded into bootstrap.luau. Runtime behavior remains in the existing compatibility layer and native host.
