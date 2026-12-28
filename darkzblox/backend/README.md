# DARKZBLOX backend

Production API: `https://darkz-hrz-store-auth.enzolas140.workers.dev`

The existing DARK LOGIN Worker was extended in place; it continues to use the existing D1 database binding `DB`. The deployed source is `worker.js`.

## Services

- **Cloudflare Worker:** `darkz-hrz-store-auth` — account registration, login, bearer sessions, profile, catalog, favorites and creator projects.
- **Cloudflare D1:** `darkz-hrz-store-auth` — users/sessions plus experiences, favorites and creator projects.
- **Cloudflare Pages:** static frontend at `https://darkzblox-r36s.pages.dev` (project `darkzblox-r36s`), published from `darkzblox/` in `DARKZ-ROBLOX-R36S`. This is currently a Direct Upload project, so deployments are manual until the Cloudflare GitHub integration is repaired.
- **Legacy GitHub Pages:** the previous `https://vulkandevs-io.github.io` origin remains allowed by the auth Worker for backward compatibility.
- **Cloudflare Worker:** `darkz-game-runtime` provides game tickets and WebSocket rooms. Its CORS and WebSocket origin allowlists now accept `https://darkzblox-r36s.pages.dev` and retain the legacy GitHub Pages origin.
- **R2:** not enabled for this Cloudflare account yet. Binary game-package upload is not active; the package endpoint returns HTTP 503 until R2 is enabled and a bucket is bound.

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
| POST | `/api/studio/projects/:id/package` | Bearer | Reserved for R2 package upload; currently returns 503 |

## Data and status policy

- Catalog concepts are original DARKZ identities. Their inspiration note describes genre-level inspiration, not copied game assets.
- The six seeded concepts are not playable. `is_playable=0`; no players, likes, ratings or approval percentages are stored or displayed.
- New creator projects are saved with status `Em desenvolvimento`. If listed, the Worker creates/updates a public catalog record.
- The current `.dzxp` browser export is a JSON project-specification manifest, not a compiled or launchable R36S game. Compilation/runtime integration and AI code generation remain separate engineering steps.
- No secrets or Cloudflare API tokens are stored in this repository or the public frontend config.

## Database migration

`migrations/0001_catalog_projects.sql` records the D1 changes and initial catalog seed. It was applied to the production D1 database on 2026-12-27. The `ALTER TABLE users ADD COLUMN avatar_preset` statement is a one-time migration; do not re-run the file against a database where that column already exists.
