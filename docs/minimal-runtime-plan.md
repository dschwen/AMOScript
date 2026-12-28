# Plan: minimal bundled runtime

The [minimal implementation](runtime-packaging.md#minimal-bundles) supports
AMOS 3D, five groups of AMCAF helpers, menus, Interface, array references,
resource screens and six audio groups. The CLI, page builder and desktop app
support `minimal`, `shared` and `full`. Full remains the default.

## Direct extension report

Run the [report tool](../tools/report_runtime.js) from the repository root.
It compiles the programs without running them or writing a page.

```sh
node tools/report_runtime.js "examples/Roller2/current/Roller II.AMOS"
node tools/report_runtime.js examples/AMCAF/AMCAF_Examples/FileRequester.AMOS --extension 8=amcaf-1.50beta4
node tools/report_runtime.js main.AMOS --programs programs.json
```

Use the same `--programs` manifest as the page builder and repeat
`--extension SLOT=LIBRARY` for additional slot mappings. The Node API is
`compiler.runtimeReport(targets)`, where the optional map pairs linked
program names with AMOS byte buffers, just like `toLinkedModule`.

Version 2 reports `direct-runtime-calls`. It adds the core features in
the table below to the extension calls tracked in version 1.
The top-level `features` list
is the sorted union across the entry point and all linked targets. Each
entry in `programs` identifies a program by `name` (`null` for the main
program) and lists its features by `id` and the resolved runtime `methods`.
The built-in extension IDs are `amos-3d`, `amos-music` (including samples and tracker
commands), `packed-picture` and `requester`. Configured libraries use their
profile IDs. Unused slot mappings add no calls. Lowering includes dormant
procedures and resolves overloaded commands before recording method names.

An empty list means no tracked calls were found. The report covers selected
runtime groups. Shared operations, asset codecs, host APIs and scheduler
callbacks may still be needed. The `minimalOmissions` array lists the units
the compiler would omit after resolving dependencies across all programs.
For example, a query using only `Dialog Run` reports `interface-run` as its
direct feature and keeps both `interface` and `array-references` as dependencies.

### Interface and menus

| Feature | Direct AMOS use | What the runtime keeps |
|---|---|---|
| `array-references` | `Array` | Checked handles for whole arrays. Ordinary `Dim` and indexing use the core runtime. |
| `interface` | `Dialog Open`, `Dialog Close`, `Vdialog`, `Vdialog$`, `Edialog` | Channels, script verification, variables and error positions |
| `interface-run` | Any `Dialog Run` form | Script execution, channels and array references for runtime `AR` and `AS` instructions |
| `resource-screen` | `Resource Screen Open` | Resource screen reader. Resource bank selection stays in the core. |
| `menus` | Menu statements, `On Menu` registration, `Choice` | Menu bank codec, graphics, layout, input, handlers and named procedure tables |

Menu drawing strings can name arbitrary procedures. If any linked program
uses menus, all programs keep their own callback tables. Otherwise the
compiler drops the tables while preserving ordinary procedure calls.
The driver still services input, waits and cancellation with no active menu.
The debug page's `menuStatus()` returns `null` when menu support is absent.

The [selection tests](../test/minimal-ui.test.js) compare linked graphical
callbacks with a full build, check host-supplied scripts and verify that
unused factories and public entry points disappear. The [tutorial pages](../demos/tutorial.md)
use minimal builds, including all nine menu examples.

### Pilot subsystem for selective emission

[AMOS 3D](../lib/amos/threeD.js) is already a separate factory. The
[operations layer](../lib/amos/operations.js) creates one instance per VM
on first use. The factory needs integer conversion, path resolution,
synchronous file reads and access to the current indexed screen and its
invalidation method. It owns the camera, models and objects and installs
no background wake. A linked program that uses any `td` method requires
the factory even when the main program has no 3D commands.

A host can call `threeDSnapshot()` before any AMOS instruction runs, which
also creates the controller. Full and shared builds keep this entry point.
A minimal build that omits the factory
also excludes the entire 3D host API. This keeps a global script from providing
an undeclared dependency. The legacy script host still supports late loading.
[Tests](../test/minimal-runtime.test.js) exercise host-only calls in full and
shared modes, remapped slots and linked-only 3D calls in minimal mode.

### AMCAF dependency groups

The [runtime feature inventory](../lib/runtimeFeatures.js) maps resolved
AMCAF methods to factory groups. The compiler collects a union of method
names from each program as it emits its factory, so a late linked program
can still require helpers for the entire page. The report and compiler use
the same selection logic. The page builder receives the selected browser
adapter flags alongside the emitted source from `buildLinkedModule`.

| Omission ID | Retain when a program uses | Dependencies kept together |
|---|---|---|
| `amcaf-playback` | Any `Pt` command or query, including `Pt Sam Play` and `Pt Raw Play` | Pitch, sequencer, PCM mixer, stream scheduler, playback controller and browser stream adapter |
| `amcaf-math` | Qsin, Qcos, Qsqr or Qarc | Quick maths and its lookup tables |
| `amcaf-imploder` | Imploder Load or Imploder Unpack | Decoder, including dynamic IMP! dispatch |
| `amcaf-bank-font` | Make Bank Font or Change Bank Font | Font bank encoder and decoder |
| `amcaf-dos` | Examine, Object, DOS metadata and error queries, Disk Type or Pattern Match | Per-program DOS state and pattern matching |

This grouping is conservative. A status query alone retains playback, and
Examine retains pattern support. `Pt Sam Play` may start a raw stream without
a module. The group keeps the MOD reader for `Pt Play`, even when only
a query is present. AMCAF input mappings follow
the configured extension profile independently of audio. Change Print Font
uses a raw 2,048-byte table and does not need the bank-font codec.

When adding a helper, register its direct operations and any indirect or
background dependencies before making it optional. The
[AMCAF selection tests](../test/minimal-amcaf.test.js) check the method
inventory against the runtime API, linked raw playback, remapped slots and
full/minimal audio event equivalence. The
[AMCAF demos](../demos/amcaf-examples.md) exercise the selection in a browser.

### Standard audio

Resolved slot 1 calls appear under `amos-music` in the report. The compiler
uses the individual methods to select the following units. The core
`Default` command also records `noise-effects` directly.

| Omission ID | Retain for | Code included |
|---|---|---|
| `tracker-playback` | Any `Track Play` form | Standard tracker and its dependency on `mod-reader` |
| `mod-reader` | Standard tracker or AMCAF playback | One shared MOD decoder |
| `music-playback` | `Music` | AMOS Music bank decoder and player |
| `sample-playback` | Any `Sam Play` form | Sample record reader and playback |
| `noise-effects` | `Boom`, `Shoot` or `Default` | Noise generator and reset support |
| `bell` | Both `Bell` forms | Bell envelope and waveform generation |

`Track Load` still stores the original bytes plus 32 workspace bytes even
when both players are absent. `Default` validates noise settings before
replacing the display. AMCAF `Pt Sam Play` reads its records through
bank memory and uses the AMCAF stream player independently of `Sam Play`.

The [audio controller](../lib/amos/audio.js) keeps voice ownership and
volume state. The [driver](../lib/amos/driver.js) continues to schedule
updates, silence voices on Stop and cancel playback during terminal cleanup.
The [operations layer](../lib/amos/operations.js) keeps explicit Stop, Off,
filter, loop, bank selection, volume and tempo commands, including their
validation and host events. The browser's standard audio adapter remains
available. Only the streaming adapter depends on AMCAF playback.

[Selection tests](../test/minimal-audio.test.js) compare commands and sample
bytes, Stop/Resume, bank retirement and linked AMCAF playback. The
[gallery](../demos/index.md) uses minimal builds for the tracker, AMOS Music,
Boom, Wonderland and Roller II gameplay probes.

## Objective and invariants

Emit a self-contained page/module with only the runtime features needed by its
programs, plus their transitive dependencies. Keep the full runtime as the
compatibility baseline. Packaging must not change AMOS execution semantics,
synchronous files, source error recovery, waits, memory validation, bank identity,
display ownership or Stop/Restart/disposal behavior.

Share code, not mutable game state. A feature's runtime constructors must remain
per-VM wherever they own state. Preserve public host APIs or explicitly declare
a reduced API contract; do not discover missing methods only after a host calls
them. Compilation must not execute programs or evaluate user expressions.

## 1. Inventory and dependency graph

Create a versioned feature registry. Each entry declares:

- Emission units: factories, codecs, helpers and adapters.
- IR operations and typed expressions that require the feature.
- Transitive dependencies, including lifecycle hooks and background wakes.
- Host API exposure and supported runtime asset formats.
- Whether dynamic input requires conservative retention.

Start with coarse subsystems: tracker/MOD, AMOS Music, sample effects/Boom,
AMAL/Anim, Interface/resource banks, menus, 3D, IFF/ANIM/packed pictures, bank
serialization and optional extension families. Core driver, checked memory,
typing/control flow and shared display contracts stay intact initially.
Split monolithic operations/display factories along these boundaries before
trying to remove their internal functions. Keep the graph independent of Parser
side effects; analyze the lowered IR and compilation metadata. Have lowering
record resolved primitive/feature identifiers explicitly, including expression
functions, rather than searching emitted JavaScript strings for method names.

## 2. Analyze all entry points conservatively

Union requirements across the main program and every linked `Run` target. Include
procedures that menus, On Error, computed branches and host entry points can
reach. Initial milestones need not prove AMOS procedures unreachable: collect
features from all lowered instructions, including dormant procedures.

Treat dynamic sources carefully:

- Dynamic AMAL/Interface strings retain their supported execution engines;
  inspecting a literal alone cannot establish all later strings.
- General Load/Bload and raw bank operations can introduce banks and addresses
  whose formats are not explicit in a command name. Retain necessary readers,
  memory guards and format support unless a validated closed asset set proves
  otherwise. Session files may change after compilation.
- Dynamically linked programs or host-supplied factories require a declared
  feature manifest or conservative full retention. Do not guess from filenames.
- Fade, Flash, menus and music may run through scheduler wakes while the main
  program waits. Their cleanup and error paths are dependencies too.
- Display modes, sprites, clones, palettes and chip-memory views share rendering
  machinery. Never substitute CPU rendering for a GPU feature removed in error.

Extension slot mappings select language profiles, not proof that every command
in a profile is required. Keep token decoding separate from feature selection.

## 3. Emit selected code and explain it

Use one selected runtime per minimal bundled page, including linked programs.
Feed selected units to the existing minifier after dependency closure. Minifier
DCE is a final reduction step, not the feature-discovery mechanism.

Record a capability manifest/fingerprint with the emitted units and their reasons.
Offer a build report listing direct requirements, transitive dependencies and
features retained because inputs are dynamic. Reuse shared/full ABI validation
for composition, but do not allow a capability-reduced library to impersonate the
full shared runtime. Keep unimplemented profiles as clear build failures.

Keep `runtime` independent of `debug`, `minify` and instruction optimization.
Keep the desktop selector and both CLI entry points on the same mode validator.

## 4. Incremental delivery

1. Implemented the direct extension report across all declared entry points.
2. Implemented conditional AMOS 3D emission and a reduced host API for
   minimal builds. The existing 3D demo verifies retained code in Chromium.
3. Implemented selective AMCAF emission, including the browser stream adapter.
4. Implemented selection for Interface, array references, resource screens
   and menus, including named callbacks and dynamic scripts.
5. Implemented selective tracker, MOD reader, Music, sample, noise and
   Bell emission while preserving shared voice state and scheduler hooks.
6. Next review AMAL and Anim, including automatic synchronization and
   dynamic scripts. Then review bounded asset readers.
7. Expand to display internals only after coarse features have proven useful.
   Fine-grained graphics/arithmetic pruning is a later optimization.

Tests must cover both omission and retention. An absence assertion alone is not
proof that a required feature still works. Run the same input/clock replays
against full and minimal builds, compare values, files, audio events and WebGL
frames, and include failures/recovery and Stop/Restart. Add mixed linked-program
cases where a feature occurs only in a later program or callback.

Benchmark module size, complete HTML, gzip size and build time on the existing
four-program corpus, plus linked programs and a dynamic-input case. Compare both
unminified and minified output with identical assets/debug/optimization settings.
Report runtime bytes separately from unchanged game assets, and include the
feature report so savings are attributable. Publish browser tests as indexed
demos alongside the existing shared-runtime example.
