# Murmuration — project guide for Claude

A 3D bird-murmuration simulation/game (hawk predator + god-view), built to grow
over many sessions. Read this first, every session.

## Read these at the start of every session

1. `docs/ARCHITECTURE.md` — the living architecture (module map, data flow).
2. `docs/HANDOFF.md` — current state, next steps, gotchas.
3. `docs/adr/` — the numbered decision records (the *why*). Skim the index; read
   any ADR relevant to what you're about to change.

That is enough to understand the system fully before touching code.

## The one rule that must not be broken

The simulation (`src/sim/`) is **pure, deterministic, and headless** — no
Three.js, no DOM. Seed + config + input fully describe a run. Rendering, input,
and UI only ever *read* sim state. See `docs/adr/0001-pure-deterministic-sim-core.md`.

## Keeping docs correct (do this without being asked)

When you make or change an **architectural decision**:

- Add a new ADR in `docs/adr/` (`NNNN-kebab-title.md`, Nygard format: Status /
  Context / Decision / Consequences, dated). **Never rewrite an old ADR** — if a
  decision changes, write a new ADR that supersedes it and update the old one's
  Status to "Superseded by ADR NNNN".
- Update `docs/ARCHITECTURE.md` to match the new reality.
- Update `docs/HANDOFF.md` (state, next steps, and the append-only log).

Keep `docs/ARCHITECTURE.md` and `docs/HANDOFF.md` accurate to the code at all
times. If code and docs disagree, the docs are a bug — fix them.

## Commands

- `npm run dev` — dev server at http://localhost:5173 (`?warmup=N` pre-steps the
  sim for a screenshot-ready organized flock).
- `npm test` — headless Vitest suite. `npm run typecheck` — tsc.

## Environment notes

- Node version pinned in `.nvmrc`; `package-lock.json` is committed — a fresh
  machine needs only `git clone` + `npm install`.
- Repo is private under GitHub account **`sarikat`** (not `sarika4d`). Run
  `gh auth switch --user sarikat` before pushing.
