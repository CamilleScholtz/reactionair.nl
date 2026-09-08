# AGENTS.md

Hugo site (Dutch, `hugo v0.165 extended`) for reactionair.nl. Package manager is **bun**, not npm/yarn.

## Commands

- Dev server: `hugo server` (or `hugo server -D` to include drafts)
- Production build: `bun run build` — runs `hugo --cleanDestinationDir && bunx pagefind --site public`. Never run it unless the user explicitly asks.
- Install: `bun install`
- Deploy on server: `./deploy.sh [-p|--pull] [-n|--no-indexnow] [-s|--serve]` (`--serve` runs `hugo server` for dev work instead of deploying)
- Search index only: `bunx pagefind --site public`

No tests or linter configured.

## Layout

- `hugo.toml` — all site config (permalinks, taxonomies `authors`/`theme`/`column`, menus via params). Edit here, not in code.
- `content/` — Markdown pages with YAML front matter (`title`, `description`, plus `layout`/`url` overrides for shop/checkout pages). Articles live under `content/articles/`.
- `layouts/` — templates by section (`articles/`, `shop/`, `authors/`, …) plus shared `partials/` and `shortcodes/` (`image`, `quote`, `youtube`, `slider`, `button`, …). Base shell is `layouts/_default/baseof.html`.
- `assets/css/main.css` — Tailwind v4 (`@import "tailwindcss/…"`), theme tokens in `@theme`, custom styles in `@layer base`. Sources tracked via `@source "../../hugo_stats.json"`.
- `assets/js/main.js` — Alpine.js (+ persist/mask/collapse/anchor/focus plugins), wavesurfer.js, currency.js. Cart state lives in an `Alpine.store('cart')` with localStorage persist.
- `static/` — favicons, fonts, images served verbatim.
- `data/months.toml` — Dutch month names.
- Generated, never edit by hand: `public/`, `resources/`, `hugo_stats.json`, `.hugo_build.lock`.

## Conventions

- Language is Dutch; keep UI copy, slugs (`/artikelen/`, `/themas/`, `/auteurs/`, `/winkel/`), and comments in Dutch where surrounding text is Dutch.
- Templates use tabs and Hugo comment style (`{{/* … */ }}`) for non-obvious layout notes.
- Styling is Tailwind utilities inline in templates; add custom CSS to `main.css` only when utilities can't express it. Breakpoint `md` means ≥1025px (`--breakpoint-md`).
- Front matter uses `title` + `description`; explicit `url`/`layout` only for special pages (see `content/shop/*/`).
- `hugo_stats.json` drives Tailwind's class detection — it regenerates on build; don't hand-edit it.
- `security.exec.allow` in `hugo.toml` whitelists build tools; extend it if adding a new asset pipeline binary.
- External API base is `params.api` (`https://admin.reactionair.nl`, cached via `[httpcache]`); shop checkout talks to it — don't hardcode the URL in templates/JS.
