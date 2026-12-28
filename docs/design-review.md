# Compiler and display performance review

The compiler and display have useful boundaries worth keeping. Token decoding
checks physical line limits before the parser sees a statement. The lowerer
resolves types, storage and control flow. The driver owns instruction budgets,
VBL wakes and input. Both display backends consume the same snapshot for
windowed screens. That separation lets us change how often we compute a value
without changing when the AMOS program observes it.

The initial measurements compare `3c57604` with `b1d3c59` on Node
v24.22.2, Linux x64, Ryzen 7 5700X. The tests use repository fixtures and
synthetic data. Timings vary with machine load.

## Changes in this review

### Type checking

[Lowerer](../lib/Lowerer.js) used to ask for a unary operand's type twice.
Each nested sign doubled the work. Expression emission also walks the types of
subtrees that assignment conversion already checked. The lowerer now checks the
unary operand once and caches successful compound types in a per-compilation
WeakMap keyed by AST node. Leaf types still come straight from token flags.
Symbol binding, operand evaluation and emitted code stay outside the cache.

| Input | Calls to Lowerer.type before | After |
|---|---:|---:|
| Assignment with 16 unary minus signs | 393,197 | 35 |
| Roller II current | 33,403 | 20,026 |
| Wonderland | 12,716 | 8,237 |

Counts include cache lookups. Both game comparisons produced identical IR
operations. The [numeric regression](../test/numeric-semantics.test.js)
bounds visits to a mixed expression and checks both execution and a type error.
If contextual type inference is introduced, revisit the node-only cache key.

### Linked programs

[Transpiler](../lib/Transpiler.js) now emits a program factory separately from
its runtime wrapper. The [page builder](../tools/build_game_page.js) groups the
entry and linked programs in one wrapper. A full page embeds the runtime once.
A shared page checks the external VM library once. Every constructor still owns
its variables, banks, cases and DATA cursors. The shared runtime source and ABI
are computed from the same cached definition string.

| Full HTML with the [two-program fixture](../test/helpers/sharedRuntimeFixture.js) | Before, bytes | After, bytes |
|---|---:|---:|
| Regular | 1,279,308 | 706,151 |
| Minified | 707,024 | 394,405 |
| Minified and gzip level 9 | 238,390 | 133,173 |

These measurements use default page settings with only `programs` and
`minify` varied. The minified entry alone grew from 392,929 to 393,728 bytes
with the rendering changes. Adding the second program now costs 677 bytes
in that build. Savings depend on the ratio of code to assets. The bundled
[limited demo](../demos/asm-game.html) with its linked main program went from
3,570,020 to 2,996,863 bytes. This works independently of the
[selective runtime](minimal-runtime-plan.md).

### Preparing and rendering a frame

The [physical bridge](../lib/display/model/physicalBridge.js) groups eight
indexed pixels into each plane byte. One mask checks for invalid indices across
the group. The last partial byte uses a scalar loop. This still reads every
physical pixel, including host writes made without a revision change.

The [CPU renderer](../lib/display/reference/render.js) expands RGB12 through a
lazy 16 KiB lookup table. It resolves the available indices once per non-HAM
row and decodes each visible playfield pixel once across its native samples.
HAM still walks cropped history and sprites still test raw playfield indices.
Windowed Canvas reuses the full-size RGBA result or copies alternate pixels
as whole words. Both views have the same byte order.

The [WebGL uploader](../lib/display/webgl/resources.js) compares the owned
aligned chip copies in 32-bit units. Uploads still use the exact changed
2048-byte rows. Loss and restoration retain independent copies for each
renderer. Shader execution and AMOS clock behavior are unchanged.

| Scene | Snapshot before → after, ms | CPU render before → after, ms | Canvas frame before → after, ms |
|---|---:|---:|---:|
| 320×256, 32 colours | 8.29 → 6.01 | 17.22 → 5.03 | 28.09 → 10.64 |
| 640×256, 16 colours | 8.64 → 5.28 | 14.34 → 8.01 | 34.88 → 16.67 |
| 320×256, HAM6 | 7.08 → 5.69 | 24.89 → 8.59 | 29.64 → 12.19 |
| Roller II, level 1 | 5.68 → 5.68 | 16.87 → 6.79 | 39.50 → 14.50 |

Run `npm run benchmark:display` for the current tree. To compare with an
existing trusted checkout using the same snapshot ABI, run the following.
Both checkouts need their Node dependencies for the optional Roller II replay.

```sh
npm run benchmark:display -- --baseline ../amoscript-before --roller2
```

The [benchmark](../tools/benchmark_display.js) alternates versions, warms up
for two batches and reports the median of seven batches of eight frames.
It hashes the final result of each stage outside the timing loop. All 16
comparisons matched, including full playfield and copper snapshots with chip,
metadata and line tables, reference RGBA and Canvas dimensions and pixels.

Snapshot preparation feeds both WebGL and Canvas. CPU render uses a prepared
snapshot. Canvas frame includes snapshot preparation, rendering and scaling,
so the columns overlap. The first three scenes have deterministic, densely
varying pixels and no sprites. The optional Roller II case follows the
[current input replay](../test/helpers/roller2CurrentReplay.js) to the first
playable ball, checks the level and position, then holds the fake clock still.
A second paired run of that scene measured 42.17 → 17.91 ms for the Canvas
frame and 8.96 → 9.52 ms for the snapshot. The runs were made on a shared
machine during testing. The Canvas reduction was consistent, while the
snapshot measurements on this scene were inconclusive. These measurements
exclude VM execution, browser drawing, GPU uploads and presentation. Use
browser profiling to measure end-to-end frame time.

## Follow-up to the review

### Shared mode checks and snapshot ownership

The [frame model](../lib/display/model/frameState.js) now separates wire-format
validation from the narrower set of modes both renderers can draw. Its
`renderLines` function checks the OCS/ECS registers and palette and decodes
each row's enabled window, pixel width and odd/even scroll offsets once.
The CPU retains its per-pixel fetch diagnostics. WebGL still checks texture
limits and the last fetch for every active plane before any upload. The
[GPU probe](../test/helpers/webglRendererProbe.js) checks rejection by both
backends and preservation of the previous frame for ten invalid render inputs.
[AGA](aga-rendering-plan.md) remains a separate milestone.

The [copper interpreter](../lib/display/copper/interpreter.js) used to publish
a snapshot before the bridge added sprites, forcing the bridge to copy it
again. It now copies chip RAM once before the sprite callback can re-enter
the display. The callback can populate the scratch tables. After validation,
publication copies those tables once, so retaining callback references cannot
alter the published frame. This saves a 2 MiB chip copy per copper snapshot
at the default chip size, plus a copy of the line tables. WebGL still retains
its own restoration copy. The bridge still reads exposed physical pixels.

The [second benchmark](benchmarks/display-3c57604.json) compares this change
with `3c57604` in a fresh paired run. All 16 output hashes matched. Compare
values within each pair as machine load varied between runs.

| Scene | Snapshot before → after, ms | CPU render before → after, ms | Canvas frame before → after, ms |
|---|---:|---:|---:|
| 320×256, 32 colours | 3.16 → 2.83 | 3.45 → 2.31 | 7.07 → 4.90 |
| 640×256, 16 colours | 3.45 → 2.54 | 5.69 → 3.66 | 9.74 → 7.00 |
| 320×256, HAM6 | 3.66 → 2.60 | 4.85 → 3.50 | 8.53 → 6.87 |
| Roller II, level 1 | 4.13 → 3.38 | 5.87 → 4.44 | 9.25 → 8.53 |

### Dispatch and packaging

Running `node tools/benchmark_optimizer.js` on the same Node version yielded
[these measurements](benchmarks/optimizer-node24.json). Scalar batching
covered 1,838,678 of 2,000,000 instructions in the synthetic loop and reduced
median time from 317.17 to 90.97 ms. The Roller II replay executed one block
of two instructions out of 577,987 instructions. Its median times were
320.50 and 321.14 ms. Keep dispatch unchanged until a profile identifies
which instruction boundaries can safely skip checks during active jobs.
Clock, recovery, host callbacks and completed-instruction counts must agree.

The [runtime inventory](minimal-runtime-plan.md#direct-extension-report)
collects extension calls and selected core methods during lowering across
all linked factories. The
[selective build](runtime-packaging.md#minimal-bundles) uses this inventory
to omit AMOS 3D, five independent AMCAF groups, menus, Interface, array
references, resource screens and six audio groups. Standard Track Play
and AMCAF playback share one MOD reader. Voice state, scheduled updates
and cleanup stay in the core. A bundle without menus can also drop
the duplicate table of procedure descriptors for graphical callbacks. The page
builder uses the same selection to include the PCM stream adapter. The
compiler can emit the page's linked factories and report adapter requirements
in one traversal. Other families remain available until their implicit
dependencies are covered.

### Gallery verification

The [gallery filesystem test](../test/browser-demos.test.js) now exercises
missing, clean and stale output with three small files through the same
comparison function as the generator. This removes four catalogue builds
from that test. The full catalogue checks still cover preview links and
script syntax. `npm run check:generated` regenerates and compares every
expected output without writing to the working tree.
