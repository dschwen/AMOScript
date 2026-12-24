/* jshint esversion: 6 */
'use strict';

const fontFactory = typeof module === 'object' && module.exports ? require('./font') : globalThis.AMOS_FONT;
const chipMemoryClass = typeof module === 'object' && module.exports ? require('../display/model/ChipMemory') : globalThis.AMOS_CHIP_MEMORY;
const frameStateModel = typeof module === 'object' && module.exports ? require('../display/model/frameState') : globalThis.AMOS_FRAME_STATE;
const staticFrameFactory = typeof module === 'object' && module.exports ? require('../display/model/staticFrame') : globalThis.AMOS_STATIC_FRAME;
const planarBridgeFactory = typeof module === 'object' && module.exports ? require('../display/model/physicalBridge') : globalThis.AMOS_PLANAR_BRIDGE;
const referenceRenderer = typeof module === 'object' && module.exports ? require('../display/reference/render') : globalThis.AMOS_REFERENCE_RENDERER;
const colorModel = typeof module === 'object' && module.exports ? require('../display/model/color') : globalThis.AMOS_COLOR_MODEL;
const spriteModel = typeof module === 'object' && module.exports ? require('../display/reference/sprites') : globalThis.AMOS_SPRITE_MODEL;
const copperBuilder = typeof module === 'object' && module.exports ? require('../display/copper/builder') : globalThis.AMOS_COPPER_BUILDER;
const copperInterpreter = typeof module === 'object' && module.exports ? require('../display/copper/interpreter') : globalThis.AMOS_COPPER_INTERPRETER;

// Indexed pixels are authoritative for both graphics and rasterized text.
function createDisplay(options = {}) {
  const font = options.font || fontFactory();
  // Portable, preloaded bitmap fonts, with optional per-character advances.
  // Host disk/font APIs stay out
  // of indexed rendering; enumeration snapshots owned bytes before selection.
  let discFonts = null;
  const graphicsFonts = new WeakMap();
  const printFonts = new WeakMap();
  function graphicsFont(target = screen()) {
    const selected = graphicsFonts.get(target);
    return selected && selected.source ? selected.source() : selected;
  }
  function setGraphicsFontSource(source) { source(); graphicsFonts.set(screen(), { source }); }
  function setPrintFontSource(source) { source(); printFonts.set(screen(), source); }
  function currentGraphicsFont() {
    const selected = graphicsFont();
    if (selected) return selected;
    const data = new Uint8Array(2048);
    for (let code=0;code<256;code++) for(let y=0;y<8;y++) for(let x=0;x<8;x++) if(font[code*8+y]&(1<<x))data[code*8+y]|=0x80>>x;
    return {name:'AMOS portable',width:8,height:8,baseline:7,rowBytes:1,data};
  }
  function changeNamedFont(name,height=8,style=0) {
    if (typeof name !== 'string' || !Number.isInteger(height) || !Number.isInteger(style)) throw Error('Invalid named font request');
    if (discFonts == null) getDiscFonts();
    const normalize = value => (value.toLowerCase().endsWith('.font') ? value.toLowerCase() : value.toLowerCase()+'.font');
    const selected = discFonts.find(entry => normalize(entry.name) === normalize(name) && entry.height === height);
    if (!selected || style) throw Error('Named font is unavailable in the preloaded font catalogue');
    graphicsFonts.set(screen(), selected);
  }
  function getDiscFonts() {
    const provided = options.diskFonts;
    const supplied = provided == null ? [] : provided;
    if (!Array.isArray(supplied) || supplied.length > 128) throw new Error('Invalid disk font catalogue');
    const next = Array.from({ length: supplied.length }, (_, index) => {
      const entry = supplied[index];
      if (!entry) throw new Error('Invalid disk font bitmap');
      const { name, width, height, baseline, data } = entry;
      if (typeof name !== 'string' || !name.length || name.length > 255 ||
          !Number.isInteger(width) || width < 1 || width > 16 ||
          !Number.isInteger(height) || height < 1 || height > 32 ||
          !Number.isInteger(baseline) || baseline < 0 || baseline >= height ||
          Object.prototype.toString.call(data) !== '[object Uint8Array]' ||
          data.length !== 256 * height * Math.ceil(width / 8)) throw new Error('Invalid disk font bitmap');
      const advances = entry.advances;
      if (advances != null && (!Array.isArray(advances) || advances.length !== 256 ||
          Array.from(advances).some(value => !Number.isInteger(value) || value < 0 || value > 32))) throw new Error('Invalid disk font advances');
      return { name, width, height, baseline, rowBytes: Math.ceil(width / 8), data: new Uint8Array(data), advances: advances == null ? null : advances.slice() };
    });
    discFonts = next;
  }
  function setFont(index) {
    whole(index); const target = screen();
    if (index < 0) throw new Error('Invalid font number');
    if (index === 0) { graphicsFonts.delete(target); return; }
    if (discFonts == null) throw new Error('Fonts not examined: use Get Disc Fonts first');
    if (index > discFonts.length) throw new Error('Font not defined: provide a preloaded diskFonts bitmap catalogue');
    graphicsFonts.set(target, discFonts[index - 1]);
  }
  function fontName(index) {
    whole(index);
    if (index < 0) throw new Error('Invalid font number');
    if (discFonts == null) throw new Error('Fonts not examined: use Get Disc Fonts first');
    const entry = discFonts[index - 1];
    if (!entry) return '';
    // Native FnFont returns 38 characters: name at 0, decimal size at 30,
    // and the four-character source at 34. Enumeration owns the snapshot.
    return entry.name.slice(0, 30).padEnd(30, ' ') + String(entry.height).padEnd(4, ' ') + 'Disc';
  }
  const screens = new Map();
  const listeners = new Set();
  const screenListeners = new Set();
  let current = null;
  let version = 0;
  let drawingHooks = null;
  // The native window writer patches one shared mode/parts pair. Only windows
  // with their Writing flag set use it; opening a window resets the pair.
  let writingMode = 0, writingParts = 0;
  let spriteWriter = null;
  let planarBridge = null;
  let autoView = true, presented = null, presentedHardware = null;
  let presentedWindows = null;
  let priorityOrder = [], priorityEnabled = false;
  const rainbows = new Map();
  let palette = [0x000, 0xf80, 0xfff, 0x00f, 0xf00, 0x0f0, 0x080, 0xff0, 0x888, 0x444, 0xaaa, 0x666, 0x0ff, 0xf0f, 0x800, 0x008];

  // Virtual CPU-facing planar addresses are distinct from snapshot DMA memory.
  const bitmapAllocations = new Map();
  let nextBitmapAddress = 0x40000000;
  function bitmapAllocation(target, pixels) {
    let record = bitmapAllocations.get(pixels);
    if (!record) {
      const rowBytes = Math.ceil(target.width / 16) * 2, planeSize = rowBytes * target.height;
      const capacity = planeSize * Math.log2(target.colours), base = nextBitmapAddress;
      if (base + capacity > 0x80000000) throw Error('Bitmap address space exhausted');
      nextBitmapAddress += capacity + 16;
      record = { kind: 'display', base, capacity, rowBytes, planeSize, width: target.width,
        height: target.height, pixels, padding: new Uint8Array(capacity) };
      bitmapAllocations.set(pixels, record);
    }
    return record;
  }
  function planeBase(kind, plane) {
    whole(plane); const target = screen();
    if (plane < 0 || plane >= Math.log2(target.colours)) throw Error('Invalid bitmap plane');
    const record = bitmapAllocation(target, kind === 'Logic' ? target.pixels : target.physicalPixels);
    return record.base + plane * record.planeSize;
  }
  const bitmapMemory = {
    resolve(address, length) {
      for (const [pixels, record] of bitmapAllocations) {
        if (![...screens.values()].some(target => target.pixels === pixels || target.physicalPixels === pixels)) { bitmapAllocations.delete(pixels); continue; }
        if (address >= record.base && address <= record.base + record.capacity && length <= record.capacity - (address - record.base)) return { bank: null, region: record, offset: address - record.base };
      }
      throw Error('Bitmap memory address out of bounds or retired');
    },
    read(record, offset) {
      const plane = Math.floor(offset / record.planeSize), at = offset % record.planeSize;
      const y = Math.floor(at / record.rowBytes), x = (at % record.rowBytes) * 8;
      let value = record.padding[offset];
      for (let bit = 0; bit < 8 && x + bit < record.width; bit++) {
        const mask = 128 >>> bit;
        value = (value & ~mask) | ((record.pixels[y * record.width + x + bit] & (1 << plane)) ? mask : 0);
      }
      return value;
    },
    write(record, offset, value) {
      const plane = Math.floor(offset / record.planeSize), at = offset % record.planeSize;
      const y = Math.floor(at / record.rowBytes), x = (at % record.rowBytes) * 8, mask = 1 << plane;
      record.padding[offset] = value & 255;
      for (let bit = 0; bit < 8 && x + bit < record.width; bit++) {
        const index = y * record.width + x + bit;
        record.pixels[index] = (record.pixels[index] & ~mask) | ((value & (128 >>> bit)) ? mask : 0);
      }
    },
    changed
  };
  function detachDual(target) {
    if (!target) return;
    if (target.dualPartner) target.dualPartner.dualOwner = null;
    if (target.dualOwner) target.dualOwner.dualPartner = null;
    target.dualPartner = target.dualOwner = null;
  }
  function dualPlayfield(first, second) {
    const a = screen(whole(first)), b = screen(whole(second));
    const da = Math.log2(a.colours), db = Math.log2(b.colours);
    if (a === b || a.dualPartner || a.dualOwner || b.dualPartner || b.dualOwner || a.ham || b.ham ||
        a.cloneOwner || b.cloneOwner || a.mode || b.mode || a.width !== b.width || da > 3 || db > 3 || (da !== db && da !== db + 1)) throw Error('Unsupported Dual Playfield pair');
    a.dualPartner = b; b.dualOwner = a; b.hidden = true;
    a.windowed = true; changed(true);
  }
  function changed(viewChange = false) {
    version++;
    if (planarBridge) planarBridge.prune();
    if (viewChange) {
      if (!autoView) return;
      presented = visibleScreen();
      commitWindows();
    }
    listeners.forEach(listener => listener(version));
  }
  function whole(value) {
    if (!Number.isSafeInteger(value)) throw new Error('Display argument must be a safe integer');
    return value;
  }
  function screen(id = current) {
    const result = screens.get(id);
    if (!result) throw new Error(`Screen ${id} is not open`);
    return result;
  }
  function colourIndex(value, target = screen()) {
    if (!Number.isInteger(value) || value < 0 || value >= target.colours) throw new Error('Invalid colour index');
    return value;
  }
  function registerIndex(value) {
    return whole(value) & 31;
  }
  function visibleScreen() {
    if (priorityEnabled) return priorityOrder.map(id => screens.get(id)).find(target => target && !target.hidden) || null;
    const selected = screens.get(current);
    return selected && !selected.hidden ? selected : Array.from(screens.values()).find(target => !target.hidden) || null;
  }
  function checkClones(target) {
    if (target && Array.from(screens.values()).some(other => other.cloneOwner === target)) throw new Error('Close screen clones before replacing or closing their owner');
  }
  function open(id, width, height, colours, mode) {
    if (!Number.isInteger(id) || id < 0 || id > 7) throw new Error('Invalid screen number');
    if (!Number.isInteger(width) || width < 1 || width > 1024 || !Number.isInteger(height) || height < 1 || height > 1023) throw new Error('Invalid screen dimensions');
    if (![2, 4, 8, 16, 32, 64, 4096].includes(colours)) throw new Error('Unsupported screen colour mode');
    if (![0, 4, 0x8000, 0x8004].includes(mode)) throw new Error('Unsupported screen resolution mode');
    if ((mode & 0x8000) !== 0 && colours > 16) throw new Error('Hires screens support at most 16 colours');
    checkClones(screens.get(id));
    const ham = colours === 4096;
    colours = ham ? 64 : colours;
    const paper = colours === 2 ? 0 : 1;
    const next = {
      id, width, height, colours, mode, ham, zones: null, hidden: false, cloneOwner: null,
      pixels: new Uint8Array(width * height),
      physicalPixels: null, doubleBuffered: false, autoback: 0, graphicsPlaneMask: 255,
      palette: Array.from({ length: 32 }, (_, i) => palette[i] == null ? 0 : palette[i]),
      hardwareX: 128, hardwareY: 50, spritePriority: 4,
      windowWidth: width, windowHeight: height, offsetX: 0, offsetY: 0, windowed: !!(mode & 4) || Array.from(screens.values()).some(other => other.id !== id && other.windowed),
      pen: colours === 2 ? 1 : 2, paper, ink: colours === 2 ? 1 : 2,
      // Preserve the legacy default until Gr Writing explicitly selects JAM1/2.
      inkBackground: 0, graphicsBackground: paper, graphicsMode: null, inkBorder: 0, linePattern: 65535, linePhase: 15, writingActive: false, textEscape: '', x: 0, y: 0, gx: 0, gy: 0, tabSize: 4,
      columns: Math.floor(width / 8), rows: Math.floor(height / 8), cursorVisible: true
    };
    next.pixels.fill(paper);
    next.physicalPixels = next.pixels;
    detachDual(screens.get(id));
    screens.set(id, next);
    priorityOrder = [id, ...priorityOrder.filter(other => other !== id)];
    current = id;
    writingMode = writingParts = 0;
    screenListeners.forEach(listener => listener());
    changed(true);
    return next;
  }
  function resetDefault() {
    scrollDefinitions.clear();
    // DefRun1 retires the complete display, including clone owners together.
    // Clear committed windows even when Auto View was off; old snapshots own
    // their bytes, while subsequent snapshots must not retain retired screens.
    screens.clear(); rainbows.clear(); priorityOrder = []; priorityEnabled = false;
    presented = presentedHardware = presentedWindows = null; current = null;
    autoView = true; writingMode = writingParts = 0;
    // DefRun1 also restores DefPal, used by subsequent Screen Open calls.
    // Pinned +Interpreter_Config.s profile; native window TAB is four cells.
    palette = [0x000,0xa40,0xfff,0x000,0xf00,0x0f0,0x00f,0x666,
      0x555,0x333,0x733,0x373,0x773,0x337,0x737,0x377, ...Array(16).fill(0)];
    return open(0, 320, 200, 16, 0);
  }
  function select(id) { if (screen(id).cloneOwner) throw new Error('Cannot select a cloned screen'); current = id; changed(true); }
  function close(id) {
    checkClones(screen(id));
    detachDual(screen(id));
    screens.delete(id);
    priorityOrder = priorityOrder.filter(other => other !== id);
    if (current === id) { const next = Array.from(screens.values()).find(target => !target.cloneOwner); current = next ? next.id : null; }
    screenListeners.forEach(listener => listener());
    changed(true);
  }
  function commitWindows() {
    presentedHardware = presented ? { x: presented.hardwareX, y: presented.hardwareY,
      width: presented.width, height: presented.height, mode: presented.mode } : null;
    const targets = priorityEnabled ? priorityOrder.map(id => screens.get(id)).filter(target => target && !target.hidden) :
      priorityOrder.map(id => screens.get(id)).filter(target => target && target.windowed && !target.hidden);
    presentedWindows = targets.length ? targets.map(target => ({ target, x: target.hardwareX, y: target.hardwareY,
      width: target.windowWidth, height: target.windowHeight, offsetX: target.offsetX, offsetY: target.offsetY,
      dual: target.dualPartner ? { target: target.dualPartner, offsetX: target.dualPartner.offsetX, offsetY: target.dualPartner.offsetY } : null,
      priority: priorityEnabled })) : null;
  }
  function screenToFront(id = current) {
    screen(whole(id));
    priorityOrder = [id, ...priorityOrder.filter(other => other !== id)];
    priorityEnabled = true;
    changed(true);
  }
  function screenToBack(id = current) {
    screen(whole(id)); priorityOrder = [...priorityOrder.filter(other => other !== id), id];
    priorityEnabled = true; changed(true);
  }
  function windowGeometry(windows = presentedWindows, standard = options.snapshotStandard) {
    const end = standard === 'NTSC' ? 260 : 310;
    const visible = windows.filter(window => window.y < end && Math.floor(window.height / (window.target.mode & 4 ? 2 : 1)) > 0 && window.y + Math.floor(window.height / (window.target.mode & 4 ? 2 : 1)) > 26);
    const left = Math.min(...windows.map(window => window.x));
    const right = Math.min(454, Math.max(...windows.map(window => Math.min(!!(window.target.mode & 0x8000) ? 448 : 464, window.x + window.width / (!!(window.target.mode & 0x8000) ? 2 : 1)))));
    const top = visible.length ? Math.max(26, Math.min(...visible.map(window => window.y))) : 0;
    const bottom = visible.length ? Math.min(end, Math.max(...visible.map(window => window.y + Math.floor(window.height / (window.target.mode & 4 ? 2 : 1))))) : end;
    return { left, top, right, bottom, end };
  }
  function view() { presented = visibleScreen(); commitWindows(); changed(); }
  function hideScreen(id = current) { screen(whole(id)).hidden = true; changed(true); }
  function showScreen(id = current) { screen(whole(id)).hidden = false; changed(true); }
  function clone(id) {
    whole(id);
    if (id < 0 || id > 7 || screens.has(id)) throw new Error('Invalid or already open clone screen');
    const owner = screen();
    if (owner.doubleBuffered || owner.cloneOwner || owner.dualPartner || owner.dualOwner) throw new Error('Cloning double-buffered screens or clones is not implemented');
    // Static bitmap aliases, with independent display state/palette. A clone is
    // not selectable; drawing continues on the original owner.
    const target = { ...owner, id, cloneOwner: owner, palette: owner.palette.slice(), zones: null };
    screens.set(id, target);
    if (graphicsFonts.has(owner)) graphicsFonts.set(target, graphicsFonts.get(owner));
    priorityOrder = [id, ...priorityOrder.filter(other => other !== id)];
    screenListeners.forEach(listener => listener()); changed(true); return target;
  }
  function setAutoView(enabled) { autoView = enabled; if (enabled) view(); }
  function checkedWindow(target, x = null, y = null, width = null, height = null) {
    [x, y, width, height].filter(value => value != null).forEach(whole);
    const nextX = x == null ? target.hardwareX : x & 0xfff0;
    if (nextX < 96 || nextX > 240) throw new Error('Unsupported Screen Display horizontal placement');
    if (y != null && (y < -4095 || y > 28671)) throw new Error('Unsupported Screen Display vertical placement');
    if ((width != null && (width < 0 || width > 65535)) || (height != null && (height < 0 || height > 65535))) throw new Error('Invalid Screen Display size');
    const hires = !!(target.mode & 0x8000);
    const nextWidth = width == null || !(width & 0xfff0) ? target.windowWidth : Math.min(width & 0xfff0, target.width / (hires ? 2 : 1)) * (hires ? 2 : 1);
    const nextHeight = height == null || height === 0 ? target.windowHeight : Math.min(height, target.height);
    const bottom = (y == null ? target.hardwareY : y) + Math.floor(nextHeight / (target.mode & 4 ? 2 : 1));
    if (nextWidth / (hires ? 2 : 1) < 128 || nextWidth / (hires ? 2 : 1) > 384 ||
        nextX + nextWidth / (hires ? 2 : 1) < 256 || bottom > 28671) throw new Error('Unsupported Screen Display window');
    return { x: nextX, y: y == null ? target.hardwareY : y, width: nextWidth, height: nextHeight };
  }
  function screenDisplay(id, x = null, y = null, width = null, height = null) {
    const target = screen(whole(id)), next = checkedWindow(target, x, y, width, height);
    target.hardwareX = next.x; target.hardwareY = next.y;
    target.windowWidth = next.width; target.windowHeight = next.height; target.windowed = true;
    changed(true);
  }
  function screenOffset(id, x = null, y = null) {
    const target = screen(whole(id));
    [x, y].filter(value => value != null).forEach(whole);
    if ((x != null && (x < 0 || x >= target.width)) || (y != null && (y < 0 || y >= target.height))) throw new Error('Unsupported Screen Offset outside bitmap');
    if (target.ham && x != null && (x & 15)) throw new Error('HAM fine Screen Offset is not implemented');
    if (x != null) target.offsetX = !!(target.mode & 0x8000) ? x & ~1 : x;
    if (y != null) target.offsetY = y;
    target.windowed = true;
    changed(true);
  }
  function validateAmosScreen(width, height, mode, placement) {
    const limit = options.snapshotStandard === 'NTSC' ? 262 : 312;
    if (mode !== 0 || placement.flags !== 0 || placement.offsetX !== 0 || placement.offsetY !== 0 ||
        (placement.x & ~15) !== 128 || placement.y > 255 || placement.width !== width || placement.height !== height ||
        width < 128 || width > 320 || (width & 15) || height < 1 || height > 256 || placement.y + height < 128 || placement.y + height > limit) {
      throw new Error('Load Iff AMSC placement is not implemented for these fields');
    }
  }
  function defaultIffWindow(id) {
    const target = screen(id);
    if (target.mode !== 0 || target.width !== 320 || target.height <= 256) throw new Error('Unsupported tall IFF window');
    // Existing portable default Y=50, native DefWY2=DefWY-8, and native
    // nonlaced PAL/NTSC exclusive end rows 310/260.
    const y = 42, end = options.snapshotStandard === 'NTSC' ? 260 : 310;
    screenDisplay(id, 128, y, 320, Math.min(target.height, end - y));
  }
  function setRainbow(number, colour, length, red, green, blue, start = 0) {
    [number, colour, length, start].forEach(whole);
    if (number < 0 || number > 3 || colour < 0 || (colour & 31) > 15 || length < 16 || length >= 32700) throw new Error('Invalid Set Rainbow arguments');
    const parse = (text, initial) => {
      if (typeof text !== 'string' || text.length>4096) throw Error('Invalid Rainbow pattern');
      const moves=[];let rest=text;
      while(rest.trim()) {
        const match=/^\s*\(\s*(\d+)\s*,\s*([+-]?\d+)\s*,\s*(\d+)\s*\)/.exec(rest);
        if(!match || moves.length>=128)throw Error('Invalid Rainbow pattern');
        const [speed,step,count]=match.slice(1).map(Number);
        if(speed<1 || speed>32767 || step < -32768 || step>32767 || count>32767)throw Error('Unsupported Rainbow pattern bounds');
        moves.push({speed,step,count});rest=rest.slice(match[0].length);
      }
      return {value:initial,counter:1,speed:0,step:0,left:1,index:0,moves};
    };
    const channels=[parse(red,(start>>8)&15),parse(green,(start>>4)&15),parse(blue,start&15)];
    const colours = new Uint16Array(length);
    for(let row=0;row<length;row++) {
      for(const c of channels) if(c.counter && --c.counter===0) {
        c.counter=c.speed;c.value=(c.value+c.step)&15;
        if(c.left && --c.left===0) {
          const move=c.moves.length?c.moves[c.index++%c.moves.length]:{speed:0,step:0,count:0};
          c.counter=c.speed=move.speed;c.step=move.step;c.left=move.count;
        }
      }
      colours[row]=(channels[0].value<<8)|(channels[1].value<<4)|channels[2].value;
    }
    rainbows.set(number, { colour: colour & 31, colours, base: 0, y: 28, height: 0 }); changed();
  }
  function rainbow(number, base = null, y = null, height = null) {
    const table = rainbows.get(whole(number));
    if (!table) throw new Error('Rainbow is not defined');
    [base, y, height].filter(value => value != null).forEach(whole);
    if ((base != null && base < 0) || (y != null && (y < 0 || y > 65535)) ||
        (height != null && (height < 0 || height > 312))) throw new Error('Unsupported Rainbow placement');
    // Native RainDo stores a word Y; RainA1 clamps it to 28 without a PAL
    // field-end clamp. Parked ranges such as Roller II's Y=380 stay invisible.
    // Wrapped end rows remain outside this bounded profile.
    if (Math.max(28, y == null ? table.y : y) + (height == null ? table.height : height) > 65535) throw new Error('Wrapped Rainbow placement is not implemented');
    if ((height == null ? table.height : height) && options.snapshotStandard === 'NTSC') throw new Error('NTSC rainbow presentation is not implemented');
    if (base != null && base < table.colours.length) table.base = base;
    if (y != null) table.y = Math.max(28, y);
    if (height != null) table.height = height;
    changed();
  }
  function rainbowDel(number = -1) {
    whole(number);
    if (number > 3) throw new Error('Unsupported Rainbow Del number (expected negative or 0..3)');
    if (number < 0) {
      if (!rainbows.size) return;
      rainbows.clear();
    } else if (!rainbows.delete(number)) return;
    changed();
  }
  function rainColour(number, line) {
    const table = rainbows.get(whole(number));
    if (!table || !Number.isInteger(line) || line < 0 || line >= table.colours.length) throw new Error('Rain index out of bounds');
    return table.colours[line];
  }
  function setRain(number, line, rgb) { rainColour(number, line); rainbows.get(number).colours[line] = whole(rgb) & 0xfff; changed(); }
  function activeRainbow(y) {
    for (let number = 0; number < 4; number++) {
      const table = rainbows.get(number);
      if (table && y >= table.y && y < table.y + table.height) return table;
    }
    return null;
  }
  function paletteRows(views) {
    const rows = []; let previous = null;
    const ordered = views.slice().sort((a, b) => a.y - b.y);
    for (let y = 0; y < 312; y++) {
      const view = ordered.slice().reverse().find(view => view.y <= y) || ordered[0], table = activeRainbow(y);
      if (previous && (!table || previous.colour !== table.colour)) rows.push({ y, index: previous.colour, rgb: view.palette[previous.colour] || 0 });
      if (table) rows.push({ y, index: table.colour, rgb: table.colours[(table.base + y - table.y) % table.colours.length] });
      previous = table;
    }
    return rows;
  }
  function doubleBuffer() {
    const target = screen();
    checkClones(target);
    if (target.doubleBuffered) throw new Error('Screen is already double buffered');
    target.pixels = Uint8Array.from(target.physicalPixels);
    target.doubleBuffered = true;
    target.autoback = 2;
    changed();
  }
  function swap(id = null) {
    const targets = id == null ? Array.from(screens.values()) : [screen(id)];
    targets.forEach(target => {
      if (!target.doubleBuffered) return;
      const previous = target.pixels;
      target.pixels = target.physicalPixels;
      target.physicalPixels = previous;
    });
    changed();
  }
  function autoback(mode) {
    if (!Number.isInteger(mode) || mode < 0 || mode > 2) throw new Error('Invalid Autoback mode');
    screen().autoback = mode;
  }
  function withPhysical(target, action) {
    const logical = target.pixels;
    target.pixels = target.physicalPixels;
    try { return action(); } finally { target.pixels = logical; }
  }
  function bufferSelector(kind, id = null) {
    if (kind !== 'Logic' && kind !== 'Physic') throw new Error('Unknown buffer selector');
    if (id == null) return kind === 'Logic' ? ~0x40000000 : -1;
    whole(id);
    return kind === 'Logic' ? (id | 0x80000000) & ~0x40000000 : id | 0xc0000000;
  }
  function resolveBuffer(value) {
    whole(value);
    if (value < -2147483648 || value > 2147483647 || value >= 8) throw new Error('Invalid screen selector');
    const word = (value << 16) >> 16;
    const id = value >= 0 ? value : word < 0 ? current : value & 65535;
    if (id != null && (id < 0 || id > 7)) throw new Error('Invalid screen selector');
    const target = screen(id);
    return { target, pixels: value < 0 && (value & 0x40000000) ? target.physicalPixels : target.pixels };
  }
  function copyScreen(from, to) {
    // GetEc resolves the destination first. These integer selectors are buffer
    // choices, not chip-memory or bank addresses, and never select a screen.
    const destination = resolveBuffer(to), source = resolveBuffer(from);
    if (destination.pixels === source.pixels) return;
    const width = Math.min(source.target.width, destination.target.width);
    const height = Math.min(source.target.height, destination.target.height);
    const planes = Math.min(source.target.colours - 1, destination.target.colours - 1);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const at = y * destination.target.width + x;
      destination.pixels[at] = (destination.pixels[at] & ~planes) | (source.pixels[y * source.target.width + x] & planes);
    }
    changed();
  }
  function copyScreenRectangle(from, x1, y1, xEnd, yEnd, to, x2, y2, minterm=0xc0) {
    whole(minterm);if(minterm<0||minterm>255)throw Error('Invalid Screen Copy minterm');
    const destination = resolveBuffer(to), source = resolveBuffer(from);
    const coordinates = [x1, y1, xEnd, yEnd, x2, y2];
    coordinates.forEach(whole);
    if (coordinates.some(value => value < -32768 || value > 32767)) throw new Error('Screen Copy rectangle coordinates require signed words');
    // Sco0 clips the origins first, then subtracts the adjusted source origin
    // from the exclusive end. Negative destination coordinates thus consume
    // source pixels; negative source coordinates shift the destination.
    if (x1 < 0) { x2 -= x1; x1 = 0; }
    if (y1 < 0) { y2 -= y1; y1 = 0; }
    if (x2 < 0) { x1 -= x2; x2 = 0; }
    if (y2 < 0) { y1 -= y2; y2 = 0; }
    if ([x1, y1, x2, y2].some(value => value > 32767)) throw new Error('Wrapped Screen Copy clipping is not implemented');
    const sw = source.target.width, sh = source.target.height, dw = destination.target.width, dh = destination.target.height;
    const width = Math.min(xEnd, sw) - x1, height = Math.min(yEnd, sh) - y1;
    if (x1 >= sw || y1 >= sh || x2 >= dw || y2 >= dh || width <= 0 || height <= 0) return;
    const columns = Math.min(width, dw - x2), rows = Math.min(height, dh - y2);
    if (minterm===0xc0 && source.pixels === destination.pixels && x1 === x2 && y1 === y2) return;
    // Snapshot raw codes before any write, including aliased clone/self copies.
    // This gives overlap-safe copies without exposing traversal to the host.
    const captured = new Uint8Array(columns * rows);
    for (let y = 0; y < rows; y++) captured.set(source.pixels.subarray((y1 + y) * sw + x1, (y1 + y) * sw + x1 + columns), y * columns);
    const planes = Math.min(source.target.colours - 1, destination.target.colours - 1);
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const at = (y2 + y) * dw + x2 + x;
      const a=captured[y*columns+x],b=destination.pixels[at];
      const result=(minterm&16?~a&~b:0)|(minterm&32?~a&b:0)|(minterm&64?a&~b:0)|(minterm&128?a&b:0);
      destination.pixels[at]=(b&~planes)|(result&planes);
    }
    changed();
  }
  function zoom(from, x1, y1, xEnd, yEnd, to, x2, y2, x2End, y2End) {
    // InZoom uses GetEc source first, then destination, and writes raw planes.
    // It bypasses GfxFunc/Bob/Autoback hooks and never selects either screen.
    const source = resolveBuffer(from), destination = resolveBuffer(to);
    const coordinates = [x1, y1, xEnd, yEnd, x2, y2, x2End, y2End];
    coordinates.forEach(whole);
    if (coordinates.some(value => value < 0 || value > 32767) ||
        x1 >= xEnd || y1 >= yEnd || x2 >= x2End || y2 >= y2End ||
        xEnd > source.target.width || yEnd > source.target.height ||
        x2End > destination.target.width || y2End > destination.target.height) {
      throw new Error('Invalid Zoom rectangle (expected positive in-bitmap extents)');
    }
    const sw = xEnd - x1, sh = yEnd - y1, dw = x2End - x2, dh = y2End - y2;
    if (dw + dh + 2 > 2048) throw new Error('Zoom tables exceed the supported 4 KiB limit');
    // ZooTab chooses the last source cell in each reduction interval, and
    // the first cell in each enlargement interval. Ends are exclusive.
    const samples = (size, count) => Array.from({ length: count }, (_, index) =>
      size > count ? Math.ceil((index + 1) * size / count) - 1 : Math.floor(index * size / count));
    const xs = samples(sw, dw), ys = samples(sh, dh);
    const planes = Math.min(source.target.colours - 1, destination.target.colours - 1);
    // Preserve native column / plane / row traversal for aliased bitmaps.
    // Repeated destination rows reuse the previously fetched source bit.
    for (let x = 0; x < dw; x++) for (let plane = 1; plane <= planes; plane *= 2) {
      let previous = -1, bit = 0;
      for (let y = 0; y < dh; y++) {
        if (ys[y] !== previous) {
          bit = source.pixels[(y1 + ys[y]) * source.target.width + x1 + xs[x]] & plane;
          previous = ys[y];
        }
        const at = (y2 + y) * destination.target.width + x2 + x;
        destination.pixels[at] = (destination.pixels[at] & ~plane) | bit;
      }
    }
    changed();
  }

  function bzoom(from,x1,y1,xEnd,yEnd,to,x2,y2,factor) {
    const source=resolveBuffer(from),destination=resolveBuffer(to);
    [x1,y1,xEnd,yEnd,x2,y2,factor].forEach(whole);
    const horizontal=factor&15,vertical=(factor>>4)&15;
    if(factor<0||factor>255||![1,2,4,8].includes(horizontal)||!vertical)throw Error('Bzoom requires horizontal 1/2/4/8 and vertical 1..15 factors');
    if([x1,y1,xEnd,yEnd,x2,y2].some(value=>value<0||value>4095))throw Error('Bzoom requires coordinates 0..4095');
    x1&=0xff8;xEnd&=0xff8;x2&=0xff0;
    const width=xEnd-x1,height=yEnd-y1,dw=width*horizontal,dh=height*vertical;
    if(width<=0||height<=0||xEnd>source.target.width||yEnd>source.target.height||x2+dw>destination.target.width||y2+dh>destination.target.height)throw Error('Invalid Bzoom rectangle');
    if(source.pixels===destination.pixels)throw Error('Aliased Bzoom is not implemented');
    if(destination.target.colours>source.target.colours)throw Error('Bzoom destination depth exceeds source depth');
    const mask=destination.target.colours-1;
    for(let y=0;y<dh;y++)for(let x=0;x<dw;x++)destination.pixels[(y2+y)*destination.target.width+x2+x]=source.pixels[(y1+Math.floor(y/vertical))*source.target.width+x1+Math.floor(x/horizontal)]&mask;
    changed();
  }

  function interfaceMeasure(value){if(graphicsFonts.has(screen())||screen().textStyle)throw Error('Interface text requires the portable default font without styles');return value.length*8;}
  function interfaceDraw(kind,args){
    const target=screen();
    if(target.linePattern!==65535||target.fillPattern||target.paintBorder||target.graphicsClip)throw Error('Interface drawing requires solid, unclipped default graphics');
    if(kind==='PR')interfaceMeasure(args[2]);
    const painter={GL:draw,GB:bar,GS:box,GP:plot,PR:text}[kind];if(!painter)throw Error('Unsupported Interface drawing primitive');
    const cursor=[target.gx,target.gy],old=clippingGraphics;clippingGraphics=true;
    try{return painter(...args);}finally{[target.gx,target.gy]=cursor;clippingGraphics=old;}
  }
  let clippingGraphics=true, rasterMasks=true, complementGraphics=false;
  function drawing(painter, args) {
    const target=screen();
    if(target.graphicsMode===2&&[plot,draw,drawTo,box,circle,ellipse,text,paint,polyline].includes(painter))throw Error('Complement graphics currently supports solid Bar only');
    if(target.graphicsMode===2&&painter===bar&&(target.fillPattern||target.paintBorder))throw Error('Complement Bar requires solid fill without a border');
    const previousComplement=complementGraphics;complementGraphics=target.graphicsMode===2&&painter===bar;
    const previousClip=clippingGraphics, previousMask=rasterMasks;clippingGraphics=![write,centre,clearLine,clear,clearWindow].includes(painter);
    rasterMasks=![write,centre,clearLine,clear,clearWindow,clearRect].includes(painter);
    try {return drawOwned(painter,args);}finally{clippingGraphics=previousClip;rasterMasks=previousMask;complementGraphics=previousComplement;}
  }
  function drawOwned(painter,args) {
    const target = screen();
    const synchronise = target.autoback === 2 && drawingHooks;
    if (synchronise) drawingHooks.before(target);
    const fields = ['x', 'y', 'gx', 'gy', 'ink', 'linePhase', 'textEscape', 'borderMark', 'zoneMark'];
    const before = fields.map(field => target[field]);
    const result = painter(...args);
    if (target.doubleBuffered && target.autoback !== 0) {
      const after = fields.map(field => target[field]);
      fields.forEach((field, i) => { target[field] = before[i]; });
      try { withPhysical(target, () => painter(...args)); }
      finally { fields.forEach((field, i) => { target[field] = after[i]; }); }
    }
    if (synchronise) drawingHooks.after(target);
    return result;
  }
  const scrollDefinitions = new Map();
  function defineScroll(number,x1,y1,x2,y2,dx,dy) {
    [number,x1,y1,x2,y2,dx,dy].forEach(whole);
    if(number<1 || number>10)throw Error('Invalid scroll number (expected 1..10)');
    const values=[x1,y1,x2,y2,dx,dy].map(value=>(value<<16)>>16);
    if(values[5]===-32768)throw Error('Reserved undefined scroll displacement');
    scrollDefinitions.set(number,Object.freeze(values));
  }
  function scroll(number) {
    whole(number);if(number<1 || number>10)throw Error('Invalid scroll number (expected 1..10)');
    const values=scrollDefinitions.get(number);if(!values)throw Error('Scroll not defined');
    const [x,y,right,bottom,dx,dy]=values,tx=x+dx,ty=y+dy;
    if(tx<-32768 || tx>32767 || ty<-32768 || ty>32767)throw Error('Wrapped scroll destination is not implemented');
    const target=screen(),selector=bufferSelector('Logic',target.id);
    return drawing(()=>copyScreenRectangle(selector,x,y,right,bottom,selector,tx,ty),[]);
  }
  function setColour(index, rgb) {
    const target = screen();
    index = registerIndex(index);
    rgb = whole(rgb) & 0xfff;
    target.palette[index] = rgb;
    changed();
  }
  function setPalette(...values) {
    const target = screen();
    if (values.length > 32) throw new Error('Too many palette colours');
    values.forEach((rgb, index) => { if (rgb != null && ((whole(rgb) << 16) >> 16) >= 0) setColour(index, rgb); });
  }
  function pixel(target, x, y, colour) {
    const clip=clippingGraphics&&target.graphicsClip;if(clip&&(x<clip.left||y<clip.top||x>=clip.right||y>=clip.bottom))return;
    if (x >= 0 && y >= 0 && x < target.width && y < target.height) {
      const at = y * target.width + x, mask = rasterMasks ? target.graphicsPlaneMask : 255;
      target.pixels[at] = (target.pixels[at] & ~mask) | (colour & mask);
    }
  }
  function clear(colour = 0) {
    const target = screen();
    target.pixels.fill(colourIndex(colour, target));
    target.x = target.y = 0;
    changed();
  }
  function clearBitplane(id, plane, x1=0, y1=0, x2=null, y2=null) {
    const target=screen(whole(id));plane=whole(plane);
    if(plane<0||plane>=Math.log2(target.colours))throw Error('Blitter Clear bitplane out of bounds');
    x2=x2==null?target.width:whole(x2);y2=y2==null?target.height:whole(y2);whole(x1);whole(y1);
    if(target.width%16||x1<0||y1<0||x2<0||y2<0||x1>target.width||x2>target.width||y1>target.height||y2>target.height)throw Error('Blitter Clear requires bounded bitmap coordinates');
    const left=Math.floor(x1/16)*16,right=Math.ceil(x2/16)*16,mask=~(1<<plane);
    if(right<=left||y2<=y1)return;
    for(let y=y1;y<y2;y++)for(let x=left;x<right;x++)target.pixels[y*target.width+x]&=mask;
    changed();
  }
  // AMCAF blitter paths write logical planes directly, bypassing AMOS drawing
  // masks, cursors, clip rectangles and Bob/Autoback hooks.
  function turboPlot(x,y,colour){
    const target=screen();whole(x);whole(y);whole(colour);
    if(x<-32768||x>32767||y<-32768||y>32767||target.width%16)throw Error('Turbo Plot requires signed-word coordinates and word-aligned bitmap');
    if(x<0||y<0||x>=target.width||y>=target.height)return;
    target.pixels[y*target.width+x]=colour&(target.colours-1);changed();
  }
  function turboDraw(x1,y1,x2,y2,colour,planes=null){
    const target=screen();[x1,y1,x2,y2,colour].forEach(whole);if(planes!==null)whole(planes);
    if(target.width%16||[x1,x2].some(x=>x<0||x>32767||x>=target.width)||[y1,y2].some(y=>y<0||y>32767||y>=target.height))throw Error('Turbo Draw requires bounded in-bitmap signed-word coordinates');
    const single=planes!==null&&planes<0,mask=(planes===null?target.colours-1:Math.abs(planes))&(target.colours-1),pattern=target.linePattern;
    if(!mask)return;
    if(single&&(pattern!==65535||(colour&mask)!==mask))throw Error('Turbo Draw blitter lines require solid patterns and set colour bits for selected planes');
    if(y2<=y1){[x1,x2]=[x2,x1];[y1,y2]=[y2,y1];}
    const dx=Math.abs(x2-x1),dy=y2-y1,major=Math.max(dx,dy),minor=Math.min(dx,dy),sx=x2>=x1?1:-1;
    if(major>1023||y1*(target.width/8)+Math.floor(x1/16)*2>32767)throw Error('Turbo Draw exceeds bounded blitter line geometry');
    if(single&&!dy)return;
    let error=minor*2-major,x=x1,y=y1,lastY=y1;
    for(let step=0;step<=major;step++){
      const at=y*target.width+x;
      if(single){if(y!==lastY){target.pixels[at]^=mask;lastY=y;}}
      else{const bits=(pattern&(32768>>>(step&15)))?colour&mask:0;target.pixels[at]=(target.pixels[at]&~mask)|bits;}
      if(step===major)break;
      if(error>=0){if(dx>=dy)y++;else x+=sx;error-=major*2;}
      if(dx>=dy)x+=sx;else y++;error+=minor*2;
    }
    changed();
  }
  function fillBitplane(sourceId,sourcePlane,x1=0,y1=0,x2=null,y2=null,targetId=sourceId,targetPlane=sourcePlane){
    const source=screen(whole(sourceId)),target=screen(whole(targetId));whole(sourcePlane);whole(targetPlane);
    if(sourcePlane<0||sourcePlane>=Math.log2(source.colours)||targetPlane<0||targetPlane>=Math.log2(target.colours))throw Error('Blitter Fill bitplane out of bounds');
    x2=x2===null?source.width:whole(x2);y2=y2===null?source.height:whole(y2);whole(x1);whole(y1);
    if(source.width%16||target.width%16||[x1,x2].some(x=>x<0||x>32767||x>source.width||x>target.width)||[y1,y2].some(y=>y<0||y>32767||y>source.height||y>target.height))throw Error('Blitter Fill requires bounded bitmap rectangles');
    const left=Math.floor(x1/16)*16,right=Math.ceil(x2/16)*16,height=y2-y1,words=(right-left)/16;
    if(words<=0||height<=0)return;
    if(words>63||height>1024)throw Error('Blitter Fill exceeds bounded blitter size');
    const sourceBit=1<<sourcePlane,targetBit=1<<targetPlane;
    for(let y=y2-1;y>=y1;y--){let carry=false;for(let x=right-1;x>=left;x--){
      const bit=!!(source.pixels[y*source.width+x]&sourceBit),filled=bit!==carry,at=y*target.width+x;
      target.pixels[at]=(target.pixels[at]&~targetBit)|(filled?targetBit:0);if(bit)carry=!carry;
    }}
    changed();
  }
  function clearRect(colour, x1, y1, x2, y2) {
    const target = screen();
    rectangle(target, x1, y1, x2, y2, colourIndex(colour, target), true);
    changed();
  }
  function ink(colour, background = null, border = null) {
    const target = screen();
    if(colour!=null)target.ink = colourIndex(colour, target);
    if (background != null) target.inkBackground = target.graphicsBackground = colourIndex(background, target);
    if (border != null) target.inkBorder = colourIndex(border, target);
  }
  function grWriting(mode) {
    const target = screen(); whole(mode);
    if (![0,1,2].includes(mode)) throw new Error('Unsupported Gr Writing mode (expected 0, 1 or bounded complement 2)');
    target.graphicsMode = mode;
  }
  /* AMOS pattern resource notice:
   * MIT License
   *
   * Copyright (c) 1992 Europress Software
   * Copyright (c) 2020 Francois Lionet
   *
   * Permission is hereby granted, free of charge, to any person obtaining a copy
   * of this software and associated documentation files (the "Software"), to deal
   * in the Software without restriction, including without limitation the rights
   * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   * copies of the Software, and to permit persons to whom the Software is
   * furnished to do so, subject to the following conditions:
   *
   * The above copyright notice and this permission notice shall be included in all
   * copies or substantial portions of the Software.
   *
   * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   * SOFTWARE.
   */
  // Original +AMOSPro_Mouse.abk: three cursor images and one palette record
  // precede these 35 area patterns (see test/fixtures/tutorial/README.md).
  const defaultPatterns=[{"height":16,"depth":1,"rows":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]},{"height":16,"depth":1,"rows":[43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845]},{"height":16,"depth":1,"rows":[0,0,4112,10280,0,0,257,33410,0,0,4112,10280,0,0,257,33410]},{"height":16,"depth":1,"rows":[514,514,43690,20560,8224,8224,43690,1285,514,514,43690,20560,8224,8224,43690,1285]},{"height":16,"depth":1,"rows":[16448,32896,0,2056,1028,514,0,8224,16448,32896,0,2056,1028,514,0,8224]},{"height":16,"depth":1,"rows":[26118,50886,55512,6168,33153,36273,3123,24576,26118,50886,55512,6168,33153,36273,3123,24576]},{"height":16,"depth":1,"rows":[0,0,1024,0,16,0,32768,0,0,0,1024,0,16,0,32768,0]},{"height":16,"depth":1,"rows":[63736,27756,50886,36751,7967,13878,25443,61937,63736,27756,50886,36751,7967,13878,25443,61937]},{"height":16,"depth":1,"rows":[8640,16160,3100,33917,65095,1312,1760,560,560,536,524,65054,1019,3680,6264,4108]},{"height":16,"depth":1,"rows":[2056,0,43690,0,2056,0,34952,0,2056,0,43690,0,2056,0,34952,0]},{"height":16,"depth":1,"rows":[30583,39064,63736,63736,30583,35209,36751,36751,30583,39064,63736,63736,30583,35209,36751,36751]},{"height":16,"depth":1,"rows":[32896,32896,16705,15934,2056,2056,5140,58339,32896,32896,16705,15934,2056,2056,5140,58339]},{"height":16,"depth":1,"rows":[33153,16962,9252,6168,1542,257,32896,32896,33153,16962,9252,6168,1542,257,32896,32896]},{"height":16,"depth":1,"rows":[61680,61680,61680,61680,3855,3855,3855,3855,61680,61680,61680,61680,3855,3855,3855,3855]},{"height":16,"depth":1,"rows":[2056,7196,15934,32639,65535,32639,15934,7196,2056,7196,15934,32639,65535,32639,15934,7196]},{"height":16,"depth":1,"rows":[4369,8738,17476,65535,34952,17476,8738,65535,4369,8738,17476,65535,34952,17476,8738,65535]},{"height":16,"depth":1,"rows":[257,514,1028,2056,4112,8224,16448,32896,257,514,1028,2056,4112,8224,16448,32896]},{"height":16,"depth":1,"rows":[16962,33153,33153,16962,9252,6168,6168,9252,16962,33153,33153,16962,9252,6168,6168,9252]},{"height":16,"depth":1,"rows":[32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896,32896]},{"height":16,"depth":1,"rows":[65535,0,0,0,0,0,0,0,65535,0,0,0,0,0,0,0]},{"height":16,"depth":1,"rows":[65535,32896,32896,32896,32896,32896,32896,32896,65535,32896,32896,32896,32896,32896,32896,32896]},{"height":16,"depth":1,"rows":[256,512,1024,2048,4096,8192,16384,32768,1,2,4,8,16,32,64,128]},{"height":16,"depth":1,"rows":[896,1792,3584,7168,14336,28672,57344,49153,32771,7,14,28,56,112,224,448]},{"height":16,"depth":1,"rows":[384,576,1056,2064,4104,8196,16386,32769,32769,16386,8196,4104,2064,1056,576,384]},{"height":16,"depth":1,"rows":[32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768,32768]},{"height":16,"depth":1,"rows":[0,0,0,0,0,0,0,0,65535,0,0,0,0,0,0,0]},{"height":16,"depth":1,"rows":[65535,32896,32896,32896,32896,32896,32896,32896,65535,32896,32896,32896,32896,32896,32896,32896]},{"height":16,"depth":1,"rows":[0,17476,0,4369,0,17476,0,4369,0,17476,0,4369,0,17476,0,4369]},{"height":16,"depth":1,"rows":[0,21845,0,21845,0,21845,0,21845,0,21845,0,21845,0,21845,0,21845]},{"height":16,"depth":1,"rows":[34952,21845,8738,21845,34952,21845,8738,21845,34952,21845,8738,21845,34952,21845,8738,21845]},{"height":16,"depth":1,"rows":[43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845,43690,21845]},{"height":16,"depth":1,"rows":[43690,56797,43690,30583,43690,56797,43690,30583,43690,56797,43690,30583,43690,56797,43690,30583]},{"height":16,"depth":1,"rows":[43690,65535,43690,65535,43690,65535,43690,65535,43690,65535,43690,65535,43690,65535,43690,65535]},{"height":16,"depth":1,"rows":[61166,65535,48059,65535,61166,65535,48059,65535,61166,65535,48059,65535,61166,65535,48059,65535]},{"height":16,"depth":3,"rows":[0,128,0,0,0,0,128,8514,128,0,0,0,0,128,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]}];
  function setPattern(number,image=null){
    whole(number);const target=screen();if(number===0){target.fillPattern=null;return;}
    let pattern;
    if(number>0){pattern=defaultPatterns[number-1];if(!pattern)throw Error('Invalid built-in pattern number');}
    else {if(!image||image.width<16||image.height<2)throw Error('Pattern requires a sprite image at least 16 by 2');let height=1;while(height*2<=image.height&&height<128)height*=2;const rows=[];for(let p=0;p<image.depth;p++)for(let y=0;y<height;y++){let row=0;for(let x=0;x<16;x++)if(image.pixels[y*image.width+x]&(1<<p))row|=0x8000>>x;rows.push(row);}pattern={height,depth:image.depth,rows};}
    target.fillPattern={height:pattern.height,depth:pattern.depth,rows:pattern.rows.slice()};
  }
  function setPaint(value){whole(value);screen().paintBorder=value!==0;}
  function setText(value) {
    whole(value);
    if (value < 0 || value > 7) throw Error('Unsupported Set Text style');
    const target = screen();
    if (value && graphicsFonts.has(target)) throw Error('Set Text styles require the built-in font');
    target.textStyle = value;
  }
  function cursorDown() {
    const target = screen();
    if (!target.columns || !target.rows) throw Error('Screen is too small for text');
    target.y++; scrollText(target); changed();
  }
  function clearWindow(){const target=screen();target.pixels.fill(target.paper);target.x=target.y=0;changed();}
  let backdropColour = null;
  function colourBack(value) { whole(value); backdropColour = value & 0xfff; changed(); }
  function checkEllipse(cx, cy, rx, ry) {
    [cx, cy, rx, ry].forEach(whole);
    if (rx <= 0 || ry <= 0 || rx > 32767 || ry > 32767 ||
        cx-rx < -32768 || cy-ry < -32768 || cx+rx > 32767 || cy+ry > 32767)
      throw Error('Ellipse requires signed-word bounds and positive radii');
    if (screen().linePattern !== 65535) throw Error('Unsupported Ellipse patterned outline');
  }
  function ellipse(cx, cy, rx, ry) {
    const target = screen();
    if(!rx){line(target,cx,cy-ry,cx,cy+ry,target.ink);changed();return;}if(!ry){line(target,cx-rx,cy,cx+rx,cy,target.ink);changed();return;}
    for(let y=-ry;y<=ry;y++){const x=Math.round(rx*Math.sqrt(Math.max(0,1-y*y/(ry*ry))));pixel(target,cx-x,cy+y,target.ink);pixel(target,cx+x,cy+y,target.ink);}
    for(let x=-rx;x<=rx;x++){const y=Math.round(ry*Math.sqrt(Math.max(0,1-x*x/(rx*rx))));pixel(target,cx+x,cy-y,target.ink);pixel(target,cx+x,cy+y,target.ink);}
    target.gx=cx;target.gy=cy;changed();
  }
  // Lib.s InAppear4 starts at pixel zero for each invocation. The third
  // argument is a stride, not a pixel count; the fourth defaults to all pixels.
  function appear(source, destination, stride, count = null) {
    const a = screen(source), b = screen(destination);
    whole(stride); if (stride <= 0) throw Error('Appear requires a positive stride');
    if (a.width % 16 || b.width % 16) throw Error('Appear requires word-aligned bitmap widths');
    const total = a.width * a.height;
    count = count == null || count === 0 ? total : whole(count);
    if (count < 1 || count > total) throw Error('Unsupported Appear pixel count');
    const mask = Math.min(a.colours, b.colours) - 1;
    let index = 0;
    stride %= count;
    for (let i = 0; i < count; i++) {
      index = (index + stride) % total;
      const x = index % a.width, y = Math.floor(index / a.width);
      if (x < b.width && y < b.height) {
        const at = y * b.width + x;
        b.pixels[at] = (b.pixels[at] & ~mask) | (a.pixels[index] & mask);
      }
    }
    changed();
  }
  function setLine(pattern) { screen().linePattern = whole(pattern) & 65535; }
  function plot(x, y, colour = null) {
    const target = screen();
    x = x == null ? target.gx : whole(x);
    y = y == null ? target.gy : whole(y);
    if (colour != null) target.ink = colourIndex(colour, target);
    pixel(target, x, y, target.ink);
    target.gx = x; target.gy = y;
    changed();
  }
  function setGraphicsPlanes(value) { screen().graphicsPlaneMask = whole(value) & 255; }
  function fastCoordinates(x,y) {
    const target = screen(); whole(x); whole(y);
    if (target.width % 16) throw Error('Fast pixels require a word-aligned bitmap width');
    if (x < -32768 || x > 32767 || y < -32768 || y > 32767) throw Error('Fast pixels require signed-word coordinates');
    return target;
  }
  function fastPlotRaw(x,y,colour) {
    const target = screen(); target.pixels[y * target.width + x] = colour & (target.colours - 1); changed();
  }
  function fastPlot(x,y,colour) {
    whole(colour); if (colour < 0) throw Error('F Plot requires a nonnegative colour');
    const target = fastCoordinates(x,y);
    if (x < 0 || y < 0 || x >= target.width || y >= target.height) return;
    return drawOwned(fastPlotRaw,[x,y,colour]);
  }
  function fastPoint(x,y) {
    const target = fastCoordinates(x,y);
    return x < 0 || y < 0 || x >= target.width || y >= target.height ? -1 : target.pixels[y*target.width+x];
  }
  function point(x, y) {
    const target = screen();
    whole(x); whole(y);
    return x < 0 || y < 0 || x >= target.width || y >= target.height ? -1 : target.pixels[y * target.width + x];
  }

  function paste(image, x, y, transparent, id = current, settings = {}) {
    const target = screen(id);
    whole(x); whole(y);
    // BobCalc copies only min(image planes, screen planes); upper screen
    // planes remain intact. A mask still includes every source bitplane.
    const planeMask = Math.min((1 << image.depth) - 1, target.colours - 1) & (settings.planes == null ? -1 : settings.planes);
    const base=settings.limit||{left:0,top:0,right:target.width,bottom:target.height},region=target.graphicsClip||base;
    const clip={left:Math.max(base.left,region.left),top:Math.max(base.top,region.top),right:Math.min(base.right,region.right),bottom:Math.min(base.bottom,region.bottom)};
    const minterm = settings.minterm == null || settings.minterm === 0 ? 0xca : settings.minterm & 255;
    const left = Math.max(0, x, clip.left), top = Math.max(0, y, clip.top);
    const right = Math.min(target.width, x + image.width, clip.right), bottom = Math.min(target.height, y + image.height, clip.bottom);
    for (let row = top; row < bottom; row++) {
      for (let column = left; column < right; column++) {
        const source = (row - y) * image.width + column - x;
        const value = image.pixels[source];
        const mask = !transparent || (image.mask ? image.mask[source] : value !== 0) ? 1 : 0;
        const destination = row * target.width + column;
        if (minterm === 0xca) {
          if (!mask) continue;
          target.pixels[destination] = (target.pixels[destination] & ~planeMask) | (value & planeMask);
        } else {
          let result = target.pixels[destination];
          for (let bit = 1; bit <= planeMask; bit <<= 1) {
            if (!(planeMask & bit)) continue;
            // Amiga function generator: A=mask, B=image, C=destination.
            const input = mask * 4 + (value & bit ? 2 : 0) + (result & bit ? 1 : 0);
            if (minterm & (1 << input)) result |= bit;
            else result &= ~bit;
          }
          target.pixels[destination] = result;
        }
      }
    }
    changed();
  }

  function capture(x, y, width, height, id = current, clip = null, copy = true) {
    const target = screen(id);
    const bounds = clip || { left: 0, top: 0, right: target.width, bottom: target.height };
    const left = Math.max(0, x, bounds.left), top = Math.max(0, y, bounds.top);
    const right = Math.min(target.width, x + width, bounds.right), bottom = Math.min(target.height, y + height, bounds.bottom);
    if (right <= left || bottom <= top) return null;
    const pixels = copy ? new Uint8Array((right - left) * (bottom - top)) : null;
    if (pixels) for (let row = top; row < bottom; row++) pixels.set(target.pixels.subarray(row * target.width + left, row * target.width + right), (row - top) * (right - left));
    return { screen: target, buffer: target.pixels, x: left, y: top, width: right - left, height: bottom - top, pixels };
  }
  function restore(saved) {
    if (!saved || screens.get(saved.screen.id) !== saved.screen) return;
    if (saved.buffer !== saved.screen.pixels && saved.buffer !== saved.screen.physicalPixels) return;
    const planes = saved.planes == null ? saved.screen.colours - 1 : saved.planes;
    for (let row = 0; row < saved.height; row++) {
      if (!saved.background && planes === saved.screen.colours - 1) {
        saved.buffer.set(saved.pixels.subarray(row * saved.width, (row + 1) * saved.width), (saved.y + row) * saved.screen.width + saved.x);
      } else for (let column = 0; column < saved.width; column++) {
        const destination = (saved.y + row) * saved.screen.width + saved.x + column;
        const colour = saved.background > 0 ? saved.background - 1 : saved.pixels[row * saved.width + column];
        saved.buffer[destination] = (saved.buffer[destination] & ~planes) | (colour & planes);
      }
    }
    changed();
  }

  function bankPalette(values, mask = -1) {
    const target = screen();
    // AMOS keeps all 32 colour registers, also on lower-depth screens.
    for (let i = 0; i < 32; i++) if (mask & (1 << i)) target.palette[i] = values[i];
    changed();
  }
  function getPalette(from, mask = -1) {
    bankPalette(resolveBuffer(from).target.palette.slice(), whole(mask));
  }

  function validatePattern(values) {
    const target = screen();
    if (target.linePattern === 65535) return;
    const points = coordinates(target, Array.from({ length: 4 }, (_, index) => values[index]));
    if (points.some(value => value < -32768 || value > 32767)) throw new Error('Patterned line coordinates require signed words');
  }
  function patternedLine(target, x1, y1, x2, y2, colour, phase) {
    const dx = Math.abs(x2 - x1), dy = -Math.abs(y2 - y1);
    const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
    let error = dx + dy, step = 0;
    // Preserve off-screen phase before clipping writes; signed-word endpoints
    // bound the walk to 65,536 pixels. JAM1 skips holes; JAM2 uses BPen.
    while (true) {
      if (target.linePattern & (1 << ((phase - step) & 15))) pixel(target, x1, y1, colour);
      else if (target.graphicsMode !== 0) pixel(target, x1, y1, target.graphicsMode === 1 ? target.graphicsBackground : target.inkBackground);
      if (x1 === x2 && y1 === y2) break;
      const doubled = 2 * error;
      if (doubled >= dy) { error += dy; x1 += sx; }
      if (doubled <= dx) { error += dx; y1 += sy; }
      step++;
    }
  }
  // Clip solid lines before stepping, preserving bounded large-coordinate work.
  function line(target, x1, y1, x2, y2, colour) {
    const phase = target.linePhase, distance = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    target.linePhase = (phase - distance) & 15;
    if (target.linePattern !== 65535) { patternedLine(target, x1, y1, x2, y2, colour, phase); return; }
    const code = (x, y) => (x < 0 ? 1 : x >= target.width ? 2 : 0) | (y < 0 ? 4 : y >= target.height ? 8 : 0);
    let a = code(x1, y1), b = code(x2, y2);
    for (let i = 0; i < 8 && (a || b); i++) {
      if (a & b) return;
      const out = a || b;
      let x, y;
      if (out & 8) { y = target.height - 1; x = x1 + (x2 - x1) * (y - y1) / (y2 - y1); }
      else if (out & 4) { y = 0; x = x1 + (x2 - x1) * -y1 / (y2 - y1); }
      else if (out & 2) { x = target.width - 1; y = y1 + (y2 - y1) * (x - x1) / (x2 - x1); }
      else { x = 0; y = y1 + (y2 - y1) * -x1 / (x2 - x1); }
      if (out === a) { x1 = x; y1 = y; a = code(x1, y1); }
      else { x2 = x; y2 = y; b = code(x2, y2); }
    }
    if (a || b) return;
    x1 = Math.round(x1); y1 = Math.round(y1); x2 = Math.round(x2); y2 = Math.round(y2);
    const dx = Math.abs(x2 - x1), dy = -Math.abs(y2 - y1);
    const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
    let error = dx + dy;
    while (true) {
      pixel(target, x1, y1, colour);
      if (x1 === x2 && y1 === y2) break;
      const doubled = 2 * error;
      if (doubled >= dy) { error += dy; x1 += sx; }
      if (doubled <= dx) { error += dx; y1 += sy; }
    }
  }
  function coordinates(target, values) {
    return values.map((value, index) => value == null ? (index % 2 ? target.gy : target.gx) : whole(value));
  }
  function draw(x1, y1, x2, y2) {
    const target = screen();
    [x1, y1, x2, y2] = coordinates(target, [x1, y1, x2, y2]);
    line(target, x1, y1, x2, y2, target.ink);
    target.gx = x2; target.gy = y2;
    changed();
  }
  function polyline(points) {
    const target = screen();
    if (!Array.isArray(points) || points.length < 2 || points.length > 256) throw new Error('Invalid Polyline points');
    const checked = points.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Invalid Polyline point');
      return coordinates(target, pair);
    });
    for (let i = 1; i < checked.length; i++) line(target, ...checked[i - 1], ...checked[i], target.ink);
    [target.gx, target.gy] = checked[checked.length - 1]; changed();
  }
  function drawTo(x, y) { const target = screen(); draw(target.gx, target.gy, x, y); }
  function rectangle(target, x1, y1, x2, y2, colour, fill) {
    [x1, y1, x2, y2] = coordinates(target, [x1, y1, x2, y2]);
    const left = Math.min(x1, x2), right = Math.max(x1, x2);
    const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
    if (fill) {
      const clip=clippingGraphics&&target.graphicsClip||{left:0,top:0,right:target.width,bottom:target.height};
      for (let y = Math.max(0, top,clip.top); y <= Math.min(target.height - 1, bottom,clip.bottom-1); y++) {
        if (left < clip.right && right >= clip.left) {
          if(complementGraphics){const mask=target.graphicsPlaneMask&(target.colours-1);for(let x=Math.max(0,left,clip.left);x<=Math.min(target.width-1,right,clip.right-1);x++)target.pixels[y*target.width+x]^=mask;}
          else if(!target.fillPattern) {
            const first=Math.max(0,left,clip.left),last=Math.min(target.width-1,right,clip.right-1);
            if (!rasterMasks || (target.graphicsPlaneMask & (target.colours-1)) === target.colours-1) target.pixels.fill(colour,y*target.width+first,y*target.width+last+1);
            else for(let x=first;x<=last;x++)pixel(target,x,y,colour);
          }
          else for(let x=Math.max(0,left,clip.left);x<=Math.min(target.width-1,right,clip.right-1);x++){const pattern=target.fillPattern;let c=0;for(let p=0;p<pattern.depth;p++)if(pattern.rows[p*pattern.height+(y&(pattern.height-1))]&(0x8000>>(x&15)))c|=1<<p;pixel(target,x,y,pattern.depth===1?(c?colour:target.inkBackground):c&(target.colours-1));}
        }
      }
      if(target.paintBorder)rectangle(target,x1,y1,x2,y2,target.inkBorder,false);
    } else if (target.linePattern !== 65535) {
      // Original Box uses PolyDraw: down the first side, across the bottom,
      // back up, then across the top. Keep caller endpoint order and phase.
      line(target, x1, y1, x1, y2, colour); line(target, x1, y2, x2, y2, colour);
      line(target, x2, y2, x2, y1, colour); line(target, x2, y1, x1, y1, colour);
    } else {
      line(target, left, top, right, top, colour); line(target, right, top, right, bottom, colour);
      line(target, right, bottom, left, bottom, colour); line(target, left, bottom, left, top, colour);
    }
    target.gx = x2; target.gy = y2;
  }
  function bar(...values) { const target = screen(); rectangle(target, ...values, target.ink, true); changed(); }
  function box(...values) { const target = screen(); rectangle(target, ...values, target.ink, false); changed(); }
  function validateCircle(x, y, radius) {
    const target = screen();
    if ([x, y, radius].some(v => !Number.isInteger(v) || v < -32768 || v > 32767) || radius <= 0 ||
        x - radius < -32768 || x + radius > 32767 || y - radius < -32768 || y + radius > 32767) throw new Error('Circle requires bounded signed-word coordinates and positive radius');
    if (target.linePattern !== 65535) throw new Error('Unsupported Circle patterned outline');
    if(target.mode & 0x8000)checkEllipse(x,y,radius*2,radius);
  }
  function circle(cx, cy, radius) {
    const target = screen();
    if(target.mode & 0x8000)return ellipse(cx,cy,radius*2,radius);
    // Portable midpoint outline. Native DrawEllipse edge ties remain unverified.
    let x = radius, y = 0, error = 1 - radius;
    while (x >= y) {
      for (const [dx, dy] of [[x,y],[y,x],[-y,x],[-x,y],[-x,-y],[-y,-x],[y,-x],[x,-y]]) pixel(target, cx + dx, cy + dy, target.ink);
      y++;
      if (error < 0) error += 2 * y + 1;
      else { x--; error += 2 * (y - x) + 1; }
    }
    target.gx = cx; target.gy = cy; changed();
  }
  function validatePaint(x, y) {
    screen();
    if ([x, y].some(v => !Number.isInteger(v) || v < -32768 || v > 32767)) throw new Error('Paint requires signed-word coordinates');
  }
  function paint(x, y, original) {
    const target = screen(); target.gx = x; target.gy = y;
    if (x < 0 || y < 0 || x >= target.width || y >= target.height) return;
    const clip=target.graphicsClip||{left:0,top:0,right:target.width,bottom:target.height};
    if(x<clip.left||y<clip.top||x>=clip.right||y>=clip.bottom)return;
    const seed = y * target.width + x, mask = target.graphicsPlaneMask;
    const colour = (original & ~mask) | (target.ink & mask);
    if (original === colour || target.pixels[seed] !== original) return;
    // Two-argument InPaint2 selects mode 1: four-connected seed-colour fill.
    // Mark on enqueue so each bitmap pixel occupies the bounded queue once.
    const queue = new Int32Array(target.pixels.length); let head = 0, tail = 1;
    queue[0] = seed; target.pixels[seed] = colour;
    const add = at => {const x=at%target.width,y=Math.floor(at/target.width);if(x<clip.left||x>=clip.right||y<clip.top||y>=clip.bottom)return; if (target.pixels[at] === original) { target.pixels[at] = colour; queue[tail++] = at; } };
    while (head < tail) {
      const at = queue[head++], column = at % target.width;
      if (column) add(at - 1);
      if (column + 1 < target.width) add(at + 1);
      if (at >= target.width) add(at - target.width);
      if (at + target.width < queue.length) add(at + target.width);
    }
    changed();
  }
  function playAnimationFrames(format, frames) {
    const target = screen();
    if (target.width !== format.width || target.height !== format.height || Math.log2(target.colours) !== format.depth ||
        target.mode !== (format.mode & 0x8000) || !!target.ham !== !!(format.mode & 0x800)) throw new Error('Frame Play bitmap format differs from selected screen');
    // Raw logical writes: preserve unrelated drawing, physical storage,
    // saved Bob backgrounds and the caller's explicit swaps/waits.
    const planeSize = format.rowBytes * format.height;
    for (const frame of frames) {
      if (frame.offset === 0) { target.pixels.set(frame.pixels); target.cursorVisible = false; }
      else for (let i = 0; i < frame.offsets.length; i++) {
        const offset = frame.offsets[i], plane = Math.floor(offset / planeSize), local = offset % planeSize;
        const y = Math.floor(local / format.rowBytes), x = (local % format.rowBytes) * 8, mask = 1 << plane;
        for (let bit = 0; bit < 8 && x + bit < target.width; bit++) {
          const at = y * target.width + x + bit;
          target.pixels[at] = (target.pixels[at] & ~mask) | (frame.values[i] & (128 >> bit) ? mask : 0);
        }
      }
      if (frame.palette) frame.palette.forEach((rgb, index) => { target.palette[index] = rgb; });
    }
    if (frames.length) changed();
  }
  function polygon(points) {
    const target = screen();
    if(target.graphicsMode===2)throw Error('Complement Polygon is not implemented');
    if (!Array.isArray(points) || points.length < 3 || points.length > 16 ||
        points.some(pair => !Array.isArray(pair) || pair.length !== 2 || pair.some(value => !Number.isInteger(value) || value < -32768 || value > 32767))) {
      throw new Error('Polygon requires 3..16 signed-word coordinate pairs');
    }
    const last = points[points.length - 1], first = points[0];
    if (points.length === 16 && (first[0] !== last[0] || first[1] !== last[1])) throw new Error('Polygon closing vertex exceeds the 16-point area buffer');
    // InPolygon calls AreaMove/AreaDraw/AreaEnd directly, without GfxFunc's
    // Bob/Autoback replay. Solid fill does not consume Set Line phase/cursors.
    const left = Math.max(0, Math.min(...points.map(pair => pair[0])));
    const right = Math.min(target.width - 1, Math.max(...points.map(pair => pair[0])));
    const top = Math.max(0, Math.min(...points.map(pair => pair[1])));
    const bottom = Math.min(target.height - 1, Math.max(...points.map(pair => pair[1])));
    if (left > right || top > bottom) return;
    // Portable solid-area profile: even/odd pixel-centre interiors plus an
    // inclusive, lower-Y-first Bresenham boundary. Native edge ties need captures.
    for (let y = top; y <= bottom; y++) {
      const scan = y + 0.5, intersections = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if ((a[1] > scan) !== (b[1] > scan)) intersections.push(a[0] + (scan - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        const start = Math.max(left, Math.ceil(intersections[i] - 0.5));
        const end = Math.min(right + 1, Math.ceil(intersections[i + 1] - 0.5));
        if (end > start) {
          if ((target.graphicsPlaneMask & (target.colours-1)) === target.colours-1) target.pixels.fill(target.ink,y*target.width+start,y*target.width+end);
          else for(let x=start;x<end;x++)pixel(target,x,y,target.ink);
        }
      }
    }
    for (let i = 0; i < points.length; i++) {
      let [x, y] = points[i], [endX, endY] = points[(i + 1) % points.length];
      if (y > endY || (y === endY && x > endX)) { [x, endX] = [endX, x]; [y, endY] = [endY, y]; }
      const dx = Math.abs(endX - x), dy = -Math.abs(endY - y), sx = x < endX ? 1 : -1;
      let error = dx + dy;
      for (;;) {
        pixel(target, x, y, target.ink);
        if (x === endX && y === endY) break;
        const doubled = 2 * error;
        if (doubled >= dy) { error += dy; x += sx; }
        if (doubled <= dx) { error += dx; y++; }
      }
    }
    changed();
  }
  function locate(x, y) {
    const target = screen();
    x = x == null ? target.x : whole(x); y = y == null ? target.y : whole(y);
    if (x < 0 || y < 0 || x >= target.columns || y >= target.rows) throw new Error('Text cursor out of bounds');
    target.x = x; target.y = y;
  }
  function grLocate(x, y) { const target = screen(); [target.gx, target.gy] = coordinates(target, [x, y]); }
  function home() { locate(0, 0); }
  function pen(index) { screen().pen = colourIndex(index); }
  function paper(index) { screen().paper = colourIndex(index); }
  function setTab(size) {
    if (!Number.isInteger(size) || size < 1 || size > 255) throw new Error('Invalid tab size');
    screen().tabSize = size;
  }
  function glyph(target, code, x, y, foreground, background = null, style = 0, bytes = font, msb = false) {
    if (code < 32 || (!msb && code > 127 && code < 160) || code > 255 || code * 8 + 7 >= bytes.length) code = 63;
    for (let row = 0; row < 8; row++) {
      let bits = bytes[code * 8 + row];
      if (style & 1 && row === 7) bits = 255;
      if (style & 2) bits |= bits << 1;
      const shift = style & 4 ? (row < 4 ? 1 : 0) : 0;
      for (let col = 0; col < 8; col++) {
        if (bits & (msb ? 0x80 >> col : 1 << col)) pixel(target, x + col + shift, y + row, foreground);
        else if (background != null) pixel(target, x + col, y + row, background);
      }
    }
  }
  function writing(mode, parts = 0) {
    whole(mode); whole(parts);
    if (mode < 0 || mode > 4 || parts < 0 || parts > 2) throw new Error('Invalid Writing mode/parts');
    const target = screen();
    writingMode = mode; writingParts = parts;
    target.writingActive = mode !== 0 || parts !== 0;
  }
  function printGlyph(target, code, x, y) {
    const source = printFonts.get(target), bytes = source ? source() : font;
    if (!target.writingActive) { glyph(target, code, x, y, target.pen, target.paper, 0, bytes, !!source); return; }
    if (writingMode === 4) return;
    if (code < 32 || (!source && code > 127 && code < 160) || code > 255 || code * 8 + 7 >= bytes.length) code = 63;
    for (let row = 0; row < 8; row++) {
      const bits = bytes[code * 8 + row];
      for (let col = 0; col < 8; col++) {
        const px = x + col, py = y + row;
        if (px < 0 || py < 0 || px >= target.width || py >= target.height) continue;
        const foreground = !!(bits & (source ? 0x80 >> col : 1 << col));
        const value = foreground ? (writingParts === 1 ? 0 : target.pen) : (writingParts === 2 ? 0 : target.paper);
        const at = py * target.width + px, previous = target.pixels[at];
        target.pixels[at] = (writingMode === 0 ? value : writingMode === 1 ? previous | value :
          writingMode === 2 ? previous ^ value : previous & value) & (target.colours - 1);
      }
    }
  }
  function scrollText(target) {
    if (target.y < target.rows) return;
    if (target.scrollEnabled === false) { target.y = target.rows - 1; return; }
    target.pixels.copyWithin(0, target.width * 8);
    target.pixels.fill(target.paper, (target.rows - 1) * 8 * target.width);
    target.y = target.rows - 1;
  }
  function clearLine(count = null) {
    const target = screen();
    if (!target.columns || !target.rows) throw new Error('Screen is too small for text');
    const first = target.y * 8, end = Math.min(first + 8, target.height);
    const left = count == null ? 0 : target.x * 8, right = count == null ? target.columns * 8 : Math.min(target.columns, target.x + count) * 8;
    for (let y = first; y < end; y++) target.pixels.fill(target.paper, y * target.width + left, y * target.width + right);
    changed();
  }
  function write(text) {
    const target = screen();
    if (!target.columns || !target.rows) throw new Error('Screen is too small for text');
    for (const character of text) {
      const code = character.charCodeAt(0);
      if (target.textEscape) {
        const command = target.textEscape;
        target.textEscape = command === 'command' ? character : '';
        if (command === 'X' || command === 'Y') locate(command === 'X' ? code - 48 : null, command === 'Y' ? code - 48 : null);
        else if(command==='E'||command==='Z'){
          const name = command === 'E' ? 'borderMark' : 'zoneMark';
          if (code === 48) target[name] = {x:target.x, y:target.y};
          else {
            const mark = target[name];
            if (!mark) throw Error('Text border/zone has no start');
            if (command === 'Z') setZone(code-48, mark.x*8, mark.y*8, target.x*8-1, target.y*8+7);
            else rectangle(target, mark.x*8-2, mark.y*8-2, target.x*8+1, target.y*8+9, target.pen, false);
            target[name] = null;
          }
        }
        else if (command !== 'command' && /[A-Z]/.test(command) && !'AFGHL'.includes(command)) throw new Error(`Unsupported text escape ${command}`);
        continue;
      }
      if (code === 27) { target.textEscape = 'command'; continue; }
      if(code===25){clearWindow();continue;}
      if(code===31){cursorDown();continue;}
      if (code === 13) { target.x = 0; continue; }
      if (code === 10) { target.x = 0; target.y++; scrollText(target); continue; }
      if (code === 8) { target.x = Math.max(0, target.x - 1); continue; }
      if (code === 9) {
        const spaces = target.tabSize - target.x % target.tabSize;
        for (let i = 0; i < spaces; i++) put(32);
      } else if (code >= 32) put(code);
    }
    changed();
    function put(code) {
      if (target.x >= target.columns) { target.x = 0; target.y++; scrollText(target); }
      printGlyph(target, code, target.x * 8, target.y * 8);
      target.x++;
    }
  }
  function outputColumn(text) {
    // Predict the cursor for Print comma tabs without drawing or consuming the
    // screen's partial escape. Expressions are already evaluated exactly once.
    const target = screen(); let column = target.x, escape = target.textEscape;
    const put = () => { if (column >= target.columns) column = 0; column++; };
    for (const character of text) {
      const code = character.charCodeAt(0);
      if (escape) { const command = escape; escape = command === 'command' ? character : ''; if (command === 'X') column = code - 48; continue; }
      if (code === 27) escape = 'command';
      else if (code === 13 || code === 10) column = 0;
      else if (code === 8) column = Math.max(0, column - 1);
      else if (code === 9) { const spaces = target.tabSize - column % target.tabSize; for (let i = 0; i < spaces; i++) put(); }
      else if (code >= 32) put();
    }
    return column;
  }
  function textLength(value) {
    const selected=graphicsFont();let length=0;
    for(let i=0;i<value.length;i++){const code=value.charCodeAt(i)<=255?value.charCodeAt(i):63;length+=selected?(selected.advances?selected.advances[code]:selected.width):8;}return length;
  }
  function clip(left=null,top=null,right=null,bottom=null) {
    const target=screen(),old=target.graphicsClip||{left:0,top:0,right:target.width,bottom:target.height};
    if(!arguments.length){target.graphicsClip=null;return;}
    const values=[left,top,right,bottom].map((v,i)=>v==null||v===-2147483648?[old.left,old.top,old.right,old.bottom][i]:v);values.forEach(whole);
    [left,top,right,bottom]=values;
    if(left<0||top<0||right>target.width||bottom>target.height||right<=left||bottom<=top)throw Error('Invalid Clip rectangle');
    target.graphicsClip={left,top,right,bottom};
  }
  function text(x, baseline, value) {
    const target = screen(); whole(x); whole(baseline);
    const selected = graphicsFont(target);
    // Native default text drawing erases with the background pen (JAM2).
    // Gr Writing 0 explicitly selects transparent JAM1.
    const background = target.graphicsMode === 0 ? null : target.graphicsMode === 1 ? target.graphicsBackground : target.inkBackground;
    if (!selected) {
      for (let i = 0; i < value.length; i++) glyph(target, value.charCodeAt(i), x + i * 8, baseline - 7, target.ink, background, target.textStyle || 0);
    } else {
      // JAM2 erases the complete advance span, including proportional gaps.
      // Paint the background first so overlapping glyph cells cannot erase ink.
      let advanceWidth = 0, left = 0, right = 0;
      for(let i=0;i<value.length;i++){
        const code=value.charCodeAt(i)<=255?value.charCodeAt(i):63;
        const bearing=selected.bearings?selected.bearings[code]:0;
        left=Math.min(left,advanceWidth+bearing);
        right=Math.max(right,advanceWidth+bearing+(selected.widths?selected.widths[code]:selected.width));
        advanceWidth+=selected.advances?selected.advances[code]:selected.width;
      }
      right=Math.max(right,advanceWidth);
      if(!selected.widths&&!selected.bearings){left=0;right=advanceWidth;}
      if (background != null) for (let row=0;row<selected.height;row++) for(let col=left;col<right;col++)
        pixel(target,x+col,baseline-selected.baseline+row,background);
      let cursor = x;
      for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i) <= 255 ? value.charCodeAt(i) : 63;
        for (let row = 0; row < selected.height; row++) for (let col = 0; col < (selected.widths?selected.widths[code]:selected.width); col++) {
          const bits = selected.data[(code * selected.height + row) * selected.rowBytes + (col >> 3)];
          if (bits & (0x80 >> (col & 7))) pixel(target, cursor + (selected.bearings?selected.bearings[code]:0) + col, baseline - selected.baseline + row, target.ink);
        }
        cursor += selected.advances ? selected.advances[code] : selected.width;
      }
    }
    changed();
  }
  function centre(value) {
    const width = value.replace(/\x1b[\s\S][\s\S]/g, '').length;
    locate(Math.max(0, Math.floor((screen().columns - width) / 2)), null);
    write(value + '\n');
  }
  function info(name, ...args) {
    if (name === 'Screen Colour') { const target = screen(); return target.ham ? 4096 : target.colours; }
    if (name === 'Screen Number') return current == null ? -1 : current;
    if (name === 'Colour Value') { const target = screen(); return target.palette[registerIndex(args[0])]; }
    const target = screen(args[0] == null ? current : args[0]);
    if (name.startsWith('Screen Width')) return target.width;
    if (name.startsWith('Screen Height')) return target.height;
    if (name === 'X Curs') return target.x;
    if (name === 'Y Curs') return target.y;
    throw new Error(`Unsupported display query ${name}`);
  }
  function coordinate(name, ...args) {
    const target = screen(args.length === 2 ? args[0] : current);
    const value = whole(args[args.length - 1]);
    const word = value => (value << 16) >> 16;
    const horizontal = name.startsWith('X');
    const origin = horizontal ? target.hardwareX : target.hardwareY;
    const doubled = horizontal ? !!(target.mode & 0x8000) : !!(target.mode & 4);
    if (name.endsWith('Hard')) return word((doubled ? word(value) >> 1 : word(value)) + origin);
    const offset = word(value - origin);
    return word((doubled ? offset * 2 : offset) + (horizontal ? target.offsetX : target.offsetY));
  }
  function reserveZones(count = 0) {
    whole(count);
    if (count < 0 || count > 65535) throw new Error('Unsupported zone count (expected 0..65535)');
    const target = screen();
    target.zones = count ? new Uint16Array(count * 4) : null;
  }
  function zoneIndex(number, target, allowZero = false) {
    whole(number);
    if (!target.zones) throw new Error('Zones are not reserved');
    if (number < (allowZero ? 0 : 1) || number > target.zones.length / 4) throw new Error('Invalid zone number');
    return (number - 1) * 4;
  }
  function resetZone(number = 0) {
    const target = screen(), at = zoneIndex(number, target, true);
    if (number === 0) target.zones.fill(0);
    else target.zones.fill(0, at, at + 4);
  }
  function setZone(number, x1, y1, x2, y2) {
    const target = screen(), at = zoneIndex(number, target);
    // Original Set Zone stores unsigned words. It does not clip to the bitmap
    // or normalize reversed endpoints; queries use the same word coordinates.
    [x1, y1, x2, y2].forEach(whole);
    x1 &= 65535; y1 &= 65535; x2 &= 65535; y2 &= 65535;
    if (x1 >= x2 || y1 >= y2) throw new Error('Invalid zone rectangle');
    target.zones.set([x1, y1, x2, y2], at);
  }
  function zone(...args) {
    screen(); // The original requires a current screen even with an explicit id.
    let id = args.length === 3 ? whole(args[0]) : current;
    if (id === -1) id = current;
    if (id < 0 || id > 7) throw new Error('Unsupported zone screen (expected -1..7)');
    const target = screen(id), x = whole(args[args.length - 2]) & 65535, y = whole(args[args.length - 1]) & 65535;
    if (!target.zones) return 0;
    for (let at = 0; at < target.zones.length; at += 4) {
      const [x1, y1, x2, y2] = target.zones.subarray(at, at + 4);
      if ((x2 || y2) && x >= x1 && x <= x2 && y >= y1 && y <= y2) return at / 4 + 1;
    }
    return 0;
  }
  function screenIn(...args) {
    screen(); // Like Zone, the language function first requires a current screen.
    const from = args.length === 3 ? whole(args[0]) : -1;
    if (from < -1 || from > 7) throw new Error('Unsupported Scin start screen (expected -1..7)');
    if (from !== -1) screen(from);
    const x = whole(args[args.length - 2]) & 65535, y = whole(args[args.length - 1]) & 65535;
    // The optional screen starts a priority-list scan; it is not a screen filter.
    const first = from === -1 ? 0 : priorityOrder.indexOf(from);
    for (let index = Math.max(first, 0); index < priorityOrder.length; index++) {
      const target = screens.get(priorityOrder[index]);
      if (!target || target.hidden) continue;
      const width = target.windowWidth / (!!(target.mode & 0x8000) ? 2 : 1);
      if (x >= target.hardwareX && x < target.hardwareX + width &&
          y >= target.hardwareY && y < target.hardwareY + Math.floor(target.windowHeight / (target.mode & 4 ? 2 : 1))) return target.id;
    }
    return -2147483648;
  }
  function mouseZone(x, y) {
    const target = screen(), scale = !!(target.mode & 0x8000) ? 2 : 1;
    x = (whole(x) & 65535) - target.hardwareX;
    y = (whole(y) & 65535) - target.hardwareY;
    if (x < 0 || x >= target.windowWidth / scale || y < 0 || y >= Math.floor(target.windowHeight / (target.mode & 4 ? 2 : 1))) return 0;
    // The language function uses ZoHd on the current screen, not SyMouZ's
    // separate priority-list scan. Geometry is live even before View.
    return zone(x * scale + target.offsetX, y * (target.mode & 4 ? 2 : 1) + target.offsetY);
  }
  function rgba(id = current) {
    const target = typeof id === 'object' ? id : screen(id);
    const result = new Uint8ClampedArray(target.width * target.height * 4);
    let spriteFrame = null, spriteRows = null;
    const samples = !!(target.mode & 0x8000) ? 1 : 2;
    if (spriteWriter) {
      if (!spriteModel) throw new Error('Sprite helpers are not loaded');
      spriteFrame = { origin: { x: target.hardwareX, y: target.hardwareY }, lines: target.height,
        samplesPerLowresPixel: 2, lineRegs: new Uint32Array(target.height * 32), lineSprites: new Uint32Array(target.height * 32) };
      spriteRows = new Uint8Array(target.height);
      const control = (Math.log2(target.colours) << 12) | target.mode | (target.ham ? 0x800 : 0);
      for (let y = 0; y < target.height; y++) {
        spriteFrame.lineRegs[y * 32 + 8] = control;
        spriteFrame.lineRegs[y * 32 + 10] = target.spritePriority | (target.spritePriority << 3);
      }
      spriteWriter(spriteFrame);
      for (let y = 0; y < target.height; y++) spriteRows[y] = spriteModel.validate(spriteFrame, y) ? 1 : 0;
    }
    const colourAt = (index, y) => {
      const table = activeRainbow(target.hardwareY + y);
      return table && table.colour === index ? table.colours[(table.base + target.hardwareY + y - table.y) % table.colours.length] : target.palette[index];
    };
    let previous = target.palette[0];
    for (let i = 0; i < target.physicalPixels.length; i++) {
      const index = target.physicalPixels[i];
      const line = Math.floor(i / target.width);
      let rgb = colourAt(target.colours === 64 ? index & 31 : index, line);
      if (target.ham) {
        if (!colorModel) throw new Error('HAM colour helpers are not loaded');
        if (index > 63) throw new Error('Invalid HAM pixel code');
        if (i % target.width === 0) previous = colourAt(0, line);
        rgb = colorModel.hamWord(index, previous, colourAt(index & 15, line));
        previous = rgb;
      } else if (target.colours === 64 && (index & 32)) rgb = (rgb >> 1) & 0x777;
      const y = Math.floor(i / target.width);
      if (spriteFrame && spriteRows[y]) {
        const sprite = spriteModel.sample(spriteFrame, y, (i % target.width) * samples, index);
        if (sprite && sprite.visible) rgb = colourAt(sprite.paletteIndex, line);
      }
      result[i * 4] = ((rgb >> 8) & 15) * 17;
      result[i * 4 + 1] = ((rgb >> 4) & 15) * 17;
      result[i * 4 + 2] = (rgb & 15) * 17;
      result[i * 4 + 3] = 255;
    }
    return result;
  }
  function getPlanarBridge() {
    if (!planarBridge) {
      if (!planarBridgeFactory || !chipMemoryClass || !frameStateModel || !staticFrameFactory) throw new Error('Planar snapshot helpers are not loaded');
      planarBridge = planarBridgeFactory({ screens, paletteRows, windowGeometry, isPresented: target => presented === target || !!(presentedWindows && presentedWindows.some(window => window.target === target)),
        writeSprites: frame => { if (spriteWriter) spriteWriter(frame); } }, options, chipMemoryClass, frameStateModel, staticFrameFactory, copperBuilder, copperInterpreter);
    }
    return planarBridge;
  }
  function snapshotPlayfield(id = current) { return getPlanarBridge().snapshot(screen(id)); }
  function renderPlayfield(id = current) {
    if (!referenceRenderer) throw new Error('Planar reference renderer is not loaded');
    const snapshot = snapshotPlayfield(id);
    return referenceRenderer.render(snapshot.chip, snapshot.frame);
  }
  function snapshotDisplay(ids = null, geometry = {}) {
    if (!copperBuilder || !copperInterpreter) throw new Error('Copper helpers are not loaded');
    const windows = ids == null ? presentedWindows : null;
    const targets = windows ? windows.map(window => window.target) : ids == null ? (presented ? [presented] : []) : (Array.isArray(ids) ? ids : [ids]).map(id => screen(id));
    return getPlanarBridge().snapshotDisplay(targets, { ...(backdropColour == null ? {} : {backdropColour}), ...geometry }, windows);
  }
  function renderDisplay(ids = null, geometry = {}) {
    if (!referenceRenderer) throw new Error('Planar reference renderer is not loaded');
    const snapshot = snapshotDisplay(ids, geometry);
    return referenceRenderer.render(snapshot.chip, snapshot.frame);
  }
  function canvasFrame() {
    if (!presentedWindows) return presented ? { width: presented.width, height: presented.height, rgba: rgba(presented) } : null;
    const snapshot = snapshotDisplay(), frame = snapshot.frame;
    const source = referenceRenderer.render(snapshot.chip, frame);
    const scale = presentedWindows.some(window => window.target.mode & 0x8000) || frame.lineRegs.some((value,index)=>index%32===8&&(value&4)) ? 1 : 2;
    const width = frame.outputWidth / scale, height = frame.lines;
    if (scale === 1) return { width, height, rgba: source };
    // The renderer owns this fresh, aligned array. Copy whole RGBA pixels
    // without allocating an array view for every pair of lowres samples.
    const samples = new Uint32Array(source.buffer);
    const pixels = new Uint32Array(width * height);
    for (let i = 0; i < pixels.length; i++) pixels[i] = samples[i * scale];
    return { width, height, rgba: new Uint8ClampedArray(pixels.buffer) };
  }
  function pointerHardwarePosition(x, y, width, height) {
    if (presentedWindows) {
      const { left, top, right, bottom } = windowGeometry();
      return [left + Math.floor(x * (right - left) / width), top + Math.floor(y * (bottom - top) / height)];
    }
    const target = presentedHardware;
    if (!target) throw new Error('No physical display for hardware mouse coordinates');
    return [target.x + Math.floor(x * target.width / width / (!!(target.mode & 0x8000) ? 2 : 1)),
      target.y + Math.floor(y * target.height / height)];
  }
  function pointerPosition(x, y, width, height) {
    const target = presentedWindows ? screen() : presented || screen();
    if (!presentedWindows) return [Math.max(0, Math.min(target.width - 1, Math.floor(x * target.width / width))),
      Math.max(0, Math.min(target.height - 1, Math.floor(y * target.height / height)))];
    const { left, right, top, bottom } = windowGeometry();
    const view = presentedWindows.find(window => window.target === target);
    return [Math.floor(x * (right - left) * (!!(target.mode & 0x8000) ? 2 : 1) / width) + (left - (view ? view.x : target.hardwareX)) * (!!(target.mode & 0x8000) ? 2 : 1) + (view ? view.offsetX : target.offsetX),
      Math.floor((y * (bottom - top) / height + top - (view ? view.y : target.hardwareY)) * (target.mode & 4 ? 2 : 1)) + (view ? view.offsetY : target.offsetY)];
  }
  open(0, 320, 200, 16, 0);
  return {
    interfaceDraw,interfaceMeasure,
    turboDraw, turboPlot, fillBitplane, waitForBlitter:()=>true,
    bzoom,clip, clearBitplane, textLength, checkedWindow, memory: bitmapMemory, planeBase, dualPlayfield, screenToBack, scrollOff: () => { screen().scrollEnabled = false; },
    defineScroll, scroll, textBase:()=>{const selected=graphicsFont();return selected?selected.baseline:7;},
    setGraphicsFontSource,setPrintFontSource,currentGraphicsFont,changeNamedFont,
    screens, screen, open, resetDefault, select, close, clone, getDiscFonts, setFont, fontName, hideScreen, showScreen, screenToFront, getPalette, setColour, setPalette, screenDisplay, screenOffset, validateAmosScreen, defaultIffWindow, canvasFrame, pointerPosition, pointerHardwarePosition,
    reserveZones, resetZone, setZone, zone, mouseZone, screenIn,
    rainbows, setRainbow, rainbow, rainbowDel, rainColour, setRain, view, setAutoView,
    autoViewOn: () => setAutoView(true), autoViewOff: () => setAutoView(false),
    presentedScreen: () => presented,
    get autoView() { return autoView; },
    cursOff() { screen().cursorVisible = false; },
    ink, grWriting, setLine, setPattern, setPaint, setText, colourBack, cursorDown, clearWindow:()=>drawing(clearWindow,[]), ellipse:(...args)=>{checkEllipse(...args);return drawing(ellipse,args);}, appear, writing, outputColumn, point, grLocate, locate, home, pen, paper, setTab, info, rgba, coordinate, polygon, playAnimationFrames, snapshotPlayfield, renderPlayfield, snapshotDisplay, renderDisplay,
    paste, bankPalette, capture, restore, doubleBuffer, swap, autoback, withPhysical, bufferSelector, copyScreen, copyScreenRectangle, zoom,
    clear: (...args) => drawing(clear, args), clearRect: (...args) => drawing(clearRect, args),
    polyline(points) {
      if (!Array.isArray(points) || points.length < 2 || points.length > 256) throw Error('Invalid Polyline points');
      points.forEach(pair => { if (!Array.isArray(pair) || pair.length !== 2) throw Error('Invalid Polyline point'); validatePattern(pair); coordinates(screen(), pair); });
      return drawing(polyline, [points]);
    },
    setGraphicsPlanes, fastPlot, fastPoint,
    plot: (...args) => drawing(plot, args), draw: (...args) => { validatePattern(args); return drawing(draw, args); },
    drawTo: (...args) => { const target = screen(); validatePattern([target.gx, target.gy, ...args]); return drawing(drawTo, args); },
    box: (...args) => { validatePattern(args); return drawing(box, args); },
    circle: (...args) => { validateCircle(...args); return drawing(circle, args); },
    paint: (...args) => { validatePaint(...args); const original = point(...args); return drawing(paint, [...args, original]); },
    bar: (...args) => drawing(bar, args), write: (...args) => drawing(write, args), clearLine: () => drawing(clearLine, []),
    clearCountedLine(count) { whole(count); if(count<1 || count>206)throw Error('Cline count must be 1..206');return drawing(clearLine,[count]); },
    text: (...args) => drawing(text, args), centre: (...args) => drawing(centre, args),
    pasteGraphic: (...args) => drawing(paste, args),
    setDrawingHooks(hooks) { drawingHooks = hooks; },
    setSpriteWriter(fn) { spriteWriter = fn; changed(); },
    invalidate: changed,
    get fontsExamined() { return discFonts !== null; },
    get current() { return current; }, get version() { return version; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    subscribeScreens(listener) { screenListeners.add(listener); return () => screenListeners.delete(listener); }
  };
}

if (typeof module === 'object' && module.exports) module.exports = createDisplay;
else globalThis.AMOS_DISPLAY = createDisplay;
