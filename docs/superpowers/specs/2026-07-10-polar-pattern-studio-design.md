# Polar Pattern Studio — Design Spec

Date: 2026-07-10
Status: approved
Location: `C:\code\vibes\polar-pattern-studio`

## 1. What it is

A browser tool for generating esoteric / sacred-geometry mandala patterns. Inspired by
Aatish Bhatia's [Pattern Collider](https://aatishb.com/patterncollider/), but instead of the
de Bruijn multigrid (straight lines → rhombus tiles), the generative core is a **polar grid**
(concentric rings + radial symmetry) with **shapes placed and oriented on the grid nodes**.

Output: kaleidoscopic / mandala / rosette patterns built from circles, stars, polygons, petals,
lenses (vesica), and composite sacred-geometry motifs. Every pattern is fully described by a
compact state object, is randomizable, and has a shareable URL. Exports to SVG and PNG.

Not a Penrose/quasicrystal tool. Not limited to Islamic star patterns. The aesthetic target is
esoteric / mystical geometry: flower-of-life circles, vesica piscis, enneagrams, spirals,
n-point stars, layered concentric rings.

## 2. Design decisions (locked in brainstorming)

| Fork | Decision |
|---|---|
| Core concept | Polar grid + oriented shapes (mandala/rosette), NOT de Bruijn or PIC Islamic tiling |
| Shapes | Full esoteric set: circle, star, polygon, petal, lens/vesica, ring, + extensible motif registry |
| Config granularity | Per-ring: shape + params + orient mode + size + color; with global defaults / apply-to-all |
| Scope | Full tool: live canvas, control panel, randomize, PNG + SVG export, shareable URL |
| Rendering | SVG-native (declarative, crisp strokes, free SVG export) |
| Stack | Vite + TypeScript + Vue 3, hsluv color, seedrandom |

## 3. Core model

### 3.1 Polar grid

The grid is defined by a small set of scalars. Nodes are the anchor points that shapes attach to.

- `symmetry` (N): rotational fold. Node angular counts are multiples of N, guaranteeing N-fold
  rotational symmetry by construction.
- `rings` (R): number of concentric rings, `r = 1 … R`.
- `ringSpacing`: how ring radii grow outward — `linear` | `golden` (φ ratio) | `log` | `equal-area`.
- `baseRadius`, `gap`: inner radius and spacing scale.
- Per ring, `countMode`:
  - `constant` → every ring has `N × density` nodes (spokes stay radial), or
  - `even` → node count scales with ring index so angular node spacing is ~uniform
    (`N × round(density × r)`), kept an exact multiple of N so symmetry holds.
- `ringRotation(r)`: optional per-ring angular offset (enables spiral twist, e.g. `r × twist`).

A node is a polar coordinate:

```
radius(r)              // from ringSpacing
theta(r, j) = 2π·j / count(r) + ringRotation(r)     // j = 0 … count(r)-1
node = { r, j, x: radius·cosθ, y: radius·sinθ, theta }
```

`src/lib/grid.ts` → `buildGrid(state): Node[]`. Pure function, unit-testable.

### 3.2 Symmetry guarantee

Because every ring's node count is a multiple of `N` and per-ring params are constant around the
ring, the pattern is inherently N-fold rotationally symmetric. Optional `mirror` toggle adds
reflection symmetry (dihedral group D_N) by mirroring each ring's shape orientation across the
nearest spoke.

### 3.3 Shape library

Each shape is a pure function `(params) → SubPath[]` in **local unit coordinates** (roughly within
a unit circle, +y = "up"/outward reference axis). A `SubPath` is a list of points or arc segments
producing one SVG `<path>`/`<polygon>`/`<circle>`. Registry so motifs are data-extensible.

Built-in shapes (`src/lib/shapes.ts`):

| id | params | notes |
|---|---|---|
| `circle` | — | plain circle |
| `star` | `points`, `innerRatio`, `roundness` | n-point star; sharpness via innerRatio |
| `polygon` | `sides` | regular n-gon |
| `petal` | `width`, `curve` | teardrop / leaf via two arcs |
| `lens` / `vesica` | `overlap` | two-arc vesica piscis |
| `ring` | `thickness`, `count` | one or more concentric rings (annulus) |
| `spiral` | `turns`, `arms` | logarithmic spiral arc |
| `enneagram` / `ngram` | `points`, `step` | star polygon {p/q} (self-crossing) |
| `flower-cell` | `petals` | flower-of-life style overlapping-circle motif |

Each entry: `{ id, label, defaults, build(params) → SubPath[] }`. Adding an esoteric motif = add one
registry entry. The control UI reads `label`/`defaults` to render its param inputs generically.

### 3.4 Orientation

`src/lib/orient.ts` → `orientationAngle(node, ringCfg): number`.

| mode | angle |
|---|---|
| `radial` | `node.theta + offset` (local +y points outward) |
| `tangential` | `node.theta + 90° + offset` |
| `fixed` | `offset` (constant world angle) |
| `spin` | `node.theta + node.r × twist + offset` (spirograph twist) |

Final placement of a shape at a node = `translate(node.x, node.y) · rotate(angle) · scale(size)`.
`size` comes from ring config, optionally scaled by ring index (`sizeScale`).

## 4. Per-ring configuration

State holds an array `ringConfigs[R]`. Each entry:

```ts
interface RingConfig {
  shape: string;               // shape registry id
  shapeParams: Record<string, number>;
  orient: 'radial'|'tangential'|'fixed'|'spin';
  orientOffset: number;        // degrees
  twist: number;               // for spin
  size: number;                // base size
  sizeScale: number;           // multiply per ring index
  countDensity: number;        // nodes = N × density (× r if even mode)
  fill: boolean; stroke: boolean;
  hueShift: number;            // offset into palette for this ring
}
```

UI: a global "defaults" block + a per-ring list (accordion). "Apply to all rings" copies defaults
across. Add/remove ring adjusts `rings` and the array together.

## 5. Color

`src/lib/color.ts`, hsluv-based like the reference.

- Global palette: `hue`, `hueRange`, `sat`, `contrast`, `reverse`, `background`.
- Ring color = palette sampled by ring index, plus `ringConfig.hueShift`.
- Per shape: independent `fill` and `stroke` toggles; stroke width global (`strokeWidth`) with
  optional per-ring scale. Sacred-geometry line-art look = stroke on, fill off.
- `randomizePalette()` mirrors the reference (random hue/range/sat/contrast).

## 6. Rendering (SVG-native)

`src/components/MandalaCanvas.vue`. The mandala is rendered **declaratively** in the Vue template:
a single `<svg>` with a centered `<g transform="translate(cx,cy) scale(zoom)">` containing, per
node, a `<g transform="rotate scale">` wrapping the shape's `<path>`/`<circle>`/`<polygon>`.

- Vue reactivity handles redraw: change any state field → computed `nodes` + `renderItems` recompute
  → SVG patches. No manual draw loop.
- `renderItems` = `buildGrid(state)` mapped through shape build + orientation + color. A pure
  computed (`src/lib/render.ts` builds the array; the component just binds it).
- `viewBox` fixed (e.g. `-500 -500 1000 1000`); `zoom`/`pan` applied via the group transform, so
  the pattern is resolution-independent.
- Performance: node counts are in the hundreds → low thousands. Well within SVG DOM limits.
  Guard rail: cap total nodes (e.g. 20k) and warn in UI if exceeded.

## 7. State, URL, randomize

- Single reactive `state` object (Vue `reactive`), typed in `src/lib/state.ts` with a `defaultState()`.
- `src/lib/url.ts`: `encode(state) → string` / `decode(string) → Partial<state>`. Compact scheme —
  short keys + rounded numbers; ring configs packed as a delimited list. On load, decode URL query
  and merge over defaults. On change, debounced `history.replaceState` (200ms, like the reference).
- `src/lib/random.ts`: seedrandom keyed by a `seed` field. `randomizeAll()` and
  `randomizePalette()`. Randomize picks shapes from the registry and plausible param ranges so
  output stays pretty, not noise.

## 8. Export

`src/lib/export.ts`:

- **SVG**: serialize the live `<svg>` node (`XMLSerializer`), download as `.svg`. Because rendering
  is already SVG, export is lossless and free.
- **PNG**: load the serialized SVG into an `Image`, draw onto an offscreen `<canvas>` at a chosen
  scale (e.g. 2× or 4× for print), `canvas.toBlob` → download. Background color baked in.

## 9. File structure

```
polar-pattern-studio/
  index.html
  package.json
  vite.config.ts
  tsconfig.json
  .gitignore
  README.md
  src/
    main.ts
    App.vue
    components/
      MandalaCanvas.vue      # declarative SVG render
      ControlPanel.vue       # global controls
      RingEditor.vue         # per-ring accordion
      ShapeParamInputs.vue   # generic params from registry defaults
    lib/
      grid.ts                # buildGrid(state) -> Node[]
      shapes.ts              # shape registry + builders
      orient.ts              # orientationAngle()
      render.ts              # nodes -> renderItems
      color.ts               # hsluv palette
      state.ts               # types + defaultState()
      url.ts                 # encode/decode
      export.ts              # SVG + PNG
      random.ts              # seeded randomize
    styles/base.css
  tests/
    grid.test.ts
    shapes.test.ts
    orient.test.ts
    url.test.ts
  docs/superpowers/specs/2026-07-10-polar-pattern-studio-design.md
```

Follows the new-project-setup checklist: `.gitignore`, structured `src/`/`tests/`/`docs/`,
no secrets (none needed — pure client-side, no `.env`).

## 10. Components / interfaces (isolation)

| Unit | Does | Input → Output | Depends on |
|---|---|---|---|
| `grid.ts` | polar node generation | `state` → `Node[]` | none |
| `shapes.ts` | shape geometry registry | `params` → `SubPath[]` | none |
| `orient.ts` | orientation angle per node | `node, ringCfg` → `deg` | none |
| `color.ts` | palette sampling | `state, ringIndex` → hex | hsluv |
| `render.ts` | assemble draw items | `state` → `RenderItem[]` | grid, shapes, orient, color |
| `url.ts` | state ↔ query string | round-trip | state types |
| `export.ts` | SVG/PNG download | `svgEl, opts` → file | none |
| `MandalaCanvas.vue` | bind `RenderItem[]` to SVG | props → DOM | render |
| `ControlPanel/RingEditor` | edit state | events → state | state |

Each lib unit is a pure function with no DOM/Vue dependency (except the Vue components), so all math
is unit-testable in isolation with vitest.

## 11. Testing

- `grid.test.ts`: node counts are multiples of N; radii monotonic per spacing mode; even mode scales.
- `shapes.test.ts`: each registry shape returns non-empty geometry; star point count matches param;
  polygon side count matches.
- `orient.test.ts`: radial/tangential/fixed/spin produce expected angles for sample nodes.
- `url.test.ts`: `decode(encode(state))` round-trips to equal state (within rounding).
- Manual: `pnpm dev`, verify live render, per-ring edits, randomize, PNG + SVG export, URL share
  reload reproduces pattern.

## 12. Out of scope (v1 / YAGNI)

- Animation / motion (static patterns only).
- Gallery / preset browser (URL sharing covers persistence).
- Non-polar layouts, de Bruijn mode, true Islamic PIC tiling.
- Mobile-optimized touch editing (desktop-first; must still load on mobile).
- Server / accounts (fully client-side).

## 13. Open questions

- Project name: `polar-pattern-studio` (locked).
- Default first-load pattern: N=12, R=5, mixed shapes — a rich but legible start (locked).
