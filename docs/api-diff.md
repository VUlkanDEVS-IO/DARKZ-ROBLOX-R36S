# DARKZ API metadata diff

Source: MaximumADHD/Roblox-Client-Tracker at 5537d49416ca9ad4093ad21ab29392dd435c92c6
API dump schema version: 1

## Inventory

| Metric | Count |
|---|---:|
| Upstream classes | 978 |
| Upstream enums | 682 |
| Callable signatures | 4544 |
| Properties | 3947 |
| Functions | 3646 |
| Events | 877 |
| Callbacks | 21 |
| DARKZ manifest classes | 27 |
| Manifest classes found upstream | 27 |
| Tested member names in manifest | 177 |

## Differences

### Manifest classes missing upstream

- None

### Superclass mismatches

- {"class":"DataModel","manifest":"Instance","upstream":"ServiceProvider"}
- {"class":"IntValue","manifest":"NumberValue","upstream":"ValueBase"}
- {"class":"UIGridLayout","manifest":"GuiBase2d","upstream":"UIGridStyleLayout"}
- {"class":"UIListLayout","manifest":"GuiBase2d","upstream":"UIGridStyleLayout"}
- {"class":"WedgePart","manifest":"BasePart","upstream":"FormFactorPart"}

### Tested member names missing upstream

- None

### Test descriptors (not literal API names)

- {"class":"BoolValue","label":"boolean Value validation"}
- {"class":"IntValue","label":"integer Value validation"}
- {"class":"ModuleScript","label":"cycle guard"}
- {"class":"ModuleScript","label":"error cleanup"}
- {"class":"ModuleScript","label":"require cache"}
- {"class":"ObjectValue","label":"Instance-typed Value"}
- {"class":"WedgePart","label":"BasePart inheritance"}

### Unsupported API names missing upstream

- None

Upstream classes not represented in manifest: 951

This is a metadata/name comparison only. It does not prove runtime implementation and never
changes the tested/partial/unsupported status in docs/roblox-api-manifest.json.
