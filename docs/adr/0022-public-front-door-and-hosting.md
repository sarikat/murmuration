# ADR 0022: Public front door and hosting

- **Status:** Accepted
- **Date:** 2026-11-16

## Context

Murmuration is going public at **murmuration.sarikatt.com** — the subdomain
the sarikatt.com orrery already links to (`src/planets.ts` in
`sarikat/sarikatt`). Until now the first thing anyone saw was the dev cockpit:
sliders, metrics and a wall of key bindings. Flying needs a mouse and keyboard
(pointer lock), and clicking the canvas grabbed the pointer even in God mode.

## Decision

- **Front door:** the live God-mode view with a title card (Instrument Serif /
  Geist Mono, sarikatt.com's palette), a **Fly** button that enters fly mode
  and takes pointer lock in the same user gesture, compact controls, and a
  link home. After the first flight the card stays away; a one-line hint
  shows in God mode instead. DOM only (`src/ui/intro.ts`) — never reads the sim.
- **Dev cockpit hidden by default**; `` ` `` toggles it, `?hud=1` shows it on
  load. Capture param `?intro=0` hides the title card.
- **Touch-only devices** (`(any-pointer: fine)` false) get "you can watch"
  instead of a Fly button; OrbitControls already handles touch.
- **Pointer lock only in fly mode** (`FlightController` `canLock`), so a
  visitor's click-to-orbit never captures their mouse.
- **Share metadata** in sarikatt.com's format (canonical, Open Graph, JSON-LD
  `VideoGame` linked to the site's `#person`), with `public/og.png` rendered
  from the game itself (`?fly=1&chase=16&mood=2&intro=0&solidity=0.15&flywarm=90`
  at 1200×630).
- **Hosting: Cloudflare Pages**, connected to the GitHub repo (the domain is
  registered with Cloudflare, so DNS is automatic). Build `npm run build`,
  output `dist`, `NODE_VERSION=22`. Pushes to `main` deploy production;
  other branches get preview URLs. Chosen over GitHub Pages because the repo
  is private and Pages can set response headers (COOP/COEP — ADR 0020).

## Consequences

- Copy must not promise unbuilt mechanics ("lead them home" was cut: there is
  no roost yet).
- `main` is now production: CI (typecheck/test/build) gates it; feature work
  keeps going on branches, reviewed on their preview URLs.
