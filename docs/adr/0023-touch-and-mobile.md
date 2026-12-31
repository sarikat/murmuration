# ADR 0023: Touch controls and phones

- **Status:** Accepted; horizontal drag direction amended by ADR 0024
- **Date:** 2026-12-31
- **Supersedes:** the "touch-only devices watch" clause of ADR 0022

## Context

Murmuration went live at murmuration.sarikatt.com (ADR 0022), and many of the
people following a link from sarikatt.com will be on a phone. Until now a
phone could only watch: flying needed pointer lock and a keyboard, and the
mood could only be changed with M. Phones also have 3× screens and a fraction
of a desktop GPU, and an upright phone at the 60° vertical FOV sees only ~30°
side to side.

## Decision

- **Who gets touch controls:** devices with no fine pointer at all
  (`(any-pointer: fine)` false; `isTouchOnly()` in `ui/intro.ts`). A laptop
  with a touchscreen, or an iPad with a trackpad, stays on mouse + keys.
- **Steering — a floating thumbstick** (`input/touchStick.ts`, pure +
  tested). Touch down anywhere that isn't a button and drag: a faint ring
  appears where the thumb landed, and the offset is a *held* steering rate
  (deadzone 6 px, full at 60 px, response curve 1.5, pitch gain 0.7 because
  pitch never self-levels). Drag up = nose up, matching the uninverted
  mouse. A quick tap (≤220 ms, ≤10 px) flaps. One steering thumb at a time;
  other fingers go to buttons (multi-touch via pointer IDs).
- **Buttons** (`ui/touchControls.ts` + `touch.css`, DOM only): see-through
  round **flap** and hold-to-go **faster** under the right thumb; chips along
  the top for **the light** (cycles mood, shows its name), **hunting/leading**,
  **sound**, and **land** (back to watching). In watch mode the chips are the
  light, sound, and Fly (after the title card is gone). They feed
  `FlightController` through `setStick / setBoost / queueFlap / toggleRole`,
  so the sim sees exactly the same `ControlInput` as on desktop — the sim and
  golden fingerprints are untouched.
- **No pointer lock on touch.** Fly from a phone requests fullscreen where the
  browser allows it (Android; iPhone Safari has no element fullscreen).
- **Wider view when upright** (`render/viewFov.ts`): tall viewports widen the
  vertical FOV to keep ≥45° horizontally, capped at 80°; landscape and square
  stay at 60°.
- **Adaptive resolution** (`render/adaptiveResolution.ts`): touch devices
  start at pixel ratio ≤1.5 (desktops ≤2). Sustained fps under 45 for 2.5 s
  steps the ratio down by 0.25, floor 0.75; it never steps back up (that
  oscillates). The first 4 s (shader compiles) and spans when the tab was
  hidden are ignored. This applies on desktop too — a weak laptop GPU gets
  the same help.
- Page: `viewport-fit=cover` + safe-area insets for the notch and home
  indicator; `100dvh`; `touch-action: none` on the canvas and steering
  surface; long-press menus suppressed on the controls.

## Consequences

- Phones can fly. Desktop is unchanged apart from adaptive resolution.
- Bird counts are not reduced on phones (flock layout is seeded per world,
  ADR 0012). If a real phone still struggles at the resolution floor, the next
  lever is fewer birds per flock on touch devices — a config change, not a
  sim change.
- Verified in headless Chrome with phone emulation and real CDP touch events
  (landscape 844×390, portrait 390×844): Fly, steering, the light chip.
  **Not yet verified on a real phone:** feel of the stick gains, iOS audio
  unlock, Android fullscreen, real-GPU frame rate.
