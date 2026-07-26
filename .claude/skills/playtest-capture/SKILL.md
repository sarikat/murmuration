---
name: playtest-capture
description: Capture a screenshot of the running Murmuration dev app so you (Claude) can visually see the flock. Use whenever asked to see/show/screenshot the simulation, verify the flock renders, or visually confirm a change. Handles the headless-WebGL flags and the warmup trick that plain headless Chrome gets wrong.
---

# Playtest capture

Take a screenshot of the live Murmuration app and view it. This codifies the
headless-Chrome recipe that actually works for this project's WebGL canvas.

## Steps

1. **Ensure the dev server is running** on port 5173. Check with
   `curl -sf -o /dev/null http://localhost:5173/`. If it is not up, start it in
   the background: `npm run dev` (from the project root), then wait until the
   curl check passes.

2. **Run the capture script:**

   ```bash
   .claude/skills/playtest-capture/scripts/capture.sh [WARMUP] [OUT_PATH] [PORT]
   ```

   Defaults: `WARMUP=2500`, `OUT_PATH=/tmp/murmuration-capture.png`, `PORT=5173`.
   The script prints the output path on success.

3. **View it:** use the Read tool on the printed PNG path to see the flock.

## Why the flags matter (do not "simplify" them)

- Plain `--disable-gpu` gives **no WebGL context** → an empty canvas. You must
  use `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
- Chrome's `--virtual-time-budget` does **not** advance the app's
  `requestAnimationFrame` sim loop, so a fresh load looks frozen at the initial
  random scatter. That is why the app supports `?warmup=N`, which pre-steps the
  sim before first paint. Use `WARMUP≈2500` to capture an organized murmuration;
  use `WARMUP=0` to capture the initial scattered state.

## Tuning

- Bigger `WARMUP` = more self-organized (higher polarization).
- Change `OUT_PATH` to keep multiple captures for before/after comparison.
