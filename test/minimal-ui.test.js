/* jshint esversion: 6 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Transpiler = require('../lib/Transpiler');
const { binary, token: t, integer: n, text, identifier: id, word: w } = require('./helpers/tokens');
const { createFakeTimers } = require('./helpers/fakeTimers');

const minimal = { runtime: 'minimal' };
const proc = name => [t('Procedure'), w(0), w(0), w(0), w(0), id(name)];
const entry = binary([[t('Wait Key')], [t('End')], proc('unused'), [t('End Proc')]]);

function load(source, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(source, { module, ...globals });
  return module.exports;
}

test('Minimal UI: unused factories and named callbacks disappear while driver input and cleanup remain', () => {
  const compiler = new Transpiler(entry);
  const full = compiler.toModule(), small = compiler.toModule(minimal);
  for (const name of ['arrayReferences', 'interface', 'interfaceExecution', 'resourceScreen',
    'menuBank', 'menuGraphics', 'menuLayout', 'menus']) {
    const factory = require('../lib/amos/' + name).toString();
    assert(full.includes(factory), name);
    assert(!small.includes(factory), name);
  }
  assert(full.includes('menuProcedures=Object.fromEntries'));
  assert(!small.includes('menuProcedures=Object.fromEntries'));
  const shared = load(compiler.toModule({ runtime: 'shared' }), { AMOS_RUNTIME: load(Transpiler.runtimeSource()) });
  const clock = createFakeTimers(4), p = load(small)(clock);
  for (const create of [load(full), shared]) {
    const host = create(clock);
    for (const method of ['arrayReference', 'interfaceArrayRead', 'dialogOpen', 'dialogRun',
      'dialogChannels', 'resourceScreenOpen', 'menuCommand', 'menuSnapshot', 'setMenuHandlers']) {
      assert.equal(typeof host[method], 'function', method);
      assert(!(method in p), method);
    }
    host.stop();
  }
  p.tick(50);
  assert.equal(p.state.waiting, 'key');
  p.stop();
  p.resume();
  p.sendKey('a');
  clock.tick(40);
  assert(p.state.halted);
  assert.equal(clock.pending(), 0);
});

test('Minimal UI: ordinary arrays, Array references and Interface channels select separate units', () => {
  const element = [id('a'), t('('), n(2), t(')')];
  const dim = [t('Dim'), ...element];
  assert.deepEqual(new Transpiler(binary([dim])).runtimeReport().features, []);
  const arrays = new Transpiler(binary([dim, [id('p'), t('='), w(0x25c0), t('('), ...element, t(')')]]));
  assert.deepEqual(arrays.runtimeReport().features, ['array-references']);
  const p = load(arrays.toModule(minimal))(createFakeTimers());
  p.tick(10);
  assert.equal(p.interfaceArraySize(p.state.variables.int_p), 2);
  assert(!('dialogOpen' in p));

  const dialog = new Transpiler(binary([[t('Dialog Open'), n(1), t(','), text('EX;')],
    [t('Vdialog'), t('('), n(1), t(','), n(0), t(')'), t('='), n(7)], [t('Wait Key')]]));
  assert.deepEqual(dialog.runtimeReport().programs[0].features,
    [{ id: 'interface', methods: ['dialogOpen', 'setDialogVariable'] }]);
  const q = load(dialog.toModule(minimal))(createFakeTimers());
  q.tick(10);
  assert.equal(q.dialogVariable('number', 1, 0), 7);
  for (const method of ['dialogRun', 'arrayReference', 'resourceScreenOpen']) assert(!(method in q));
  q.stop();
});

test('Minimal UI: Dialog Run alone retains channels and array access for a runtime script', () => {
  const compiler = new Transpiler(binary([[id('r'), t('='), t('Dialog Run'), t('('), n(1), t(')')], [t('Wait Key')]]));
  const report = compiler.runtimeReport();
  assert.deepEqual(report.features, ['interface-run']);
  for (const unit of ['array-references', 'interface', 'interface-run']) assert(!report.minimalOmissions.includes(unit));
  for (const unit of ['resource-screen', 'menus']) assert(report.minimalOmissions.includes(unit));
  const p = load(compiler.toModule(minimal))(createFakeTimers());
  p.dialogOpen(1, 'SV0,0 AS;SV1,9;EX;');
  p.tick(10);
  assert.equal(p.dialogVariable('number', 1, 0), 0);
  assert.equal(p.dialogVariable('number', 1, 1), 9);
  p.stop();
});

test('Minimal UI: Choice and On Menu registration alone retain menus in dormant or live code', () => {
  for (const [lines, method] of [
    [[[t('End')], proc('unused'), [id('x'), t('='), t('Choice')], [t('End Proc')]], 'menuChoice'],
    [[[t('On Menu'), t('Proc'), id('handler')], [t('End')], proc('handler'), [t('End Proc')]], 'setMenuHandlers'],
    [[[t('On Menu'), t('Goto'), n(1)], [id('1', 0x0c), t('End')]], 'setMenuHandlers']
  ]) {
    const compiler = new Transpiler(binary(lines));
    assert.deepEqual(compiler.runtimeReport().programs[0].features, [{ id: 'menus', methods: [method] }]);
    const p = load(compiler.toModule(minimal))(createFakeTimers(4));
    p.tick(20);
    assert.equal(p.menuSnapshot().active, false);
    p.stop();
  }
});

test('Minimal UI: linked-only graphical menu callbacks animate like full builds and release their wakes', () => {
  const compiler = new Transpiler(entry);
  const targets = new Map([['tutorial', fs.readFileSync(require.resolve('../examples/Tutorial/Tutorials/Menus/Menus_7.AMOS'))]]);
  function exercise(options) {
    const source = compiler.toLinkedModule(targets, options);
    if (!options.minify) assert.equal(source.match(/menuProcedures=Object.fromEntries/g).length, 2);
    const bundle = load(source), clock = createFakeTimers(4);
    const main = bundle.create(clock), p = bundle.linked.tutorial(clock);
    p.tick(1000);
    const hover = (x, y) => {
      p.setMouse(p.display.coordinate('X Hard', 0, x), p.display.coordinate('Y Hard', 0, y), 2);
      clock.tick(40);
    };
    hover(4, 4);
    const item = p.menuSnapshot().visible[0][0];
    hover(item.left + 2, item.top + 2);
    const before = p.state.variables.int_n;
    clock.tick(100);
    assert.notEqual(p.state.variables.int_n, before);
    assert.equal(main.menuSnapshot().active, false);
    const result = [before, p.state.variables.int_n, p.dataRegister(0), p.dataRegister(1)];
    p.stop();
    main.stop();
    assert.equal(clock.pending(), 0);
    return result;
  }
  const expected = exercise({});
  assert.deepEqual(exercise(minimal), expected);
  assert.deepEqual(exercise({ ...minimal, minify: true, debug: false, optimize: true }), expected);
  assert(!compiler.toModule(minimal).includes('menuProcedures=Object.fromEntries'));
});
