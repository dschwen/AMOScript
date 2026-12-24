/* jshint esversion: 6 */
'use strict';

function createPhysicalBridge(display, options, ChipMemory, snapshotModel, staticFrame, copperBuilder, copperInterpreter) {
  const memory = new ChipMemory(options.snapshotChipBytes);
  const records = new Map();
  let revision = 0;
  let copperAllocation = null;
  function prune() {
    for (const [target, buffers] of records) {
      const active = display.screens.get(target.id) === target || (display.isPresented && display.isPresented(target));
      for (const [buffer, record] of buffers) {
        if (active && (buffer === target.pixels || buffer === target.physicalPixels)) continue;
        memory.free(record.allocation); buffers.delete(buffer);
      }
      if (!active) records.delete(target);
    }
    if (!records.size && copperAllocation) { memory.free(copperAllocation); copperAllocation = null; }
  }
  // Gather one bit from each byte into a nibble, leftmost pixel first.
  // Masking leaves four disjoint contributions to the top byte (8,4,2,1).
  function nibble(pixels, plane) {
    return Math.imul((pixels >>> plane) & 0x01010101, 0x08040201) >>> 24;
  }
  function pack(target, packed, rowBytes, depth) {
    // Hosts may change indexed bytes without a display revision. Read them all
    // on each snapshot, packing eight pixels per plane byte without branching
    // on individual bits. Assemble explicitly to avoid host byte-order assumptions.
    const { physicalPixels: pixels, width, height, colours } = target;
    const planeBytes = rowBytes * height, invalid = (256 - colours) * 0x01010101;
    packed.fill(0);
    for (let y = 0; y < height; y++) {
      let x = 0, at = y * width, dest = y * rowBytes;
      for (; x + 8 <= width; x += 8, at += 8, dest++) {
        const left = pixels[at] | pixels[at + 1] << 8 | pixels[at + 2] << 16 | pixels[at + 3] << 24;
        const right = pixels[at + 4] | pixels[at + 5] << 8 | pixels[at + 6] << 16 | pixels[at + 7] << 24;
        if ((left | right) & invalid) throw new Error('Invalid indexed pixel in physical screen');
        for (let plane = 0; plane < depth; plane++) {
          packed[dest + plane * planeBytes] = (nibble(left, plane) << 4) | nibble(right, plane);
        }
      }
      // The final partial byte and any word padding must stay zero on the right.
      for (; x < width; x++, at++) {
        const index = pixels[at];
        if (index >= colours) throw new Error('Invalid indexed pixel in physical screen');
        for (let plane = 0; plane < depth; plane++) {
          packed[dest + plane * planeBytes] |= ((index >> plane) & 1) << (7 - (x & 7));
        }
      }
    }
  }
  function prepare(target) {
    prune();
    if (!ArrayBuffer.isView(target.physicalPixels) ||
        Object.prototype.toString.call(target.physicalPixels) !== '[object Uint8Array]' ||
        target.physicalPixels.length !== target.width * target.height) throw new Error('Invalid physical indexed buffer');
    const rowBytes = Math.ceil(target.width / 16) * 2, depth = Math.log2(target.colours);
    let buffers = records.get(target);
    if (!buffers) { buffers = new Map(); records.set(target, buffers); }
    let record = buffers.get(target.physicalPixels);
    if (!record) {
      const allocation = memory.allocate(rowBytes * target.height * depth);
      record = { allocation, packed: new Uint8Array(allocation.length) };
      buffers.set(target.physicalPixels, record);
    }
    pack(target, record.packed, rowBytes, depth);
    memory.writeBytes(record.allocation.address, record.packed);
    const pointers = Array.from({ length: depth }, (_, plane) => record.allocation.address + plane * rowBytes * target.height);
    return { width: target.width, height: target.height, depth, pointers, rowBytes,
      palette: target.palette, hires: !!(target.mode & 0x8000), lace: !!(target.mode & 4), ham: target.ham, x: target.hardwareX, y: target.hardwareY,
      bplcon2: (target.spritePriority << 3) | target.spritePriority };
  }
  function snapshot(target) {
    const { rowBytes, depth, pointers } = prepare(target);
    const frame = staticFrame({ width: target.width, height: target.height, depth, pointers, rowBytes,
      palette: target.palette, hires: !!(target.mode & 0x8000), ham: target.ham, revision: ++revision,
      videoRate: options.snapshotVideoRate, pixelAspect: options.snapshotPixelAspect,
      origin: { x: target.hardwareX, y: target.hardwareY } });
    return snapshotModel.createSnapshot({ chip: memory.bytes, frame });
  }
  // Static presentation of both fields: weave row tables, never CPU RGBA.
  // Every pointer still refers to the authoritative planar chip allocation.
  function weave(even, odd) {
    const source = even.frame, lines = source.lines * 2;
    if (odd.frame.lines !== source.lines || odd.frame.outputWidth !== source.outputWidth) throw Error('Interlaced field geometry differs');
    let numerator = source.pixelAspect.numerator * 2, denominator = source.pixelAspect.denominator;
    let divisor = numerator, remainder = denominator;
    while (remainder) { const next = divisor % remainder; divisor = remainder; remainder = next; }
    const frame = { ...source, revision: ++revision, lines, outputHeight: lines, interlaceField: null,
      origin: { x: source.origin.x, y: source.origin.y * 2 },
      pixelAspect: { numerator: numerator / divisor, denominator: denominator / divisor } };
    for (const [name, stride] of [['lineRegs', 32], ['linePal', 1024], ['lineSprites', 32], ['lineEvents', source.maxEvents * 4]]) {
      frame[name] = new source[name].constructor(lines * stride);
      for (let y = 0; y < lines; y++) {
        const field = (y & 1) ? odd.frame : source, row = y >> 1;
        frame[name].set(field[name].subarray(row * stride, (row + 1) * stride), y * stride);
      }
    }
    const overflow = []; frame.eventOffsets = new Uint32Array(lines + 1);
    for (let y = 0; y < lines; y++) {
      const field = (y & 1) ? odd.frame : source, row = y >> 1;
      overflow.push(...field.overflowEvents.subarray(field.eventOffsets[row] * 4, field.eventOffsets[row + 1] * 4));
      frame.eventOffsets[y + 1] = overflow.length / 4;
    }
    frame.overflowEvents = Uint32Array.from(overflow);
    return snapshotModel.createSnapshot({ chip: odd.chip, frame });
  }
  function snapshotDisplay(targets, geometry, windows = null, parity = null, prepared = new Map()) {
    if(!windows&&targets.some(target=>target.mode&4))windows=targets.map(target=>({target,
      x:target.hardwareX,y:target.hardwareY,width:target.windowWidth,height:target.windowHeight,
      offsetX:target.offsetX,offsetY:target.offsetY}));
    if (!targets.length) throw new Error('Display snapshot needs at least one screen');
    const source = target => { if(!prepared.has(target))prepared.set(target,prepare(target));return {...prepared.get(target)}; };
    let views = targets.map((target, index) => {
      const view = source(target), window = windows ? windows[index] : target.windowed ? {
        x: target.hardwareX, y: target.hardwareY, width: target.windowWidth, height: target.windowHeight,
        offsetX: target.offsetX, offsetY: target.offsetY } : null;
      const dual = window && window.dual;
      if (dual) {
        const other = source(dual.target), width = window.width, height = window.height;
        if (dual.offsetX + width > dual.target.width || dual.offsetY + height > dual.target.height) throw Error('Dual Playfield window exceeds secondary bitmap');
        // Separate bitmap planes feed alternating OCS playfields. The primary
        // owns all 32 palette registers; PF2 uses registers 8..15.
        const pointers = [];
        for (let i = 0; i < view.depth; i++) {
          pointers.push(view.pointers[i]);
          if (i < other.depth) pointers.push(other.pointers[i] + (dual.offsetY - window.offsetY) * view.rowBytes + ((dual.offsetX >> 4) - (window.offsetX >> 4)) * 2);
        }
        view.pointers = pointers; view.depth += other.depth; view.dualPlayfield = true;
      }
      // OCS DIWSTOP cannot directly encode an early vertical end. Default
      // Screen Open bitmaps need the same DMA-bounded window as explicit crops.
      if (!window) {
        if(view.lace){view.height=Math.floor(view.height/2);view.pointers=view.pointers.map(pointer=>pointer+parity*view.rowBytes);view.rowBytes*=2;}
        return view.y + view.height < 128 ? { ...view, dmaWindow: true } : view;
      }
      const { offsetX, offsetY } = window;
      if (offsetX + window.width > target.width || offsetY + window.height > target.height) throw new Error('Screen window extends outside physical bitmap');
      const fine = offsetX & 15;
      const delay = fine ? (view.hires ? 8 - (fine >> 1) : 16 - fine) : 0;
      return { ...view, width: Math.min(window.width, ((view.hires ? 448 : 464) - window.x) * (view.hires ? 2 : 1)), height: Math.floor(window.height/(view.lace?2:1)), x: window.x, y: window.y,
        rowBytes: view.rowBytes*(view.lace?2:1),
        pointers: view.pointers.map(pointer => pointer + (offsetY+(view.lace?parity:0)) * view.rowBytes + (offsetX >> 4) * 2),
        scroll: delay | ((dual ? ((dual.offsetX & 15) ? 16 - (dual.offsetX & 15) : 0) : delay) << 4), fetchAdvance: view.hires ? 4 : 8 };
    });
    const originalViews = views;
    const bounds = windows ? display.windowGeometry(windows, geometry.standard) : null;
    if (bounds) views = views.filter(view => view.height>0 && view.y < bounds.end && view.y + view.height > 26).map(view => {
      const top = Math.max(26, view.y), bottom = Math.min(bounds.end, view.y + view.height);
      return { ...view, y: top, height: bottom - top, dmaWindow: view.y < 26 || bottom < 128,
        pointers: view.pointers.map(pointer => pointer + (top - view.y) * view.rowBytes) };
    });
    // A completely covered lower screen never supplies a raster slice. Its
    // mode/palette must not gate the displayed owner (e.g. HAM title swapping).
    // Compare hardware widths; retain partially exposed windows and all bounds.
    if (windows) views = views.filter((view, index, all) => !all.slice(0, index).some(front =>
      front.x <= view.x && front.x + front.width / (front.hires ? 2 : 1) >= view.x + view.width / (view.hires ? 2 : 1) &&
      front.y <= view.y && front.y + front.height >= view.y + view.height));
    if(parity==null&&views.some(view=>view.lace))return weave(
      snapshotDisplay(targets,geometry,windows,0,prepared),snapshotDisplay(targets,geometry,windows,1,prepared));
    const overlap = views.some((view, index) => views.slice(index + 1).some(other => view.y < other.y + other.height && other.y < view.y + view.height));
    const touching = views.some((view, index) => !view.ham && !view.hires && views.slice(index + 1).some(other =>
      !other.ham && !other.hires && (view.y + view.height === other.y || other.y + other.height === view.y)));
    if (windows && (windows.some(window => window.priority) || overlap || touching || views.some(view => view.y > 255))) {
      // Native MkD/MkA chooses one screen for each horizontal slice. A switch
      // starts with DMA disabled on a setup row, never a software overlay.
      if (views.some(view => {
        const neighbours = views.filter(other => other !== view && view.y < other.y + other.height && other.y < view.y + view.height);
        return (view.ham && views.length > 1) || neighbours.some(other => view.hires || other.hires);
      })) {
        throw new Error('Screen priority requires lowres non-HAM windows for overlaps');
      }
      const boundaries = [...new Set(views.flatMap(view => [view.y, view.y + view.height]))].sort((a, b) => a - b);
      const slices = [];
      for (let i = 0; i < boundaries.length - 1; i++) {
        const y = boundaries[i], end = boundaries[i + 1];
        const owner = views.find(view => view.y <= y && view.y + view.height > y);
        if (!owner) continue;
        const last = slices[slices.length - 1];
        if (last && last.owner === owner && last.end === y) last.end = end;
        else slices.push({ owner, y, end });
      }
      views = slices.map((slice, index) => {
        const previous = slices[index - 1], next = slices[index + 1];
        // A foreground start blanks its preceding row; resuming a lower
        // screen blanks its first row (native start/end cut boundaries).
        const resume = previous && previous.end === slice.y && slice.owner.y < slice.y;
        const y = slice.y + (resume ? 1 : 0);
        const end = slice.end - (next && next.y === slice.end && next.owner.y === next.y ? 1 : 0);
        if (end < y) throw new Error('Screen priority slice is too short for setup');
        return { ...slice.owner, y, windowY: Math.min(slice.owner.y, 255), windowEnd: slice.owner.y + slice.owner.height, height: end - y, setupOnly: end === y,
          pointers: slice.owner.pointers.map(pointer => pointer + (y - slice.owner.y) * slice.owner.rowBytes),
          blankSetup: index > 0 };
      });
    }
    views.sort((a, b) => a.y - b.y);
    views = views.map((view, index) => view.dmaWindow ? { ...view, windowY: 1,
      windowEnd: options.snapshotStandard === 'NTSC' ? 261 : 311, blankSetup: index > 0 } :
      view.y > 255 ? { ...view, windowY: 255, blankSetup: index > 0 } : view);
    const top = bounds ? bounds.top : Math.min(...views.map(view => view.y));
    const compiled = copperBuilder(views, { origin: { x: bounds ? bounds.left : Math.min(...originalViews.map(view => view.x)), y: top },
      outputWidth: bounds ? (bounds.right - bounds.left) * 2 : Math.min(454, Math.max(...views.map(view => view.x + view.width / (view.hires ? 2 : 1)))) * 2 - Math.min(...originalViews.map(view => view.x)) * 2,
      lines: bounds ? bounds.bottom - top : Math.max(...views.map(view => view.y + view.height)) - top,
      backgroundPalette: geometry.backdropColour == null ? originalViews[0].palette : [geometry.backdropColour, ...originalViews[0].palette.slice(1)],
      standard: options.snapshotStandard, videoRate: options.snapshotVideoRate,
      paletteRows: display.paletteRows ? display.paletteRows(views.length ? views : originalViews) : [],
      pixelAspect: options.snapshotPixelAspect || { numerator: 1, denominator: parity!=null ? 2 : views.length === 1 && views[0].hires ? 1 : 2 }, ...geometry });
    if (copperAllocation) { memory.free(copperAllocation); copperAllocation = null; }
    copperAllocation = memory.allocate(compiled.bytes.length);
    memory.writeBytes(copperAllocation.address, compiled.bytes);
    const result = copperInterpreter(memory.bytes, { ...compiled.interpretOptions, initialRegisters: compiled.initialRegisters,
      address: copperAllocation.address, revision: ++revision }).snapshot;
    if (display.writeSprites) display.writeSprites(result.frame);
    // Palette writes after setup-row capture remain timed copper events.
    // Both sprite resolvers consume them; they need not all precede capture.
    return snapshotModel.createSnapshot(result);
  }
  return { snapshot, snapshotDisplay, prune };
}

module.exports = createPhysicalBridge;
