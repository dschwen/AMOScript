# Runtime packaging

The compiler, page builder and desktop form expose these modes:

| Mode | CLI / project value | Output | Status |
|---|---|---|---|
| Shared runtime | `shared` | Program/HTML plus adjacent `libamoscript.js` | Implemented |
| Full bundled runtime | `full` | Self-contained program/HTML | Default |
| Minimal bundled runtime | `minimal` | One file with unused optional code removed | Audio, AMOS 3D, AMCAF, menus, Interface, array references and resource screens |

Existing saved projects without a runtime setting continue to use full mode.

## CLI

```sh
# HTML and libamoscript.js, in the same directory
node tools/build_game_page.js program.AMOS game.html --runtime shared --minify

# Small executable JS module and the same library filename
node bin/amoscript --runtime shared --minify program.AMOS program.js

# Existing one-file output
node tools/build_game_page.js program.AMOS game.html --runtime full --minify

# Single-file outputs with selective bundling
node bin/amoscript --runtime minimal --minify program.AMOS small.js
node tools/build_game_page.js program.AMOS small.html --runtime minimal --minify
```

A shared compiler build requires an output filename; stdout cannot supply the
adjacent library. Debug and minification remain independent of runtime packaging.
Shared output works from disk and from static hosting. Upload/copy **both files**
and keep their relative paths. There is no CDN or installed-runtime requirement.

The library contains VM code, supported extension implementations, browser/input/
audio adapters, the WebGL renderer and the common page harness. It contains no
compiled game, game banks, imported files or per-project settings. Those remain
in the program/HTML. The universal library includes AMCAF support even when an
individual program does not use it; compile-time extension slots still need to
be assigned explicitly.

All linked `Run` targets use that same library. Factories still create independent
VM state, variables, bank allocations, display ownership and audio sessions.
Full HTML pages embed one copy of the runtime for the entry and all linked
programs. The standalone JavaScript CLI continues to emit a complete module
per invocation. See the [design review and measurements](design-review.md).

Shared mode reduces per-game duplication and allows browser caching across games.
For one small game, the total library-plus-HTML size can exceed a full bundle,
because the shared library includes all supported profiles and browser adapters.
Binary assets remain in the HTML; this option does not externalize them.

## Minimal bundles

Choose **Minimal bundled runtime** to ship one file with optional code
removed. If the entry point or any
linked program contains a resolved 3D command, even in an unused procedure,
the entire bundle keeps one copy of the 3D implementation. Each VM still
owns its models, camera and objects. If a build needs every optional unit,
the omission list adds a few bytes.

Programs without menus can drop menu handling and the separate procedure
table used by graphical menu callbacks. The compiler selects Interface
channels, script execution, array references and resource screens separately.
For example, `Dialog Open` alone needs no script executor. `Dialog Run`
keeps both channels and array references because the script can arrive at
runtime. See the [dependency table](minimal-runtime-plan.md#interface-and-menus).

Audio selection follows the commands in the program. Wonderland uses
`Sam Play` and keeps the sample player. It can omit the standard tracker,
MOD reader, AMOS Music player, noise generator and Bell renderer. Roller II
uses all of those groups except Bell. `Default` also retains the noise
generator to reset its state. See the [audio dependency table](minimal-runtime-plan.md#standard-audio).

For an AMCAF slot, the compiler also selects playback, quick maths,
Imploder, bank fonts and DOS helpers independently. A program using only
quick maths can skip all other AMCAF factories and the browser PCM stream
adapter. A program using only `Pt Sam Play` still needs the playback engine.
Extended joystick buttons continue to work in both cases. See the
[AMCAF dependency table](minimal-runtime-plan.md#amcaf-dependency-groups).

```sh
node tools/build_game_page.js examples/AMCAF/AMCAF_Examples/QsinCosArcSqr.AMOS maths.html --extension 8=amcaf-1.50beta4 --runtime minimal --minify
```

The compiler performs this selection before Terser runs. It works with
or without `--minify`, `--debug` and `--optimize`. The renderer, dynamic bank
loaders, shared voice controller, clocks and assets remain available. To see what would be
removed, run the [runtime report](minimal-runtime-plan.md#direct-extension-report)
with the same extension mappings and linked programs as the build.

### Custom JavaScript hosts

The Node compiler accepts `compiler.toModule({runtime: 'minimal'})` or
`compiler.toLinkedModule(targets, {runtime: 'minimal'})`. On each resulting
VM, `program.compilation.omittedFeatures` is a frozen array. When it
contains `'amos-3d'`, the VM does not expose `tdLoad`, the other `td*`
operations or `threeDSnapshot()`. Other omissions also remove their host
methods, including `menuSnapshot()` for `menus` and `dialogRun()` for
`interface-run`. Audio omissions also affect `program.audio`. For example,
omitting `sample-playback` removes `samPlay`, `samPlayVoices`,
`audio.sample` and `audio.play`. Use full or shared mode if your host
calls these methods independently of the AMOS program. Full and shared
programs keep their existing metadata and API.

For custom page builders, `compiler.buildLinkedModule(targets, options)`
returns `source`, `omittedFeatures`, `amcaf` (the configured profile) and
`amcafAudio` (whether the page should enable streaming). This avoids a
second compilation to choose adapters.

### Measured page sizes

Run `npm run benchmark:size -- --runtime-comparison` to compare builds
using identical sources and assets with debugging and scalar batching off.
These are complete HTML files in bytes on Node 24.22.2 with Terser 5.51.2.
The final column compares gzip level 9 after minification.

| Program | Full, minified | Minimal, minified | Bytes saved | Bytes saved after gzip |
|---|---:|---:|---:|---:|
| Test21 | 395,455 | 337,104 | 58,351 | 21,377 |
| Graphics | 398,505 | 340,154 | 58,351 | 21,405 |
| Wonderland | 676,393 | 619,212 | 57,181 | 21,152 |
| Roller II | 1,258,316 | 1,212,528 | 45,788 | 16,865 |
| Linked Run | 395,703 | 337,313 | 58,390 | 21,350 |
| Linked AMOS 3D | 409,163 | 359,165 | 49,998 | 17,917 |
| Dynamic Load | 395,072 | 336,721 | 58,351 | 21,364 |
| Menus 7 | 399,723 | 361,305 | 38,418 | 13,870 |
| Dialog Run | 409,685 | 364,958 | 44,727 | 16,693 |
| BZoomAnimPlayer | 2,124,493 | 2,033,248 | 91,245 | 33,178 |
| FileRequester | 2,292,974 | 2,194,829 | 98,145 | 34,806 |
| Fonts | 2,170,070 | 2,077,478 | 92,592 | 33,438 |
| GamePorts | 2,255,784 | 2,159,304 | 96,480 | 35,441 |
| Iff2Raw | 2,132,232 | 2,035,752 | 96,480 | 34,771 |
| Protracker | 2,161,965 | 2,091,685 | 70,280 | 26,352 |
| Protracker2 | 2,128,962 | 2,058,682 | 70,280 | 25,900 |
| QsinCosArcSqr | 2,123,786 | 2,033,322 | 90,464 | 32,562 |
| SamBankFixer | 2,122,732 | 2,050,961 | 71,771 | 26,836 |

Savings also depend on the number of procedures. Programs without menus
drop the extra table of procedure descriptors. Linked AMOS 3D puts every
3D call in the second program. Dynamic Load uses a filename from `Inkey$`
and keeps the bank readers. Menus 7 uses the original graphical menu
tutorial. Dialog Run uses the [array fixture](../test/helpers/interfaceRunFixture.js)
with the Sliders startup, resource bank and a script reading an array.

The final nine rows compare full and minimal builds with the AMCAF profile
in slot 8. Both builds use the same data directory, aliases and fonts as
the demos. They use the standard page harness without the gallery navigation
and example-specific controls. Savings include the unused core groups, AMOS 3D,
unused AMCAF factories and, where applicable, the browser PCM stream adapter. The
[AMCAF examples](../demos/amcaf-examples.md) keep debugging and instruction
optimization enabled for testing.

The benchmark measures compilation and size only. The [recorded JSON](benchmarks/minimal-runtime.json) also
contains module sizes, asset totals, feature reports and individual build times.

A separate local [Roller II replay](../test/helpers/roller2CurrentReplay.js)
compared minified full and minimal builds with debug locations enabled.
All 15 captured frame hashes, instruction counts, instruction pointers and
5,021 audio commands agreed. The replay collected the level 3 time bonus,
stopped and resumed, returned to the menu and started a fresh game.

## Desktop and project API

Choose **Runtime packaging** on the Page options form. Shared previews serve only
the generated HTML and its generated library through the isolated preview
protocol. Games receive no new Node, builder IPC or filesystem privileges.
Export writes the library beside the chosen HTML and lists it in the result.

Set `options.runtime` to `"shared"`, `"full"` or `"minimal"` in a saved project.
The project CLI uses the saved packaging choice when exporting.

```sh
node tools/build_project.js MyGame.amos-project.json game.html
```

For custom builders:

```js
const {buildGameBundle} = require('./tools/build_game_page');
const {exportHTML} = require('./tools/project');
const bundle = buildGameBundle(sourceBytes, {runtime: 'shared', minify: true});
exportHTML('game.html', bundle.html, bundle.files);
```

`buildGamePage()` remains an HTML-string API. In shared mode its string references
the library; use `buildGameBundle()` to obtain both outputs. `buildProject()` also
returns `html`, `files` and `stats`. Existing two-argument `exportHTML()` calls
remain valid for bundled pages.

For a linked build, `compiler.toLinkedModule(targets, options)` accepts a Map
from program names to AMOS source bytes. Its module exports `{ create, linked }`.
Call `create(options)` for the entry and `linked[name](options)` for a target.
The page builder normalizes target names before compilation. The low-level
method preserves supplied names and uses the entry compiler’s extension slots.

The lower-level `Transpiler.toModule({runtime:'shared'})` emits a program requiring
`./libamoscript.js` in Node or `globalThis.AMOS_RUNTIME` in the browser.
`Transpiler.runtimeSource()` emits the VM-only library; the page builder's
`buildRuntimeLibrary()` emits the universal library used by CLI/GUI exports.

## Matching and existing files

Programs check a fingerprint of the runtime definitions before creating a VM.
Shared HTML additionally checks the browser harness fingerprint. Missing or
incompatible libraries fail with instructions to ship the matching library.
Do not mix arbitrary compiler builds merely because their filenames match.

Exports preflight all destinations. An existing regular `libamoscript.js` is
reused only when its contents exactly match the generated file. A different
library, including a differently minified variant, is never overwritten: use a
separate directory or matching build options. Existing HTML/JS output is always
refused. Failures roll back files created by that export, preserving existing
files. The main output cannot itself be named `libamoscript.js`.

## Demo and verification

The [minimal runtime demo](https://htmlpreview.github.io/?https://github.com/dschwen/AMOScript/blob/master/demos/minimal-runtime.html)
runs two linked programs without a separate library or 3D code. The
[AMOS 3D demo](https://htmlpreview.github.io/?https://github.com/dschwen/AMOScript/blob/master/demos/amos-3d.html)
uses a minimal build for the original excerpt and verifies six frames
against independent images and WebGL output.

The [tutorial catalogue](../demos/tutorial.md) uses minimal bundles.
Browser coverage includes all nine menu examples, graphical procedure
callbacks, keyboard shortcuts and WebGL presentation.

[Shared runtime demo](https://htmlpreview.github.io/?https://github.com/dschwen/AMOScript/blob/master/demos/shared-runtime.html)
loads [libamoscript.js](../demos/libamoscript.js) and follows a synthetic linked
`Run`. Browser checks assert one library load, two VMs, WebGL output and CPU/GPU
pixel parity. Unit and desktop tests cover extension support, VM isolation,
fingerprint rejection, save/reopen, sidecar export and collision handling.
