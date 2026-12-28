/* jshint esversion: 6 */
'use strict';

function createReferenceRenderer(snapshotModel, colorModel, spriteModel) {
  function fail(message, line = null, x = null) {
    const position = line == null ? '' : ` on line ${line}${x == null ? '' : `, x ${x}`}`;
    throw new Error(`Display reference: ${message}${position}`);
  }
  function decode(chip, frame, x, mode, trace = null) {
    const { row, line, start, stop, samples, planes } = mode;
    const active = mode.enabled && x >= start && x < stop;
    const sourceX = Math.floor((x - start) / samples);
    let index = 0;
    if (active) for (let plane = 0; plane < planes; plane++) {
      const bitX = sourceX + (plane & 1 ? mode.evenOffset : mode.oddOffset);
      const pointer = frame.lineRegs[row + plane], address = bitX < 0 ? null : pointer + Math.floor(bitX / 8);
      if (address != null && address >= chip.length) fail(`bitplane ${plane + 1} fetch out of bounds`, line, x);
      const bitPosition = bitX < 0 ? null : 7 - (bitX % 8), bit = bitX < 0 ? 0 : (chip[address] >> bitPosition) & 1;
      index |= bit << plane;
      if (trace) trace.push({ plane: plane + 1, pointer, byteAddress: address, byte: address == null ? 0 : chip[address], bitPosition, bit,
        ...(bitX !== sourceX ? { sourceBit: bitX } : {}) });
    }
    return { index, active, sourceX, samples };
  }
  function paletteWord(frame, line, index) {
    const at = line * 1024 + index * 4;
    return ((frame.linePal[at] >> 4) << 8) | ((frame.linePal[at + 1] >> 4) << 4) | (frame.linePal[at + 2] >> 4);
  }
  function hamLine(chip, frame, mode, lastX, visit) {
    const { line, start, stop, samples } = mode;
    if (!mode.enabled || lastX < start || stop <= Math.max(0, start)) return;
    const lastPixel = Math.floor((Math.min(lastX, stop - 1) - start) / samples);
    // Bitmap widths are bounded to 2048. A cropped prefix may extend that span,
    // but malformed signed windows must not cause billions of hidden decodes.
    if (lastPixel >= 4096) fail('HAM source span exceeds supported limit', line, lastX);
    let previous = paletteWord(frame, line, 0);
    for (let pixel = 0; pixel <= lastPixel; pixel++) {
      const nativeX = start + pixel * samples, decoded = decode(chip, frame, nativeX, mode);
      const before = previous;
      previous = colorModel.hamWord(decoded.index, previous, paletteWord(frame, line, decoded.index & 15));
      visit(nativeX, decoded, previous, before);
    }
  }
  function resolve(frame, raster, index) {
    const { line, dual, planes } = raster;
    let playfields = null, halfbrite = false, mode = 'normal';
    if (dual) {
      let pf1 = 0, pf2 = 0;
      for (let bit = 0; bit < 3; bit++) {
        pf1 |= ((index >> (bit * 2)) & 1) << bit;
        pf2 |= ((index >> (bit * 2 + 1)) & 1) << bit;
      }
      const front2 = !!(frame.lineRegs[line * 32 + 10] & 0x40);
      const selected = pf2 && (front2 || !pf1) ? 2 : pf1 ? 1 : 0;
      index = selected === 2 ? pf2 + 8 : selected === 1 ? pf1 : 0;
      playfields = { pf1, pf2, selected }; mode = 'dual-playfield';
    } else if (planes === 6) {
      halfbrite = !!(index & 32); index &= 31; mode = 'EHB';
    }
    const word = paletteWord(frame, line, index);
    return { index, word: halfbrite ? colorModel.halfbriteWord(word) : word, mode, halfbrite, playfields };
  }
  // Convert RGB12 once per colour. Reading and writing words through views
  // with the same byte order keeps the public output RGBA on every host.
  let rgb12;
  function colourTable() {
    if (!rgb12) {
      const bytes = new Uint8Array(4096 * 4);
      for (let word = 0; word < 4096; word++) bytes.set(colorModel.rgbaWord(word), word * 4);
      rgb12 = new Uint32Array(bytes.buffer);
    }
    return rgb12;
  }
  function render(chip, frame) {
    const modes = snapshotModel.renderLines({ chip, frame }, spriteModel, fail);
    const colours = colourTable(), indices = new Uint32Array(64);
    const pixels = new Uint32Array(frame.outputWidth * frame.lines);
    for (let line = 0; line < frame.lines; line++) {
      const mode = modes[line], base = line * frame.outputWidth;
      const stop = Math.min(frame.outputWidth, mode.stop);
      pixels.fill(colours[paletteWord(frame, line, 0)], base, base + frame.outputWidth);
      if (mode.ham) {
        hamLine(chip, frame, mode, frame.outputWidth - 1, (nativeX, decoded, word) => {
          const end = Math.min(stop, nativeX + decoded.samples);
          for (let x = Math.max(0, nativeX); x < end; x++) pixels[base + x] = colours[word];
        });
      } else if (mode.enabled) {
        // EHB and dual-playfield selection depend only on the raw index
        // and row registers. Mid-line register events are rejected by renderLines.
        const count = 1 << mode.planes;
        for (let index = 0; index < count; index++) {
          indices[index] = colours[resolve(frame, mode, index).word];
        }
        const start = mode.start;
        for (let x = Math.max(0, start); x < stop;) {
          const decoded = decode(chip, frame, x, mode);
          // The first visible source pixel may be partially cropped.
          const end = Math.min(stop, start + (decoded.sourceX + 1) * decoded.samples);
          const colour = indices[decoded.index];
          while (x < end) pixels[base + x++] = colour;
        }
      }
      if (mode.sprites) for (let x = 0; x < frame.outputWidth; x++) {
        const sprite = spriteModel.sample(frame, line, x, decode(chip, frame, x, mode).index);
        if (sprite && sprite.visible) pixels[base + x] = colours[paletteWord(frame, line, sprite.paletteIndex)];
      }
    }
    return new Uint8ClampedArray(pixels.buffer);
  }
  function explainPixel(chip, frame, x, line) {
    const modes = snapshotModel.renderLines({ chip, frame }, spriteModel, fail);
    if (!Number.isInteger(x) || !Number.isInteger(line) || x < 0 || x >= frame.outputWidth || line < 0 || line >= frame.lines) {
      throw new Error('Display reference: pixel out of bounds');
    }
    const mode = modes[line], planes = [], decoded = decode(chip, frame, x, mode, planes);
    let resolved, ham = null;
    if (mode.ham) {
      resolved = { mode: 'HAM6', halfbrite: false, index: 0, rgba: colorModel.rgbaWord(paletteWord(frame, line, 0)) };
      if (decoded.active) hamLine(chip, frame, mode, x, (nativeX, current, word, before) => {
        if (current.sourceX !== decoded.sourceX) return;
        const operation = (current.index >> 4) & 3;
        resolved.index = operation === 0 ? current.index & 15 : null;
        resolved.rgba = colorModel.rgbaWord(word);
        ham = { operation: ['palette', 'blue', 'red', 'green'][operation], value: current.index & 15,
          previous: colorModel.rgbaWord(before), sourcePixelsProcessed: current.sourceX + 1 };
      });
    } else {
      resolved = resolve(frame, mode, decoded.index);
      resolved.rgba = colorModel.rgbaWord(resolved.word);
    }
    const sprite = spriteModel.sample(frame, line, x, decoded.index);
    const rgba = sprite && sprite.visible ? colorModel.rgbaWord(paletteWord(frame, line, sprite.paletteIndex)) : resolved.rgba;
    return { line, outputX: x, playfieldX: decoded.sourceX, samplesPerPixel: decoded.samples,
      active: decoded.active, planes, rawIndex: decoded.index, mode: resolved.mode, halfbrite: resolved.halfbrite,
      ...(resolved.playfields ? { playfields: resolved.playfields } : {}),
      ...(ham ? { ham } : {}),
      palette: { source: ham && ham.operation !== 'palette' ? 'hold-modify' : 'line', index: resolved.index, rgba: resolved.rgba }, sprite,
      final: `#${rgba.slice(0, 3).map(value => value.toString(16).padStart(2, '0')).join('')}` };
  }
  return { render, explainPixel };
}

module.exports = createReferenceRenderer(require('../model/frameState'), require('../model/color'), require('./sprites'));
module.exports.createReferenceRenderer = createReferenceRenderer;
