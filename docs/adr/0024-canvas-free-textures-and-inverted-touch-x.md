# ADR 0024: Canvas-free procedural textures; inverted horizontal touch drag

- **Status:** Accepted
- **Date:** 2026-12-31
- **Amends:** ADR 0023 (horizontal drag direction)

## Context

On Sarika's phone the cloud deck rendered as coloured confetti blocks across
the sky and hills. The cloud puff — like the moon, its halo, and the Shroud's
soul-flame glow — was drawn with a 2D `<canvas>` and uploaded as a
`CanvasTexture`. Safari's fingerprinting protection adds random per-pixel
noise to canvas data read back by a page, WebGL uploads included. In a soft,
mostly transparent 128-px texture magnified to hundreds of world units, that
noise becomes visible blocks of colour. Headless Chrome never showed it.

Separately, after trying the touch controls Sarika asked for the horizontal
drag to be inverted.

## Decision

- **No canvas-drawn textures.** `render/proceduralTexture.ts` computes the
  pixels directly (`cloudPuff`, `radialGlow`, `crescentMoon` — pure and
  tested) and `toTexture` uploads them as a `DataTexture` with linear,
  mipmapped filtering (DataTexture defaults to nearest, which would look
  blocky). The images match the old canvas drawings; the moon keeps its
  seeded maria (same `mulberry32(0x0b00)`).
- New procedural textures should use this module, not a canvas.
- **Horizontal touch drag is inverted:** `STICK.yawGain = -1`, so dragging
  right banks left. Vertical is unchanged (drag up = nose up). The mouse is
  unchanged.

## Consequences

- Clouds, moon, halo and glow look the same in every browser, privacy
  settings or not.
- Still unverified on a real phone until Sarika tries the preview.

## Amendment (2026-12-31): no "faster" button on touch

Sarika: flapping already speeds the bird up, so the hold-to-go-faster button
was redundant. Removed; touch now has the single flap button (plus tap to
flap). `FlightController.setBoost` went with it. Desktop keeps W / Shift.
