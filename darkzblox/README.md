# DARKZBLOX Web + DARK LOGIN API

Frontend estático no GitHub Pages, com backend próprio em Cloudflare Workers e dados persistentes no D1.

## Endpoints de produção

- Frontend: https://vulkandevs-io.github.io/DARKZ-HRZ-STORE/darkzblox/
- API: https://darkz-hrz-store-auth.enzolas140.workers.dev
- Health check: https://darkz-hrz-store-auth.enzolas140.workers.dev/api/health

## O que já funciona no servidor

- DARK LOGIN: cadastro/login por usuário e senha, sessões Bearer revogáveis e consulta da sessão atual.
- Perfil persistente: nome de exibição, nome de usuário, bio e avatar.
- Catálogo D1: seis conceitos iniciais, detalhe por slug, filtros/pesquisa pública e status de desenvolvimento.
- Favoritos: persistência por conta.
- Creator Studio: criação/listagem/edição/exclusão de projetos e publicação dos metadados no catálogo.
- Frontend: carrega catálogo, favoritos e projetos da API; login local fica como fallback quando API_BASE_URL estiver vazio.

## Rotas principais

| Método | Endpoint | Acesso |
|---|---|---|
| POST | /api/auth/register | Público |
| POST | /api/auth/login | Público |
| GET | /api/auth/me | Bearer |
| POST | /api/auth/logout | Bearer |
| POST | /api/profile/update | Bearer |
| POST | /api/profile/avatar | Bearer |
| GET | /api/catalog | Público |
| GET | /api/catalog/:slug | Público |
| POST/DELETE | /api/catalog/:slug/favorite | Bearer |
| GET | /api/profile/favorites | Bearer |
| GET/POST | /api/studio/projects | Bearer |
| GET/PATCH/DELETE | /api/studio/projects/:id | Bearer |
| POST | /api/studio/projects/:id/publish | Bearer |
| POST | /api/studio/projects/:id/package | Reservado para R2; retorna 503 enquanto R2 não estiver ativado |

## Dados do catálogo

Todos os seis conceitos iniciais estão marcados como não jogáveis no banco. O catálogo apresenta somente título, criador, categoria, descrição, tags e estado (Em desenvolvimento, Em breve ou Futuro lançamento). Não há contadores simulados de jogadores, likes, estrelas ou aprovação.

Conceitos iniciais: DARKDOORS, ZSAKEN, DARKBLOX FRUITS, DARKBROOKHAVEN, SHADOW MURDER e DARK TOWER.

## Studio R36S e formato .dzxp

O Studio guarda projetos no D1 e exporta um arquivo `.dzxp` em formato de manifesto JSON, com metadados, prompt e alvo R36S (640×480, ARM64/RK3326, Cortex-A35, 1 GB, Mali-G31, B para confirmar e A para voltar). **Esse arquivo ainda não é um jogo compilado ou instalável.** A geração de código por IA e a integração com o compilador/runtime DARKZ ainda não estão conectadas.

O endpoint de package está criado no Worker, mas devolve HTTP 503 porque R2 ainda não está ativado na conta Cloudflare. O site não declara uploads binários ativos enquanto o armazenamento não existir.

## Estrutura backend no GitHub

- `backend/worker.js`: fonte da versão publicada do Worker.
- `backend/README.md`: rotas, recursos e limitações.
- `backend/migrations/0001_catalog_projects.sql`: migração D1 e catálogo inicial. Já aplicada em produção em 27/12/2026; o `ALTER TABLE` é uma instrução de execução única.

## Segurança e configuração

- O frontend contém somente o endereço público da API em `config.js`; nenhum token Cloudflare é enviado ao navegador.
- Senhas são verificadas no Worker usando PBKDF2 e salt aleatório.
- A sessão usa token aleatório; o banco armazena hash do token.
- CORS do Worker está limitado ao host GitHub Pages da DARKZBLOX.
- Avatares enviados pela API são convertidos no navegador para WebP e validados no Worker; o limite atual é 64 KB.


## DARKZ Studio 3D (MVP)

The creator workspace is available at `/darkzblox/studio.html`. Engine preview 0.2.2 uses Three.js r170 for the viewport, Cannon-es for local rigid-body simulation, CodeMirror 6 with Lua tokenization/autocomplete, and `luau-web` for local Luau execution.

### Isolated Luau preview runtime

- Play and **Executar Luau** create two distinct Luau VM states: one for `ServerScriptService` and one for `StarterPlayerScripts`.
- Server scripts start before client scripts. Each side receives its own `DARKZ` API and separate VM globals.
- Server API: `DARKZ.OnClientMessage(callback)`, `DARKZ.SendToClient(playerId, channel, payload)`, and `DARKZ.Broadcast(channel, payload)`.
- Client API: `DARKZ.OnServerMessage(callback)`, `DARKZ.SendToServer(channel, payload)`, and `DARKZ.GetPlayerId()`.
- The default server/client scripts demonstrate a ping/pong message round trip. Payloads are strings and the preview player id is `local-player`.
- `node --test tests/studio-runtime.test.mjs` covers VM separation, server-before-client ordering, and bidirectional message delivery.

**Boundary:** this bridge runs locally inside the browser preview. It is not yet a network server, multiplayer session, authoritative replication, or protection against hostile scripts running forever. Online communication requires a separately deployed Cloudflare Durable Object endpoint with authenticated WebSocket sessions; that is the next server-side milestone.

### Existing engine capabilities and remaining limits

- Scene rendering uses Three.js r170. Play mode uses Cannon-es with gravity, static colliders, optional dynamic bodies (`Anchored`) and collision toggles (`CanCollide`). Collider generation currently uses box bounds; it is not production-grade mesh collision or a full character controller.
- The editor uses CodeMirror 6, Lua syntax highlighting and basic completion. It is not a full Luau language server, debugger, diagnostics engine or Roblox API implementation.
- Imported source files can be included in local `.DZXP` exports. D1 currently stores scene metadata and scripts; binary asset persistence and downloads still require the R2 bucket.
- Scene objects are saved in `Workspace` with transforms and materials. Server scripts are stored under `ServerScriptService`; client scripts under `StarterPlayerScripts`.
- The `.dzxp` export is a ZIP project package containing `project.json`, scene data, Luau files and imported source assets. It is not a standalone runnable game binary.
- There is no standalone R36S runtime binary yet. The R36S target remains a planned native ARM64 runtime using SDL2/OpenGL ES and a Luau VM.

### Game package storage

The Worker package endpoints accept ZIP uploads at `POST /api/studio/projects/:id/package`, retrieve owner packages at `GET /api/studio/projects/:id/package`, and serve published packages at `GET /api/catalog/:slug/package`.

For binary storage, activate Cloudflare R2 in the account dashboard, create a bucket named `darkzblox-games`, and bind it to the Worker as `GAMES_BUCKET` (R2 bucket binding). The existing D1 binding remains `DB`. Until R2 is activated and the binding is attached, package uploads return HTTP 503 and publication remains blocked.


## Authoritative multiplayer server preview 0.2.3

The separate game server is deployed at [DARKZ Game Runtime](https://darkz-game-runtime.enzolas140.workers.dev/health). It uses Cloudflare Durable Objects, hibernatable WebSockets, the existing DARK LOGIN session database, single-use connection tickets and server-side Luau (\`luau-web@1.5.1\`). The Studio page loads \`game-client.js\`, which exposes \`DARKZ_GAME.connect({ slug, roomId })\` and uses the current DARK LOGIN token from the configured session storage key.

The server is authoritative for room membership, readiness, chat, movement inputs and state snapshots. It loads only server scripts from a published project's \`manifest.scripts\` and executes them in a room-local Luau VM, outside the browser. See [backend/game-runtime/README.md](../backend/game-runtime/README.md) for the protocol, API and limitations.

**Deployment boundary:** the Worker and Durable Object namespace are deployed and the health check succeeds. Actual game joins are blocked until Cloudflare R2 is enabled and the \`darkzblox-games\` bucket is bound to the existing auth Worker; no published game package is available yet. The account is on Workers Free (10 ms CPU per invocation), so this is a private preview and not a public arbitrary-script hosting service.
