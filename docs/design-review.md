# Compiler and display performance review

The compiler and display have useful boundaries worth keeping. Token decoding
checks physical line limits before the parser sees a statement. The lowerer
resolves types, storage and control flow. The driver owns instruction budgets,
VBL wakes and input. Both display backends consume the same snapshot for
windowed screens. That separation lets us change how often we compute a value
without changing when the AMOS program observes it.

The measurements below compare the working tree with `b1d3c59` on Node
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
3,570,020 to 2,996,863 bytes. This works independently of the planned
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

## Recommended next changes

1. **Define supported modes in one place before adding AGA.** The CPU
   `prepare` and WebGL `validate` functions repeat the same plane-count,
   register, window and palette rules. A change to one mask can leave a
   snapshot accepted by only one backend. Share a pure mode decoder and
   validation cases, while retaining independent pixel resolution, GPU
   capability checks and the CPU trace's failing x coordinate. Keep structural
   snapshot validation separate so tools can inspect unsupported modes.
2. **Measure snapshot copies and copper execution on a game replay.**
   The interpreter publishes a copy, the bridge attaches sprite rows and
   publishes another copy, then WebGL retains its own restoration source.
   With default chip memory that is three 2 MiB chip copies per display update
   before line tables. Try applying sprites to a private frame before the first
   publication. Test callbacks retaining frame references, interlace, failed
   uploads, swaps and context restoration before removing any ownership copy.
   Never use display.version alone to skip reads of exposed pixel arrays.
3. **Record runtime requirements during lowering.** Expression operations
   already become JavaScript strings inside the lowerer. A later pass cannot
   reliably infer the required helpers from those strings. Record feature IDs
   when resolving commands and expressions, then union them across linked
   factories. Start with a report and one isolated subsystem. The large
   [operations factory](../lib/amos/operations.js) exposes methods and lifecycle
   callbacks together, which keeps many helpers reachable during minification.
4. **Profile dispatch independently of display work.** The driver checks
   tracker, music, palette, AMAL and menu work at instruction boundaries.
   Reuse [the optimizer benchmark](../tools/benchmark_optimizer.js) before
   widening scalar blocks. Any new fast path must preserve error recovery,
   completed-instruction counts, host reentry and waits. Increasing dispatch
   throughput can change the speed of CPU-bound loops in games without waits.
5. **Reduce repeated work in generated-page checks.** The gallery test
   [builds the entire catalogue four times](../test/browser-demos.test.js)
   to exercise missing, clean and stale output. Separate output comparison from
   generation. Test missing and stale files with a small temporary fixture and
   keep one complete deterministic comparison in `npm run check:generated`.
   This would also isolate failures caused by the generator from failures in
   the filesystem checks. Keep the downloadable pages self-contained.
