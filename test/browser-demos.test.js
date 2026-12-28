/* jshint esversion: 6 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { scenarios } = require('./helpers/browserScenarios');
const { syncDemoFiles } = require('../tools/build_browser_demos');

test('browser demos: catalogue covers every shared scenario with self-contained HTML and preview links', () => {
  const root = path.join(__dirname, '../demos'), manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
  assert.deepStrictEqual(manifest.scenarios.map(scenario => scenario.file), [...scenarios.map(scenario => `${scenario.id}.html`), 'shared-runtime.html', 'minimal-runtime.html', 'system-memory-read.html', 'system-memory-read-debug.html', 'system-memory-read-configured.html', 'programs.html', 'roller2-game-debug.html', 'planet-zybex-game-debug.html', 'amcaf-drums.html', 'amcaf-hawkeye.html', 'amcaf-examples.md', 'tutorial.md', 'compiler-examples.md', 'asm-intro.html', 'asm-intro-debug.html', 'asm-room1.html', 'asm-game.html', 'asm-game-debug.html']);
  const index = fs.readFileSync(path.join(root, 'index.md'), 'utf8');
  assert.ok(index.indexOf('## Play the games') < index.indexOf('## Technical checks'));
  assert.match(index, /<details>\n<summary>Compiler and runtime checks/);
  assert.doesNotMatch(index, /<details[^>]*\bopen\b/);
  for (const entry of manifest.scenarios) {
    assert.strictEqual(entry.preview, require('../tools/demoLinks').destination(entry.file));
    assert.ok(index.includes(entry.preview));
    if(entry.file.endsWith('.md'))continue;
    const html = fs.readFileSync(path.join(root, entry.file), 'utf8');
    if(entry.file==='shared-runtime.html'){assert.match(html,/<script src="libamoscript.js"><\/script>/);assert.doesNotMatch(html.replace('<script src="libamoscript.js"></script>',''),/<script[^>]+src=|<link[^>]+href=/i);}else assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=/i, `${entry.file} embeds dependencies`);
    if (['roller2-game.html', 'wonderland-game.html', 'planet-zybex-game.html'].includes(entry.file)) {
      assert.match(html, /<button id="play-game" type="button">Play Game<\/button>/);
      assert.ok(html.indexOf('id="play-game"') < html.indexOf('id="demo-checks"'));
      assert.match(html, /<details id="demo-checks"><summary>Browser checks and captured frames/);
      assert.doesNotMatch(html, /<details id="demo-checks"[^>]*\bopen\b/);
    }
    if (['anim5.html', 'screen-slide.html', 'bob-test.html', 'amos-3d.html'].includes(entry.file)) {
      assert.ok(html.indexOf('id="animation-player"') < html.indexOf('id="demo-checks"'));
      assert.match(html, /Play Animation/);
      assert.match(html, /<details id="demo-checks"><summary>Browser checks and captured frames/);
      assert.doesNotMatch(html, /<details id="demo-checks"[^>]*\bopen\b/);
    }
    if (entry.file === 'joy-source1.html') {
      assert.ok(html.indexOf('id="animation-player"') < html.indexOf('id="demo-checks"'));
      assert.match(html, /Open Editor/);
    }
    if (entry.file === 'planet-zybex.html') {
      assert.ok(html.indexOf('id="planet-zybex-preview"') < html.indexOf('id="demo-checks"'));
      assert.doesNotMatch(html, /<button id="play-game"/);
      assert.doesNotMatch(html, /<details id="demo-checks"[^>]*\bopen\b/);
    }
    for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1], { filename: entry.file });
  }
});

test('browser demos: generated check reports missing/stale gallery pages without writes', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'amoscript-gallery-'));
  const outputs = new Map([['index.md', '# Demos'], ['game.html', '<title>Game</title>'], ['libamoscript.js', '/* fixture */']]);
  const check = () => syncDemoFiles(outputs, { directory, check: true });
  const demos = path.join(directory, 'demos');
  try {
    assert.deepStrictEqual(check(), ['demos/index.md', 'demos/game.html', 'demos/libamoscript.js']);
    assert.strictEqual(fs.existsSync(demos), false);
    assert.deepStrictEqual(syncDemoFiles(outputs, { directory, check: false }), []);
    assert.deepStrictEqual(check(), []);
    fs.writeFileSync(path.join(demos, 'game.html'), 'stale gallery');
    fs.unlinkSync(path.join(demos, 'libamoscript.js'));
    assert.deepStrictEqual(check(), ['demos/game.html', 'demos/libamoscript.js']);
    assert.strictEqual(fs.readFileSync(path.join(demos, 'game.html'), 'utf8'), 'stale gallery');
    assert.strictEqual(fs.existsSync(path.join(demos, 'libamoscript.js')), false);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
