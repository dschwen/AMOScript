/* jshint esversion: 6 */
'use strict';

const fs = require('fs');
const path = require('path');
const { scenarios } = require('../test/helpers/browserScenarios');
const { encodePng } = require('../test/helpers/displayPng');
const installDemo = require('./demoRuntime');
const Transpiler = require('../lib/Transpiler');
const { buildGamePage, loadAssets } = require('./build_game_page');
const root = path.join(__dirname, '..');
const { preview, github, destination, link, text: markdownText } = require('./demoLinks');
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const script = source => `<script>${source.replace(/<\/script/gi, '<\\/script')}</script>`;
const json = value => value === undefined ? 'undefined' : JSON.stringify(value).replace(/</g, '\\u003c');
const css = `body{font:16px system-ui,sans-serif;max-width:64rem;margin:2rem auto;padding:0 1rem;color:#17202a;background:#f5f6f8}a{color:#07569c}button,select{font:inherit;padding:.5rem;margin:.4rem .5rem .6rem 0}button{cursor:pointer}pre{padding:1rem;background:white;white-space:pre-wrap;overflow-wrap:anywhere;max-height:32rem;overflow:auto}#stage{overflow:auto;max-height:65vh}canvas,img{image-rendering:pixelated;max-width:100%;border:1px solid #b8c5cf}#stage img{min-width:128px}article{padding:1rem;background:white;margin:1rem 0;border:1px solid #dae2e8}#status{display:block;margin:1rem 0}body[data-status=failed] #status{color:#a00020}body[data-status=passed] #status{color:#126238}`;
const page = (title, body) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · AMOScript</title><style>${css}</style></head><body>${body}</body></html>\n`;

async function buildBrowserDemos({ check = false, directory = root } = {}) {
  const outputs = new Map();
  const sharedFixture=require('../test/helpers/sharedRuntimeFixture')(),sharedBundle=require('./build_game_page').buildGameBundle(sharedFixture.source,{runtime:'shared',programs:sharedFixture.programs,minify:true,title:'Shared runtime and linked programs'});
  outputs.set('shared-runtime.html',sharedBundle.html);outputs.set('libamoscript.js',sharedBundle.files['libamoscript.js']);
  const minimal = require('../test/helpers/sharedRuntimeFixture')('Minimal runtime');
  outputs.set('minimal-runtime.html', buildGamePage(minimal.source, {
    runtime: 'minimal', programs: minimal.programs, minify: true, title: 'Minimal runtime and linked programs'
  }));
  for(const suffix of ['', '-debug', '-configured'])outputs.set('system-memory-read'+suffix+'.html',buildGamePage(require('../test/helpers/systemInformationFixture')(),{
    title:'AmigaOS system memory '+(suffix==='-configured'?'configured version check':'diagnostic'),
    debug:suffix==='-debug',minify:!!suffix,systemInfo:suffix==='-configured'?{execVersion:40}:null
  }));
  const fullscreenSource = fs.readFileSync(path.join(root, 'lib/amos/fullscreen.js'), 'utf8');
  const browserSource = fs.readFileSync(path.join(root, 'lib/amos/browser.js'), 'utf8');
  for (const scenario of scenarios) {
    const captured = [];
    // Node prepares exactly the inputs/factory sources used by Playwright.
    // Capturing evaluate does not create a browser or execute the scenario.
    await scenario.run({ evaluate(fn, argument) { captured.push({ source: fn.toString(), argument }); return Promise.resolve({}); } }, path.join(directory, 'test/artifacts'));
    if (captured.length !== 1) throw new Error(`Demo scenario ${scenario.id} must have one browser evaluator`);
    const checkSource = scenario.check.toString().replace(/^check\(/, 'function check(');
    const pngReference = scenario.id === 'webgl-integers'
      ? `data:image/png;base64,${encodePng(2, 2, Uint8Array.from([131,124,2,255,251,4,3,255,17,238,0,255,67,188,1,255])).toString('base64')}` : null;
    const game = ['wonderland-game', 'roller2-game'].includes(scenario.id);
    const planet = scenario.id === 'planet-zybex';
    const animation = ['anim5', 'screen-slide', 'bob-test', 'amos-3d', 'joy-source1'].includes(scenario.id);
    const config = `{evaluate:(${captured[0].source}),argument:${json(captured[0].argument)},check:(${checkSource}),pngReference:${json(pngReference)},initialFrame:${json(scenario.initialFrame || null)}}`;
    outputs.set(`${scenario.id}.html`, page(scenario.title,
      `<nav><a href="${github('index.md')}">Demo index (GitHub)</a> · <a href="index.md">Local index</a></nav>\n<h1>${escape(scenario.title)}</h1>${planet ? '<section id="planet-zybex-preview" aria-label="Planet Zybex background preview"></section><details id="demo-checks"><summary>Browser checks and captured frames</summary>' : ''}${animation ? '<section id="animation-player" aria-label="Live AMOS demo"></section><details id="demo-checks"><summary>Browser checks and captured frames</summary>' : ''}${game ? '<style>#play-game{display:block;background:#c71920;color:white;border:0;border-radius:.6rem;padding:1.1rem 2.5rem;font-size:2rem;font-weight:800;box-shadow:0 4px 0 #830d12}#play-game:hover{background:#a81219}#play-game:focus-visible{outline:4px solid #17202a;outline-offset:4px}#play-game:disabled{opacity:.65}#demo-checks{margin-top:2rem}#demo-checks>summary{cursor:pointer;font-size:1.15rem}</style><button id="play-game" type="button">Play Game</button><p id="play-status" role="status" aria-live="polite">Start playing with sound and fullscreen. Escape leaves fullscreen.</p><section id="game-player" aria-label="Live game"></section><details id="demo-checks"><summary>Browser checks and captured frames</summary>' : ''}<p>${escape(scenario.description)}</p><p>Run the same scenario and assertions as the browser test suite. ${scenario.capturedFrames === false ? 'Inspect the data controls and byte results below.' : 'Select a captured frame to inspect it.'}</p><button id="run-demo" type="button">Run demo</button><span id="status" role="status" aria-live="polite">Ready</span><select id="frames" aria-label="Captured frame" hidden></select><label${scenario.capturedFrames === false ? ' hidden' : ''}>Zoom <select id="zoom"><option value="1">1×</option><option value="2" selected>2×</option><option value="4">4×</option><option value="8">8×</option></select></label><section id="frame-view"><div class="amos-fullscreen-toolbar"><button id="frame-fullscreen" hidden>Fullscreen</button><span id="frame-fullscreen-status" role="status"></span></div><div id="stage"></div></section><style>#stage canvas,#stage img{max-width:none;min-width:0}</style><pre id="results" aria-label="Test results"></pre>${game || animation || planet ? '</details>' : ''}\n` +
      script(browserSource) + script(fullscreenSource) + script(planet
        ? `{ const config = ${config}; (${require('./planetZybexPreview')})(config.argument); (${installDemo.toString()})(config); }`
        : animation
        ? `{ const config = ${config}; (${require('./anim5Player')})(config.argument); (${installDemo.toString()})(config); }`
        : `(${installDemo.toString()})(${config});`)));
    if(scenario.id==='planet-zybex-game'){
      const generated=outputs.get(`${scenario.id}.html`),start=generated.indexOf(`<p>${escape(scenario.description)}</p>`),end=generated.indexOf('<script>',start);
      if(start<0||end<0)throw Error('Missing Zybex verification markup');
      const zybexRoot=path.join(root,'examples/PlanetZybex/current');
      const zybexSource=fs.readFileSync(path.join(zybexRoot,'Zybex.AMOS'));
      const zybexOptions={ title:'Planet Zybex',slowdown:2,fire:['KeyZ'],assets:loadAssets(path.join(zybexRoot,'manifest.json')) };
      const app=buildGamePage(zybexSource,zybexOptions);
      const debug=buildGamePage(zybexSource,{...zybexOptions,title:'Planet Zybex — Debug',debug:true});
      const debugNavigation=`<nav><a href="${github('index.md')}">Demo index (GitHub)</a> · <a href="index.md">Local index</a> · <a href="${preview('planet-zybex-game.html')}">Regular Planet Zybex</a></nav>`;
      outputs.set('planet-zybex-game-debug.html',debug.replace('<h1>','<style>nav a{color:#9bc9ff}</style>'+debugNavigation+'<h1>'));
      const navigation=`<nav><a href="${github('index.md')}">Demo index (GitHub)</a> · <a href="index.md">Local index</a> · <a href="${preview('planet-zybex.html')}">Development previews</a> · <a href="${preview('planet-zybex-game-debug.html')}">Play debug version</a></nav>`;
      outputs.set(`${scenario.id}.html`,app.replace('<h1>','<style>nav a{color:#9bc9ff}#demo-checks{margin-top:2rem}#stage{overflow:auto;max-height:65vh}#stage canvas,#stage img{max-width:none;min-width:0}#results{white-space:pre-wrap;overflow-wrap:anywhere;max-height:32rem;overflow:auto}</style>'+navigation+'<h1>').replace('</body>',()=>
        '<details id="demo-checks"><summary>Browser checks and captured frames</summary>'+generated.slice(start,end)+'</details>'+script(`(${installDemo.toString()})({...${config},externalLauncher:true});`)+'</body>'));
    }
  }
  const tutorial = require('./build_tutorial').buildTutorial({ repository: true });
  for (const [name, content] of tutorial.outputs) outputs.set(name, content);
  const compilerExamples = require('./build_compiler_examples').buildCompilerExamples({ repository: true });
  for (const [name, source] of compilerExamples.outputs) outputs.set(name, source);
  const amcafExamples = require('./build_amcaf_examples').buildAmcafExamples({repository:true});
  for(const [name,content] of amcafExamples.outputs)outputs.set(name,content);
  const rollerRoot = path.join(root, 'examples/Roller2/current');
  const debugPage = buildGamePage(fs.readFileSync(path.join(rollerRoot, 'Roller II.AMOS')), {
    title: 'Roller II — Debug', debug: true, fire: ['ControlLeft', 'ControlRight'],
    assets: loadAssets(path.join(rollerRoot, 'manifest.json'), 'RII:')
  });
  const navigation = `<nav><a href="${github('index.md')}">Demo index (GitHub)</a> · <a href="index.md">Local index</a> · <a href="${preview('roller2-game.html')}">Regular Roller II</a></nav>`;
  outputs.set('roller2-game-debug.html', debugPage.replace('<h1>', '<style>nav a{color:#9bc9ff}</style>' + navigation + '<h1>'));
  outputs.set('roller2-game.html', outputs.get('roller2-game.html').replace('</nav>', ` · <a href="${preview('roller2-game-debug.html')}">Play debug version</a></nav>`));
  let interactive = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const programs = { 'examples/compiled-demo.js': 'Test21.AMOS', 'examples/compiled-graphics.js': 'Graphics.AMOS', 'examples/compiled-bobs.js': 'Bobs.AMOS' };
  interactive = interactive.replace(/<script src="([^"]+)"><\/script>/g, (_, filename) => script(programs[filename]
    ? new Transpiler(fs.readFileSync(path.join(directory, 'examples', programs[filename]))).toModule() + '\n'
    : fs.readFileSync(path.join(root, filename), 'utf8')));
  interactive = interactive.replace(/^[ \t]*<p data-demo-index>.*?<\/p>\r?\n/m, '');
  interactive = interactive.replace('<h1>AMOScript</h1>', `<nav><a href="${github('index.md')}">Demo index (GitHub)</a> · <a href="index.md">Local index</a></nav><h1>Interactive AMOS programs</h1><p>Control flow, shapes/text, bank images, flipping/masks, buffered Bobs, collisions, keyboard/mouse input, program switching and Stop.</p>`);
  interactive = interactive.replace('  <pre id="output"', '  <pre id="input-state" aria-label="Live program and mouse state"></pre>\n  <pre id="output"');
  interactive = interactive.replace('</body>', script(`setInterval(() => { if (AMOS.state) document.getElementById('input-state').textContent = JSON.stringify({waiting:AMOS.state.waiting,stopped:AMOS.state.stopped,halted:AMOS.state.halted,mouse:AMOS.state.input.mouse},null,2); },100);`) + '</body>');
  outputs.set('programs.html', interactive);
  for (const [name, content] of require('./build_asm').pages()) outputs.set(name, content);
  const cards = scenarios.map(scenario => ({ file: `${scenario.id}.html`, title: scenario.title, description: scenario.description }));
  cards.push({file:'shared-runtime.html',title:'Shared runtime and linked programs',description:'Loads adjacent libamoscript.js once, then runs two synthetic programs with WebGL. Keep both output files together.'});
  cards.push({ file: 'minimal-runtime.html', title: 'Minimal runtime and linked programs',
    description: 'Two programs share a single embedded runtime. Neither uses AMOS 3D, so the compiler omits it.' });
  for(const suffix of ['', '-debug', '-configured'])cards.push({file:'system-memory-read'+suffix+'.html',title:'AmigaOS system memory '+(suffix||'diagnostic'),description:'Synthetic Exec version read: actionable missing-profile error, debug metadata, and explicit Exec 40 configuration.'});
  cards.push({ file: 'programs.html', title: 'Interactive programs, input and lifecycle', description: 'Control flow, graphics, image banks, Bobs/collisions, keyboard/mouse, switching and Stop.' });
  cards.push({ file: 'roller2-game-debug.html', title: 'Roller II — full game with debug enabled', description: 'The full current game and assets with a Debug menu for downloading modified session files and inspecting source errors. Play retains the original intro; no verification replay is required.' });
  cards.push({ file: 'planet-zybex-game-debug.html', title: 'Planet Zybex — full game with debug enabled', description: 'The current game and assets at half speed, with a Debug menu for source error logs and modified session-file downloads. Use the speed selector to adjust pacing.' });
  cards.push({file:'amcaf-drums.html',title:'AMCAF drums — live Anim harness',description:'Six original Protracker1 drum sequences and its embedded sprites on a declared synthetic scheduler. Anim plays live with WebGL; the recovered music module has no effect-8 drum cues.'});
  cards.push({file:'amcaf-hawkeye.html',title:'AMCAF Hawkeye — packed music preview',description:'The original packed MOD in a declared compiled harness, with voice disable/re-enable, Stop/Resume, sound and fullscreen. The original Protracker2 visualizer also runs; the first version also runs with recovered 4 spirits playback.'});
  cards.push({file:'amcaf-examples.md',title:'AMCAF — original example collection',description:'Twelve original AMCAF programs with sources, bundled assets and explicit build/runtime status. The original quick-maths mouse demo and both Protracker interfaces run; the catalogue records the remaining blockers.'});
  cards.push({ file: 'tutorial.md', title: 'AMOS Tutorial — original examples', description: 'Browse all 43 supplied program files by topic, with standalone debug pages, bundled assets and explicit compilation blockers.' });
  cards.push({ file: 'compiler-examples.md', title: 'AMOS Compiler Examples — 19 original programs', description: 'Browse standalone builds of the original compiler examples, including cubes, fractals, stars and GALAX. Supplied graphics and Galax banks are embedded; debug pages expose remaining runtime limits.' });
  cards.push({ file: 'asm-intro.html', title: 'ASM — Das Spiel: original intro', description: 'Choose music and difficulty, watch the animated logo and original title sequence with MOD sound and a HAM picture. WebGL/fullscreen limited demo intro, including the HAM title.' });
  cards.push({ file: 'asm-intro-debug.html', title: 'ASM intro — debug preview', description: 'The same complete original intro with source errors and modified session-file downloads. Stops cleanly at the uncompiled ASM.Main transition.' });
  cards.push({file:'asm-room1.html',title:'ASM — direct room 1 (WebGL)',description:'Start the main game without the intro. JOY edition and debug menu. All 23 room assets included; 18 rooms exercised through original puzzle input.'});
  cards.push({ file:'asm-game.html', title:'ASM — Das Spiel: adventure build', description:'The original intro now launches the complete compiled main source. All 23 room assets are bundled, with recovered art from older disks. An input-only replay visits 18 rooms and solves the original door/key puzzles. Includes the device keyboard widget; full quest completion remains open.' });
  cards.push({ file:'asm-game-debug.html', title:'ASM main — debug build', description:'The first-room application with caught source errors and modified session-file downloads. Native intro, edition selection, font and RAM-file transfer into the main game.' });
  for(const entry of cards)if(entry.file.startsWith('asm-')){entry.title='ASM — limited demo: '+entry.title.replace(/^ASM\s*(?:—\s*)?/,'').replace(/^limited demo:\s*/i,'');entry.description='Limited demo of ASM — Das Spiel, restricted to rooms 1–5. Later-room assets are excluded; play ends cleanly before entering another room. Intro and technical checks are included for this limited build.';}
  const games = ['wonderland-game.html', 'roller2-game.html', 'planet-zybex-game.html'];
  const showcases = [ 'amcaf-examples.md', 'amos-3d.html', 'compiler-examples.md', 'tutorial.md', 'bob-test.html', 'planet-zybex.html', 'screen-slide.html', 'anim5.html', 'tunnel.html', 'tracker.html', 'roller2-music-vm.html', 'programs.html'];
  const featured = {
    'amos-3d.html': { title: 'AMOS 3D — car and hero', description: 'Watch the car sequence and a rotating hero in an added demo loop, or select the original static hero ending. Includes pause/resume and fullscreen. The sprite intro is excluded; rendering uses a documented portable profile.' },
    'bob-test.html': { title: 'BobTest — 64 bouncing objects', description: 'Run the original BobTest program with WebGL, pause/resume, restart and fullscreen. Press a key to start its 500-frame run.' },
    'planet-zybex.html': { title: 'Planet Zybex — development previews', description: 'Explore all seven level backgrounds, ship controls, animation, enemies and allocation fixtures. The full game has its own Play Game page above.' },
    'planet-zybex-game.html': {title:'Planet Zybex',description:'Play the shooter with sound, fullscreen, keyboard/Gamepad and optional touch controls. Three AMOS docking copy fixes preserve the vertical viewport. Tested through both docking sequences, level-3 entry, GAME OVER and a fresh game; later progression remains in development.'},
    'screen-slide.html': { title: 'Roller II sliding-screen intro', description: 'Play both original RolIntrIdee2 intros live, with fullscreen, pause/resume and optional sample sound. Watch the screens slide in from above and below.' },
    'anim5.html': { title: 'Logoanim sphere intro', description: 'Watch the original sphere animation and logo sequence play live. Choose either original version, pause, resume, restart or enter fullscreen.' },
    'wonderland-game.html': { title: 'Dithell’s Wonderland', description: 'Play the original game with keyboard or Gamepad controls, fullscreen and optional sound. Switch between WebGL2 and Canvas presentation.' },
    'roller2-game.html': { title: 'Roller II', description: 'Play the original puzzle game with music, keyboard/Gamepad and fullscreen. Includes the AMOS source fix for the level-3 time-bonus crash and the restored score image. Tested through the level-3 warp, game over, scores and a fresh game.' },
    'tunnel.html': { title: 'Tunnel animation', description: 'Watch the original animated icons, pause or step frames, and choose an IFF background. The original supplied icon bank and IFF background are included.' },
    'tracker.html': { title: 'Roller II MOD player', description: 'Listen to the original title music with Play, Pause/Resume and Stop controls.' },
    'roller2-music-vm.html': { title: 'Roller II end tunes', description: 'Play the original game-over and victory music, then run the original volume fade-out.' },
    'programs.html': { title: 'Interactive AMOS examples', description: 'Try compiled examples with graphics, image banks, moving objects, keyboard/mouse input and program switching.' }
  };
  const card = entry => {
    const item = featured[entry.file] || entry;
    const action = entry.file.endsWith('.md') ? 'Browse collection' : games.includes(entry.file) ? 'Play game' : 'Run demo';
    return `### ${markdownText(item.title)}

${markdownText(item.description)}

${link(action, destination(entry.file))} · ${link('Local file', entry.file)}${['roller2-game.html','planet-zybex-game.html'].includes(entry.file) ? ' · '+link('Debug version',preview(entry.file.replace('.html','-debug.html'))) : ''}
`;
  };
  const group = files => files.map(file => cards.find(entry => entry.file === file)).filter(Boolean).map(card).join('\n');
  const limited=cards.filter(entry=>entry.file.startsWith('asm-'));
  const technical = cards.filter(entry => !entry.file.startsWith('asm-') && !games.includes(entry.file) && !showcases.includes(entry.file));
  outputs.set('index.md', `# AMOScript demos

Play original AMOS games in your browser, or explore animation, music and interactive examples. Share this GitHub page directly; only runnable HTML pages use HTML Preview.

[Games](#play-the-games) · [More to explore](#more-to-explore) · [Technical checks](#technical-checks) · [Project and quick start](../README.md) · [Build your own game page](../docs/game-webpage-tutorial.md)

## Play the games

These demos run complete original programs; each page explains its tested paths and current limits. Enable sound and fullscreen through the page controls.

${group(games)}
## More to explore

${group(showcases)}
## Technical checks

<details>
<summary>Compiler and runtime checks (${technical.length} demos)</summary>

Individual commands, bounded game fixtures and rendering checks for development. Every browser test remains available here.

${technical.map(card).join('\n')}
</details>

## Limited demos

<details>
<summary>ASM — Das Spiel: limited demo of rooms 1–5</summary>

${limited.map(card).join('\n')}
</details>

HTML pages embed scripts and prepared fixtures except the shared-runtime example, which loads the adjacent libamoscript.js. Open locally after cloning or use HTML Preview to run from GitHub; no server, Node or asset downloads are needed. WebGL requires WebGL2. Browser writes are volatile unless a demo explicitly says otherwise.
`);
  outputs.set('manifest.json', JSON.stringify({ version: 1, scenarios: cards.map(card => ({ ...card, preview: destination(card.file) })) }, null, 2) + '\n');
  return syncDemoFiles(outputs, { check, directory });
}

// Output comparison is independent of compilation. Check mode must never
// create a missing directory or repair an existing stale page.
function syncDemoFiles(outputs, { check, directory }) {
  const stale = [];
  if (!check) fs.mkdirSync(path.join(directory, 'demos'), { recursive: true });
  for (const [name, source] of outputs) {
    const filename = path.join(directory, 'demos', name);
    if (!check) fs.writeFileSync(filename, source);
    else {
      let existing; try { existing = fs.readFileSync(filename, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (existing !== source) stale.push(`demos/${name}`);
    }
  }
  return stale;
}

module.exports = { buildBrowserDemos, syncDemoFiles };
