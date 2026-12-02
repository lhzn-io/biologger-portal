# biologger-portal: agent context

Repository context and rules for AI developer agents. Where the portal is deployed, where its data lives and how
to use the shared services it depends on are kept out of this public repository, in the project's agent lab
(`whoi-mpg-uplift-agent-lab`, `docs/operations/biologger-portal.md`), along with the design and phase plan.

## Execution rules

- **Commits:** present the full diff and the exact commit message to the user before every `git commit`. Never
  `git push` (including tags) without the user's explicit go-ahead.
- **Attribution:** commits are authored as the human contributor (`git var GIT_AUTHOR_IDENT`). No
  `Co-Authored-By` trailers; record the agent in the body as plain text (for example, "Collaborated with Claude
  Code (Opus 5.5).").
- **One working copy:** work in the canonical checkout named in the agent lab; do not create other checkouts.
- **Configuration over constants:** use the `PORTAL_*` settings and placeholders such as `hub.example:8797` in
  code, docs and examples.

## Style

1. No emojis in code, comments, commits, docs or UI text.
2. No em dashes; use parentheses, colons, semicolons, or separate sentences.
3. Grounded language: quantities over adjectives; no sales or urgency vocabulary.
4. The organization is "Long Horizon Observatory".

## Architecture

- `web/`: React 19, Vite, strict TypeScript, Tailwind 4, React Router, TanStack Query, Vitest. Commands:
  `npm run dev | build | typecheck | lint | test`.
- `server/`: FastAPI under uv, package `biologger_portal` in `server/src/`. Commands:
  `uv run biologger-portal serve [--reload]`, `uv run pytest`, `uv run ruff check`, `uv run mypy`.
- Settings are `PORTAL_*` environment variables (`server/src/biologger_portal/settings.py`):
  `PORTAL_DATASETS_ROOT`, `PORTAL_WEB_DIST`, `PORTAL_TOPOBATHYKIT_URL`, `PORTAL_ACCESS_TEAM_DOMAIN`,
  `PORTAL_ACCESS_AUD`, `PORTAL_EDITORS`.
- The dev server binds `127.0.0.1:8797`. Two deployments: the hub (the full application in a container) and the
  published viewer (a static snapshot on a Cloudflare Worker behind Cloudflare Access, `deploy/cloudflare/`).
  Editors are recognized only from the `Cf-Access-Jwt-Assertion` header. See `docs/src/deploy.rst`.
- Proxy targets and server URLs use `127.0.0.1`, never `localhost` (Node 17+ resolves localhost to `::1`).

## Data

- The portal reads one datasets folder (`PORTAL_DATASETS_ROOT`) and keeps its own state in `datasets/.portal/`:
  a SQLite catalog in `journal_mode=DELETE`, because WAL fails on macOS host-shared mounts.
- Layout: `<deployment_id>/{standard,derived,raw,media,tracks}/`, sheets in `_metadata/`, the prototype's
  registries in `_metadata/prototype/`. Move files only with `biologger-portal layout plan`, review
  `.portal/layout-plan.json`, then `layout apply` (renames in place, recorded in `.portal/moves-*.json`, undone by
  `layout revert <record>`).
- Never commit telemetry, CSV or Feather files.
- Validation results come only from reading the files. Never synthesize a result when a file is missing or
  unreadable; fail the run with the reason.

## AI

- No embedded chatbot and no model or gateway dependency. "Ask your AI" builds a prompt and an image from what the
  user collected; the prompt is built from the same values the page renders, and the image is never the source of
  a number.
- Prompt templates are files in `configs/prompts/`, imported with Vite's `?raw`.

## Topobathymetry

- The browser never calls topobathykit (`PORTAL_TOPOBATHYKIT_URL`) directly: it has no CORS. The server's
  `/topobathy/*` proxy caches DEM crops (`meta` and `elevation.bin` with `bbox`) on disk and sends one request at a
  time, with timeouts. The viewer requests no map tiles. Limits on using the shared topobathykit service are in the
  agent lab.
