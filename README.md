# Polar Pattern Studio

A browser tool for generating esoteric / sacred-geometry mandala patterns. The generative
core is a polar grid (concentric rings + radial symmetry) with shapes placed and oriented on
the grid nodes -- circles, stars, polygons, petals, vesica lenses, rings, spirals, star
polygons (enneagrams), and flower-of-life style motifs. Every pattern is described by a
compact state object, is randomizable, and has a shareable URL. Exports to SVG and PNG.

Full design spec: `docs/superpowers/specs/2026-07-10-polar-pattern-studio-design.md`.

## Stack

Vite + TypeScript + Vue 3 (SFC). Rendering is SVG-native and declarative -- the mandala is a
`computed` array of `RenderItem`s bound straight into `<svg>` template markup, no canvas draw
loop. Canvas is only used inside `src/lib/export.ts` to rasterize the live SVG to PNG.

- `hsluv` for perceptually-even palette generation.
- `seedrandom` for deterministic, seed-keyed randomization.

## Commands

```bash
pnpm install       # install dependencies
pnpm dev           # start the Vite dev server
pnpm test          # run the vitest suite once
pnpm test:watch    # vitest in watch mode
pnpm build         # type-check (vue-tsc -b) + production build
pnpm preview       # preview the production build locally
```

## Project layout

```
src/
  main.ts              # app entry
  App.vue              # wires state + components together
  components/
    MandalaCanvas.vue   # declarative SVG render of RenderItem[]
    ControlPanel.vue    # global grid/view/palette/export controls
    RingEditor.vue       # per-ring accordion editor
    ShapeParamInputs.vue # generic numeric inputs from a shape's registry defaults
  lib/
    grid.ts    # buildGrid(state) -> Node[] (polar grid engine)
    shapes.ts  # shape registry: { id, label, defaults, build(params) -> SubPath[] }
    orient.ts  # orientationAngle(node, ringCfg) for radial/tangential/fixed/spin
    render.ts  # state -> RenderItem[] (grid + shapes + orient + color assembled)
    color.ts   # hsluv palette sampling
    state.ts   # AppState / RingConfig types + defaultState()
    url.ts     # compact encode/decode + debounced history.replaceState
    random.ts  # seeded randomizeAll() / randomizePalette()
    export.ts  # SVG serialize + PNG rasterization (canvas, export-only)
  styles/base.css
tests/
  grid.test.ts    # node counts, radii monotonicity, even-mode scaling
  shapes.test.ts  # every registered shape builds non-empty geometry; star/polygon counts
  orient.test.ts  # radial/tangential/fixed/spin angles; mirror reflection
  url.test.ts     # decode(encode(state)) round-trips (within rounding)
```

## Sharing and export

- **Share URL**: every state change debounces a `history.replaceState` with a compact query
  string (`?sd=...&sy=...&rc=...`). Loading that URL merges the decoded state over
  `defaultState()`, reproducing the exact pattern. "Copy share URL" in the export panel copies
  the current URL to the clipboard.
- **SVG export**: serializes the live `<svg>` element directly (`XMLSerializer`) -- lossless,
  since rendering is already SVG.
- **PNG export**: loads the serialized SVG into an `Image`, draws it onto an offscreen
  `<canvas>` at 1x/2x/4x scale (background baked in via the SVG's own background rect), then
  downloads via `canvas.toBlob`.

## Notes / deviations from the design spec

- `RingConfig` (in `src/lib/state.ts`) adds two fields beyond the exact snippet in spec §4:
  `countMode` and `ringRotation`. Spec §3.1 explicitly describes both as per-ring grid inputs
  (`"Per ring, countMode: constant | even"`, and `ringRotation(r)` in the node-angle formula),
  so they're modeled per-ring rather than global.
- Ring-spacing formulas (`linear`/`golden`/`log`/`equal-area` in `src/lib/grid.ts`) are this
  implementation's concrete interpretation of the named modes -- the spec names the modes but
  not exact formulas. All four are anchored so `radius(1) === baseRadius` and are strictly
  monotonic (covered by `tests/grid.test.ts`).
- `lens`/`vesica` (`src/lib/shapes.ts`) is built from two proximal circular arcs (SVG `A`
  commands) rather than a bezier approximation, for a geometrically accurate vesica piscis.
