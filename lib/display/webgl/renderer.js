/* jshint esversion: 6 */
'use strict';

function createRendererFactory(snapshotModel, spriteModel, createResources, createShaderSources, presentationLayout) {
  return function createRenderer(canvas, options = {}) {
    const fail = (message, line = null) => { throw new Error(`GPU display: ${message}${line == null ? '' : ` on line ${line}`}`); };
    if (options.onStateChange != null && typeof options.onStateChange !== 'function') fail('invalid state listener');
    let info = null, lastResult = null, lastError = null, frames = 0;
    let presentationOptions = null, lastPresentation = null, presentations = 0;
    const resources = createResources(canvas, { onStateChange: event => {
      if (event.state === 'ready' && info) {
        try { draw(); if (presentationOptions) present(presentationOptions); } catch (error) { lastError = error.message; }
      }
      if (options.onStateChange) options.onStateChange({ ...event, state: lastError && event.state === 'ready' ? 'error' : event.state, error: lastError || event.error });
    } });
    function validate(snapshot) {
      const modes = snapshotModel.renderLines(snapshot, spriteModel, fail);
      const { chip, frame } = snapshot, caps = resources.capabilities;
      if (frame.outputWidth > Math.min(caps.maxTextureSize, caps.maxViewport[0]) ||
          Math.max(1, frame.lines) > Math.min(caps.maxTextureSize, caps.maxViewport[1])) fail('frame exceeds capabilities');
      let hamWidth = 0;
      // The GPU must preflight every fetch before uploading. The CPU checks
      // individual reads instead so pixel traces retain the exact failing x.
      for (const mode of modes) {
        const { line, row, start, stop, samples, planes } = mode;
        const end = Math.min(frame.outputWidth, stop);
        if (!mode.enabled || end <= Math.max(0, start)) continue;
        const last = Math.floor((end - 1 - start) / samples);
        if (mode.ham) {
          if (last >= 4096) fail('HAM source span exceeds supported limit', line);
          hamWidth = Math.max(hamWidth, last + 1);
        }
        for (let plane = 0; plane < planes; plane++) {
          const bit = last + (plane & 1 ? mode.evenOffset : mode.oddOffset);
          if (bit >= 0 && frame.lineRegs[row + plane] + Math.floor(bit / 8) >= chip.length) {
            fail(`bitplane ${plane + 1} fetch out of bounds`, line);
          }
        }
      }
      if (hamWidth > Math.min(caps.maxTextureSize, caps.maxViewport[0])) fail('HAM source span exceeds texture capabilities');
      return hamWidth;
    }
    function draw() {
      if (!info) fail('no frame is loaded');
      lastError = null;
      resources.prepareHam(info.hamWidth, Math.max(1, info.lines));
      if (info.lines) {
        resources.runPass('decode', 'indexBuf', { chip: 'chip', regs: 'lineRegs' }, { nativeSamples: info.samples });
        let history = 'indexBuf', hamPasses = 0;
        if (info.hamWidth) {
          resources.runPass('hamDecode', 'hamA', { chip: 'chip', regs: 'lineRegs', palette: 'linePal' }, { nativeSamples: info.samples, outputWidth: info.width });
          history = 'hamA'; hamPasses++;
          for (let distance = 1; distance < info.hamWidth; distance *= 2) {
            const target = history === 'hamA' ? 'hamB' : 'hamA';
            resources.runPass('hamScan', target, { history }, { scanStride: distance });
            history = target; hamPasses++;
          }
        }
        info.passes = 2 + hamPasses;
        resources.runPass('resolve', 'colourBuf', { indices: 'indexBuf', regs: 'lineRegs', palette: 'linePal', sprites: 'lineSprites', hamHistory: history }, { nativeSamples: info.samples });
        frames++;
      }
      lastResult = Object.freeze({ backend: info.lines ? 'gpu' : 'gpu-empty', passes: info.lines ? info.passes : 0,
        revision: info.revision, width: info.width, lines: info.lines });
      return lastResult;
    }
    function render(snapshot) {
      if (resources.state === 'disposed') fail('renderer is disposed');
      const hamWidth = validate(snapshot);
      const { frame } = snapshot;
      info = { revision: frame.revision, width: frame.outputWidth, lines: frame.lines, samples: frame.samplesPerLowresPixel, hamWidth,
        pixelAspect: { ...frame.pixelAspect } };
      lastError = null;
      try {
        if (!resources.upload(snapshot)) {
          lastResult = Object.freeze({ backend: 'unavailable', reason: 'context-lost', passes: 0 }); return lastResult;
        }
        return draw();
      } catch (error) {
        lastError = error.message; lastResult = Object.freeze({ backend: 'unavailable', reason: error.message, passes: 0 }); throw error;
      }
    }
    function clear() {
      info = null; presentationOptions = null; lastPresentation = null; lastResult = null; lastError = null;
      if (resources.state === 'disposed') fail('renderer is disposed');
      if (resources.state !== 'ready' || resources.context.isContextLost()) return;
      const gl = resources.context;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (gl.getError() !== gl.NO_ERROR) fail('clear GL error');
    }
    function readPixels() {
      if (resources.state !== 'ready' || lastError) fail(lastError || `context is ${resources.state}`);
      if (!info) fail('no frame is loaded');
      if (!info.lines) return new Uint8ClampedArray(0);
      const gl = resources.context, target = resources.getTexture('colourBuf');
      const bytes = new Uint8ClampedArray(info.width * info.lines * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1); gl.readPixels(0, 0, info.width, info.lines, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      const error = gl.getError(); if (error !== gl.NO_ERROR) fail(`readback GL error ${error}`);
      return bytes;
    }
    function present(options = {}) {
      if (!info) fail('no frame is loaded');
      if (resources.state === 'disposed') fail('renderer is disposed');
      if (lastError) fail(lastError);
      const width = options.width == null ? canvas.width : options.width, height = options.height == null ? canvas.height : options.height;
      const layout = presentationLayout({ outputWidth: info.width, lines: info.lines, pixelAspect: info.pixelAspect }, width, height, options);
      if (width > resources.capabilities.maxViewport[0] || height > resources.capabilities.maxViewport[1]) fail('presentation exceeds capabilities');
      presentationOptions = { width, height, integerScale: options.integerScale,
        pixelAspect: options.pixelAspect ? { ...options.pixelAspect } : undefined };
      if (resources.state === 'lost' || resources.context.isContextLost()) return Object.freeze({ backend: 'unavailable', reason: 'context-lost', passes: 0 });
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const gl = resources.context;
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) fail('drawing buffer allocation failed');
      if (info.lines) resources.runPass('present', null, { image: 'colourBuf' }, { viewportHeight: height,
        imageWidth: info.width, imageHeight: info.lines, left: layout.x, top: layout.y, displayWidth: layout.width, displayHeight: layout.height });
      else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        const error = gl.getError(); if (error !== gl.NO_ERROR) fail(`clear GL error ${error}`);
      }
      presentations++;
      lastPresentation = Object.freeze({ backend: info.lines ? 'gpu' : 'gpu-empty', passes: info.lines ? 1 : 0, layout });
      return lastPresentation;
    }
    try {
      const sources = createShaderSources();
      for (const name of ['decode', 'hamDecode', 'hamScan', 'resolve', 'present']) resources.addPass(name, sources[name]);
    } catch (error) { resources.dispose(); throw error; }
    return { render, readPixels, present, clear, resources, dispose() { info = null; lastResult = null; presentationOptions = null; lastPresentation = null; resources.dispose(); },
      get state() { return lastError && resources.state === 'ready' ? 'error' : resources.state; },
      get stats() { return { gpuFrames: frames, drawCalls: resources.stats.passDraws, presentations, lastPresentation, lastResult, error: lastError }; } };
  };
}

if (typeof module === 'object' && module.exports) {
  module.exports = createRendererFactory(require('../model/frameState'), require('../reference/sprites'), require('./resources'), require('./shaders'), require('../presentation/layout'));
  module.exports.createRendererFactory = createRendererFactory;
} else globalThis.AMOS_WEBGL_RENDERER_FACTORY = createRendererFactory;
