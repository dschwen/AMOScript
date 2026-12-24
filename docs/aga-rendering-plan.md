# Plan: AGA graphics across rendering backends

Status: planned. No new AGA mode is implemented by this document. The target is
one source-backed display contract shared by the CPU reference, Canvas and real
WebGL2 execution, followed by asset and AMOS-host integration.

## Current implementation and useful foundations

- `lib/display/model/frameState.js` accepts an AGA profile structurally, with four
  native samples per lowres pixel. Its ABI v1 tables already hold eight plane
  pointers and 256 RGBA palette entries per row. This is capacity, not rendering
  support: both reference and GPU renderers explicitly reject AGA.
- The active decoder/shaders use six planes at most, 32 palette registers and
  OCS/ECS mode masks. The palette validator requires four-bit channel expansion.
- `model/staticFrame.js`, `model/ilbm.js`, the physical bridge and copper builder
  enforce corresponding depth, palette and geometry bounds. ILBM CMAP currently
  loses low channel bits and retains only 32 entries.
- `model/color.js` and the GPU HAM prefix scan operate on 12-bit HAM6 colours.
  The scan packs a 12-bit write mask plus 12-bit value into one `R32UI` texel.
- `reference/sprites.js` and the sprite snapshot describe 16-pixel hardware rows.
  AMOS screen palettes, Colour masking, several bank formats and image operations
  have independent legacy restrictions in `lib/amos/display.js` and bank codecs.

Do not equate any one removed validation guard with end-to-end AGA support.

## Target and delivery order

| Milestone | Deliverable | Acceptance gate |
|---|---|---|
| A0 | Pinned hardware rules and snapshot extension | Register vectors, strict v1 compatibility and v2 codec tests |
| A1 | Static indexed AGA, 1–8 planes and 24-bit palettes | Independent 256-index images agree across CPU, Canvas and GPU |
| A2 | Bounded AGA ILBM and HAM8 | Complete images, crop/row carry vectors and actual GPU readback |
| A3 | AGA copper state, bounded fetch/scroll and split screens | Register-list fixtures produce the same physical snapshots/pixels |
| A4 | Extended dual playfields and sprites | Independent priority, palette-bank and wider-sprite cases |
| A5 | Producer/host integration and packaging | Source-backed commands/assets, demos and lifecycle regressions |

First user-visible target: a standalone viewer for an owned 256-colour ILBM,
then an owned HAM8 image, with Canvas/WebGL switching, fullscreen and explicit
capability reporting. First rendering milestone excludes active sprites, DPF,
mid-line events and live interlace. These are explicit bounds, not silent fallbacks.

## A0: hardware evidence and snapshot contract

Build a register/mode matrix from the references below before coding. Pin exact
masks, defaults, write order and unsupported combinations. Resolve ambiguities in
reproduced tables using official includes, original technical material and a
second independently implemented oracle or reproducible emulator capture.

Hardware rules needing vectors include BPLCON0's extended plane count, BPLCON3
palette-bank/LOCT writes, BPLCON4 palette XOR and sprite banks, extended BPLCON1
scroll fields, FMODE fetch widths, and EHB/HAM/DPF interactions. In particular,
LOCT high/low writes have compatibility side effects; do not model them as two
independent arbitrary halves without verifying the nibble-copy behavior.

Use an explicit ABI v2 for extended register/fetch and sprite semantics. Preserve
v1 serialization, reserved-zero validation and all frozen OCS/ECS fixtures.
Continue accepting v1; never reinterpret a nonzero v1 reserved word as AGA state.
Document exact v2 fields/strides before implementation. Prefer retaining the
existing eight-pointer, 32-word register row and 256-entry palette layout:
BPLCON3/BPLCON4 can occupy the existing extended-control positions; FMODE needs
an explicitly assigned v2 position. Wider sprite payloads/position precision
need a specified extension table, not larger values squeezed into 16-bit words.

Keep physical chipset selection at frame level. An AGA field can contain legacy
lowres/hires views and new views; they share the four-sample native grid. Do not
change the frame's chipset independently on each row. Unsupported modes, fetch
spans and schemas must fail before publication or GPU mutation. Keep the current
checked chip-memory apertures unless a separately justified requirement changes them.

## A1: indexed AGA and colour precision

Implement a static, noninterlaced, single-playfield path first:

1. Decode 1–8 planes, including the extended eight-plane BPLCON0 encoding.
   Distinguish normal six-plane indexed output from EHB using the documented
   mode controls; depth alone is insufficient.
2. Carry all 256 palette entries at full RGB8 precision. Retain explicit helpers
   for legacy RGB12 expansion; never round an AGA CMAP through `$RGB` storage.
3. Add CPU reference decoding and `explainPixel` traces, then Canvas presentation
   from the same physical snapshots. Keep indexed bitmap/chip storage authoritative.
4. Extend GPU validation and the decode/resolve shaders. R8UI indices and the
   existing RGBA palette table have adequate basic capacity; audit all loops,
   masks, palette-bank calculations, texture bounds and raw-index priority paths.
   Use exact integer lookups; no colour-space conversion or filtered palette reads.
5. Validate lowres, hires and superhires on the four-sample grid: four, two and
   one native sample respectively. Share those transforms with layout and input.
   Start with explicitly supported static geometry; postpone unverified fetch
   configurations rather than accepting arbitrary resolution/depth combinations.

Acceptance includes indices 0/31/32/63/64/127/128/255, unequal RGB high/low nibbles,
word padding, blank DMA rows and cropped windows. A CPU fallback is never counted
as WebGL execution.

## A2: ILBM and HAM8

Extend `model/ilbm.js` and `staticFrame.js` for bounded opaque 7/8-plane ILBM,
raw/ByteRun1 BODY, complete CMAP and validated CAMG/ModeID combinations. Do not
invent a universal AGA flag in CAMG or confuse OS ModeIDs with BPLCON0 words.
Keep monitor selection and chipset requirements explicit; full RGB precision can
also matter on images with fewer planes. Preserve all existing legacy decode
results, padding and error bounds. Add round-trip Save Iff only after its matching
writer and palette/mode metadata can represent the result without loss.

For HAM8, the guide describes control in the low two bitplanes, six colour-data
planes and modifications of a channel's upper six bits while retaining its lower
two bits. Pin all control operations and plane ordering against independent
vectors before implementing the CPU recurrence. Do not reuse HAM6's top-control-
bits decoding or expand six bits by replication. Establish AGA HAM6 separately;
its interaction with full-precision palette colours also needs evidence.

Extend the WebGL prefix-scan method using the same mathematically composed masked
writes. A generic 24-bit value plus 24-bit mask will not fit the old packed uint.
Choose and prove either a compact mask encoding or a wider/multi-texture integer
representation, then compare pass count and memory use. Preserve row reset,
palette base loads, cropped carry history and raw playfield indices for sprites.
Keep currently unverified off-window fetch history explicitly gated.

Acceptance: direct loads from the base palette, each modify operation, all four
low-bit combinations, long dependency chains, crops after a preceding load,
row resets and buffer changes. Compare GPU bytes with independent expected pixels,
not only with the new CPU implementation.

## A3: copper, scrolling and coexistence

Extend `model/registers.js`, `copper/interpreter.js` and `copper/builder.js` with
AGA-specific state and capability checks while preserving OCS behavior. Materialize
logical RGB24 palette state from physical banked COLOR writes in source order.
Capture BPLCON3/BPLCON4 and permitted fetch settings into the v2 snapshot.

A 256-entry full-precision palette takes substantially more setup work than the
old 32-register palette. Schedule real writes across available blank/setup rows;
do not relax capture budgets, upload an untimed replacement palette, or assume
all writes fit one scanline. Incremental row changes must respect the same budget.

Add explicitly bounded FMODE fetch profiles, pointer alignment, row stepping,
modulos and extended fine scrolling. Wider fetch is not just a different pixel
loop: preflight the complete accessed ranges and any prefix words. Validate
fractional lowres-pixel delays on the native grid with independent register traces.

Exercise lowres/hires/superhires split screens, different depths/palettes, parked
windows, priority slices and shared backgrounds. Pointer conversion, zones,
Scin and fullscreen sizing must agree with committed physical windows. Preserve
legacy AMOS hardware-coordinate semantics until new command forms are established.

Initial AGA copper support remains scanline based. Mid-line palette/mode changes,
DMA contention and cycle-exact fetch effects are separate gates; ordinary AMOS
execution need not synthesize precisely timed interrupts to unlock this milestone.

## A4: dual playfields, sprites and fields

- Extend DPF decoding to two four-plane playfields, with documented palette
  offsets and playfield priority. Establish BPLCON4 XOR ordering relative to DPF,
  HAM and priority from source/oracle vectors rather than applying it blindly.
- Add sprite palette selection and positioning precision to the shared resolver,
  then explicitly supported 32/64-pixel sprite rows and FMODE DMA profiles. Keep
  attached pairs, transparency and playfield masking based on raw pixel indices.
  Audit direct AMOS sprite allocation and image-bank formats independently.
- Keep sprite overlay separate from `snapshotPlayfield`, as today. Use the same
  resolver in CPU/Canvas/GPU; no opaque RGBA overlay workaround.
- Reuse explicit field composition for static laced images. Live field scheduling,
  bobbing/weaving history and buffer swaps require their own lifecycle tests.
  Programmable VGA/productivity timings, genlock/bypass and arbitrary overscan
  remain later work, not implied by the AGA label.

## A5: AMOS facade, runtime options and examples

Keep rendering support separate from language semantics. Native AMOS Screen Open
limits and legacy Colour's five-bit register/twelve-bit value masking must not
silently change. Establish source-backed extension commands/asset-loading behavior,
or expose a clearly labelled host display profile/API, before claiming compiled
AMOS programs can select new AGA modes. AmigaOS Exec compatibility is unrelated
to chipset selection and must not automatically enable AGA.

Audit palette jobs, text, Plot/Point, Bobs/icons, masks, raw bank views, cloning,
buffering, Screen Copy, palette save/load and screen lifecycle for eight-plane
indices and full-precision colour. Some codecs remain six-plane/32-register
formats: extend only formats with evidence, retaining strict rejection elsewhere.
Treat shared/bundled runtime capabilities explicitly; update shared-library
fingerprints and include AGA units in the planned minimal-runtime feature graph.

The original AMCAF ShowAGAPic is an eventual integration target, not the first
acceptance gate. Its current code-region/protected-procedure failure is separate
from rendering; do not skip protected code or patch the compiler to make an AGA
showcase appear complete. Start with synthetic repository-owned assets instead.

## Verification and completion

Each milestone gets fixtures with provenance and independently generated expected
pixels, a headless reference test and real WebGL readback. Add deliberate malformed
snapshots/register combinations and check that failed validation preserves the
previous successful frame. Retain existing OCS/ECS/HAM6 goldens byte-for-byte.

Browser demos must be committed and linked from the Markdown catalogue with
correct htmlpreview URLs. Exercise Canvas/WebGL switching, loss/restoration,
Stop/Restart, fullscreen and shared/bundled/minified builds. Benchmark 320/640/1280
source widths, palette uploads, eight-plane decoding and HAM8 pass/memory costs;
report actual GPU passes and uploaded bytes.

Distinguish source-derived vectors, CPU/GPU agreement and emulator/hardware
captures in every claim. An independent emulator trace can validate register
behavior; it does not establish cycle-exact hardware emulation of untested cases.

Recommended first implementation: A0 contract/evidence fixtures, then A1's static
256-colour lowres reference plus GPU path. Ship that bounded viewer before adding
HAM8 and copper/AMOS integration.

## References

- [AGA guide: register descriptions](https://www.ikod.se/references/amiga-aga-guide/registers-by-name/)
  — reproduced register tables, including palette banking and extended controls.
- [AGA guide: new AA features](https://www.ikod.se/references/amiga-aga-guide/new-features-for-aa/)
  — HAM8 data/control ordering, retained low bits and extended palette behavior.
- [AGA guide: Lisa display modes](https://www.ikod.se/references/amiga-aga-guide/new-lisa/)
  — resolution/depth/fetch-bandwidth combinations; verify apparent transcription
  mistakes against another primary representation before pinning constants.
- [Commodore custom-register include](https://amigadev.elowar.com/read/ADCD_2.1/Includes_and_Autodocs_2._guide/node00CD.html)
  and [ILBM include](https://amigadev.elowar.com/read/ADCD_2.1/Devices_Manual_guide/node02F0.html)
  — original register structures and ILBM chunk definitions. The mirrors were
  intermittently unavailable during planning; use a pinned accessible copy for
  implementation evidence.
- Existing contracts: [snapshots](display-snapshots.md), [modes](display-modes.md),
  [WebGL guide](webgl-rendering-guide.md), [HAM6 GPU scan](webgl-ham.md),
  [sprites](sprite-display.md), [AMCAF blockers](amcaf-examples.md), and
  [minimal runtime plan](minimal-runtime-plan.md).
