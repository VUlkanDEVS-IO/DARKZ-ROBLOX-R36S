# DARKZBLOX backend

Production API: `https://darkz-hrz-store-auth.enzolas140.workers.dev`

The existing DARK LOGIN Worker was extended in place; it continues to use the existing D1 database binding `DB`. The deployed source is `worker.js`.

## Services

- **Cloudflare Worker:** `darkz-hrz-store-auth` — account registration, login, bearer sessions, profile, catalog, favorites and creator projects.
- **Cloudflare D1:** `darkz-hrz-store-auth` — users/sessions plus experiences, favorites and creator projects.
- **Cloudflare Pages:** static frontend at `https://darkzblox-r36s.pages.dev` (project `darkzblox-r36s`), published from `darkzblox/` in `DARKZ-ROBLOX-R36S`. This is currently a Direct Upload project, so deployments are manual until the Cloudflare GitHub integration is repaired.
- **Legacy GitHub Pages:** the previous `https://vulkandevs-io.github.io` origin remains allowed by the auth Worker for backward compatibility.
- **Cloudflare Worker:** `darkz-game-runtime` provides game tickets and WebSocket rooms. Its CORS and WebSocket origin allowlists now accept `https://darkzblox-r36s.pages.dev` and retain the legacy GitHub Pages origin.
- **Workers KV:** namespace `DARKZBLOX_GAMES_PACKAGES`, bound to `darkz-hrz-store-auth` as `GAMES_KV`. It stores private `.DZXP` ZIPs under owner/project keys; uploads are limited to 25 MiB per package and validated before the D1 pointer is updated. This uses the Workers Free allowance; no R2 subscription or billing activation is required.

## Routes

| Method | Route | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | No | Create username/password account |
| POST | `/api/auth/login` | No | Create a server session |
| GET | `/api/auth/me` | Bearer | Restore current session |
| POST | `/api/auth/logout` | Bearer | Revoke current session |
| POST | `/api/profile/update` | Bearer | Display name, username, bio and preset avatar |
| POST | `/api/profile/avatar` | Bearer | Save/clear compact WebP avatar |
| GET | `/api/catalog` | No | List published experiences; optional `q` and `category` filters |
| GET | `/api/catalog/:slug` | No | Read one experience |
| POST/DELETE | `/api/catalog/:slug/favorite` | Bearer | Add/remove favorite |
| GET | `/api/profile/favorites` | Bearer | List saved favorites |
| GET/POST | `/api/studio/projects` | Bearer | List/create own projects |
| GET/PATCH/DELETE | `/api/studio/projects/:id` | Bearer | Read/update/delete own project |
| POST | `/api/studio/projects/:id/publish` | Bearer | Publish project metadata into catalog |
| POST/GET | `/api/studio/projects/:id/package` | Bearer | Validate, store or download an owner `.DZXP` package through Workers KV |

## Data and status policy

- Catalog concepts are original DARKZ identities. Their inspiration note describes genre-level inspiration, not copied game assets.
- The six seeded concepts are not playable. `is_playable=0`; no players, likes, ratings or approval percentages are stored or displayed.
- New creator projects are saved with status `Em desenvolvimento`. If listed, the Worker creates/updates a public catalog record.
- `.DZXP` is a ZIP containing `project.json`, scene data and Luau source files. The Worker validates the archive structure, root manifest, project ID, traversal paths, size and server-script limits before storing it. The separate server runtime executes the server scripts from the D1 manifest; this is still an early authoritative multiplayer preview, not full Roblox compatibility or a native R36S game binary.
- No secrets or Cloudflare API tokens are stored in this repository or the public frontend config.

## Database migration

`migrations/0001_catalog_projects.sql` records the D1 changes and initial catalog seed. It was applied to the production D1 database on 2026-12-27. The `ALTER TABLE users ADD COLUMN avatar_preset` statement is a one-time migration; do not re-run the file against a database where that column already exists.
