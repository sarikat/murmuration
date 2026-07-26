# ADR 0002: TypeScript + Three.js + Vite + Vitest stack

- **Status:** Accepted
- **Date:** 2026-07-26

## Context

We evaluated building on a full game engine (e.g. Unity) versus building from
scratch on the web. Our priorities are: fast iteration / constant playtesting, a
robust headless testing environment, and heavy AI-orchestration of the codebase.

## Decision

Build from scratch in the browser: **TypeScript** for the sim and app,
**Three.js** for the render layer, **Vite** for dev/build, **Vitest** for the
headless test suite.

## Consequences

- Headless sim tests via Vitest; visual/playtest via the browser (and headless
  Chrome for screenshot capture in CI).
- AI agents work fluidly on a normal TS source tree (vs. an editor-centric
  engine project).
- Instant hot-reload playtesting.
- Cost: the performance ceiling is lower than native/DOTS. Mitigated by
  [ADR 0001](0001-pure-deterministic-sim-core.md) keeping the core portable, so
  the hot loop can move to WebGPU/native later if we hit the wall.
- Node version is pinned in `.nvmrc`; `package-lock.json` is committed so a fresh
  machine reproduces the exact dependency tree.
