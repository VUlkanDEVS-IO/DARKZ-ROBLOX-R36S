# DARKZ Game Runtime — authoritative server preview

This is a separate Cloudflare Worker from the DARK LOGIN API. It binds to the existing D1 database and owns one SQLite-backed Durable Object per `project_id:room_id`.

## Browser origins

The API CORS layer and WebSocket handshake accept these exact browser origins:

- `https://darkzblox-r36s.pages.dev` (production Pages site)
- `https://a4a5073d.darkzblox-r36s.pages.dev` (current deployment alias)
- `https://vulkandevs-io.github.io` (legacy site retained for compatibility)

For HTTP responses, the Worker echoes the requesting origin only when it is in this allowlist. WebSocket connections use the same exact-origin allowlist. Do not replace it with a wildcard.

## Authentication and connection flow

1. The client calls `POST /api/games/:slug/rooms/:roomId/ticket` with its DARK LOGIN bearer token.
2. The Worker validates the hashed DARK LOGIN session against `sessions` and rejects expired or banned accounts.
3. It verifies the experience is listed and playable, its project is listed, and its `package_key` points to a stored `.DZXP` package. Publication is represented by `listed` and `is_playable`; the `status` columns retain only the values allowed by the existing D1 CHECK constraints.
4. It stores only a SHA-256 hash of a random, single-use, 60-second ticket in D1.
5. The browser opens the returned WebSocket URL. The Worker atomically consumes the ticket and forwards the verified user identity to the room Durable Object.
6. Each room is a separate Durable Object with hibernatable WebSockets, a maximum of eight connected players and persisted world state.

## Server authority

Clients may send only `ping`, `ready`, bounded movement input, chat, and named script messages. They cannot submit positions or replace authoritative room state. The server computes movement, clamps input and broadcasts snapshots. Messages are size-limited and rate-limited per socket.

## Server-side Luau

The Worker bundles `luau-web@1.5.1`; it is not loaded from the browser or a CDN at runtime. Its upstream Emscripten glue embeds WASM bytes and normally compiles them on first use, which Cloudflare Workers disallows. This repository therefore includes the exact upstream JSPI and Asyncify WASM binaries as statically imported `WebAssembly.Module` assets. `luau-engine-worker.mjs` chooses the same variant as `luau-web` based on runtime JSPI support and injects a precompiled module instance through the package's `instantiateWasm` hook. Node tests use the normal upstream loader; Cloudflare never invokes dynamic WASM compilation. The upstream package is MIT-licensed; see `THIRD_PARTY_NOTICES.md`.

When a room starts, the Durable Object loads the project's `manifest.scripts`, filters only `kind: "server"` (or `ServerScriptService/`) scripts, and executes them inside a room-local Luau VM. The exposed `DARKZ` API is intentionally narrow:

- `DARKZ.OnClientMessage(callback)`
- `DARKZ.OnPlayerJoin(callback)` and `DARKZ.OnPlayerLeave(callback)`
- `DARKZ.SendToClient(playerId, channel, payload)`
- `DARKZ.Broadcast(channel, payload)`
- `DARKZ.GetPlayers()`
- `DARKZ.GetWorldState(key)` and `DARKZ.SetWorldState(key, value)`
- `DARKZ.GetServerTime()`

No D1, R2, network fetch, filesystem, or environment bindings are exposed to Luau scripts. The Luau VM is re-created after Durable Object hibernation and server scripts are re-run; persistent game values must use `SetWorldState`.

## Important runtime limits

This is an early server runtime, not full Roblox compatibility. It provides room lifecycle, player events, custom messages, chat, ready state and basic authoritative movement. It does not yet provide general 3D physics replication, a full character controller, matchmaking, inventory persistence, anti-cheat analytics, or the native R36S client runtime.

Luau's language sandbox removes unsafe standard-library capabilities, but Luau Web does not expose the native Luau interrupt/memory-budget API. This Cloudflare account is currently on the Workers Free plan, which allows 10 ms CPU per invocation; that platform limit is the final guard against runaway scripts, but complex scripts may exceed it and fail. The Worker cannot request the 30-second CPU override on this plan. Keep server scripts small and test them before publishing. A dedicated isolated script-execution service with explicit CPU/memory quotas is still required before opening arbitrary community scripts to public traffic.

## Wire protocol

- Ticket: `POST /api/games/:slug/rooms/:roomId/ticket` with `Authorization: Bearer <DARK LOGIN token>`.
- Upgrade: `GET /api/games/:slug/rooms/:roomId/connect?ticket=<one-time-ticket>` with the `Upgrade: websocket` header. The ticket expires in 60 seconds and is consumed atomically on use.
- Client frames: `{\"type\":\"ping\"}`, `{\"type\":\"ready\"}`, `{\"type\":\"input\",\"axisX\":-1..1,\"axisZ\":-1..1,\"jump\":true|false}`, `{\"type\":\"chat\",\"body\":\"...\"}`, and `{\"type\":\"script\",\"channel\":\"inventory.use\",\"payload\":{...}}`.
- Server frames: `welcome`, `pong`, `player_joined`, `player_left`, `player_ready`, `state`, `chat`, `server_event`, and `error`.
- Native clients may omit the browser `Origin` header; if they send one, only the DARKZ Pages origin is accepted. Native clients still require a one-time ticket obtained with a valid DARK LOGIN session.

## Local checks

```sh
npm install
npm test
npm run build
```

## Deployment

The Worker is intentionally a separate service so the existing DARK LOGIN/auth API is not replaced. Deploy with `wrangler deploy` after the build and tests pass. The first deployment applies Durable Object migration `v1`. D1 creates `game_session_tickets` lazily on first ticket request; the SQL migration is also included under `migrations/`.

The Worker is deployed and its health endpoint responds at `https://darkz-game-runtime.enzolas140.workers.dev/health`. `workers.dev` is enabled, the D1 binding is connected, and the SQLite Durable Object namespace `DarkzGameRoom` has been created. The frontend branch now includes `GAME_API_BASE_URL` and a ticket-based WebSocket client SDK.

**Live integration test (2026-12-28):** passed with two temporary DARK LOGIN accounts and an isolated `DARKZBLOX QA 2P` project. The real production flow created the project, normalized its manifest ID, uploaded a valid compressed `.DZXP` ZIP to private Workers KV, published it, downloaded it byte-for-byte, issued two tickets, and connected both WebSocket clients to the same Durable Object room. The test verified both `welcome` messages, `player_joined`, Luau `OnPlayerJoin` → `qa_joined`, ready-state replication, chat replication, Luau `OnClientMessage` → `qa_echo` to both peers, ping/pong and authoritative movement state. The project/package and both temporary accounts were deleted afterward; a final D1 query returned zero test users, projects or experiences.

**Storage:** Workers Free KV namespace `DARKZBLOX_GAMES_PACKAGES` is bound to the existing auth Worker as `GAMES_KV`. Packages are private and capped at 25 MiB each. R2 was not activated and no R2 subscription was created.

**Verified build:** seven runtime tests pass, including real Luau execution and a dedicated precompiled-WASM test. Package validation tests pass separately in the auth backend. The runtime is still an early authoritative multiplayer preview, not full Roblox compatibility or a native R36S client. The Workers Free 10 ms CPU limit remains a strict bound for server script invocations; arbitrary community scripts need further resource isolation and quotas before broad public access.
