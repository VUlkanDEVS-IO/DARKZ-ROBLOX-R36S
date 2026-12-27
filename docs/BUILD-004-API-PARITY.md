# DARKZ ROBLOX R36S — Build 004 API Parity Program

## Goal

Advance the existing native Luau runtime from a small Roblox-like compatibility layer toward broad, behaviorally tested Roblox API compatibility on ArkOS ARM64. This is an implementation target, not a claim that the proprietary Roblox engine or Roblox Player is reproduced.

The existing Luau VM, C++ host, resource limits, ARM64 build and current compatibility layer must be preserved. Build 004 is additive and must not replace the runtime with ART, Android, an emulator, or a second scripting VM.

## Compatibility contract

An API is not considered implemented merely because a global, class, method, property, or enum name exists. Each supported member must have:
1. Correct argument count/type validation and documented return shape.
2. Observable behavior matching the public Roblox API contract where applicable.
3. Correct event ordering, lifecycle, yielding and error behavior.
4. Regression tests for normal, boundary, invalid and repeated-use cases.
5. An explicit support classification: complete, partial, unsupported, or platform-dependent.

"Complete" means complete for the documented API surface in the selected compatibility profile, not binary compatibility with private Roblox internals. Unsupported platform/network/security APIs must remain explicitly unsupported rather than being faked.

## Existing baseline (from current source)

- Embedded upstream Luau VM and native host.
- Partial Instance tree, class inheritance, selected property descriptors, attributes, signals and cloning/destruction.
- Partial Enum, Vector2, Vector3, Color3, UDim, UDim2 and CFrame.
- BindableEvent and BindableFunction.
- ModuleScript require/cache, local Script/LocalScript execution.
- Cooperative task scheduler and VM memory/time budgets.
- Workspace, ReplicatedStorage, Players and RunService are only minimal local service models.

The current bootstrap does not provide a Roblox renderer, physics engine, audio engine, real input stack, network transport, replication, full DataModel lifecycle, authentication, or a real Roblox client.

## Implemented checkpoint — offline Instance and service profile (2026-12-27)

The current Build 004 subset lives in `roblox/compat/bootstrap.luau`. Tests are split by behavior family:

- `tests/roblox_compat_smoke.luau` — retained Build 003 regression suite.
- `tests/roblox_core_build004.luau` — Instance tree, ancestry, signal/task, Script/ModuleScript lifecycle.
- `tests/roblox_services_build004.luau` — service lookup, CollectionService, Players, Teams, Debris, RunService and ContextActionService.
- `tests/roblox_instance_families_build004.luau` — BasePart, Model, Attachment, PVInstance and constraint data contracts.

### Instance and DataModel

- Expanded constructor and query surface: `Instance.new(className, parent)`, direct child lookup, child/descendant searches, ancestry queries, tags, attributes and `WaitForChild` with cancellation-safe cleanup.
- `game:GetService(name)` returns registered offline service singletons, returns nil for known Instance classes that are not services, and rejects unknown class/service names. `FindService` is a non-creating lookup.
- Parenting retains the tested event order and subtree propagation; Destroy locks Parent and disconnects its signals; Clone respects Archivable.
- CollectionService only tracks instances inside the DataModel. Tags assigned while detached become visible when the instance enters the tree. Per-tag instance signals and global TagAdded/TagRemoved lifetime signals are separate; global tag lifetime signals are deferred through the cooperative scheduler. `GetTagged`, `GetTags` and `GetAllTags` return the active membership set.
- Offline services tested: Players (player registry and character/team relationships), Teams (team registry and player membership), Debris (bounded delayed destruction and timer cancellation), RunService (server context and stepped Heartbeat), and ContextActionService (action registry, metadata, priority and synthetic dispatch).

### BasePart, Model and Attachment

- BasePart has coherent Position/CFrame updates, PivotOffset, PVInstance pivot methods, non-negative Size checks and a tested closest-point query for oriented block `Part` geometry only. MeshParts, wedges and non-block shapes are explicitly rejected by that query instead of receiving a fabricated geometry result.
- `GetJoints()` finds modeled joints and constraints whose endpoints are BaseParts inside Workspace. `GetConnectedParts(recursive)` traverses only the rigid connection subset `Weld`, `Motor6D` and `WeldConstraint`; articulated constraints appear in GetJoints but do not make the parts rigidly connected. `BreakJoints()` destroys modeled active joints/constraints directly connected to the receiver. These are data-tree contracts, not solver activation or engine assembly simulation.
- Model exposes PrimaryPart/WorldPivot pivot behavior, `GetPivot`, `PivotTo`, `GetBoundingBox`, `GetExtentsSize`, `GetPrimaryPartCFrame`, `SetPrimaryPartCFrame`, `MoveTo`, `GetScale` and `ScaleTo`. Bounding box is computed by transforming all eight block corners of descendant BaseParts into the pivot frame. ScaleTo uses an absolute canonical scale around the model pivot and covers BasePart CFrame positions, Size, PivotOffset translations, Attachment local offsets and nested Model pivots/scale metadata. Other geometric descendant properties remain partial.
- Attachment supports local and world CFrame/position/orientation/axis aliases and nested Attachment transforms. Its world transform uses the parent BasePart.CFrame, independently of BasePart.PivotOffset.
- Constraint classes accept typed Attachment references and expose modeled properties. No constraint solver, collision system, force integration, mass calculation, contact generation, network ownership or rigid-body simulation is present.

### TweenService — método fechado no perfil offline

Os três métodos foram ampliados para um contrato testado, sem depender de renderer:

- `TweenService:Create(instance, tweenInfo, propertyTable)` retorna uma instância real `Tween`, na hierarquia `Tween -> TweenBase -> Instance`. A instância herda APIs de Instance, tem `Completed`, `PlaybackState` e `GetPropertyChangedSignal`, mantém `Instance`, `TweenInfo` e `PlaybackState` como propriedades somente leitura, e só é criada pelo TweenService (não por `Instance.new`). O método valida alvo, propriedades, tipos e valores de destino.
- Tipos de valor aceitos pelo interpolador de Create: `number`, `boolean`, `CFrame`, `Rect`, `Color3`, `EnumItem`, `UDim`, `UDim2`, `Vector2`, `Vector2int16` e `Vector3`. A matriz cobre interpolação real por propriedades para CFrame/Color3/EnumItem/boolean/number/UDim/UDim2/Vector2/Vector3; Rect e Vector2int16 são exercitados pelo mesmo interpolador interno, pois o perfil atual não declara propriedades Roblox dessas duas datatypes nos fixtures padrão.
- Easing de `Create` e `TweenService:GetValue(alpha, style, direction)`: Linear, Sine, Back, Quad, Quart, Quint, Bounce, Elastic, Exponential, Circular e Cubic; direções In, Out e InOut. GetValue aplica clamp a `[0,1]`, rejeita NaN e enums inválidos e gera erro para Bezier/Spring, conforme a API. Create mantém o overshoot de Back/Elastic para propriedades contínuas, não troca boolean/EnumItem antes do endpoint e limita valores numéricos/Size a seus limites válidos.
- `TweenInfo.new` aplica os defaults oficiais, valida os campos e expõe valores imutáveis. O ciclo do Tween cobre Begin, Delayed, Playing, Paused, Completed e Cancelled, Play/Pause/Cancel/replay, pausa e retomada durante DelayTime com o restante do atraso preservado, sinais PlaybackState/Completed, conflitos de propriedades, destruição do alvo, repetição finita/infinita e reversão.
- `TweenService:SmoothDamp(current, target, velocity, smoothTime, maxSpeed, dt)` suporta `number`, `Vector2`, `Vector3` e `CFrame`, retorna o valor e a velocidade atualizada, aceita maxSpeed opcional e usa o último delta de host quando dt é omitido. A variante CFrame suaviza translação e orientação e devolve velocidade em CFrame reutilizável. Tipos incompatíveis, NaN e parâmetros inválidos são rejeitados; dt=0 e smoothTime=0 têm testes específicos.
- `DARKZ_STEP(dt)` é o relógio determinístico headless que avança a interpolação e os eventos. Isso fecha os contratos de método e estado no perfil offline, mas não cria um render loop, compositor GUI, física ou heartbeat do Roblox Engine. A ausência de renderer/engine continua classificada separadamente, não como método incompleto do TweenService.

As quatro suítes, incluindo os testes de limites de TweenService, são executadas tanto no host nativo como no ELF ARM64 estático via QEMU e no bundle ArkOS empacotado.

### Input and platform boundaries

ContextActionService supports action binding metadata and a deterministic `DARKZ_FIRE_CONTEXT_ACTION` harness function for synthetic events. It does not receive physical keyboard, gamepad or touch input. Mass/assembly-root/contact/velocity/network-ownership APIs, DataStore/Marketplace/cloud services and player streaming persistence remain unsupported until their engine or cloud contracts can be modeled honestly.

### API status policy

The machine-readable `docs/roblox-api-manifest.json` now has a per-API status catalog:
- `tested` means the behavior listed for that API is directly asserted.
- `partial` means a bounded subset is implemented and tested, but documented types, engine context or edge cases remain missing.
- `unsupported` means the API is deliberately absent because it depends on an engine/cloud subsystem not implemented by this runtime.

Examples: `Model:GetScale`, `TweenInfo.new`, `TweenService:Create`, `TweenService:GetValue`, `TweenService:SmoothDamp` and Tween playback lifecycle are tested for the documented offline profile; `Model:ScaleTo` and BasePart joint queries remain partial; BasePart mass, contacts, assembly root and network ownership are unsupported.

### Verification evidence

- Run [#52137635206](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52137635206) passed the native and ARM64/QEMU jobs after `Create()` began returning a real Tween Instance and playback methods gained class guards.
- Run [#52137504290](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52137504290) passed both jobs with Tween Instance inheritance, read-only fields, `PlaybackState`/Completed signals, and Pause/Play during DelayTime preserving the remaining delay.
- Run [#52137838914](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52137838914) passed all compatibility suites, including the final Tween delay and class-guard capability assertions.
- Run [#52137875162](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52137875162) passed both jobs and validated the expanded manifest JSON before/after packaging it into the ArkOS bundle.
- Run [#52138056434](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52138056434), head `108e54e06f653a494e7af97aa1969e70b1fafd83`, passed the numeric reference-point tests for all remaining easing curves on both native and ARM64/QEMU, including the packaged ArkOS runtime.
- Run [#52138306410](https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52138306410) then revalidated the final per-API manifest and ArkOS package: native and ARM64/QEMU jobs both completed successfully; the JSON was validated before and after packaging.
- The runs also pass VM time/memory budget guards, static ARM64 ELF checks, bundle assembly and packaged execution of all four compatibility suites.
- No physical R36S test has been performed. QEMU is not hardware validation.

The three TweenService methods are classified `tested` for the documented supported types and playback states in this offline profile. This is not full Roblox Engine parity: `DARKZ_STEP(dt)` is the deterministic scheduler clock, not a live renderer/heartbeat; rendering, GUI composition, physics/constraint solving, audio, client execution, networking/replication, authentication and proprietary Engine integration remain outside this profile.

## Build 004 workstreams and release gates

| Workstream | Scope | Initial status | Completion gate |
|---|---|---|---|
| A. Instance/DataModel | Full inheritance metadata, constructors, properties, methods, events, attributes, tags, lifecycle, ancestry, cloning, archiving, serialization boundaries | Partial | API manifest and behavior tests for every supported class/member |
| B. Value types | Vector2/3, Vector2int16/Vector3int16, CFrame, Color3, BrickColor, UDim/UDim2, NumberRange, NumberSequence, ColorSequence, Rect, Region3, Ray, Faces, Axes, physical properties | Partial | Numerical parity tests, edge cases, immutable/value semantics |
| C. Enums | Full selected enum groups/items, stable numeric values, iteration, equality, tostring, validation | Partial | Generated manifest checked against public API metadata |
| D. Execution/task | Script contexts, require semantics, task scheduling, coroutine/yield behavior, error propagation, cleanup, Bindable APIs | Partial | Deterministic scheduler and script lifecycle regression suite |
| E. Services | Workspace, Players, RunService, CollectionService, TweenService, HttpService, Debris, Lighting, SoundService, UserInputService, ContextActionService, GuiService, TextService, Teams, MarketplaceService offline-safe subset | Minimal | Per-service contract tests; external actions explicitly disabled or simulated only where documented |
| F. Instances and gameplay | BasePart/Part/MeshPart, Model, Attachment, constraints, Humanoid, Animator/AnimationController, Tool, ProximityPrompt, ClickDetector, Terrain, camera | Partial | Class/property/event manifest and deterministic behavior tests |
| G. UI | LayerCollector, ScreenGui, GuiObject, Frame, TextLabel, TextButton, ImageLabel/Button, ScrollingFrame, UIListLayout, UIGridLayout, UIPadding, UIScale, UIStroke, UICorner, BillboardGui, SurfaceGui | Partial | Layout/property/event behavior tests and R36S renderer integration |
| H. Rendering | 3D scene submission, camera, materials, lighting subset, meshes/textures, GUI compositor, viewport 640x480 | Unsupported | Render tests on Mali-G31 and measurable frame/memory budgets |
| I. Physics | Broadphase, collision queries, raycasts, overlap queries, assemblies, constraints, humanoid movement | Unsupported | Deterministic physics tests and R36S performance profile |
| J. Audio/input | Sound lifecycle/mixing, gamepad/keyboard mapping, focus, input events and R36S controls | Unsupported | Hardware tests on R36S; no fake success without device evidence |
| K. Networking/replication | RemoteEvent/RemoteFunction semantics, serialization, client/server model, ownership and replication boundaries | Unsupported | Local contract tests first; network transport only after threat model and protocol design |
| L. Security/platform | Capability boundaries, sandboxing, asset/network permissions, unsupported privileged APIs | Partial/unsupported | Deny-by-default policy, resource limits and adversarial tests |

## Priority order

1. Complete the API inventory and formalize the Instance/DataModel contract.
2. Expand value types and enums with numerical and behavioral regression tests.
3. Complete script/task lifecycle and local service contracts.
4. Add gameplay classes and UI model.
5. Build the renderer, input, audio and physics backends as independent native subsystems.
6. Add networking/replication only after local semantics and security boundaries are stable.

## R36S constraints

Target: RK3326 / Cortex-A35 class, Mali-G31, 1 GiB shared RAM, 640x480, ArkOS/Linux ARM64. The runtime must keep bounded allocations, deterministic work budgets, low memory overhead and avoid unnecessary background threads. Rendering must target GLES-compatible hardware paths; do not assume desktop Vulkan support.

CI cross-compilation and QEMU execution are useful checks but do not replace a native R36S test. Release notes must distinguish host tests, QEMU tests and physical-device tests.

## Definition of done for Build 004

- The compatibility manifest is machine-readable and lists every class/member in the chosen profile.
- Every member has a support status and linked test coverage.
- No API is marked complete without behavioral tests.
- CI runs native host regression tests and static ARM64/QEMU smoke tests.
- The packaged ArkOS bundle includes the runtime, bootstrap, API metadata, tests/examples and accurate limitations.
- The original Build 003 executable/runtime remains buildable and its baseline tests continue to pass.
