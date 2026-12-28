'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
module.exports=async function(browser){
 const root=path.join(__dirname,'../../demos'),manifest=JSON.parse(fs.readFileSync(path.join(root,'amcaf-examples-manifest.json'))),page=await browser.newPage({viewport:{width:1000,height:900}}),errors=[],network=[];
 page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:/,route=>{network.push(route.request().url());return route.abort();});
 try{
  assert.strictEqual(manifest.programs.length,12);const catalogue=fs.readFileSync(path.join(root,'amcaf-examples.md'),'utf8');
  for(const item of manifest.programs)assert(catalogue.includes('https://htmlpreview.github.io/?https://github.com/dschwen/AMOScript/blob/master/demos/'+item.file));
  for(const p of manifest.programs){if(p.compiled)continue;await page.goto(pathToFileURL(path.join(root,p.file)).href);assert.strictEqual(await page.locator('pre').textContent(),p.error);assert.strictEqual(await page.locator('#play-game').count(),0);}
  await require('./checkAmcafRequester')(page,root);
  await require('./checkAmcafDevices')(page,root);
  const fontOracle=require('../fixtures/amcaf/fonts.json'),utility=require('./amcafUtilityFixtures');
  for(const source of ['Fonts.AMOS','Iff2Raw.AMOS','SamBankFixer.AMOS']){
   const item=manifest.programs.find(p=>p.source===source);assert(item.compiled);await page.goto(pathToFileURL(path.join(root,item.file)).href);
   await page.evaluate(()=>{const make=AMOS_BROWSER.createCanvasHost;AMOS_BROWSER.createCanvasHost=(...args)=>{const host=make(...args);window.exampleRenderer=args[1].renderer;return{...host,attach(p){window.exampleProgram=p;return host.attach(p);}};};});
   if(source!=='Fonts.AMOS'){assert(await page.locator('#play-game').isDisabled());await page.click('#utility-sample');}
   await page.click('#play-game');await page.waitForFunction(()=>!!window.exampleProgram);
   assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');
   assert.strictEqual(await page.evaluate(()=>typeof AMOS_WEB_AUDIO_STREAM==='function'),source==='SamBankFixer.AMOS');
   assert.strictEqual(await page.evaluate(()=>exampleProgram.compilation.omittedFeatures.includes('amcaf-playback')),source!=='SamBankFixer.AMOS');
   if(source==='Fonts.AMOS'){
    for(let stage=0;stage<2;stage++){await page.waitForFunction(line=>exampleProgram.state.waiting==='key'&&exampleProgram.state.location.line===line,stage?55:39);
     const pixels=await page.evaluate(()=>Array.from(exampleProgram.display.screen().pixels));for(const r of fontOracle.regions.filter(r=>r.stage===stage))for(let row=0;row<r.height;row++)assert.deepStrictEqual(pixels.slice((r.top+row)*320,(r.top+row+1)*320),r.rows[row]);
     assert.strictEqual(await page.evaluate(()=>{const snapshot=exampleProgram.display.snapshotDisplay(),result=exampleRenderer.render(snapshot),gpu=exampleRenderer.readPixels(),cpu=exampleProgram.display.canvasFrame();if(result.backend!=='gpu')return false;const scale=result.width/cpu.width;for(let y=0;y<cpu.height;y++)for(let x=0;x<cpu.width;x++)for(let c=0;c<4;c++)if(gpu[(y*result.width+x*scale)*4+c]!==cpu.rgba[(y*cpu.width+x)*4+c])return false;return true;}),true,'font CPU/GPU parity');
     await page.locator('#game-input').focus();await page.keyboard.press('Space');}
   }else if(source==='SamBankFixer.AMOS'){
    await page.waitForFunction(()=>exampleProgram.state.waiting==='key');await page.locator('#game-input').focus();await page.keyboard.press('Space');
   }
   await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-source-error'),'');
   if(source!=='Fonts.AMOS'){
    await page.waitForFunction(()=>document.querySelector('#utility-downloads a'));
    const names=source==='Iff2Raw.AMOS'?['converted.col','converted.raw']:['sample.abk'],fixture=source==='Iff2Raw.AMOS'?utility.picture():utility.sample();
    for(const name of names){const expected=name.endsWith('.col')?fixture.col:name.endsWith('.raw')?fixture.raw:fixture.fixed;assert.deepStrictEqual(await page.evaluate(name=>Array.from(AMOS_GAME_PAGE.files.read(name),c=>c.charCodeAt(0)),name),Array.from(expected));const a=page.locator('#utility-downloads a').filter({hasText:'Download '+name});const bytes=await a.evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));assert.deepStrictEqual(bytes,Array.from(expected));}
    if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
    await page.setInputFiles('#utility-upload',{name:source==='Iff2Raw.AMOS'?'uploaded.iff':'uploaded.abk',mimeType:'application/octet-stream',buffer:fixture.input});await page.waitForFunction(()=>document.getElementById('utility-message').textContent.startsWith('Ready: uploaded'));await page.waitForTimeout(150);assert.match(await page.locator('#utility-message').textContent(),/^Ready: uploaded/);assert.strictEqual(await page.locator('#utility-downloads a').count(),0);
    await page.locator('#game-restart').evaluate(node=>node.click());
    if(source==='SamBankFixer.AMOS'){await page.waitForFunction(()=>exampleProgram.state.waiting==='key');await page.locator('#game-input').focus();await page.keyboard.press('Space');}
    await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-source-error'),'');
   }
   await page.evaluate(()=>AMOS_GAME_PAGE.dispose());
  }
  const first=manifest.programs.find(p=>p.source==='Protracker.AMOS');assert(first.compiled);
  await page.goto(pathToFileURL(path.join(root,first.file)).href);
  await page.evaluate(()=>{
    const make=AMOS_BROWSER.createCanvasHost;
    AMOS_BROWSER.createCanvasHost=(...args)=>{const host=make(...args);return{...host,attach(p){window.protracker1=p;const tick=p.tick.bind(p);let stalled=false;p.tick=(...args)=>{const result=tick(...args);if(!stalled&&p.state.tracker.playing){stalled=true;const until=performance.now()+1300;while(performance.now()<until){} }return result;};return host.attach(p);}};};
    const start=AudioBufferSourceNode.prototype.start;window.protrackerAudibleStarts=0;
    AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer&&this.buffer.getChannelData(0).some(value=>value!==0))protrackerAudibleStarts++;return start.apply(this,args);};
  });
  assert.strictEqual(await page.locator('#game-keyboard').inputValue(),'typing');await page.click('#play-game');
  await page.waitForFunction(()=>window.protracker1?.state.tracker.position?.position.sequence.ticks>=12&&protrackerAudibleStarts>0);
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-phase'),'running');
  for(const [key,name,value]of [['1','voi',14],['1','voi',15],['2','voi',13],['2','voi',15],['3','voi',11],['3','voi',15],['4','voi',7],['4','voi',15],['ArrowDown','vol',63],['ArrowUp','vol',64],['ArrowLeft','bpm',124],['ArrowRight','bpm',125]]){
    await page.keyboard.press(key);await page.waitForFunction(([name,value])=>protracker1.state.variables['int_'+name]===value,[name,value]);
  }
  await page.locator('.game-debug').evaluate(node=>node.open=true);
  await page.locator('[data-debug-log]').selectText();const selectedLog=await page.locator('[data-debug-log]').textContent();
  await page.locator('#game-stop').evaluate(node=>node.click());await page.waitForTimeout(250);
  assert.strictEqual(await page.locator('[data-debug-log]').textContent(),selectedLog);assert.strictEqual(await page.evaluate(()=>getSelection().toString()),selectedLog);
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(text){window.copiedDebug=text;return Promise.resolve();}}});});
  await page.locator('[data-debug-copy]').evaluate(node=>node.click());assert.strictEqual(await page.evaluate(()=>window.copiedDebug),selectedLog);
  await page.evaluate(()=>getSelection().removeAllRanges());await page.waitForFunction(()=>document.querySelector('[data-debug-log]').textContent.includes('"phase": "stopped"'));
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined}));await page.locator('[data-debug-copy]').evaluate(node=>node.click());assert.strictEqual(await page.evaluate(()=>getSelection().toString()),await page.locator('[data-debug-log]').textContent());await page.evaluate(()=>getSelection().removeAllRanges());
  await page.locator('.game-debug').evaluate(node=>node.open=false);
  const firstTick=await page.evaluate(()=>protracker1.state.tracker.position.position.sequence.ticks);
  await page.waitForTimeout(60);assert.strictEqual(await page.evaluate(()=>protracker1.state.tracker.position.position.sequence.ticks),firstTick);
  await page.locator('#game-resume').evaluate(node=>node.click());
  await page.waitForFunction(tick=>protracker1.state.tracker.position.position.sequence.ticks>tick,firstTick);
  if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
  const firstCanvas=await page.locator('#game-input').boundingBox();await page.mouse.move(firstCanvas.x+firstCanvas.width/2,firstCanvas.y+firstCanvas.height/2);await page.mouse.down();
  await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');await page.mouse.up();
  assert.strictEqual(await page.evaluate(()=>protracker1.state.tracker.playing),false);
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());
  await page.goto(pathToFileURL(path.join(root,'amcaf-drums.html')).href);
  await page.evaluate(()=>{const make=AMOS_BROWSER.createCanvasHost;AMOS_BROWSER.createCanvasHost=(...args)=>{const h=make(...args);return{...h,attach(p){window.drums=p;return h.attach(p);}};};});
  await page.click('#play-game');await page.waitForFunction(()=>window.drums?.animSnapshot().some(c=>c.index>0));
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-source-error'),'');
  await page.locator('#game-stop').evaluate(node=>node.click());const pausedDrums=await page.evaluate(()=>JSON.stringify(drums.animSnapshot()));await page.waitForTimeout(60);assert.strictEqual(await page.evaluate(()=>JSON.stringify(drums.animSnapshot())),pausedDrums);
  await page.locator('#game-resume').evaluate(node=>node.click());await page.waitForFunction(before=>JSON.stringify(drums.animSnapshot())!==before,pausedDrums);
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());
  const music=manifest.programs.find(p=>p.source==='Protracker2.AMOS');assert(music.compiled);
  await page.goto(pathToFileURL(path.join(root,music.file)).href);
  await page.evaluate(()=>{const make=AMOS_BROWSER.createCanvasHost;AMOS_BROWSER.createCanvasHost=(...args)=>{const h=make(...args);return{...h,attach(p){window.protracker2=p;const tick=p.tick.bind(p);let stalled=false;p.tick=(...args)=>{const result=tick(...args);if(!stalled&&p.state.tracker.playing){stalled=true;const until=performance.now()+1300;while(performance.now()<until){} }return result;};return h.attach(p);}};};});
  await page.click('#play-game');await page.waitForFunction(()=>window.protracker2?.state.tracker.position?.position.sequence.ticks>=12);
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-source-error'),'');
  await page.locator('#game-stop').evaluate(node=>node.click());const meterTick=await page.evaluate(()=>protracker2.state.tracker.position.position.sequence.ticks);await page.waitForTimeout(60);assert.strictEqual(await page.evaluate(()=>protracker2.state.tracker.position.position.sequence.ticks),meterTick);
  await page.locator('#game-resume').evaluate(node=>node.click());await page.waitForFunction(n=>protracker2.state.tracker.position.position.sequence.ticks>n,meterTick);
  if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
  const meterCanvas=await page.locator('#game-input').boundingBox();await page.mouse.move(meterCanvas.x+meterCanvas.width/2,meterCanvas.y+meterCanvas.height/2);await page.mouse.down();await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');await page.mouse.up();
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());
  const q=manifest.programs.find(p=>p.source==='QsinCosArcSqr.AMOS');assert(q.compiled);
  await page.goto(pathToFileURL(path.join(root,q.file)).href);
  await page.evaluate(()=>{const make=AMOS_BROWSER.createCanvasHost;AMOS_BROWSER.createCanvasHost=(...args)=>{const h=make(...args);return{...h,attach(p){window.mathsProgram=p;return h.attach(p);}};};});
  await page.click('#play-game');await page.waitForFunction(()=>window.mathsProgram?.state.variables.int_mx===160&&document.getElementById('game-viewport').dataset.phase==='running');
  const rect=await page.locator('#game-input').boundingBox();await page.mouse.move(rect.x+rect.width*.75,rect.y+rect.height*.5);
  await page.waitForFunction(()=>Math.abs(window.mathsProgram.state.variables.int_dx-80)<=1&&Math.abs(window.mathsProgram.state.variables.int_dy)<=1);
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');
  if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
  await page.locator('#game-input').focus();await page.keyboard.press('Escape');await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');
  await page.locator('#game-restart').evaluate(node=>node.click());await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='running');
  await page.locator('#game-stop').evaluate(node=>node.click());assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-phase'),'stopped');
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());assert.deepStrictEqual(errors,[]);assert.deepStrictEqual(network,[]);
  await page.goto(pathToFileURL(path.join(root,'amcaf-hawkeye.html')).href);
  await page.evaluate(()=>{const make=AMOS_BROWSER.createCanvasHost;AMOS_BROWSER.createCanvasHost=(...args)=>{const h=make(...args);return{...h,attach(p){window.hawkeye=p;return h.attach(p);}};};});
  await page.evaluate(()=>{
    window.initialAudioStarts=0;const make=AMOS_WEB_AUDIO_STREAM;
    window.AMOS_WEB_AUDIO_STREAM=(context,...args)=>{const create=context.createBufferSource.bind(context);context.createBufferSource=()=>{const source=create(),start=source.start.bind(source);source.start=(...args)=>{if(source.buffer?.getChannelData(0).some(v=>v!==0)&&context.state==='running')initialAudioStarts++;return start(...args);};return source;};return make(context,...args);};
  });
  await page.click('#play-game');await page.waitForFunction(()=>window.hawkeye?.state.tracker.position?.position.sequence.ticks>=8&&initialAudioStarts>0);
  assert.strictEqual(await page.locator('#game-sound').textContent(),'Mute sound');
  assert.strictEqual(await page.evaluate(()=>hawkeye.banks.get(3).name),'Work    ');
  assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'),'webgl');
  if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
  await page.selectOption('#game-keyboard','typing');await page.locator('#game-input').focus();await page.keyboard.press('x');
  await page.waitForFunction(()=>hawkeye.state.tracker.position.position.mask===14);
  const muted=await page.evaluate(()=>hawkeye.state.tracker.position.position.sampler.voices[0].active);assert.strictEqual(muted,false);
  await page.keyboard.press('x');await page.waitForFunction(()=>hawkeye.state.tracker.position.position.mask===15);
  await page.locator('#game-stop').evaluate(node=>node.click());const ticks=await page.evaluate(()=>hawkeye.state.tracker.position.position.sequence.ticks);await page.waitForTimeout(60);assert.strictEqual(await page.evaluate(()=>hawkeye.state.tracker.position.position.sequence.ticks),ticks);
  await page.locator('#game-resume').evaluate(node=>node.click());await page.waitForFunction(n=>hawkeye.state.tracker.position.position.sequence.ticks>n,ticks);
  await page.locator('#game-input').focus();await page.keyboard.press('x');await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.phase==='ended');
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());assert.deepStrictEqual(errors,[]);assert.deepStrictEqual(network,[]);
  // A failed initial resume must offer one-click recovery, not a mute/unmute cycle.
  await page.goto(pathToFileURL(path.join(root,'amcaf-hawkeye.html')).href);
  await page.evaluate(()=>{
    const Native=window.AudioContext;window.audioRecovery={attempts:0,pcm:0,starts:0};
    window.AudioContext=function(){const context=new Native();window.recoveryContext=context;const resume=context.resume.bind(context);context.resume=()=>{audioRecovery.attempts++;return audioRecovery.attempts===1?Promise.reject(Error('Prepared activation refusal')):resume();};
      const make=context.createBufferSource.bind(context);context.createBufferSource=()=>{const source=make(),start=source.start.bind(source);source.start=(...args)=>{if(source.buffer?.getChannelData(0).some(v=>v!==0))audioRecovery.starts++;return start(...args);};return source;};return context;};
    const make=AMOS_WEB_AUDIO_STREAM;window.AMOS_WEB_AUDIO_STREAM=(...args)=>{const host=make(...args);return{...host,command(e){if(e.type==='pcm')audioRecovery.pcm++;return host.command(e);}};};
  });
  await page.click('#play-game');await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.sound==='error');
  assert.strictEqual(await page.locator('#game-sound').textContent(),'Enable sound');assert.strictEqual(await page.evaluate(()=>audioRecovery.pcm),0);
  if(await page.evaluate(()=>!!document.fullscreenElement)){await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.fullscreenElement);}
  await page.locator('#game-sound').click();await page.waitForFunction(()=>document.getElementById('game-viewport').dataset.sound==='on'&&audioRecovery.starts>0);
  assert.strictEqual(await page.evaluate(()=>audioRecovery.attempts),2);assert.strictEqual(await page.locator('#game-sound').textContent(),'Mute sound');
  await page.evaluate(()=>recoveryContext.suspend());await page.waitForFunction(()=>document.getElementById('game-sound').textContent==='Enable sound');
  await page.waitForTimeout(60);const starts=await page.evaluate(()=>audioRecovery.starts);
  await page.locator('#game-sound').click();await page.waitForFunction(n=>document.getElementById('game-viewport').dataset.sound==='on'&&audioRecovery.starts>n,starts);
  assert.strictEqual(await page.evaluate(()=>audioRecovery.attempts),3);
  await page.evaluate(()=>AMOS_GAME_PAGE.dispose());assert.deepStrictEqual(errors,[]);assert.deepStrictEqual(network,[]);
  console.log('AMCAF examples passed: original Fonts has two independent pixel scenes and GPU parity; Iff2Raw and SamBankFixer complete sample/upload/download workflows. 12 catalogue entries/preview links, honest blocker pages and original Protracker2 animation/pause/mouse exit and quick-maths mouse/exit/restart with WebGL. Hawkeye Work-bank music and compiled voice controls also pass; one-click activation/suspension recovery passes; the original Protracker1 interface plays audible music, changes voices/volume/tempo with keyboard input, pauses/resumes and exits through Mouse Key. The live drum Anim harness starts, pauses and resumes with WebGL.');
 }finally{await page.close();}
};
