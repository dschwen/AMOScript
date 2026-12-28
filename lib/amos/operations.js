/* jshint esversion: 6 */
'use strict';

const displayFactory = typeof module === 'object' && module.exports ? require('./display') : globalThis.AMOS_DISPLAY;
const bankReaderFactory = typeof module === 'object' && module.exports ? require('../BankReader') : globalThis.AMOS_BANK_READER;
const bankWriterFactory = typeof module === 'object' && module.exports ? require('../BankWriter') : globalThis.AMOS_BANK_WRITER;
const amalFactory = typeof module === 'object' && module.exports ? require('./amal') : globalThis.AMOS_AMAL;
const spriteBufferFactory = typeof module === 'object' && module.exports ? require('./spriteBuffer') : globalThis.AMOS_SPRITE_BUFFER;
const audioFactory = typeof module === 'object' && module.exports ? require('./audio') : globalThis.AMOS_AUDIO;
const modReaderFactory = typeof module === 'object' && module.exports ? require('./mod') : globalThis.AMOS_MOD;
const trackerFactory = typeof module === 'object' && module.exports ? require('./tracker') : globalThis.AMOS_TRACKER;
const amcafImploderFactory = typeof module === 'object' && module.exports ? require('./amcafImploder') : globalThis.AMOS_AMCAF_IMPLODER;
const amcafDosFactory=typeof module==='object'&&module.exports?require('./amcafDos'):globalThis.AMOS_AMCAF_DOS;
const amcafPatternFactory=typeof module==='object'&&module.exports?require('./amcafPattern'):globalThis.AMOS_AMCAF_PATTERN;
const amcafBankFontFactory = typeof module === 'object' && module.exports ? require('./amcafBankFont') : globalThis.AMOS_AMCAF_BANK_FONT;
const amcafMathFactory = typeof module === 'object' && module.exports ? require('./amcafMath') : globalThis.AMOS_AMCAF_MATH;
const amcafPitchFactory = typeof module === 'object' && module.exports ? require('./amcafPitch') : globalThis.AMOS_AMCAF_PITCH;
const amcafSequencerFactory = typeof module === 'object' && module.exports ? require('./amcafSequencer') : globalThis.AMOS_AMCAF_SEQUENCER;
const amcafPcmFactory = typeof module === 'object' && module.exports ? require('./amcafPcm') : globalThis.AMOS_AMCAF_PCM;
const amcafStreamFactory = typeof module === 'object' && module.exports ? require('./amcafStream') : globalThis.AMOS_AMCAF_STREAM;
const amcafPlaybackFactory = typeof module === 'object' && module.exports ? require('./amcafPlayback') : globalThis.AMOS_AMCAF_PLAYBACK;
const musicReaderFactory = typeof module === 'object' && module.exports ? require('./musicBank') : globalThis.AMOS_MUSIC_BANK;
const musicFactory = typeof module === 'object' && module.exports ? require('./music') : globalThis.AMOS_MUSIC;
const bankMemoryFactory = typeof module === 'object' && module.exports ? require('./bankMemory') : globalThis.AMOS_BANK_MEMORY;
const ilbmReaderFactory = typeof module === 'object' && module.exports ? require('../display/model/ilbm') : globalThis.AMOS_ILBM;
const ilbmWriterFactory = typeof module === 'object' && module.exports ? require('../display/model/ilbmWriter') : globalThis.AMOS_ILBM_WRITER;
const packedPictureReader = typeof module === 'object' && module.exports ? require('./packedPicture') : globalThis.AMOS_PACKED_PICTURE;
const threeDFactory = typeof module === 'object' && module.exports ? require('./threeD') : globalThis.AMOS_THREE_D;
const animReaderFactory = typeof module === 'object' && module.exports ? require('./anim') : globalThis.AMOS_ANIM;
const menusFactory = typeof module === 'object' && module.exports ? require('./menus') : globalThis.AMOS_MENUS;
const arrayReferencesFactory=typeof module==='object'&&module.exports?require('./arrayReferences'):globalThis.AMOS_ARRAY_REFERENCES;
const interfaceExecution=typeof module==='object'&&module.exports?require('./interfaceExecution'):globalThis.AMOS_INTERFACE_EXECUTION;
const interfaceFactory=typeof module==='object'&&module.exports?require('./interface'):globalThis.AMOS_INTERFACE;
const resourceScreenReader=typeof module==='object'&&module.exports?require('./resourceScreen'):globalThis.AMOS_RESOURCE_SCREEN;

// Pure JS runtime operations. Embedded alongside the scheduler in generated modules.
function createOperations(state, options, omitted = []) {
  const display = options.display || displayFactory(options.displayOptions);
  let quickMath=null;
  function amcafMath(){if(!quickMath){if(typeof amcafMathFactory!=='function')throw Error('AMCAF math requires an AMCAF compilation profile');quickMath=amcafMathFactory();}return quickMath;}
  // InResourceBank only stores IDia_BankPuzzle. Lookup belongs to the later
  // resource consumer (Sliders selects bank16 before loading it). Zero selects
  // the system resources; retain the full nonnegative longword selector.
  let resourceBankNumber=0,interfaceController,arrayReferences;
  function references(){if(!arrayReferences){const factory=typeof arrayReferencesFactory==='function'?arrayReferencesFactory:globalThis.AMOS_ARRAY_REFERENCES;if(typeof factory!=='function')throw Error('Array requires lib/amos/arrayReferences.js');arrayReferences=factory();}return arrayReferences;}

  function interfaces(){if(!interfaceController){const factory=typeof interfaceFactory==='function'?interfaceFactory:globalThis.AMOS_INTERFACE;if(typeof factory!=='function')throw Error('Dialog Open requires lib/amos/interface.js');interfaceController=factory({run:runInterface});}return interfaceController;}
  function runInterface(channel,label,x,y,alive){
    const execute=typeof interfaceExecution==='function'?interfaceExecution:globalThis.AMOS_INTERFACE_EXECUTION;
    if(typeof execute!=='function')throw Error('Dialog Run requires lib/amos/interfaceExecution.js');
    const target=channel.screen,previous=display.screen();let begun=false;
    const live=()=>alive()&&!state.halted&&!state.stopped&&display.screens.get(target.id)===target;
    if(!live())throw Error('Dialog Run screen or VM is retired');
    try{
      if(display.current!==target.id)display.select(target.id);
      return execute(channel,label,x,y,{alive:live,begin:()=>{begun=true;state.input.keys.length=0;state.input.scanCode=0;display.grWriting(0);},
        arrayRead:(ref,index)=>references().read(ref,index),arraySize:ref=>references().size(ref),
        textWidth:value=>display.interfaceMeasure(value),textHeight:()=>{display.interfaceMeasure('');return 8;},
        ink:values=>display.ink(...values.map(value=>value<0?null:value)),writing:mode=>display.grWriting(mode),line:value=>display.setLine(value),
        draw:(kind,args)=>display.interfaceDraw(kind,args),
        plot:(points,ink)=>{if(ink>=0)display.ink(ink);display.interfaceDraw('GP',points);},
        print:(points,value,ink)=>{if(ink>=0)display.ink(ink);display.interfaceDraw('PR',[points[0],points[1]+7,value]);}
      });
    }finally{if(!state.stopped&&!state.halted){if(begun){state.input.keys.length=0;state.input.scanCode=0;}if(display.current!==previous.id&&display.screens.get(previous.id)===previous)display.select(previous.id);}}
  }
  function dialogRun(id,label=-1,x=null,y=null){return interfaces().run(integer(id),label===null?-1:integer(label),x===null?null:integer(x),y===null?null:integer(y));}
  function dialogOpen(id,source,nvar=16,bufferBytes=1024){
    [id,nvar,bufferBytes]=[id,nvar,bufferBytes].map(integer);
    if(resourceBankNumber){const bank=banks.get(resourceBankNumber);if(!bank||bank.type!=='data'||typeof bank.name!=='string'||!bank.name.startsWith('Reso'))throw Error('Dialog Open requires a reserved Resource bank');}
    interfaces().open(id,source,nvar,bufferBytes,display.screens.get(display.current),resourceBankNumber);
  }
  function dialogVariable(type,id,index){return interfaces().get(type,integer(id),integer(index));}
  function setDialogVariable(id,index,newValue){interfaces().set(integer(id),integer(index),typeof newValue==='string'?newValue:integer(newValue));}
  function dialogClose(id){if(id!==undefined)id=integer(id);interfaces().close(id);}

  function setResourceBank(number){number=integer(number);if(number<0)throw Error('Resource Bank requires a nonnegative selector');resourceBankNumber=number;}
  const defaultFlashPattern='(000,2)(440,2)(880,2)(bb0,2)(dd0,2)(ee0,2)(ff2,2)(ff8,2)(ffc,2)(fff,2)(aaf,2)(88c,2)(66a,2)(226,2)(004,2)(001,2)';
  function resourceScreenOpen(id,width,height,cursor){
    [id,width,height,cursor]=[id,width,height,cursor].map(integer);
    const read=typeof resourceScreenReader==='function'?resourceScreenReader:globalThis.AMOS_RESOURCE_SCREEN;
    if(typeof read!=='function')throw Error('Resource Screen Open requires lib/amos/resourceScreen.js');
    let data=null;
    if(resourceBankNumber){const bank=banks.get(resourceBankNumber);if(!bank)throw Error('Resource bank '+resourceBankNumber+' is not reserved');if(bank.type!=='data'||typeof bank.name!=='string'||!bank.name.startsWith('Reso'))throw Error('Resource Screen Open requires a Resource bank');data=bank.data;}
    const metadata=read(data);
    if(metadata.mode&4)throw Error('Resource Screen Open interlace is not implemented');
    width=Math.floor(width/16)*16;
    if(id<0||id>7||width<16||width>=1024||height<1||height>=1024)throw Error('Invalid Resource Screen Open screen number or dimensions');
    const colours=metadata.colours===4096?64:metadata.colours;
    if(cursor<0||cursor>=colours||cursor>31)throw Error('Invalid Resource Screen Open cursor colour');
    if(cursor){
      if(shifting)throw Error('Flash with Shift Up is not implemented; Shift Off first');
      if(flashes.filter(job=>job.target!==display.screens.get(id)).length>=16)throw Error('Too many flashing colours');
      if(!options.vblNow||!options.requestPaletteWake)throw Error('Resource Screen Open flashing requires the runtime VBL clock');
    }
    const target=display.open(id,width,height,metadata.colours,metadata.mode);
    target.palette=metadata.palette.slice();target.cursorVisible=cursor!==0;target.cursorColour=cursor||(colours===2?1:3);
    if(cursor)flash(cursor,defaultFlashPattern);
    display.invalidate();
  }
  let menus=null,menuLocation=null;const menuData=new WeakMap();
  function getMenus(){
    if(!menus){
      const factory=typeof menusFactory==='function'?menusFactory:globalThis.AMOS_MENUS;
      if(typeof factory!=='function')throw Error('Menu runtime is unavailable: load lib/amos/menuGraphics.js, menuLayout.js, menuBank.js and menus.js');
      menus=factory({display,mouse:()=>state.input.mouse,image:bankImage,paste:pasteImage,pattern:setPattern,
        procedure:name=>options.menuProcedures&&options.menuProcedures[name],
        reserve(node,size){const data={value:'\0'.repeat(size)};menuData.set(node,data);data.address=variableAddress(data,'menu','string',()=>data.value,value=>{data.value=value;},()=>!!menus&&menus.owns(node)&&menuData.get(node)===data);return data.address;},
        registers(request){dataRegisters[0]=request.x;dataRegisters[1]=request.y;dataRegisters[2]=request.measure?0:-1;dataRegisters[3]=request.selected?-1:0;dataRegisters[4]=request.first?-1:0;addressRegisters[0]=0;addressRegisters[1]=(menuData.get(request.node)||{}).address||request.data||0;},
        dimensions:()=>({x:dataRegisters[0],y:dataRegisters[1]})});
    }
    return menus;
  }
  function menuCommand(name,path=[],args=[],depth=null){getMenus().command(name,path.map(integer),args.map(value=>value!=null&&typeof value!=='string'?integer(value):value),depth==null?null:integer(depth));menuLocation=state.location;if(options.requestMenuWake)options.requestMenuWake();}
  function bankToMenu(number){number=integer(number);const bank=banks.get(number);if(!bank||bank.type!=='data'||bank.name!=='Menu    ')throw Error('Bank To Menu requires a Menu bank');getMenus().load(bank.data);menuLocation=state.location;}
  function menuToBank(number){number=integer(number);if(number<1||number>=65536)throw Error('Invalid bank number');const data=getMenus().save();installBanks([{number,type:'data',memory:'fast',permanent:true,name:'Menu    ',data}]);}
  // Preserve the legacy script host: non-3D programs do not need this optional
  // runtime script, and hosts may load it after operations.js.
  let threeD = null;
  const td = method => (...args) => {
    if (!threeD) {
      const factory = typeof threeDFactory === 'function' ? threeDFactory : globalThis.AMOS_THREE_D;
      if (typeof factory !== 'function') throw Error('AMOS 3D runtime is unavailable: load lib/amos/threeD.js');
      threeD = factory({ display, integer, resolve: resolveFileName, read(filename) {
        if (!options.files || typeof options.files.read !== 'function') throw Error('AMOS 3D requires a synchronous files.read adapter');
        return options.files.read(filename);
      } });
    }
    return threeD[method](...args);
  };
  if (options.tabSize != null) display.setTab(options.tabSize);
  function mutableBank(bank) {
    return { ...bank,
      ...(bank.images ? { images: bank.images.map(image => image && { ...image, pixels: Uint8Array.from(image.pixels), orientation: 0, masked: bank.number === 1, mask: null }), palette: bank.palette.slice() } : { data: Uint8Array.from(bank.data) })
    };
  }
  const amalRegisters = new Int16Array(26);
  // Native AnCanaux is a type/number pair for each channel, read at AMAL
  // installation. It holds selectors, never live Bob/Screen/Sprite pointers.
  const amalBindings = new Uint8Array(128);
  function resetChannels() {
    for (let channel = 0; channel < 64; channel++) {
      amalBindings[channel * 2] = 0;
      amalBindings[channel * 2 + 1] = channel;
    }
  }
  resetChannels();
  function channelIndex(channel) {
    channel = integer(channel);
    if (channel < 0 || channel >= 64) throw new Error('Invalid AMAL channel number');
    return channel;
  }
  function setChannel(channel, type, readNumber) {
    channel = channelIndex(channel);
    if (!['sprite','bob','rainbow'].includes(type)) throw new Error('Unsupported Channel target (expected Bob, Sprite or Rainbow)');
    const number = integer(readNumber());
    if (number < 0 || number >= (type === 'rainbow' ? 4 : 64)) throw new Error('Invalid Channel target number');
    amalBindings[channel * 2] = {sprite:0,bob:1,rainbow:2}[type];
    amalBindings[channel * 2 + 1] = number;
  }
  function channelBinding(channel) {
    channel = channelIndex(channel);
    return Object.freeze({ type: ['sprite','bob','rainbow'][amalBindings[channel * 2]], number: amalBindings[channel * 2 + 1] });
  }
  function amregIndex(index) {
    index = integer(index);
    if (index < 0 || index >= 26) throw new Error('Invalid global AMAL register');
    return index;
  }
  const banks = new Map((options.banks || []).map(bank => [bank.number, mutableBank(bank)]));
  const animations = new WeakMap(), rawAnimations = new WeakMap();
  const blocks = new Map(), cblocks = new Map();
  let tracker = null, trackerBank = null, trackerNext = null, trackerLocation = null, trackerKind = 'amos', trackerRevision=0;
  let ptCia=true,ptMaster=64,ptVoiceMask=15,ptQueries=null;
  let music = null, musicBank = null, musicNext = null, musicLocation = null;
  const variableRegions=new Map(),variableOwners=new WeakMap();let nextVariableAddress=0x90000000;
  function variableAddress(owner,key,type,read,write,alive=()=>true) {
    for(const [base,r]of variableRegions)if(!r.alive() || (r.type==='string' && r.read()!==r.expected))variableRegions.delete(base);
    if(!owner || typeof owner!=='object' || !['integer','string'].includes(type))throw Error('Unsupported Varptr target');
    let entries=variableOwners.get(owner);if(!entries){entries=new Map();variableOwners.set(owner,entries);}
    let region=entries.get(key),value=read();
    if(region && variableRegions.has(region.base) && region.alive() && (type!=='string' || value===region.expected))return region.base|0;
    if(region)variableRegions.delete(region.base);
    if(type==='string' && (typeof value!=='string' || /[^\x00-\xff]/.test(value)))throw Error('Varptr requires byte strings');
    const capacity=type==='string'?value.length:4,base=nextVariableAddress;
    if(base+capacity>=0xa0000000)throw Error('Variable address space exhausted');
    nextVariableAddress+=Math.max(4,capacity)+16;
    region={kind:'variable',base,capacity,type,read,write,alive,expected:value};entries.set(key,region);variableRegions.set(base,region);return base|0;
  }
  const variableMemory={
    resolve(address,length){
      for(const [base,r]of variableRegions){
        if(!r.alive() || (r.type==='string' && r.read()!==r.expected)){variableRegions.delete(base);continue;}
        if(address>=base && address<=base+r.capacity && length<=r.capacity-(address-base))return{bank:null,region:r,offset:address-base};
      }
      throw Error('Variable memory address out of bounds or retired');
    },
    read(r,at){return r.type==='string'?r.read().charCodeAt(at):(r.read()>>>((3-at)*8))&255;},
    write(r,at,value){
      if(r.type==='string'){r.expected=r.read().slice(0,at)+String.fromCharCode(value&255)+r.read().slice(at+1);r.write(r.expected);}
      else{const shift=(3-at)*8;r.write(((r.read()&~(255<<shift))|((value&255)<<shift))|0);}
    }
  };
  const bankMemory = bankMemoryFactory(banks, { systemInfo: options.systemInfo, externalMemory: display.memory, variableMemory, beforeWrite(bank) {
    if (amal.usesBank(bank)) throw new Error('Writing an active AMAL movement bank is not implemented; Amal Off first');
    if (animations.has(bank)) throw new Error('Writing a Frame Load animation bank is not implemented');
    if (bank === musicBank) throw new Error('Writing an active Music bank is not implemented; Music Off first');
    if (bank === trackerBank) throw new Error('Writing an active Tracker bank is not implemented; '+(trackerKind==='amcaf'?'Pt Stop':'Track Stop')+' first');
  } });
  const audio = audioFactory(banks, { host: options.audio, standard: options.audioStandard,
    reservedVoices: () => music ? 15 : 0,
    fieldTime: options.audioFieldTime, vblHz: options.audioVblHz, noiseSeed: options.audioNoiseSeed, noiseBeam: options.audioNoiseBeam }, omitted);
  state.audio = audio.state;
  state.tracker = { bank: null, loop: false, playing: false, paused: false, position: null };
  function trackStop() {
    const previous = tracker, previousKind=trackerKind; trackerRevision++;
    tracker = null; trackerBank = null; trackerNext = null;
    state.tracker.playing = false; state.tracker.paused = false;
    try { if (previous) { previous.stop(); if(previousKind==='amcaf'&&!tracker)state.tracker.position=previous.state; } }
    finally { if (options.requestTrackerWake) options.requestTrackerWake(); }
  }
  function trackPlay(number = state.tracker.bank, pattern = null) {
    if (music) throw new Error('Track Play during Music is not implemented; Music Off first');
    // Native Track Play evaluates but ignores its optional pattern argument.
    if (pattern != null) integer(pattern);
    number = integer(number);
    if (number < 1 || number >= 65536) throw new Error('Invalid Track Play bank number');
    const bank = banks.get(number);
    if (!bank || bank.type !== 'data' || bank.memory !== 'chip' || bank.name !== 'Tracker ') throw new Error('Tracker bank not found');
    if (!options.vblNow || !options.requestTrackerWake) throw new Error('Track Play requires the runtime VBL clock');
    if (state.halted) throw new Error('Cannot start tracker in a halted program');
    // This bounded bank form is Track Load's exact MOD plus 32 workspace bytes.
    const module = modReaderFactory(bank.data.subarray(0, -32));
    const next = trackerFactory(module, { standard: options.audioStandard, loop: state.tracker.loop,
      filterEnabled: audio.state.filterEnabled, host: { command(event) {
        if (event.type === 'filter') audio.filter(event.enabled);
        else audio.command(event.type === 'play' ? { ...event, filterEnabled: audio.state.filterEnabled } : event);
      } } });
    // Validate before mutating banks or silencing the current song.
    const now = options.vblNow();
    trackStop(); audio.stop();
    for (const sample of module.samples) {
      bank.data.fill(0, sample.offset, sample.offset + 4);
      bank.data[44 + (sample.number - 1) * 30] = 0;
    }
    trackerKind='amos';state.tracker.engine='amos';
    tracker = next; trackerBank = bank; trackerNext = now + 1;
    trackerLocation = state.location && { ...state.location };
    state.tracker.position = next.state; state.tracker.playing = true;
    state.tracker.paused = state.stopped;
    options.requestTrackerWake();
  }
  function ptPlay(number) {
    if(typeof amcafPlaybackFactory!=='function')throw new Error('Pt Play requires an AMCAF compilation profile');
    if(music)throw new Error('Pt Play during Music is not implemented; Music Off first');
    number=integer(number);
    const bank=banks.get(number);
    if(number<1||number>65535||!bank||bank.type!=='data'||bank.memory!=='chip')throw new Error('Pt Play requires a generic chip bank containing a complete MOD');
    if(state.halted)throw new Error('Cannot start Pt Play in a halted program');
    if(!options.audioFieldTime||!options.requestTrackerWake)throw new Error('Pt Play requires the runtime field clock');
    const module=modReaderFactory(bank.name==='Tracker '?bank.data.subarray(0,-32):bank.data);
    let committed=false;
    const next=amcafPlaybackFactory(module,{sequence:amcafSequencerFactory,pitch:amcafPitchFactory,pcm:amcafPcmFactory,stream:amcafStreamFactory},
      {field:options.audioFieldTime(),vblHz:options.audioVblHz,standard:options.audioStandard,cia:ptCia,
        host:{command(event){if(committed){if(event.type==='filter')audio.filter(event.enabled);else audio.command(event);}}}});
    next.setVolume(ptMaster);
    const wasStopped=state.stopped;
    trackStop();const revision=trackerRevision;audio.stop();
    if(revision!==trackerRevision||state.halted||!wasStopped&&state.stopped){next.stop();return;}
    audio.filter(false);
    if(revision!==trackerRevision||state.halted||!wasStopped&&state.stopped){next.stop();return;}
    next.setVoiceMask(ptVoiceMask,options.audioFieldTime());
    trackerKind='amcaf';tracker=next;ptQueries=next;trackerBank=bank;trackerLocation=state.location&&{...state.location};
    state.tracker.engine='amcaf';state.tracker.bank=number;state.tracker.playing=true;state.tracker.paused=state.stopped;
    committed=true;if(state.stopped)next.pause();state.tracker.position=next.state;
    options.requestTrackerWake();
  }
  function ptStop(){if(tracker&&trackerKind!=='amcaf')throw new Error('Pt Stop during Track Play is not implemented');trackStop();}
  function ptQuery(kind,voice=null){
    if(voice!==null){voice=integer(voice);if(voice<0||voice>3)throw Error('Pt query voice requires 0..3');}
    return ptQueries?ptQueries.readStatus(kind,voice):0;
  }
  function ptVoice(value){
    const mask=integer(value)&15;
    if(music||tracker&&trackerKind!=='amcaf')throw Error('Pt Voice during Music or Track Play is not implemented');
    ptVoiceMask=mask;
    if(tracker){const current=tracker;current.setVoiceMask(mask,options.audioFieldTime());if(tracker===current)state.tracker.position=current.state;}
    else if(mask!==15)audio.stop((~mask)&15);
    if(options.requestTrackerWake)options.requestTrackerWake();
  }
  function ptSamStop(value){
    const mask=integer(value)&15;
    if(music||tracker&&trackerKind!=='amcaf')throw new Error('Pt Sam Stop during Music or Track Play is not implemented');
    if(tracker){const current=tracker;current.stopVoices(mask,options.audioFieldTime());if(tracker===current)state.tracker.position=current.state;}
    else audio.stop(mask);
    if(options.requestTrackerWake)options.requestTrackerWake();
  }
  function ptSamBank(value){
    const address=bankMemory.address(integer(value));
    state.audio.ptSampleBank=address;
  }
  function ptSamPlay(...args) {
    const number=integer(args.length===1?args[0]:args[1]),mask=args.length===1?15:integer(args[0]);
    const base=state.audio.ptSampleBank;
    if(!base)throw Error('Pt Sam Bank must select a sample bank first');
    const index=Math.abs(number),count=bankMemory.deek(base);
    if(!index||index>count||index>16383)throw Error('Invalid Pt Sam Play sample number');
    const record=base+(bankMemory.leek(base+index*4-2)>>>0);
    bankMemory.checkRange(record,14);
    const frequency=args.length===3?integer(args[2]):bankMemory.deek(record+8),length=bankMemory.leek(record+10)>>>0;
    if(!length)return;
    ptRawPlay(mask,record+14,number<0?-length:length,frequency);
  }
  function ptRawPlay(mask,address,length,frequency){
    mask=integer(mask);address=integer(address);length=integer(length);frequency=integer(frequency);
    const voiceWord=(mask<<16)>>16;
    if(!length||!voiceWord)return;
    if(voiceWord<0)throw new Error('Pt Raw Play automatic negative voice selection is not implemented');
    mask &= 15;
    if(!mask)return;
    const looping=length<0;length=Math.abs(length);
    const bytes=length-(length%2);
    if(bytes<2||bytes>131070)throw new Error('Pt Raw Play requires 2..131070 word-rounded bytes');
    frequency=Math.max(400,Math.min(30000,(frequency<<16)>>16));
    const period=Math.floor(3579545/frequency),fields=looping?-2:Math.floor((bytes/2)*100/frequency)+1;
    if(music||tracker&&trackerKind!=='amcaf')throw new Error('Pt Raw Play during Music or Track Play is not implemented');
    if(address&1)throw new Error('Pt Raw Play requires an even chip-memory address');
    const access=bankMemory.locate(address>>>0,bytes);
    if(!access.bank||access.bank.type!=='data'||access.bank.memory!=='chip'||access.region.kind)throw new Error('Pt Raw Play requires checked generic chip-bank memory');
    const pcm=bankMemory.read(address>>>0,bytes);
    if(!tracker){
      if(typeof amcafPlaybackFactory!=='function'||!options.audioFieldTime||!options.requestTrackerWake)throw new Error('Pt Raw Play requires the AMCAF runtime field clock');
      if(state.halted)throw new Error('Cannot start Pt Raw Play in a halted program');
      const next=amcafPlaybackFactory(null,{sequence:amcafSequencerFactory,pitch:amcafPitchFactory,pcm:amcafPcmFactory,stream:amcafStreamFactory},
        {field:options.audioFieldTime(),vblHz:options.audioVblHz,standard:options.audioStandard,host:{command:event=>audio.command(event)}});
      trackerRevision++;trackerKind='amcaf';tracker=next;trackerBank=null;trackerLocation=state.location&&{...state.location};
      state.tracker.engine='amcaf';state.tracker.bank=null;state.tracker.playing=true;state.tracker.paused=state.stopped;
      if(state.stopped)next.pause();
    }
    const current=tracker;current.rawPlay(mask,pcm,period,fields,options.audioFieldTime());
    if(tracker===current)state.tracker.position=current.state;
    options.requestTrackerWake();
  }
  function ptVolume(value){value=integer(value);ptMaster=value<0?0:Math.min(64,value&65535);if(tracker&&trackerKind==='amcaf'){tracker.setVolume(ptMaster);state.tracker.position=tracker.state;}}
  function ptCiaSpeed(value){
    value=integer(value);if(value!==0&&(value<32||value>255))throw new Error('Pt Cia Speed requires 0 or 32..255');
    if(tracker&&trackerKind==='amcaf'){const current=tracker;current.setSpeed(value,options.audioFieldTime());if(tracker===current)state.tracker.position=current.state;}
    ptCia=value!==0;if(options.requestTrackerWake)options.requestTrackerWake();
  }
  function advanceTracker(vbl) {
    if (!tracker || state.tracker.paused) return;
    if(trackerKind==='amcaf'){const current=tracker,now=options.audioFieldTime();if(current.nextField()==null||current.nextField()>now+1e-10)return;current.advance(now);if(tracker===current)state.tracker.position=current.state;return;}
    if (vbl - trackerNext >= 250) throw new Error('Tracker field catch-up exceeds 250 fields');
    while (tracker && trackerNext <= vbl) {
      trackerNext++;
      tracker.state.loop = state.tracker.loop;
      tracker.state.filterEnabled = audio.state.filterEnabled;
      tracker.tick();
      if (!tracker.state.playing) { tracker = null; trackerBank = null; trackerNext = null; state.tracker.playing = false; }
    }
  }
  function pauseTracker() { if (tracker&&!state.tracker.paused){state.tracker.paused=true;if(trackerKind==='amcaf'){const current=tracker;current.pause();if(tracker===current)state.tracker.position=current.state;}} }
  function resumeTracker() {
    if (tracker && state.tracker.paused) {
      state.tracker.paused = false;
      if(trackerKind==='amcaf'){tracker.resume(options.audioFieldTime());state.tracker.position=tracker.state;}
      else trackerNext = options.vblNow() + 1;
    }
  }
  state.music = { bank: null, volume: 56, playing: false, paused: false, position: null };
  function musicOff() {
    const previous = music;
    music = null; musicBank = null; musicNext = null;
    state.music.playing = false; state.music.paused = false;
    try { if (previous) previous.stop(); else audio.stop(); }
    finally { if (options.requestMusicWake) options.requestMusicWake(); }
  }
  // Terminal cleanup must not silence another controller through an inactive
  // Music Off. The explicit AMOS command, however, stops all four channels.
  function cancelMusic() { if (music) musicOff(); }
  function musicVolume(level) {
    level = integer(level);
    if (level < 0 || level >= 64) throw new Error('Invalid Mvolume level');
    state.music.volume = level;
    if (music) music.setVolume(level);
  }
  function musicPlay(number) {
    number = integer(number);
    if (number < 1 || number > 65535) throw new Error('Unsupported Music song number');
    if (music || tracker) throw new Error('Overlapping Music songs/tracker are not implemented; stop music first');
    const bank = banks.get(3);
    if (!bank || bank.type !== 'data' || bank.memory !== 'chip' || bank.name.slice(0, 4) !== 'Musi') throw new Error('Music bank 3 not found');
    if (state.halted) throw new Error('Cannot start Music in a halted program');
    if (!options.vblNow || !options.requestMusicWake) throw new Error('Music requires the runtime VBL clock');
    const module = musicReaderFactory(bank.data);
    let committed = false;
    const next = musicFactory(module, { song: number, volume: state.music.volume, standard: options.audioStandard,
      host: { command(event) {
        // Construction validates the complete profile before affecting voices.
        if (committed) audio.command(event.type === 'play' ? { ...event, filterEnabled: audio.state.filterEnabled } : event);
      } } });
    const now = options.vblNow();
    audio.stop(); committed = true;
    music = next; musicBank = bank; musicNext = now + 1;
    musicLocation = state.location && { ...state.location };
    state.music.bank = 3; state.music.position = next.state;
    state.music.playing = true; state.music.paused = state.stopped;
    options.requestMusicWake();
  }
  function advanceMusic(vbl) {
    if (!music || state.music.paused) return;
    if (vbl - musicNext >= 250) throw new Error('Music field catch-up exceeds 250 fields');
    while (music && musicNext <= vbl) {
      musicNext++;
      music.tick();
      if (!music.state.playing) { music = null; musicBank = null; musicNext = null; state.music.playing = false; }
    }
  }
  function pauseMusic() { if (music) state.music.paused = true; }
  function resumeMusic() {
    if (music && state.music.paused) { musicNext = options.vblNow() + 1; state.music.paused = false; }
  }
  function sampleDuringMusic() {
    if(tracker&&trackerKind==='amcaf')throw new Error('Sample/voice commands during Pt Play are not implemented; Pt Stop first');
    if (music) throw new Error('Sample/effect voice stealing during Music is not implemented; Music Off first');
  }
  let manualAmal = false, amalNext = null;
  function movementBank() { const bank=banks.get(4); return bank && bank.type==='data' && bank.name==='Amal    ' ? bank : null; }
  function movement(number) {
    const bank=movementBank();
    if(!bank) throw Error('AMAL PLay requires an Amal movement bank 4');
    const data=bank.data;
    const word=at=>{if(at<0 || at+2>data.length)throw Error('AMAL movement header out of bounds');return data[at]*256+data[at+1];};
    const count=word(4);
    if(count>1024 || 6+count*2>data.length) throw Error('AMAL movement table out of bounds');
    if(!number || number>count) return null;
    const offset=word(4+number*2);
    if(!offset) return null;
    if(offset>16383)throw Error('Unsupported AMAL movement offset');
    const start=4+offset*2,speed=word(start),yOffset=word(start+2),y=start+yOffset+1,x=start+5;
    if(speed<1 || speed>32767 || yOffset>32767 || start<6+count*2 || y<=x || y>=data.length) throw Error('Unsupported AMAL movement geometry/speed');
    const end=(from,limit)=>{let at=from;while(at<limit && data[at])at++;if(at===limit)throw Error('Unterminated AMAL movement stream');return at;};
    const ends={X:end(x,y),Y:end(y,data.length)},starts={X:x,Y:y};
    return {bank,speed,alive:()=>banks.get(4)===bank && bank.data===data,read(axis,index){const at=starts[axis]+index;if(index===-1 && data[starts[axis]-1]===0)return 0;if(index<0 || at>ends[axis])throw Error('AMAL movement stream out of bounds');return data[at];}};
  }
  const amal = amalFactory({ globals:amalRegisters, readMouseButton:button=>state.input.mouse.buttons&(1<<(button-1))?-1:0, readMouse:axis=>state.input.mouse[axis.toLowerCase()], isManual:()=>manualAmal, hasMovementBank:()=>!!movementBank(), movement, readJoystick:(port,accept)=>readJoystick(port,accept), readBeam:options.readAmalBeam, isRunning:()=>!state.halted&&!state.stopped, bobCollision:(...values)=>bobCollision(...values.map(value=>value&65535)), resolve(binding) {
    const {type,number} = binding;
    if (type === 'rainbow') {
      const table = display.rainbows.get(number);
      if (!table) throw Error('AMAL Rainbow target not defined');
      return {alive:()=>display.rainbows.get(number)===table,
        read:name=>table[{X:'base',Y:'y',A:'height'}[name]],
        write(name,value) { display.rainbow(number, name==='X'?value:null, name==='Y'?value:null, name==='A'?value:null); }};
    }
    const objects = type === 'bob' ? bobs : sprites;
    let object = objects.get(number);
    if (!object) {
      if (type === 'bob') throw new Error('AMAL Bob target not defined');
      object = {number,x:0,y:0,image:0}; objects.set(number,object);
    }
    return {
      alive:()=>objects.get(number)===object && (type!=='bob' || display.screens.get(object.screen.id)===object.screen),
      read:name=>object[name==='A'?'image':name.toLowerCase()],
      write(name,value) {
        object[name==='A'?'image':name.toLowerCase()] = name==='A' ? value & 65535 : value;
        if (type==='bob') bobsDirty = true; else spritesDirty = true;
      }
    };
  }, coordinate(name,screen,value) {
    const target=display.screens.get(screen & 7);
    if (!target) return -1;
    // Native AmXS/YS/XH/YH use the same origins as CXyScr/CXyHard.
    return display.coordinate({XS:'X Screen',YS:'Y Screen',XH:'X Hard',YH:'Y Hard'}[name],screen & 7,value);
  }});
  function installAmal(channel,source) {
    channel=channelIndex(channel);
    if (!manualAmal && channel>=16) throw new Error('Automatic AMAL requires a channel from 0 to 15');
    if (state.halted) throw new Error('Cannot install AMAL in a halted program');
    amal.install(channel,source,channelBinding(channel),state.location);
    refreshAmal();
  }
  function installAnim(channel,source) {
    channel=channelIndex(channel);
    if(!manualAmal&&channel>=16)throw Error('Automatic Anim requires a channel from 0 to 15');
    if(state.halted)throw Error('Cannot install Anim in a halted program');
    amal.installAnim(channel,source,channelBinding(channel),state.location);refreshAmal();
  }
  function animOn(number=null){amal.controlAnim(amalSelector(number),'on');refreshAmal();}
  function animOff(number=null){amal.controlAnim(amalSelector(number),'off');refreshAmal();}
  function animFreeze(number=null){amal.controlAnim(amalSelector(number),'freeze');refreshAmal();}
  function amalSelector(number) { if(number==null || number===-1) return null; return channelIndex(number); }
  function refreshAmal() {
    if(manualAmal || !amal.running()) amalNext=null;
    else if(amalNext==null) amalNext=options.vblNow()+1;
    if(options.requestAmalWake) options.requestAmalWake();
  }
  function amalOn(number=null) { amal.control(amalSelector(number),true); refreshAmal(); }
  function amalOff(number=null) { amal.control(amalSelector(number),false); refreshAmal(); }
  function synchro() { if(manualAmal && !state.stopped && !state.halted) amal.step(); }
  function synchroOff() { manualAmal=true;refreshAmal(); }
  function synchroOn() {
    if([...amal.snapshot(),...amal.animSnapshot()].some(c=>c.number>=16))throw Error('Automatic AMAL requires channels from 0 to 15');
    manualAmal=false;refreshAmal();
  }
  function nextAmalVbl() { if(manualAmal || !amal.running())amalNext=null;return amalNext; }
  function advanceAmal(vbl) {
    if(state.stopped || state.halted || nextAmalVbl()==null)return;
    if(vbl-amalNext>=250)throw Error('AMAL field catch-up exceeds 250 fields');
    while(amalNext!=null && amalNext<=vbl && !state.stopped && !state.halted) {
      amalNext++;amal.step();flushBobs();
      if(!amal.running())amalNext=null;
    }
  }
  function cancelAmal() { amal.clear();amalNext=null;if(options.requestAmalWake)options.requestAmalWake(); }
  function resumeAmal() { amalNext=null;refreshAmal(); }
  let bankOrder = Array.from(banks.keys()).reverse();
  const bobs = new Map();
  const sprites = new Map();
  let spriteFrames = new Map();
  const spriteBuffer = spriteBufferFactory();
  function publishSpriteBuffer() { state.spriteBuffer = spriteBuffer.layout(); }
  publishSpriteBuffer();
  let spritesDirty = false;
  let automaticSprites = true;
  let pointerVisible = true;
  let pointerCount = 0;
  // No explicit shape initially: the browser host retains its owner's cursor.
  let pointerShape = null;
  function changeMouse(shape) {
    shape = integer(shape);
    if (shape < 1 || shape > 3) throw new Error('Unsupported Change Mouse shape (expected built-in 1..3)');
    pointerShape = shape;
    display.invalidate();
  }
  function setPointerCount(count) {
    pointerCount = (count << 16) >> 16;
    pointerVisible = pointerCount >= 0; spriteBuffer.setPointerVisible(pointerVisible); display.invalidate();
  }
  let drawnBobs = [];
  let bobsDirty = false;
  let automaticBobs = true;
  let priorityScreen = null;
  let reversePriority = false;
  const maxBobs = options.maxBobs == null ? 64 : options.maxBobs;
  if (!Number.isInteger(maxBobs) || maxBobs < 1 || maxBobs > 256) throw new Error('maxBobs must be an integer in 1..256');
  const collisionHits = new Uint8Array(256);
  let degrees = false;
  if (options.readRandomBeam != null && typeof options.readRandomBeam !== 'function') throw new Error('readRandomBeam must be a synchronous function');
  let randomSeed = 0, previousRandom = 0;
  function publishRandom() { state.random = Object.freeze({ seed: randomSeed, last: previousRandom }); }
  function randomize(seed) { randomSeed = integer(seed) >>> 0; publishRandom(); }
  function rnd(bound) {
    bound = integer(bound);
    if (bound === 0) return previousRandom;
    const maximum = Math.abs(bound);
    let mask = 0xffffff, carry = 0;
    for (let bit = 0; bit < 24; bit++) {
      carry = mask & 1; mask >>>= 1;
      if (mask < maximum) break;
    }
    mask = (mask << 1) | carry;
    const swap = value => ((value << 16) | (value >>> 16)) >>> 0;
    try {
      // The original Mulu32 swaps whole cross products, retaining their high
      // halves in the low word. Math.imul(seed, constant) is not equivalent.
      for (let attempt = 0; attempt < 4096; attempt++) {
        const low = randomSeed & 65535, high = randomSeed >>> 16;
        randomSeed = (low * 0xe62d + swap(high * 0xe62d) + swap(low * 0xbb40) + 1) >>> 0;
        let value = randomSeed >>> 8;
        if (bound > 0 && options.readRandomBeam) {
          const beam = options.readRandomBeam();
          if (!Number.isInteger(beam) || beam < 0 || beam > 65535) throw new Error('Random beam reader must return a 16-bit word synchronously');
          value = (value & 0xffff0000) | ((value + beam) & 65535);
        }
        value &= mask;
        if (value <= maximum) { previousRandom = value; return value; }
      }
      throw new Error('Rnd rejection budget exhausted');
    } finally { publishRandom(); }
  }
  publishRandom();
  let joystickBinding = null;
  let shifting = null;
  let fading = null;
  const flashes = [];
  let paletteWrites = null;
  function writePalette(target, colour, rgb, vbl, priority, location) {
    if (!paletteWrites) { target.palette[colour] = rgb; return; }
    if (!paletteWrites.has(target)) paletteWrites.set(target, new Map());
    const entries = paletteWrites.get(target), previous = entries.get(colour);
    if (!previous || vbl > previous.vbl || (vbl === previous.vbl && priority >= previous.priority)) {
      entries.set(colour, { rgb, vbl, priority, location });
    }
  }
  function paletteError(error, location) {
    if (location && !error.message.includes(' at line ')) error.message += ` at line ${location.line}, byte ${location.offset}`;
    throw error;
  }
  function publishFlash(notify = true) {
    state.flashes = Object.freeze(flashes.map(job => Object.freeze({ screen: job.target.id,
      colour: job.colour, position: job.position, nextVbl: job.nextVbl })));
    if (notify && options.requestPaletteWake) options.requestPaletteWake();
  }
  function parseFlash(pattern) {
    if (typeof pattern !== 'string') throw new Error('Flash pattern must be a string');
    if (!pattern) return [];
    const steps = [], piece = /\( *([0-9a-f]) *([0-9a-f]) *([0-9a-f]), *((?:[0-9] *)+)\)/igy;
    let at = 0;
    while (at < pattern.length) {
      piece.lastIndex = at;
      const match = piece.exec(pattern);
      if (!match || steps.length === 16) throw new Error('Unsupported Flash pattern');
      const speed = Number(match[4].replace(/ /g, ''));
      if (!Number.isInteger(speed) || speed < 1 || speed > 32767) throw new Error('Unsupported Flash speed (expected 1..32767)');
      steps.push({ rgb: parseInt(match[1] + match[2] + match[3], 16), speed });
      at = piece.lastIndex;
    }
    return steps;
  }
  function flash(colour, pattern) {
    if (shifting) throw Error('Flash with Shift Up is not implemented; Shift Off first');
    const target = display.screen();
    colour = integer(colour);
    if (colour < 0 || colour > 31) throw new Error('Unsupported Flash colour (expected 0..31)');
    if (!options.vblNow || !options.requestPaletteWake) throw new Error('Flash requires the runtime VBL clock');
    advancePalette(options.vblNow());
    // The original tests global capacity before searching for an existing entry.
    if (flashes.length === 16) throw new Error('Too many flashing colours');
    const steps = parseFlash(pattern), previous = flashes.findIndex(job => job.target === target && job.colour === colour);
    if (previous !== -1) flashes.splice(previous, 1);
    if (steps.length) flashes.push({ target, colour, steps, cycle: steps.reduce((sum, step) => sum + step.speed, 0),
      position: 0, nextVbl: options.vblNow() + 1, location: state.location && { ...state.location } });
    publishFlash();
  }
  function flashOff() {
    const target = display.screen();
    for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].target === target) flashes.splice(i, 1);
    publishFlash();
  }
  function advanceFlash(vbl) {
    let changed = false;
    for (const job of flashes) {
      if (vbl < job.nextVbl) continue;
      try {
        // Skip whole cycles, then visit at most sixteen entries. Reconciliation
        // stays bounded after Stop or a delayed host callback.
        job.nextVbl += Math.floor((vbl - job.nextVbl) / job.cycle) * job.cycle;
        do {
          const step = job.steps[job.position];
          writePalette(job.target, job.colour, step.rgb, job.nextVbl, 0, job.location);
          job.nextVbl += step.speed;
          job.position = (job.position + 1) % job.steps.length;
        } while (job.nextVbl <= vbl);
        changed = true; if (!paletteWrites) display.invalidate();
      } catch (error) { paletteError(error, job.location); }
    }
    if (changed) publishFlash();
  }
  function shiftUp(speed, first, last, rotate) {
    if (!options.vblNow || !options.requestPaletteWake) throw Error('Shift Up requires the runtime VBL clock');
    [speed, first, last, rotate] = [speed, first, last, rotate].map(integer);
    first &= 31; last &= 31;
    if (speed < 1 || speed > 32767 || first >= last || ![0,1].includes(rotate)) throw new Error('Unsupported Shift Up arguments');
    advancePalette(options.vblNow());
    if (flashes.length || fading) throw new Error('Shift Up cannot overlap active Flash/Fade jobs in this subset');
    shifting = { target: display.screen(), speed, first, last, rotate, nextVbl: options.vblNow() + 1, location: state.location && {...state.location} };
    if (options.requestPaletteWake) options.requestPaletteWake();
  }
  function shiftOff() { if (shifting && shifting.target === display.screen()) shifting = null; if (options.requestPaletteWake) options.requestPaletteWake(); }
  function advanceShift(vbl) {
    if (!shifting || vbl < shifting.nextVbl) return;
    const job = shifting;
    if (display.screens.get(job.target.id) !== job.target) { shifting = null; return; }
    let count = 1 + Math.floor((vbl - job.nextVbl) / job.speed);
    job.nextVbl += count * job.speed;
    if (job.rotate) count %= job.last - job.first + 1;
    else count = Math.min(count, job.last - job.first);
    for (let step = 0; step < count; step++) {
      const end = job.target.palette[job.last];
      for (let i = job.last; i > job.first; i--) job.target.palette[i] = job.target.palette[i - 1];
      if (job.rotate) job.target.palette[job.first] = end;
    }
    display.invalidate();
  }
  function nextPaletteJob() {
    return [...flashes, ...(shifting ? [shifting] : [])].reduce((earliest, job) => !earliest || job.nextVbl <= earliest.nextVbl ? job : earliest, fading);
  }
  function advancePalette(vbl) {
    // Reduce bounded catch-up by last write time. On the same original field,
    // Flash precedes Fade; later Flash writes still win after Fade completes.
    const writes = new Map(); paletteWrites = writes;
    try {
      advanceShift(vbl);
      advanceFlash(vbl);
      const location = fading && fading.location;
      try { advanceFade(vbl); } catch (error) { paletteError(error, location); }
    } finally { paletteWrites = null; }
    for (const [target, entries] of writes) {
      let location = null;
      try {
        for (const [colour, entry] of entries) { target.palette[colour] = entry.rgb; location = entry.location; }
        display.invalidate();
      } catch (error) { paletteError(error, location); }
    }
  }
  function cancelPaletteEffects() {
    shifting = null; flashes.length = 0; publishFlash(false); cancelFade();
  }
  publishFlash(false);
  function publishFade(notify = true) {
    state.fade = Object.freeze({ active: !!fading, screen: fading ? fading.target.id : null,
      speed: fading ? fading.speed : 0, nextVbl: fading ? fading.nextVbl : null });
    if (notify && options.requestPaletteWake) options.requestPaletteWake();
  }
  function cancelFade() { fading = null; publishFade(); }
  function advanceFade(vbl) {
    if (!fading || vbl < fading.nextVbl) return;
    const job = fading;
    if (display.screens.get(job.target.id) !== job.target) { cancelFade(); return; }
    // At most fifteen component steps and one completion check remain. Clock
    // catch-up is bounded independently of the number of missed fields.
    const steps = Math.min(16, Math.floor((vbl - job.nextVbl) / job.speed) + 1);
    let changed = false;
    for (let step = 0; step < steps && fading; step++) {
      let moving = false;
      for (const entry of job.entries) {
        if (entry.rgb === entry.to) continue;
        const rgb = entry.rgb;
        const move = shift => { const from = (rgb >> shift) & 15, to = (entry.to >> shift) & 15; return from + Math.sign(to - from); };
        entry.rgb = move(8) * 256 + move(4) * 16 + move(0);
        writePalette(job.target, entry.index, entry.rgb, job.nextVbl, 1, job.location);
        moving = true; changed = true;
      }
      job.nextVbl += job.speed;
      if (!moving) fading = null;
    }
    publishFade();
    if (changed && !paletteWrites) display.invalidate();
  }
  function beginFade(speed, destination) {
    if (shifting) throw Error('Fade with Shift Up is not implemented; Shift Off first');
    speed = integer(speed);
    if (speed < 1 || speed > 32767) throw new Error('Unsupported Fade speed (expected 1..32767)');
    if (!options.vblNow || !options.requestPaletteWake) throw new Error('Fade requires the runtime VBL clock');
    const target = display.screen(), vbl = options.vblNow();
    advancePalette(vbl);
    const palette = typeof destination === 'function' ? destination() : destination;
    const entries = target.palette.map((rgb, index) => ({ index, rgb: rgb & 0xfff, to: palette[index] == null ? null : palette[index] & 0xfff })).filter(entry => entry.to != null && entry.rgb !== entry.to);
    fading = entries.length ? { target, entries, speed, nextVbl: vbl + 1, location: state.location && { ...state.location } } : null;
    publishFade();
  }
  function fade(speed, source = null, mask = -1) {
    mask = integer(mask);
    let palette;
    if (source == null) palette = Array(32).fill(0);
    else {
      source = integer(source);
      if (source < 0) {
        const bank = banks.get(1);
        if (!bank || bank.type !== 'sprites') throw Error('Fade To sprite palette requires bank 1');
        palette = bank.palette.slice();
      } else palette = display.screen(source).palette.slice();
    }
    beginFade(speed, () => palette.map((rgb,index) => mask & (1 << index) ? rgb : null));
  }

  function fadeColours(speed, colours) {
    if (!Array.isArray(colours) || !colours.length || colours.length > 32) throw new Error('Unsupported Fade colour count');
    // Original FDZ supplies all 32 registers. Preserve omitted/negative entries
    // and reject float bit-pattern quirks rather than silently coercing them.
    const palette = colours.map(entry => {
      if (entry == null) return null;
      const type = entry.type === 'dynamic' ? entry.value && entry.value.numericType : entry.type;
      if (type !== 'integer') throw new Error('Explicit Fade colours require integer values');
      const rgb = integer(entry.value); return rgb < 0 ? null : rgb & 0xfff;
    });
    beginFade(speed, palette);
  }
  publishFade(false);
  (display.subscribeScreens || display.subscribe).call(display, () => {
    if (shifting && display.screens.get(shifting.target.id) !== shifting.target) { shifting = null; if (options.requestPaletteWake) options.requestPaletteWake(); }
    if (fading && display.screens.get(fading.target.id) !== fading.target) cancelFade();
    let removed = false;
    for (let i = flashes.length - 1; i >= 0; i--) if (display.screens.get(flashes[i].target.id) !== flashes[i].target) {
      flashes.splice(i, 1); removed = true;
    }
    if (removed) publishFlash();
  });
  function joystickPort(port) {
    if (!Number.isInteger(port) || port < 0 || port > 1) throw new Error('Invalid joystick port');
    return port;
  }
  function setJoystick(port, mask) {
    joystickPort(port);
    if (!Number.isInteger(mask) || mask < 0 || mask > 31) throw new Error('Invalid joystick mask');
    state.input.joysticks[port] = mask;
  }
  if(!state.input.portButtons)state.input.portButtons=[0,0];
  function setPortButtons(port, buttons) {
    joystickPort(port);
    if(!Number.isInteger(buttons)||buttons<0||buttons>127)throw new Error('Invalid port button mask');
    state.input.portButtons[port]=buttons;
  }
  function readJoystick(port, accept = null) {
    if (joystickBinding && joystickBinding.reader) {
      const binding=joystickBinding, mask = binding.reader(port);
      if (accept && (binding!==joystickBinding || !accept())) throw new Error('AMAL changed during joystick read');
      if (mask != null) setJoystick(port, mask);
    }
    return state.input.joysticks[port]|(state.input.portButtons[port]&1?16:0);
  }
  function portButtons(port) {
    port=joystickPort(integer(port));
    const mask=readJoystick(port);
    return state.input.portButtons[port]|(mask&16?1:0);
  }
  state.input.parallelJoysticks=[0,0];
  const secondaryMouse=state.input.secondaryMouse={x:0,y:0,speed:1,limits:[128,48,447,303]};
  const mouseWord=value=>(integer(value)<<16)>>16;
  function setParallelJoystick(port,mask) {
    port=joystickPort(integer(port));mask=integer(mask);
    if(mask<0||mask>31)throw Error('Invalid parallel joystick mask');
    state.input.parallelJoysticks[port]=mask;
  }
  function secondaryAxis(axis,value) { secondaryMouse[axis]=mouseWord(mouseWord(value)<<secondaryMouse.speed); }
  function secondarySpeed(value) {
    value=integer(value);if(value<0||value>4)throw Error('Smouse Speed requires 0..4');
    const old=secondaryMouse.speed;
    const x=mouseWord((secondaryMouse.x>>old)<<value),y=mouseWord((secondaryMouse.y>>old)<<value);
    secondaryMouse.x=x;secondaryMouse.y=y;secondaryMouse.speed=value;
  }
  function secondaryLimits(...values) {
    if(!values.length){const s=display.screen();values=[s.hardwareX&1023,s.hardwareY&1023,(s.hardwareX&1023)+s.width-1,(s.hardwareY&1023)+s.height-1];}
    if(values.length!==4)throw Error('Limit Smouse requires four coordinates');
    const limits=values.map(mouseWord);secondaryMouse.limits=limits;
  }
  function moveSecondaryMouse(dx,dy) {
    dx=integer(dx);dy=integer(dy);if(dx< -126||dx>126||dy< -126||dy>126)throw Error('Secondary mouse deltas require -126..126');
    const m=secondaryMouse,limits=m.limits.map(v=>mouseWord(v<<m.speed));
    function step(value,delta,low,high){value=mouseWord(value+delta);if(value<=low)value=low;if(value>=high)value=high;return value;}
    m.x=step(m.x,dx,limits[0],limits[2]);m.y=step(m.y,dy,limits[1],limits[3]);
  }
  function joystickInfo(name, port) {
    port = joystickPort(integer(port));
    const mask = readJoystick(port);
    if (name === 'Joy') return mask;
    const bit = { Jup: 1, Jdown: 2, Jleft: 4, Jright: 8, Fire: 16 }[name];
    if (!bit) throw new Error('Unknown joystick query');
    return mask & bit ? -1 : 0;
  }
  state.system = { amosLocked: false, amosFront: true, editorOpen: false };
  state.breakEnabled = true;
  const dataRegisters = new Int32Array(8);
  const addressRegisters = new Int32Array(7),screenHandles=new Map();let nextScreenHandle=-2147483648;
  function addressRegisterIndex(index){index=integer(index);if(index<0 || index>6)throw Error('Invalid Areg index (expected 0..6)');return index;}
  function screenAddress(){const target=display.screen();for(const [handle,screen]of screenHandles)if(screen===target)return handle;const handle=nextScreenHandle++;screenHandles.set(handle,target);return handle;}
  function nativeInvoke(kind,value,args=[]) {
    if(!options.native || typeof options.native.call!=='function')throw Error(`${kind} requires a synchronous native.call adapter; 68000 execution is not built in`);
    const request=Object.freeze({kind,value,arguments:Object.freeze(args),dataRegisters:Object.freeze(Array.from(dataRegisters)),addressRegisters:Object.freeze(Array.from(addressRegisters)),
      peek:address=>bankMemory.peek(integer(address)),poke:(address,byte)=>bankMemory.poke(integer(address),integer(byte)),
      read:(address,length)=>bankMemory.read(integer(address),integer(length)),write:(address,bytes)=>bankMemory.write(integer(address),bytes),
      screen:handle=>{const target=screenHandles.get(handle);if(!target || display.screens.get(target.id)!==target)throw Error('Retired Screen Base handle');return target;}});
    const result=options.native.call(request);
    if(!result || typeof result!=='object' || typeof result.then==='function')throw Error('Native call must return a synchronous register result');
    for(const [name,count]of [['dataRegisters',8],['addressRegisters',7]])if(result[name]!=null && (!Array.isArray(result[name]) || result[name].length!==count || result[name].some(n=>!Number.isInteger(n) || n<-2147483648 || n>2147483647)))throw Error('Invalid native register result');
    if(result.dataRegisters)dataRegisters.set(result.dataRegisters);
    if(result.addressRegisters)addressRegisters.set(result.addressRegisters);
    return dataRegisters[0];
  }
  function nativeCall(target,...args){const address=bankMemory.address(integer(target));bankMemory.checkRange(address,2);nativeInvoke('Call',address,args.map(integer));}
  function doscall(offset){return nativeInvoke('Doscall',integer(offset));}
  state.system.forbidDepth = 0; state.system.workbenchOpen = true;
  function registerIndex(index) { index = integer(index); if (index < 0 || index > 7) throw new Error('Invalid Dreg index'); return index; }
  function memoryFree(kind) { const value = options.memoryFree ? options.memoryFree(kind) : 0; if (!Number.isInteger(value) || value < 0 || value > 2147483647) throw new Error('Memory availability must be a nonnegative synchronous integer'); return value; }
  function execall(offset) {
    offset = integer(offset);
    if (offset === -132) { if (state.system.forbidDepth === 32767) throw new Error('Forbid nesting overflow'); state.system.forbidDepth++; }
    else if (offset === -138) { if (!state.system.forbidDepth) throw new Error('Permit without Forbid'); state.system.forbidDepth--; }
    else throw new Error('Unsupported Execall vector');
    return dataRegisters[0];
  }
  let priorityRevision=0;
  function amosPriority(value) {
    value=integer(value);
    // Turbo R07d silently returns outside this signed-long interval.
    if(value < -128 || value > 20)return;
    const revision=priorityRevision;
    systemCommand('Amos Pri',Object.freeze({priority:value}));
    // A reentrant successful request owns the resulting task intent.
    if(revision===priorityRevision){priorityRevision++;state.system.amosPriority=value;}
  }
  function rasterWait(value) {
    const line=(integer(value)<<16)>>16;
    const ntsc=options.displayOptions&&options.displayOptions.snapshotStandard
      ? options.displayOptions.snapshotStandard==='NTSC' : options.audioVblHz===60;
    const rows=ntsc?262:312;
    if(line>=rows)throw new Error('Raster Wait target exceeds the nonlaced field');
    if(typeof options.audioFieldTime!=='function')throw new Error('Raster Wait requires the runtime field clock');
    const now=options.audioFieldTime();
    if(!Number.isFinite(now)||now<0)throw new Error('Invalid Raster Wait field clock');
    const phase=now-Math.floor(now),beam=Math.min(rows-1,Math.floor(phase*rows+1e-9));
    if(beam>0&&beam>=line)return {};
    // R0ce never exits on vertical zero, even for zero/negative targets.
    const delay=Math.max(1,line)/rows-phase;
    return {sleepVbl:Math.max(0,delay),physicalWait:true};
  }
  function systemCommand(name, request) {
    if (options.system != null) {
      if (typeof options.system.command !== 'function') throw new Error('System host requires a synchronous command method');
      const result = request==null?options.system.command(name):options.system.command(name,request);
      if (result && typeof result.then === 'function') throw new Error('System host commands must complete synchronously');
    }
    if (name === 'Amos To Back') state.system.amosFront = false;
    if (name === 'Request On') state.system.requesterTarget = 'amos';
    if (name === 'Amos To Front') state.system.amosFront = true;
    if (name === 'Request Off') state.system.requesterTarget = 'off';
    if (name === 'Flush Libs') state.system.libraryFlushRequests = (state.system.libraryFlushRequests || 0) + 1;
    if (name === 'Audio Lock') state.system.audioLocked = true;
    if (name === 'Amos Lock') { state.system.amosLocked = true; state.system.amosFront = true; }
    if (name === 'Close Editor') state.system.editorOpen = false;
    if (name === 'Break Off') state.breakEnabled = false;
    if (name === 'Break On') state.breakEnabled = true;
    if (name === 'Amos Unlock') state.system.amosLocked = false;
    if (name === 'Close Workbench') state.system.workbenchOpen = false;
  }

  function spriteNumber(number) {
    number = integer(number);
    if (number < 0 || number > 63) throw new Error('Invalid Sprite number');
    return number;
  }
  function setSprite(number, x, y, image) {
    number = spriteNumber(number);
    const old = sprites.get(number) || { number, x: 0, y: 0, image: 0 };
    // HsNxya cannot reuse a zero coordinate, even on an existing Sprite.
    if ((x == null && old.x === 0) || (y == null && old.y === 0)) throw new Error('Missing Sprite coordinate');
    sprites.set(number, Object.assign(old, { number, x: x == null ? old.x : (integer(x) << 16) >> 16,
      y: y == null ? old.y : (integer(y) << 16) >> 16, image: image == null ? old.image : integer(image) & 65535 }));
    spritesDirty = true;
  }
  function spriteInfo(name, number) {
    const sprite = sprites.get(spriteNumber(number)) || { x: 0, y: 0, image: 0 };
    return name === 'X Sprite' ? sprite.x : name === 'Y Sprite' ? sprite.y : (sprite.image << 16) >> 16;
  }
  function spriteOff(number = null) {
    if (number != null) number = spriteNumber(number);
    if (number == null) for (const sprite of sprites.values()) sprite.image = 0;
    else {
      const sprite = sprites.get(number);
      if (sprite) sprite.image = 0;
    }
    amal.removeTarget('sprite',number);
    refreshAmal();
    // Off explicitly clears the presented object at the next update.
    for (const [id, frame] of spriteFrames) if (number == null || id === number) frame.off = true;
    spritesDirty = true;
  }
  function setSpriteBuffer(lines) {
    if (!spriteBuffer.resize(integer(lines))) return;
    amal.removeTarget('sprite');
    refreshAmal();
    for (const sprite of sprites.values()) sprite.image = 0;
    spriteFrames.clear(); spritesDirty = false;
    publishSpriteBuffer(); setPointerCount(0);
  }
  function updateSprites() {
    const bank = banks.get(1);
    const frames = new Map(), lineLimit = spriteBuffer.layout().lineLimit;
    for (const [number, sprite] of sprites) {
      const previous = spriteFrames.get(number);
      const image = bank && bank.type === 'sprites' && bank.images[(sprite.image & 0x3fff) - 1];
      // HsAct leaves an existing presentation unchanged for an invalid image.
      if (!image) { if (previous && !previous.off && bank && bank.type === 'sprites') frames.set(number, previous); continue; }
      if (image.width < 16 || image.width % 16) throw new Error('Unsupported Sprite image width');
      // HsAd3/HsAd4 consumes the first four planes for attached hardware
      // sprites even when the original image contains five or six planes.
      if (image.depth < 1 || image.depth > 6) throw new Error('Unsupported Sprite image depth');
      if (image.height > 270) throw new Error('Unsupported Sprite height');
      // HsDm ignores an oversized new image, retaining an old presentation.
      if (number < 8 && image.height + 1 >= lineLimit) {
        if (previous && !previous.off) frames.set(number, previous);
        continue;
      }
      const word = value => (value << 16) >> 16;
      frames.set(number, { number, image,
        pixels: previous && !previous.off && previous.image === image ? previous.pixels : Uint8Array.from(image.pixels),
        width: image.width, height: image.height, depth: image.depth,
        x: Math.max(0, word(sprite.x - image.hotspotX)) & 511,
        y: Math.max(0, word(sprite.y - image.hotspotY)) });
    }
    spriteBuffer.update(frames); spriteFrames = frames; publishSpriteBuffer();
    spritesDirty = false;
    display.invalidate();
  }
  function spritePriority(priority) {
    priority = integer(priority);
    if (priority < 0 || priority > 4) throw new Error('Invalid Sprite priority');
    display.screen().spritePriority = priority;
    display.invalidate();
  }
  display.setSpriteWriter(frame => spriteBuffer.publish(frame));

  function pruneBobs() {
    for (const [id, bob] of bobs) if (display.screens.get(bob.screen.id) !== bob.screen) bobs.delete(id);
    amal.retire();
    refreshAmal();
    drawnBobs = drawnBobs.filter(saved => display.screens.get(saved.screen.id) === saved.screen);
    if (priorityScreen && display.screens.get(priorityScreen.id) !== priorityScreen) priorityScreen = null;
  }
  display.subscribe(pruneBobs);
  display.setDrawingHooks({
    before: target => clearBobs(target, true),
    after: target => drawBothBuffers(target)
  });
  function bobNumber(number) {
    if (!Number.isInteger(number) || number < 0 || number >= maxBobs) throw new Error('Invalid Bob number');
    return number;
  }
  function newBob(number, screen) {
    return { number, screen, x: 0, y: 0, image: 0, background: 0, planes: 0xffff, minterm: 0, limit: { left: 0, top: 0, right: screen.width, bottom: screen.height } };
  }
  function configureBob(number, background = null, planes = null, minterm = null) {
    bobNumber(number);
    const current = display.screen();
    const settings = {
      background: background == null ? 0 : (integer(background) << 16) >> 16,
      planes: planes == null ? 0xffff : integer(planes) & 0xffff,
      minterm: minterm == null ? 0 : integer(minterm) & 255
    };
    // The original BobSet/ResBOB path installs drawing options on creation.
    // Reissuing Set Bob for an existing object does not replace those fields.
    if (!bobs.has(number)) bobs.set(number, { ...newBob(number, current), ...settings });
    bobsDirty = true;
  }
  function setBob(number, x, y, image) {
    bobNumber(number);
    const current = display.screen();
    const previous = bobs.get(number);
    const next = previous ? { ...previous } : newBob(number, current);
    if (x != null) next.x = (integer(x) << 16) >> 16;
    if (y != null) next.y = (integer(y) << 16) >> 16;
    if (image != null) {
      const value = integer(image);
      if (value < 0) throw new Error('Invalid image number');
      next.image = value & 0xffff;
      if (next.image & 0x3fff) bankImage(1, next.image);
    }
    bobs.set(number, previous ? Object.assign(previous,next) : next);
    bobsDirty = true;
  }
  function setBobLimit(number, x1, y1, x2, y2) {
    if (number != null) bobNumber(number);
    if (!bobs.size) return;
    const current = display.screen();
    const left = (x1 == null ? 0 : integer(x1)) & 0xfff0;
    const right = (x2 == null ? current.width : integer(x2)) & 0xfff0;
    const top = y1 == null ? 0 : (integer(y1) << 16) >> 16;
    const bottom = (y2 == null ? current.height : integer(y2)) & 0xffff;
    // BobLim compares the bottom against the aligned left coordinate.
    // Preserve this source-derived guard, including its unusual rejection.
    if (right <= left || bottom <= left || right > current.width || bottom > current.height) throw new Error('Invalid Bob limit rectangle');
    for (const bob of bobs.values()) {
      if (bob.screen !== current || (number != null && bob.number !== number)) continue;
      bob.limit = { left, top, right, bottom };
      bobsDirty = true;
    }
  }
  function bobInfo(name, number) {
    bobNumber(number);
    const bob = bobs.get(number);
    if (!bob) throw new Error(`Bob ${number} is not defined`);
    return name === 'X Bob' ? bob.x : name === 'Y Bob' ? bob.y : (bob.image << 16) >> 16;
  }
  function collisionShape(bob) {
    const bank = banks.get(1);
    if (!bob || !bank || bank.type !== 'sprites' || !(bob.image & 0x3fff)) return null;
    const image = bank.images[(bob.image & 0x3fff) - 1];
    // BbColl/ColRout require an existing mask and use its stored orientation.
    // Collision queries do not generate masks or apply pending flip flags.
    if (!image || !image.masked || !image.mask) return null;
    const x = ((bob.x - image.hotspotX) << 16) >> 16;
    const y = ((bob.y - image.hotspotY) << 16) >> 16;
    return { image, x, y, right: ((x + image.width) << 16) >> 16, bottom: ((y + image.height) << 16) >> 16 };
  }
  function masksIntersect(a, b) {
    const left = Math.max(a.x, b.x), top = Math.max(a.y, b.y);
    const right = Math.min(a.right, b.right), bottom = Math.min(a.bottom, b.bottom);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        if (a.image.mask[(y - a.y) * a.image.width + x - a.x] && b.image.mask[(y - b.y) * b.image.width + x - b.x]) return true;
      }
    }
    return false;
  }
  function bobCollision(number, first = 0, last = 10000) {
    const values = [number, first, last].map(integer);
    if (values.some(value => value < 0)) throw new Error('Invalid Bob collision argument');
    [number, first, last] = values.map(value => value & 0xffff);
    collisionHits.fill(0);
    const source = bobs.get(number);
    const shape = collisionShape(source);
    if (!shape) return 0;
    let hit = false;
    for (const target of bobs.values()) {
      if (target.number === number || target.number < first || target.number > last || target.screen !== source.screen) continue;
      const other = collisionShape(target);
      if (other && masksIntersect(shape, other)) { collisionHits[target.number] = 1; hit = true; }
    }
    return hit ? -1 : 0;
  }
  function collisionInfo(number) {
    number = integer(number);
    if (number >= 0) return collisionHits[number & 255] ? -1 : 0;
    const start = -number;
    if (start >= 255) return 0;
    for (let id = start; id < 256; id++) if (collisionHits[id]) return id;
    return 0;
  }
  function bobOff(number = null) {
    if (number == null) bobs.clear();
    else bobs.delete(bobNumber(number));
    amal.removeTarget('bob',number);
    refreshAmal();
    bobsDirty = true;
  }
  function clearBobs(target = null, bothBuffers = false) {
    const selected = item => (target == null || item.screen === target) && (bothBuffers || item.buffer === item.screen.pixels);
    const saved = drawnBobs.filter(selected);
    drawnBobs = drawnBobs.filter(item => !selected(item));
    saved.sort((a, b) => a.bobNumber - b.bobNumber);
    for (const item of saved) display.restore(item);
  }
  function drawBobs(target = null) {
    const images = banks.get(1);
    const ordered = Array.from(bobs.values()).filter(bob => (target == null || bob.screen === target) &&
      images && images.type === 'sprites' && images.images[(bob.image & 0x3fff) - 1]);
    ordered.sort((a, b) => {
      const aPriority = a.screen === priorityScreen, bPriority = b.screen === priorityScreen;
      if (aPriority !== bPriority) return aPriority ? 1 : -1;
      return aPriority ? a.y - b.y || a.x - b.x || a.number - b.number : a.number - b.number;
    });
    if (reversePriority) ordered.reverse();
    const frames = [];
    for (const bob of ordered) {
      const image = bankImage(1, bob.image);
      orientImage(image, bob.image);
      if (image.masked && !image.mask) makeImageMask(image);
      const x = bob.x - image.hotspotX, y = bob.y - image.hotspotY;
      const planes = bob.planes & Math.min((1 << image.depth) - 1, bob.screen.colours - 1);
      if (bob.background >= 0 && planes) {
        const left = Math.floor(Math.max(x, bob.limit.left) / 16) * 16;
        const right = Math.ceil(Math.min(x + image.width, bob.limit.right) / 16) * 16;
        const saved = display.capture(left, y, right - left, image.height, bob.screen.id, bob.limit, bob.background === 0);
        if (saved) drawnBobs.push({ ...saved, bobNumber: bob.number, planes, background: bob.background });
      }
      frames.push({ bob, image, x, y });
    }
    // Capture every background before rendering any Bob, as BobAff does.
    for (const { bob, image, x, y } of frames) {
      orientImage(image, bob.image);
      display.paste(image, x, y, image.masked, bob.screen.id, bob);
    }
  }
  function drawBothBuffers(target) {
    drawBobs(target);
    if (target.doubleBuffered) display.withPhysical(target, () => drawBobs(target));
  }
  function doubleBuffer() {
    const target = display.screen();
    if (target.doubleBuffered) throw new Error('Screen is already double buffered');
    clearBobs(target, true);
    display.doubleBuffer();
    drawBothBuffers(target);
  }
  function updateBobs() { clearBobs(); drawBobs(); display.swap(); bobsDirty = false; }
  function flushBobs() {
    if (automaticBobs && bobsDirty) updateBobs();
    if (automaticSprites && spritesDirty) updateSprites();
  }
  function imageBobsChanged() { if (bobs.size || drawnBobs.length) bobsDirty = true; }
  function hotSpot(number, x, y) {
    const image = bankImage(1, number);
    image.hotspotX = (integer(x) << 18) >> 18;
    image.hotspotY = (integer(y) << 16) >> 16;
    imageBobsChanged();
  }
  function hotSpotPreset(number, preset) {
    const image = bankImage(1, number);
    const code = integer(preset) & 0x77;
    const x = (code >> 4) & 3, y = code & 3;
    hotSpot(number, x === 0 ? 0 : x === 1 ? Math.floor(image.width / 2) : image.width, y === 0 ? 0 : y === 1 ? Math.floor(image.height / 2) : image.height);
  }

  let directory = '';
  function checkDirectoryPath(path) {
    if (!path || path.includes('\0') || path.startsWith('/') || path.startsWith(':') ||
        /(^|[:/])\.{1,2}(\/|$)|\/\//.test(path) || (path.match(/:/g) || []).length > 1) throw new Error('Unsupported directory path');
  }
  function resolveFileName(name) {
    if (typeof name !== 'string') throw new Error('Filename must be a string');
    if (!directory) return name;
    checkDirectoryPath(name);
    return name.includes(':') ? name : directory + name;
  }
  function setDirectory(name) {
    if (typeof name !== 'string') throw new Error('Dir$ requires a string');
    checkDirectoryPath(name);
    const path = resolveFileName(name), target = /[:/]$/.test(path) ? path : `${path}/`;
    if (!options.files || typeof options.files.isDirectory !== 'function') throw new Error('Dir$ requires a synchronous files.isDirectory adapter');
    const exists = options.files.isDirectory(target);
    if (typeof exists !== 'boolean') throw new Error('Files isDirectory must return a boolean synchronously');
    if (!exists) throw new Error(`Directory not found: ${target}`);
    directory = target;
  }
  function fileExists(name) {
    if (typeof name !== 'string') throw new Error('Exist requires a string');
    if (!name) return 0;
    if (!options.files || typeof options.files.exists !== 'function') throw new Error('Exist requires a synchronous files.exists adapter');
    const exists = options.files.exists(resolveFileName(name));
    if (typeof exists !== 'boolean') throw new Error('Files exists must return a boolean synchronously');
    return exists ? -1 : 0;
  }
  function fileSelector(path, defaultName = '', title1 = '', title2 = '') {
    const valid = value => typeof value === 'string' && value.length <= 255 && !/[^\x01-\xff]/.test(value);
    if (![path, defaultName, title1, title2].every(valid)) throw new Error('Fsel$ requires NUL-free byte strings of at most 255 bytes');
    if (!options.files || typeof options.files.select !== 'function') throw new Error('Fsel$ requires a synchronous files.select adapter');
    const result = options.files.select(Object.freeze({ path, defaultName, title1, title2 }));
    if (!valid(result)) throw new Error('Files selector must return a byte-string path synchronously (empty means cancel)');
    return result;
  }
  function bload(filename, destination) {
    const address = bankMemory.address(integer(destination));
    if (!options.files || typeof options.files.read !== 'function') throw new Error('Bload requires a files host adapter');
    const contents = options.files.read(resolveFileName(filename));
    if (typeof contents !== 'string' || /[^\x00-\xff]/.test(contents)) throw new Error('Files host must return raw bytes synchronously');
    bankMemory.checkRange(address, contents.length);
    bankMemory.write(address, Uint8Array.from(contents, char => char.charCodeAt(0)));
  }
  function bsave(filename, start, end) {
    const address = bankMemory.address(integer(start)), stop = integer(end) >>> 0;
    if (stop <= address) throw new Error('Invalid Bsave range (end must follow start)');
    const bytes = bankMemory.read(address, stop - address);
    if (!options.files || typeof options.files.write !== 'function') throw new Error('Bsave requires a files host adapter');
    const path = resolveFileName(filename);
    let contents = '';
    for (let at = 0; at < bytes.length; at += 8192) contents += String.fromCharCode(...bytes.subarray(at, at + 8192));
    const write = text => {
      const result = options.files.write(path, text);
      if (result && typeof result.then === 'function') throw new Error('Files host must write raw bytes synchronously');
    };
    write(''); write(contents);
  }
  function loadBanks(filename, destination = null) {
    if (destination != null) destination = integer(destination);
    if (destination != null && destination >= 65536) throw new Error('Invalid bank number');
    if (!options.files || typeof options.files.read !== 'function') throw new Error('Bank loading requires a files host adapter');
    if (typeof bankReaderFactory !== 'function') throw new Error('Bank loading requires the BankReader runtime');
    const contents = options.files.read(resolveFileName(filename));
    if (typeof contents !== 'string' || /[^\x00-\xff]/.test(contents)) throw new Error('Files host must return a bank byte string synchronously');
    const decoded = bankReaderFactory.readFile(Uint8Array.from(contents, char => char.charCodeAt(0)));
    const loaded = decoded.banks.map(bank => {
      if (bank.type === 'data' && !decoded.grouped && destination != null && destination >= 0) bank.number = destination;
      const next = mutableBank(bank);
      const previous = banks.get(next.number);
      // LB_Multiples ignores the override; image banks always stay at 1/2.
      // LB_Sprites/LB_Icons use a nonzero low word as the append flag.
      if (!decoded.grouped && next.images && destination != null && (destination & 65535) && previous && previous.type === next.type) {
        if (previous.images.length + next.images.length > 65535) throw new Error('Too many bank images');
        next.images = previous.images.concat(next.images);
      }
      return next;
    });
    installBanks(loaded, [], decoded.grouped);
  }
  function pload(filename,number){
    number=integer(number);if(!number || Math.abs(number)>=65536)throw Error('Invalid Pload bank number');
    if(!options.files || typeof options.files.read!=='function')throw Error('Pload requires a synchronous files.read adapter');
    const contents=options.files.read(resolveFileName(filename));
    if(typeof contents!=='string' || /[^\x00-\xff]/.test(contents) || contents.length>16*1024*1024)throw Error('Invalid Pload bytes');
    const bytes=Uint8Array.from(contents,c=>c.charCodeAt(0));let at=0;
    const long=()=>{if(at+4>bytes.length)throw Error('Truncated Pload hunk');const value=(bytes[at]*0x1000000+bytes[at+1]*65536+bytes[at+2]*256+bytes[at+3])>>>0;at+=4;return value;};
    if(long()!==0x3f3 || long()!==0 || long()!==1 || long()!==0 || long()!==0)throw Error('Pload supports a single unnamed CODE hunk');
    const allocation=long()&0x3fffffff;if(long()!==0x3e9)throw Error('Pload requires a CODE hunk');
    const length=long()*4;if(!length || length>allocation*4 || length>bytes.length-at)throw Error('Pload CODE range out of bounds');
    const data=bytes.slice(at,at+length);at+=length;
    if(long()!==0x3f2 || at!==bytes.length)throw Error('Pload relocations/additional hunks are not implemented');
    installBanks([{number:Math.abs(number),type:'data',memory:number<0?'chip':'fast',permanent:true,name:'Asm     ',data}]);
  }
  function takeBank(number){number=integer(number);if(!state.stopped && !state.halted)throw Error('Bank transfer requires a stopped parent program');const bank=banks.get(number);if(!bank)throw Error('Parent bank not reserved');installBanks([],[number]);return bank;}
  function grabBank(number){
    number=integer(number);if(number<1 || number>=65536)throw Error('Invalid Bgrab bank number');eraseBank(number);
    const parent=options.parentProgram;if(!parent || typeof parent.takeBank!=='function')throw Error('Bgrab requires a parentProgram accessory context');
    installBanks([parent.takeBank(number)]);
  }
  function runRequest(filename=null){
    if(!options.system || typeof options.system.command!=='function')throw Error('Run requires a system.command program loader');
    return Object.freeze({command:'Run',filename:filename==null?null:resolveFileName(filename),location:state.location?Object.freeze({...state.location}):null});
  }

  function imploderTarget(value) {
    value=integer(value);
    if(!value||value<-65535||value>65535)throw Error('Invalid Imploder target bank');
    return {number:Math.abs(value),memory:value<0?'chip':'fast'};
  }
  function decodeImploder(bytes) {
    if(typeof amcafImploderFactory!=='function')throw Error('Imploder requires an AMCAF compilation profile');
    return amcafImploderFactory(bytes);
  }
  function imploderUnpack(selector,destination) {
    selector=integer(selector);const target=imploderTarget(destination),address=bankMemory.address(selector),access=bankMemory.locate(address);
    if(!access.bank||access.bank.type!=='data'||access.region.kind)throw Error('Imploder Unpack requires a generic source bank');
    if(access.bank.number===target.number)throw Error('Imploder Unpack requires different source and target banks');
    const header=bankMemory.read(address,12),view=new DataView(header.buffer,header.byteOffset,header.byteLength);
    if(view.getUint32(0)!==0x494d5021)throw Error('Imploder Unpack requires an IMP! source');
    const length=view.getUint32(8)+50;
    if(length>16*1024*1024)throw Error('Imploder source exceeds 16 MiB');
    const data=decodeImploder(bankMemory.read(address,length));
    installBanks([{...target,type:'data',name:'Work    ',permanent:false,data}]);
  }
  function extensionWload(filename,destination) {
    const target=imploderTarget(destination),resolved=resolveFileName(filename);
    if(!options.files||typeof options.files.read!=='function')throw Error('Wload requires a synchronous files adapter');
    const contents=options.files.read(resolved);
    if(typeof contents!=='string'||/[^\x00-\xff]/.test(contents))throw Error('Wload requires synchronous byte strings');
    if(!contents.length||contents.length>16*1024*1024)throw Error('Wload requires 1 byte..16 MiB');
    const data=Uint8Array.from(contents,c=>c.charCodeAt(0));
    installBanks([{...target,type:'data',name:'Work    ',permanent:false,data}]);
  }
  function extensionWsave(filename,selector) {
    const address=bankMemory.address(integer(selector)),access=bankMemory.locate(address);
    if(!access.bank||access.bank.type!=='data'||access.region.kind||access.offset!==0)throw Error('Wsave requires a generic bank or its start address');
    const length=access.bank.data.length;
    if(!length||length>16*1024*1024)throw Error('Wsave requires 1 byte..16 MiB');
    bsave(filename,address,address+length);
  }
  let amcafDos=null;
  function dos(){if(!amcafDos)amcafDos=amcafDosFactory({files:options.files,resolve:resolveFileName,pattern:amcafPatternFactory,devices:fileDevices});return amcafDos;}
  function examineObject(name){dos().examine(name);}
  function objectSize(){return dos().get().size;}
  function fileDevices(){if(!options.files||typeof options.files.devices!=='function')throw Error('Device enumeration requires synchronous files.devices');const items=options.files.devices();if(!Array.isArray(items)||items.length>256)throw Error('Invalid device listing');const seen=new Set();return Array.from(items,e=>{if(!e||typeof e.name!=='string'||e.name.length>29||!e.name.endsWith(':')||/[\x00-\x1f\x7f\u0100-\uffff]/.test(e.name)||/[\/:]/.test(e.name.slice(0,-1))||![0,1,2].includes(e.type)||seen.has(e.name.toUpperCase()))throw Error('Invalid device metadata');seen.add(e.name.toUpperCase());return Object.freeze({name:e.name,type:e.type});});}
  function deviceFirst(filter){if(!['','D','A','d','a'].includes(filter))throw Error('Dev First$ supports empty, D or A filters');const entries=fileDevices().filter(e=>!filter||((filter.toUpperCase()==='D')===(e.type===0))).sort((a,b)=>a.name.toUpperCase()<b.name.toUpperCase()?-1:1);directoryEntries=entries.map(e=>('*'+e.name).padEnd(30,' ')+'        ');directoryPosition=0;return directoryNext();}
  function peekString(address,length,delimiter=null) {
    address=integer(address);length=Math.min(integer(length)>>>0,0xffc0);
    if(delimiter!=null&&(typeof delimiter!=='string'||/[^\x00-\xff]/.test(delimiter)))throw Error('Peek$ delimiter requires byte characters');
    const stop=delimiter&&delimiter.length?delimiter.charCodeAt(0):-1,bytes=[];
    for(let index=0;index<length;index++){const value=bankMemory.peek(address+index);if(value===stop)break;bytes.push(value);}
    return String.fromCharCode(...bytes);
  }
  function itemString(value,index,separator='|') {
    index=integer(index);
    if(typeof value!=='string'||!value.length||/[^\x00-\xff]/.test(value)||typeof separator!=='string'||separator.length!==1||separator.charCodeAt(0)>255||index<0||index>65535)throw Error('Invalid Itemstr$ arguments');
    const items=value.split(separator);
    if(index>=items.length)throw Error('Itemstr$ item does not exist');
    return index===0&&items.length===1?items[0].slice(0,-1):items[index];
  }
  function fontBank(number) {
    number=integer(number);
    const bank=banks.get(number);
    if(!bank||bank.type!=='data')throw Error('Font requires a generic memory bank');
    return bank;
  }
  function changeBankFont(number) {
    const bank=fontBank(number),codec=amcafBankFontFactory();
    const read=()=>{if(![...banks.values()].includes(bank))throw Error('Selected font bank was retired');return codec.decode(bank.data);};
    read();display.setGraphicsFontSource(read);
  }
  function changePrintFont(number) {
    const bank=fontBank(number);
    if(bank.data.length!==2048)throw Error('Print font requires exactly 2048 bytes');
    display.setPrintFontSource(()=>{if(![...banks.values()].includes(bank)||bank.data.length!==2048)throw Error('Selected Print font bank was retired');return bank.data;});
  }
  function makeBankFont(number) {
    number=integer(number);if(number<1||number>=65536)throw Error('Invalid bank number');
    const data=amcafBankFontFactory().encode(display.currentGraphicsFont());
    installBanks([{number,type:'data',memory:'chip',permanent:true,name:'BnkFont ',data}]);
  }
  function listBanks() {
    display.write('Bank  Length   Name\n');
    for(const number of bankOrder){const bank=banks.get(number);if(bank)display.write(String(number).padStart(4)+' '+String(bankLength(number)).padStart(8)+' '+(bank.name||bank.type).trim()+'\n');}
  }
  function imploderLoad(filename,destination) {
    const target=imploderTarget(destination),resolved=resolveFileName(filename);
    if(!options.files||typeof options.files.read!=='function')throw Error('Imploder Load requires a synchronous files adapter');
    const contents=options.files.read(resolved);
    if(typeof contents!=='string'||/[^\x00-\xff]/.test(contents))throw Error('Imploder Load requires synchronous byte strings');
    if(contents.length<12||contents.length>16*1024*1024)throw Error('Imploder Load requires 12 bytes..16 MiB');
    const bytes=Uint8Array.from(contents,c=>c.charCodeAt(0));
    if(contents.slice(0,4)==='PP20')throw Error('Imploder Load PP20 dispatch is not implemented');
    const data=contents.slice(0,4)==='IMP!'?decodeImploder(bytes):bytes;
    installBanks([{...target,type:'data',name:'Work    ',permanent:false,data}]);
  }

  function trackLoad(filename, number) {
    number = integer(number);
    if (number < 1 || number >= 65536) throw new Error('Invalid Track Load bank number');
    if (!options.files || typeof options.files.read !== 'function') throw new Error('Track Load requires a files host adapter');
    const contents = options.files.read(resolveFileName(filename));
    if (typeof contents !== 'string' || /[^\x00-\xff]/.test(contents)) throw new Error('Files host must return tracker bytes synchronously');
    if (contents.length > 16 * 1024 * 1024) throw new Error('Tracker file exceeds 16 MiB');
    const data = new Uint8Array(contents.length + 32);
    for (let i = 0; i < contents.length; i++) data[i] = contents.charCodeAt(i);
    // Track Load stores raw bytes plus 32 bytes of workspace; parsing belongs
    // to the subsequent player/inspector, not to this synchronous file command.
    installBanks([{ number, type: 'data', memory: 'chip', permanent: true, name: 'Tracker ', data }]);
    state.tracker.bank = number;
  }

  function saveIff(filename) {
    if (!options.files || typeof options.files.write !== 'function') throw new Error('Save Iff requires a files host adapter');
    if (typeof ilbmWriterFactory !== 'function') throw new Error('Save Iff requires the ILBM writer runtime');
    const path = resolveFileName(filename);
    const bytes = ilbmWriterFactory(display.screen());
    let contents = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) contents += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    const result = options.files.write(path, contents);
    if (result && typeof result.then === 'function') throw new Error('Files host must write synchronously');
  }

  function unpackScreen(selector, destination) {
    selector = integer(selector); destination = integer(destination);
    if (destination < 0 || destination > 7) throw new Error('Invalid Unpack screen number');
    const bank = banks.get(selector);
    if (!bank || bank.type !== 'data') throw new Error('Unpack requires a reserved packed-picture bank');
    if (bank.data.length > 16 * 1024 * 1024) throw new Error('Packed picture bank exceeds 16 MiB');
    const image = packedPictureReader(Uint8Array.from(bank.data));
    const window = image.window;
    if (window.width < 128 || window.width > 384) throw Error('Unpack Screen display window is not implemented for this width');
    const placement = display.checkedWindow({ width:image.width, height:image.height, mode:image.mode,
      hardwareX:128, hardwareY:50, windowWidth:image.width, windowHeight:image.height }, window.x, window.y, window.width, window.height);
    if (placement.width + window.offsetX > image.width || placement.height + window.offsetY > image.height) throw Error('Unpack window extends outside bitmap');
    // Decode/validate completely before screen replacement. New-screen Unpack
    // does not use the current-screen Autoback path in the native extension.
    const target = display.open(destination, image.width, image.height, image.colours, image.mode);
    display.screenDisplay(destination, image.window.x, image.window.y, image.window.width, image.window.height);
    display.screenOffset(destination, image.window.offsetX, image.window.offsetY);
    target.pixels.set(image.pixels); target.palette = image.palette.slice(); target.cursorVisible = false;
    display.invalidate();
  }

  function loadIff(filename, destination = null) {
    if (!options.files || typeof options.files.read !== 'function') throw new Error('Load Iff requires a files host adapter');
    if (typeof ilbmReaderFactory !== 'function') throw new Error('Load Iff requires the ILBM runtime');
    const contents = options.files.read(resolveFileName(filename));
    if (typeof contents !== 'string' || /[^\x00-\xff]/.test(contents)) throw new Error('Files host must return IFF bytes synchronously');
    const { snapshot, image } = ilbmReaderFactory(Uint8Array.from(contents, character => character.charCodeAt(0)), { ignoreMonitor: true });
    const mode = image.hasMode ? image.displayMode :
      ((image.pageWidth >= 640 && image.depth <= 4 ? 0x8000 : 0) | (image.pageHeight >= 400 ? 4 : 0));
    // Transparent-colour metadata has no extra plane. Native IffBODY copies
    // these screen pixels opaquely; an actual mask plane remains unsupported.
    if (image.masking === 1 || (mode & 4)) throw new Error('Load Iff mask planes and interlace are not implemented');
    const placement = destination != null ? image.amosScreen : null;
    if (placement) display.validateAmosScreen(image.width, image.height, mode & 0x8000, placement);
    const tall = destination != null && !placement && image.height > 256 && image.width === 320 && !(mode & 0x8000);
    let target;
    if (destination != null) {
      destination = integer(destination);
      target = display.open(destination, Math.ceil(image.width / 16) * 16, image.height,
        mode & 0x800 ? 4096 : 1 << image.depth, mode & 0x8000);
      if (placement) display.screenDisplay(destination, placement.x, placement.y, placement.width, placement.height);
      else if (tall) display.defaultIffWindow(destination);
    } else target = display.screen();
    if (image.width > target.width || image.depth > Math.log2(target.colours)) throw new Error('IFF image does not fit the screen');
    clearBobs(target);
    const mask = (1 << image.depth) - 1;
    for (let y = 0; y < Math.min(image.height, target.height); y++) for (let x = 0; x < image.width; x++) {
      let index = 0;
      for (let plane = 0; plane < image.depth; plane++) {
        const address = snapshot.frame.lineRegs[plane] + y * image.rowBytes + (x >> 3);
        if (snapshot.chip[address] & (128 >> (x & 7))) index |= 1 << plane;
      }
      const at = y * target.width + x;
      target.pixels[at] = (target.pixels[at] & ~mask) | index;
    }
    if (image.hasPalette) for (let index = 0; index < Math.min(32, image.paletteSize); index++) {
      const at = index * 4;
      target.palette[index] = ((snapshot.frame.linePal[at] >> 4) << 8) |
        ((snapshot.frame.linePal[at + 1] >> 4) << 4) | (snapshot.frame.linePal[at + 2] >> 4);
    }
    target.cursorVisible = false;
    imageBobsChanged(); display.invalidate();
  }

  function installBanks(loaded, removed = [], clear = false) {
    if (musicBank && (clear || removed.includes(3) || loaded.some(bank => bank.number === 3))) musicOff();
    if (trackerBank && (clear || removed.includes(trackerBank.number) || loaded.some(bank => bank.number === trackerBank.number))) trackStop();
    const objectsChanged = (clear && banks.has(1)) || removed.includes(1) || loaded.some(bank => bank.number === 1);
    if (objectsChanged) clearBobs(null, true);
    if (clear) { for (const bank of banks.values()) bankMemory.release(bank); banks.clear(); bankOrder = []; }
    for (const number of removed) { bankMemory.release(banks.get(number)); banks.delete(number); }
    bankOrder = bankOrder.filter(number => !removed.includes(number));
    for (const bank of loaded) {
      bankMemory.release(banks.get(bank.number));
      banks.set(bank.number, bank);
      bankOrder = [bank.number, ...bankOrder.filter(number => number !== bank.number)];
    }
    if (objectsChanged) imageBobsChanged();
    if (objectsChanged) spritesDirty = true;
  }

  function reserveBank(number, length, permanent, memory) {
    number = integer(number);
    length = integer(length);
    if (number < 1 || number >= 65536) throw new Error('Invalid bank number');
    if (length <= 0) throw new Error('Invalid bank length');
    // Bnk.Reserve erases an existing bank before attempting allocation.
    eraseBank(number);
    const bank = { number, type: 'data', memory, permanent,
      name: permanent ? 'Data    ' : 'Work    ', data: new Uint8Array(length) };
    installBanks([bank]);
  }

  function eraseBank(number) {
    number = integer(number);
    if (banks.has(number)) installBanks([], [number]);
  }

  function eraseTemp() {
    installBanks([], Array.from(banks.values()).filter(bank => bank.type === 'data' && !bank.permanent).map(bank => bank.number));
  }

  function bankLength(number) {
    const bank = banks.get(integer(number));
    return !bank ? 0 : bank.images ? bank.images.length : bank.data.length;
  }

  function swapBanks(first, second) {
    first = integer(first);
    second = integer(second);
    if (first < 1 || second < 1 || first >= 65536 || second >= 65536) throw new Error('Invalid bank number');
    const a = banks.get(first), b = banks.get(second);
    // InBankSwap's two-absent path writes through a null bank pointer.
    // Explicitly reject that unsupported raw-memory behavior.
    if (!a && !b) throw new Error('Cannot swap two missing banks');
    if (first === second) return;
    if (musicBank && (first === 3 || second === 3)) musicOff();
    const objectsChanged = first === 1 || second === 1;
    if (objectsChanged) clearBobs(null, true);
    banks.delete(first);
    banks.delete(second);
    if (a) { a.number = second; banks.set(second, a); }
    if (b) { b.number = first; banks.set(first, b); }
    bankOrder = bankOrder.map(number => number === first ? second : number === second ? first : number);
    if (objectsChanged) imageBobsChanged();
    if (objectsChanged) spritesDirty = true;
  }

  function shrinkBank(number, length) {
    number = integer(number);
    length = integer(length);
    if (length <= 0) throw new Error('Invalid bank length');
    const bank = banks.get(number);
    if (!bank) throw new Error('Bank not reserved');
    if (bank.images) throw new Error('Cannot shrink an image bank');
    if (length > bank.data.length) throw new Error('Invalid bank length');
    if (length !== bank.data.length) {
      if (animations.has(bank)) throw new Error('Shrinking a Frame Load animation bank is not implemented');
      if (bank === musicBank) musicOff();
      if (bank === trackerBank) trackStop();
      bank.data = bank.data.slice(0, length);
    }
  }

  function saveBanks(filename, number = null) {
    if (!options.files || typeof options.files.write !== 'function') throw new Error('Bank saving requires a files host adapter');
    if (typeof bankWriterFactory !== 'function') throw new Error('Bank saving requires the BankWriter runtime');
    const path = resolveFileName(filename);
    const write = contents => {
      const result = options.files.write(path, contents);
      if (result && typeof result.then === 'function') throw new Error('Files host must write bank bytes synchronously');
    };
    if (number != null) number = integer(number);
    const grouped = number == null;
    // MODE_NEW opens/truncates the destination before bank lookup or UnRev.
    write('');
    if (!grouped && !banks.has(number)) {
      throw new Error('Bank not reserved');
    }
    const order = [...bankOrder.filter(key => banks.has(key)), ...Array.from(banks.keys()).filter(key => !bankOrder.includes(key))];
    const selected = grouped ? order.map(key => banks.get(key)) : [banks.get(number)];
    // Bnk.UnRev normalizes the live image and mask, not a temporary copy.
    for (const bank of selected) if (bank.images) for (const image of bank.images) if (image) orientImage(image, 0);
    write(bankWriterFactory.byteString(bankWriterFactory.write(selected, grouped)));
  }

  function imageBank(number) {
    const bank = banks.get(number);
    if (!bank || bank.type !== (number === 1 ? 'sprites' : 'icons')) throw new Error(`Image bank ${number} is not loaded`);
    return bank;
  }
  function bankImage(bankNumber, number, allowEmpty = false) {
    if (!Number.isInteger(number) || number < 1 || number > 2147483647 || !(number & 0x3fff)) throw new Error('Invalid image number');
    const bank = imageBank(bankNumber);
    const image = bank.images[(number & 0x3fff) - 1];
    if (!image && !(allowEmpty && (number & 0x3fff) <= bank.images.length)) throw new Error(`Image ${number} is missing or empty in bank ${bankNumber}`);
    return image;
  }
  function imageFlags(name, number) {
    return integer(number) | (name === 'Hrev' ? 0x8000 : name === 'Vrev' ? 0x4000 : 0xc000);
  }
  function orientImage(image, number) {
    const orientation = number & 0xc000;
    const change = orientation ^ image.orientation;
    if (!change) return;
    const flip = pixels => {
      const next = new Uint8Array(pixels.length);
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const fromX = change & 0x8000 ? image.width - 1 - x : x;
          const fromY = change & 0x4000 ? image.height - 1 - y : y;
          next[y * image.width + x] = pixels[fromY * image.width + fromX];
        }
      }
      return next;
    };
    image.pixels = flip(image.pixels);
    if (image.mask) image.mask = flip(image.mask);
    // RBobX/RBobY reflect hotspot coordinates around width/height, not
    // width-1/height-1, and retain the original word-sized signed fields.
    if (change & 0x8000) image.hotspotX = ((image.width - image.hotspotX) << 18) >> 18;
    if (change & 0x4000) image.hotspotY = ((image.height - image.hotspotY) << 16) >> 16;
    image.orientation = orientation;
  }
  function makeImageMask(image) {
    image.masked = true;
    image.mask = Uint8Array.from(image.pixels, pixel => pixel === 0 ? 0 : 1);
  }
  function setImageMask(bankNumber, masked, number = null) {
    const bank = imageBank(bankNumber);
    const images = number == null ? bank.images : [bankImage(bankNumber, number, true)];
    images.forEach(image => {
      if (!image) return;
      if (masked) makeImageMask(image);
      else { image.masked = false; image.mask = null; }
    });
    if (bankNumber === 1) { imageBobsChanged(); spritesDirty = true; }
  }
  function pasteImage(bankNumber, x, y, number) {
    const image = bankImage(bankNumber, number);
    orientImage(image, number);
    if (image.masked && !image.mask) makeImageMask(image);
    display.pasteGraphic(image, x, y, image.masked);
    if (bankNumber === 1) imageBobsChanged();
  }
  function getCblock(number, x, y, width, height) {
    [number,x,y,width,height]=[number,x,y,width,height].map(integer);
    const target=display.screen(); x=Math.floor(x/8)*8; width=Math.floor(width/8)*8;
    if(number<1 || number>65535 || x<0 || y<0 || width<8 || height<1 || x+width>target.width || y+height>target.height) throw Error('Invalid Get Cblock rectangle/number');
    const saved=display.capture(x,y,width,height);
    cblocks.set(number,{x,y,width,height,depth:Math.log2(target.colours),pixels:saved.pixels});
  }
  function putCblock(number,x=-1,y=-1) {
    [number,x,y]=[number,x,y].map(integer);
    if(x < -32768 || x > 32767 || y < -32768 || y > 32767)throw Error('Put Cblock coordinates require signed words');
    const block=cblocks.get(number); if(!block)throw Error('Cblock not defined');
    const target=display.screen();x=x<0?block.x:Math.floor(x/8)*8;y=y<0?block.y:y;
    if(x+block.width>target.width || y+block.height>target.height)throw Error('Put Cblock rectangle outside bitmap');
    const mask=Math.min((1<<block.depth)-1,target.colours-1);
    for(let row=0;row<block.height;row++)for(let col=0;col<block.width;col++){
      const at=(y+row)*target.width+x+col;target.pixels[at]=(target.pixels[at]&~mask)|(block.pixels[row*block.width+col]&mask);
    }
    display.invalidate();
  }
  function delCblock(number=null) {
    if(number==null){cblocks.clear();return;}number=integer(number);
    if(number<1 || number>65535)throw Error('Invalid Cblock number');
    if(!cblocks.delete(number))throw Error('Cblock not defined');
  }
  function bitIndex(bit) {bit=integer(bit);if(bit<0)throw Error('Bit number must be nonnegative');return bit;}
  function changeBit(command,bit,current) {const mask=1<<(bit&31);return command==='Bset' ? current|mask : command==='Bchg' ? current^mask : current&~mask;}
  function modifyMemoryBit(command,bit,address) {
    address=integer(address);const current=bankMemory.peek(address);
    bankMemory.poke(address,changeBit(command,bit&7,current));
  }
  function testBit(bit,read,address) {
    bit=bitIndex(bit);const data=integer(read());
    return ((address?bankMemory.peek(data):data)&(1<<(bit&(address?7:31)))) ? -1 : 0;
  }
  function sortArray(array) {
    const size=array.dimensions.reduce((a,b)=>a*b,1);if(size>1048576)throw Error('Sort array exceeds portable limit');
    const sorted=Array.from({length:size},(_,i)=>array.values.has(i)?array.values.get(i):array.defaultValue);
    sorted.sort((a,b)=>{a=value(a);b=value(b);return a<b?-1:a>b?1:0;});
    array.values.clear();sorted.forEach((v,i)=>{if(v!==array.defaultValue)array.values.set(i,v);});
  }
  function getBlock(number, x, y, width, height, mask = 0) {
    [number,x,y,width,height] = [number,x,y,width,height].map(integer);
    const target = display.screen();
    if (number < 1 || number > 65535 || width <= 0 || height <= 0 || x < 0 || y < 0 || x + width > target.width || y + height > target.height) throw new Error('Invalid Get Block rectangle/number');
    mask = (integer(mask) & 65535) !== 0;
    const saved = display.capture(x, y, width, height), rounded = Math.ceil(width / 16) * 16;
    const pixels = new Uint8Array(rounded * height);
    for (let row = 0; row < height; row++) pixels.set(saved.pixels.subarray(row * width, (row + 1) * width), row * rounded);
    const image = { width: rounded, height, depth: Math.log2(target.colours), pixels, masked: mask, mask: null };
    if (mask) makeImageMask(image);
    blocks.set(number, { x, y, image });
  }
  function putBlock(number, x = null, y = null, planes = null) {
    number = integer(number); const block = blocks.get(number);
    if (!block) throw new Error('Block not defined');
    x = x == null ? block.x : integer(x); y = y == null ? block.y : integer(y);
    if (x === -2147483648) x = block.x; if (y === -2147483648) y = block.y;
    if (x < -32768 || x > 32767 || y < -32768 || y > 32767) throw Error('Put Block requires signed-word coordinates');
    planes = planes == null ? -2147483648 : integer(planes);
    planes = planes === -2147483648 ? 65535 : planes & 65535;
    // DrawBloc writes EcCurrent directly: no normal drawing/Autoback replay.
    display.paste(block.image, x, y, block.image.masked, undefined, { planes });
  }
  function delBlock(number = null) { if (number == null) blocks.clear(); else { number = integer(number); if (number < 1 || number > 65535) throw new Error('Invalid block number'); blocks.delete(number); } }
  function delSprite(number) {
    number = integer(number); const bank = banks.get(1);
    if (!bank || bank.type !== 'sprites' || number < 1 || number > bank.images.length) throw new Error('Sprite image not defined');
    bankMemory.release(bank); bank.images.splice(number - 1, 1); imageBobsChanged(); spritesDirty = true;
  }
  function spriteCollision(number, first = 0, last = 63) {
    [number,first,last] = [number,first,last].map(integer);
    if (number < 0 || number > 63 || first < 0 || last > 63 || first > last) throw new Error('Invalid Sprite collision range');
    const shape = id => {
      const sprite = sprites.get(id), bank = banks.get(1), image = sprite && bank && bank.images[(sprite.image & 0x3fff) - 1];
      if (!image) return null;
      const mask = (1 << Math.min(4, image.depth)) - 1;
      const x = sprite.x - image.hotspotX, y = sprite.y - image.hotspotY;
      return { image: { ...image, mask: Uint8Array.from(image.pixels, value => (value & mask) ? 1 : 0) }, x, y, right: x + image.width, bottom: y + image.height };
    };
    collisionHits.fill(0); const source = shape(number); if (!source) return 0; let hit = false;
    for (let id = first; id <= last; id++) if (id !== number) { const target = shape(id); if (target && masksIntersect(source, target)) { collisionHits[id] = 1; hit = true; } }
    return hit ? -1 : 0;
  }
  function mixedCollision(kind, number, first = 0, last = null) {
    number = integer(number);first=integer(first);last=last==null?(kind==='Bob'?63:10000):integer(last);
    if(number<0 || number>(kind==='Bob'?10000:63) || first<0 || last>(kind==='Bob'?63:10000) || first>last)throw Error('Invalid mixed collision range');
    const spriteShape = (id, screen) => {
      if (screen.mode) throw Error('Mixed collisions require a lowres screen');
      const sprite=sprites.get(id), bank=banks.get(1), image=sprite && bank && bank.images[(sprite.image&0x3fff)-1];
      if (!image) return null;
      const x=display.coordinate('X Screen',screen.id,sprite.x)-image.hotspotX;
      const y=display.coordinate('Y Screen',screen.id,sprite.y)-image.hotspotY;
      const mask=(1<<Math.min(4,image.depth))-1;
      return {image:{...image,mask:Uint8Array.from(image.pixels,v=>(v&mask)?1:0)},x,y,right:x+image.width,bottom:y+image.height};
    };
    collisionHits.fill(0); let hit=false;
    if (kind==='Bob') {
      const bob=bobs.get(number), shape=collisionShape(bob);
      if (!shape) return 0;
      for(const sprite of sprites.values()) {if(sprite.number<first || sprite.number>last)continue;const other=spriteShape(sprite.number,bob.screen);if(other && masksIntersect(shape,other)){collisionHits[sprite.number]=1;hit=true;}}
    } else {
      if(number<0 || number>63)throw Error('Invalid mixed Sprite collision number');
      for(const bob of bobs.values()) {if(bob.number<first || bob.number>last)continue;const shape=collisionShape(bob),other=spriteShape(number,bob.screen);if(shape && other && masksIntersect(shape,other)){collisionHits[bob.number]=1;hit=true;}}
    }
    return hit?-1:0;
  }
  function unpackExisting(selector) {
    selector = integer(selector); const bank = banks.get(selector), target = display.screen();
    if (!bank || bank.type !== 'data') throw new Error('Unpack requires a packed-picture bank');
    const image = packedPictureReader(Uint8Array.from(bank.data));
    if (image.width > target.width || image.height > target.height || image.depth !== Math.log2(target.colours)) throw new Error('Unpack image does not fit current bitmap/planes');
    // UnPack_Bitmap ignores the packed screen mode: preserve every bitmap row,
    // including a laced source, without changing destination mode or palette.
    // Existing-screen unpack retains geometry/palette and uses ordinary Autoback.
    display.pasteGraphic({ ...image, depth: Math.log2(image.colours), pixels: image.pixels }, 0, 0, false);
  }
  function captureImage(bankNumber, name, ...args) {
    if (args.length !== 5 && args.length !== 6) throw new Error(`Invalid ${name} argument count`);
    args = args.map(integer);
    const target = display.screen(args.length === 6 ? args.shift() : display.current);
    const [number, x1, y1, x2, y2] = args;
    if (number < 1 || number > 16383) throw new Error(`Unsupported ${name} number (expected 1..16383)`);
    if (x1 < 0 || y1 < 0 || x2 > target.width || y2 > target.height || x2 <= x1 || y2 <= y1) throw new Error(`Invalid ${name} rectangle`);
    const width = Math.ceil((x2 - x1) / 16) * 16, height = y2 - y1, depth = Math.log2(target.colours);
    if (width / 8 * height * depth >= 65536) throw new Error(`Unsupported ${name} planar payload size`);
    const old = banks.get(bankNumber);
    if (old && old.type !== (bankNumber === 1 ? 'sprites' : 'icons')) throw new Error(`${name} requires ${bankNumber === 1 ? "a sprite bank" : "an icon bank"} or empty bank ${bankNumber}`);
    // Read logical pixels as stored, including held Bobs. Capture is not a
    // drawing operation and must not restore Bobs or replay Autoback hooks.
    const pixels = new Uint8Array(width * height);
    for (let row = 0; row < height; row++) pixels.set(target.pixels.subarray((y1 + row) * target.width + x1,
      (y1 + row) * target.width + x2), row * width);
    const image = { width, height, depth, pixels, hotspotX: 0, hotspotY: 0, orientation: 0, masked: bankNumber === 1, mask: null };
    const images = old ? old.images.slice() : [];
    while (images.length < number) images.push(null);
    images[number - 1] = image;
    if (old) {
      bankMemory.release(old);
      old.images = images;
    } else {
      // Native new-bank allocation uses the selected screen's palette, even
      // when the explicit capture screen is different. Existing palettes stay.
      installBanks([{ number: bankNumber, type: bankNumber === 1 ? 'sprites' : 'icons', images, palette: display.screen().palette.slice() }]);
    }
    if (bankNumber === 1) { imageBobsChanged(); spritesDirty = true; }
  }
  let defaulting = false;
  function resetDefault() {
    if (defaulting) throw new Error('Reentrant Default is not supported');
    if (typeof display.resetDefault !== 'function') throw new Error('Display adapter does not support Default');
    if (!options.vblNow || !options.requestPaletteWake) throw new Error('Default requires the runtime VBL clock');
    // Validate the pure extension configuration before retiring display state.
    audio.prepareDefault();
    defaulting = true;
    try {
      if(interfaceController)interfaceController.close();
      blocks.clear(); cblocks.clear(); cancelPaletteEffects(); cancelAmal(); manualAmal=false; amalRegisters.fill(0); resetChannels();
      bobs.clear(); drawnBobs = []; bobsDirty = false;
      priorityScreen = null; reversePriority = false;
      // ActuMask=$7100 resets automatic BOB/Sprite UPDATE bits 5/6 to off.
      automaticBobs = automaticSprites = false;
      state.breakEnabled = true;
      for (const sprite of sprites.values()) sprite.image = 0;
      spriteFrames.clear(); spritesDirty = false;
      spriteBuffer.resize(128); spriteBuffer.clear(); spriteBuffer.update(spriteFrames); publishSpriteBuffer();
      display.resetDefault();
      const limits = state.input.mouseLimits;
      if (!limits || (limits.x1 === 0 && limits.y1 === 0)) state.input.mouseLimits = Object.freeze({ x1:129, y1:50, x2:448, y2:249 });
      pointerShape = 1; setPointerCount(0);
      flash(3, defaultFlashPattern);
      // MusDef stops owned controllers; it does not erase their banks or
      // change the LED/filter bit, directory, Timer or language random seed.
      trackStop(); state.tracker.loop = false; state.tracker.position = null;
      cancelMusic(); state.music.bank = null; state.music.position = null; state.music.volume = 56;
      audio.resetDefault();
    } finally { defaulting = false; }
  }
  function value(number) { return number && number.numericType ? number.value : number; }

  function numberFunction(name, operand, sourceType) {
    const type = sourceType === 'dynamic' ? operand.numericType : sourceType;
    const number = value(operand);
    // FnSgn/FnSgnF always return an integer. SPTst tests the FFP sign
    // before zero (the negative-zero case is library-version provisional).
    if (name === 'Sgn') return number < 0 || (type === 'float' && Object.is(number, -0)) ? -1 : number === 0 ? 0 : 1;
    // FnAbs uses NEG.L without an overflow guard; INT_MIN retains its bits.
    // FnInt is integer identity; FnIntF calls SPFloor and retains float type.
    const result = name === 'Abs' ? (type === 'integer' ? Math.abs(number) | 0 : Math.abs(number)) : type === 'integer' ? number : Math.floor(number);
    return sourceType === 'dynamic' ? { value: result, numericType: type } : result;
  }

  function integer(value) {
    const result = Math.trunc(value && value.numericType ? value.value : value);
    if (!Number.isFinite(result)) throw new Error('Invalid floating-point value');
    // FlToInt1/2 do not inspect SPFix's overflow flag. FFPFPI returns
    // the largest integer with the input's sign when it is out of range.
    return result < -2147483648 ? -2147483648 : result > 2147483647 ? 2147483647 : result === 0 ? 0 : result;
  }

  function checkedInteger(value) {
    const result = Math.trunc(value && value.numericType ? value.value : value);
    if (!Number.isFinite(result) || result < -2147483648 || result > 2147483647) throw new Error('Integer overflow');
    return result === 0 ? 0 : result;
  }

  function float(number, sourceType = 'dynamic') {
    const type = sourceType === 'dynamic' ? (number && number.numericType ? number.numericType : 'integer') : sourceType;
    const result = value(number);
    if (type === 'float') return result;
    const converted = checkedInteger(result);
    const magnitude = Math.abs(converted);
    if (magnitude === 0) return 0;
    // SPFlt normalizes a signed integer into a 24-bit FFP mantissa.
    // The first discarded bit rounds the magnitude up, including ties;
    // a carry into the next exponent must retain the normalized value.
    const quantum = Math.pow(2, Math.max(0, 8 - Math.clz32(magnitude)));
    const rounded = Math.floor(magnitude / quantum + 0.5) * quantum;
    return converted < 0 ? -rounded : rounded;
  }

  function divide(left, right) {
    if (right === 0) throw new Error('Division by zero');
    return left / right;
  }

  function floatParts(number) {
    const negative = number < 0;
    const magnitude = Math.abs(number);
    if (Number.isNaN(magnitude)) throw new Error('Invalid floating-point value');
    if (magnitude === 0 || magnitude < Math.pow(2, negative ? -65 : -64)) return null;
    const maximum = 16777215 * Math.pow(2, 39);
    if (magnitude >= maximum) return { mantissa: 16777215, exponent: 127, negative };
    let power = Math.floor(Math.log2(magnitude)) + 1;
    // Math.log2 can round to an integer at a power-of-two boundary.
    if (magnitude < Math.pow(2, power - 1)) power--;
    else if (magnitude >= Math.pow(2, power)) power++;
    let mantissa = Math.floor(magnitude / Math.pow(2, power - 24) + 0.5);
    if (mantissa === 16777216) { mantissa /= 2; power++; }
    return { mantissa, exponent: power + 64, negative };
  }

  function floatValue(mantissa, exponent, negative) {
    if (mantissa === 0 || exponent < 0 || (exponent === 0 && !negative)) return 0;
    if (exponent > 127) { mantissa = 16777215; exponent = 127; }
    const result = mantissa * Math.pow(2, exponent - 88);
    return negative ? -result : result;
  }

  function floatAdd(left, right, subtract = false) {
    const a = floatParts(left);
    const b = floatParts(subtract ? -right : right);
    if (!a) return b ? floatValue(b.mantissa, b.exponent, b.negative) : 0;
    if (!b) return floatValue(a.mantissa, a.exponent, a.negative);
    const strong = a.exponent >= b.exponent ? a : b;
    const weak = strong === a ? b : a;
    const shift = strong.exponent - weak.exponent;
    if (shift >= 24) return floatValue(strong.mantissa, strong.exponent, strong.negative);
    let exponent = strong.exponent;
    let negative = strong.negative;
    const aligned = Math.floor(weak.mantissa * 256 / Math.pow(2, shift));
    let extended;
    if (strong.negative === weak.negative) {
      // FFPADD adds the rounding byte before normalizing a carry.
      extended = strong.mantissa * 256 + aligned + 128;
      if (extended >= 4294967296) { extended = Math.floor(extended / 2); exponent++; }
    } else {
      // Equal exponents subtract exactly. Unequal exponents bias the
      // stronger operand; cancellation discards residue before shifting.
      extended = strong.mantissa * 256 - aligned + (shift ? 128 : 0);
      if (extended < 0) { extended = -extended; negative = weak.negative; }
      if (extended < 2147483648) {
        extended = Math.floor(extended / 256) * 256;
        if (extended === 0) return 0;
        while (extended < 2147483648) { extended *= 2; exponent--; }
      }
    }
    return floatValue(Math.floor(extended / 256), exponent, negative);
  }

  function floatMultiply(left, right) {
    const a = floatParts(left);
    const b = floatParts(right);
    if (!a || !b) return 0;
    const negative = a.negative !== b.negative;
    const sum = a.exponent + b.exponent;
    // FFPMUL2 tests the exponent sum before normalizing the product.
    if (sum < 64) return 0;
    if (sum >= 192) return floatValue(16777215, 128, negative);
    let exponent = sum - 64;
    // Two 24-bit mantissas multiply exactly within a JavaScript number.
    let extended = Math.floor(a.mantissa * b.mantissa / 65536);
    if (extended >= 2147483648) extended += 128;
    else {
      exponent--;
      if (exponent < 0) return 0;
      extended = (extended + 64) * 2;
      if (extended >= 4294967296) { extended = Math.floor(extended / 2); exponent++; }
    }
    return floatValue(Math.floor(extended / 256), exponent, negative);
  }

  function floatDivide(left, right) {
    const a = floatParts(left);
    const b = floatParts(right);
    if (!b) throw new Error('Division by zero');
    if (!a) return 0;
    const negative = a.negative !== b.negative;
    const difference = a.exponent - b.exponent;
    if (difference < -64) return 0;
    if (difference > 63) return floatValue(16777215, 128, negative);
    const divisorHigh = Math.floor(b.mantissa / 256);
    const shifted = Math.floor(a.mantissa / 256) >= divisorHigh;
    if (shifted && difference === 63) return floatValue(16777215, 128, negative);
    let exponent = difference + 64 + (shifted ? 1 : 0);
    const dividend = a.mantissa * (shifted ? 128 : 256);
    let high = Math.floor(dividend / divisorHigh);
    let remainder = dividend * 256 - high * b.mantissa;
    // FFPDIV corrects its first estimate once, then works with a 32-bit
    // remainder. Its second DIVU uses the divisor's high word again.
    if (remainder < 0) { remainder += b.mantissa; high--; }
    remainder &= 0xffffff;
    const estimate = Math.floor(Math.floor(remainder / 256) * 65536 / divisorHigh);
    // A 68000 DIVU overflow leaves the dividend intact; its cleared low
    // word then contributes zero to the assembled quotient.
    const low = estimate > 65535 ? 0 : estimate;
    let extended = high * 65536 + low;
    if (high < 32768) { extended *= 2; exponent--; }
    extended = (extended + 128) % 4294967296;
    return floatValue(Math.floor(extended / 256), exponent, negative);
  }

  // Inverse hyperbolic tangents in the Motorola BIN(31,29) format.
  const hyperbolicAngles = [
    0x8c9f53d0, 0x4162bbe8, 0x202b1238, 0x10055888,
    0x0800aac0, 0x04001550, 0x020002a8, 0x01000050,
    0x00800008, 0x00400000, 0x00200000, 0x00100000,
    0x00080000, 0x00040000, 0x00020000, 0x00010000,
    0x00008000, 0x00004000, 0x00002000, 0x00001000,
    0x00000800, 0x00000400, 0x00000200
  ].map(angle => angle >>> 3);
  const logTwo = 0xb17218 * Math.pow(2, -24);

  function fixedFloat(number) {
    const parts = floatParts((number | 0) / 536870912);
    return parts ? floatValue(parts.mantissa, parts.exponent, parts.negative) : 0;
  }

  function floatSqrt(number) {
    // FnSqr checks FlPos before SPSqrt. Preserve that domain check even
    // when the input is too small to survive normalization.
    if (number < 0 || Object.is(number, -0)) throw new Error('Illegal function call: Sqr');
    const parts = floatParts(number);
    if (!parts) return 0;
    // FFPSQRT's restoring recurrence generates 24 mantissa bits and then
    // rounds on the next test, without overflowing an all-ones mantissa.
    const scaled = parts.mantissa * (parts.exponent & 1 ? 1 : 2);
    let remainder = scaled - 0x800000, trial = scaled - 0x1200000;
    let mantissa = 0x800000;
    for (let bit = 22; bit >= 0; bit--) {
      if (trial >= 0) { mantissa += Math.pow(2, bit); remainder = trial; }
      remainder = (remainder * 2) | 0;
      trial = (remainder - (bit >= 2 ? Math.pow(2, bit - 2) : 0) - mantissa) | 0;
    }
    if ((remainder >>> 0) > mantissa && mantissa < 0xffffff) mantissa++;
    return floatValue(mantissa, Math.ceil(parts.exponent / 2) + 32, false);
  }

  function floatLog(number) {
    const parts = floatParts(number);
    if (!parts) return -16777215 * Math.pow(2, 39);
    const normalized = parts.mantissa / 8388608;
    const ratio = floatDivide(floatAdd(normalized, 1, true), floatAdd(normalized, 1));
    let x = Math.floor(ratio * 536870912) | 0;
    let y = 536870912;
    let z = 0;
    if (ratio) {
      for (let shift = 1; shift <= 23; shift++) {
        // Repeat an accepted rotation; advance only when X would turn
        // negative. All work registers retain signed 32-bit behavior.
        for (;;) {
          const next = (x - (y >> shift)) | 0;
          if (next < 0) break;
          y = (y - (x >> shift)) | 0;
          x = next;
          z = (z + hyperbolicAngles[shift - 1]) | 0;
        }
      }
    }
    const fraction = fixedFloat(z) * 2;
    const exponent = parts.exponent - 65;
    return exponent ? floatAdd(floatMultiply(exponent, logTwo), fraction) : fraction;
  }

  function naturalLog(number) {
    // FnLn calls FlPos before dispatching to the math library. Zero is
    // allowed through and the library returns its finite negative limit.
    if (number < 0 || Object.is(number, -0)) throw new Error('Illegal function call: Ln');
    return floatLog(number);
  }

  function floatExp(number) {
    const parts = floatParts(number);
    if (!parts) return 1;
    const magnitude = floatValue(parts.mantissa, parts.exponent, false);
    const scaled = floatMultiply(magnitude, 0xb8aa3b / 8388608);
    const maximum = 16777215 * Math.pow(2, 39);
    if (scaled >= 128) return parts.negative ? 0 : maximum;
    let multiple = Math.floor(scaled);
    const residue = multiple ? floatAdd(magnitude, floatMultiply(multiple, logTwo), true) : magnitude;
    // A negative reduction residue has no usable fixed-point bits in
    // FFPEXP's unsigned shift conversion.
    let angle = residue > 0 ? Math.floor(residue * 536870912) | 0 : 0;
    let x = 0x26a3d100;
    let y = 0;
    const shifts = [...Array.from({ length: 4 }, (_, i) => i + 1),
      ...Array.from({ length: 10 }, (_, i) => i + 4),
      ...Array.from({ length: 11 }, (_, i) => i + 13)];
    for (const shift of shifts) {
      const dx = x >> shift;
      const dy = y >> shift;
      if (angle >= 0) {
        y = (y + dx) | 0;
        x = (x + dy) | 0;
        angle = (angle - hyperbolicAngles[shift - 1]) | 0;
      } else {
        y = (y - dx) | 0;
        x = (x - dy) | 0;
        angle = (angle + hyperbolicAngles[shift - 1]) | 0;
      }
    }
    if (parts.negative) { y = -y; multiple = -multiple; }
    const result = floatParts(fixedFloat((x + y) | 0));
    const exponent = result.exponent + multiple;
    if (exponent <= 0 || exponent > 127) return parts.negative ? 0 : maximum;
    return floatValue(result.mantissa, exponent, false);
  }

  function floatPower(base, exponent) {
    return floatExp(floatMultiply(floatLog(Math.abs(base)), exponent));
  }

  const circularAngles = [
    0xc90fdaa2, 0x76b19c15, 0x3eb6ebf2, 0x1fd5ba9a,
    0x0ffaaddb, 0x07ff556e, 0x03ffeaab, 0x01fffd55,
    0x00ffffaa, 0x007ffff5, 0x003ffffe, 0x001fffff,
    0x000fffff, 0x0007ffff, 0x0003ffff, 0x0001ffff,
    0x0000ffff, 0x00007fff, 0x00003fff, 0x00001fff,
    0x00000fff, 0x000007ff, 0x000003ff, 0x000001ff
  ].map(angle => angle >>> 3);

  function trigFloat(number) {
    // FSFLOAT drops positive values <=255 and negative values >=-256
    // in the circular CORDIC's BIN(31,29) working representation.
    if (number >= -256 && number <= 255) return 0;
    return fixedFloat(number);
  }

  function floatTrig(number, kind) {
    if (degrees) number = floatMultiply(floatDivide(number, 180), 0xc90fd9 / 4194304);
    const parts = floatParts(number);
    if ((!parts || parts.exponent <= 56) && kind !== 'Cos') {
      return parts ? floatValue(parts.mantissa, parts.exponent, parts.negative) : 0;
    }
    if (parts && parts.exponent > 84) {
      // FPSCOM doubles the exponent byte before its precision check.
      // Its early return leaves that byte altered; AMOS ignores V.
      const byte = (parts.exponent * 2) & 255;
      return floatValue(parts.mantissa, byte & 127, !!(byte & 128));
    }
    let reduced = parts ? floatValue(parts.mantissa, parts.exponent, parts.negative) : 0;
    if (parts && parts.exponent > 69) {
      const cycles = Math.trunc(floatMultiply(reduced, 0xa2f983 / 67108864));
      reduced = floatAdd(reduced, floatMultiply(cycles, 0xc90fdb / 2097152), true);
    }
    const pi = 0xc90fdaa2 >>> 4;
    let angle = Math.trunc(Math.abs(reduced) * 67108864);
    if (reduced < 0) angle = -angle;
    while (angle > pi) angle -= pi * 2;
    while (angle < -pi) angle += pi * 2;
    angle = (angle * 8) | 0;
    let x = 0;
    let y = 0xec916240 | 0;
    if (angle >= 0) { y = -y; angle = (angle - (0xc90fdaa2 >>> 2)) | 0; }
    else angle = (angle + (0xc90fdaa2 >>> 2)) | 0;
    for (let shift = 0; shift < 24; shift++) {
      const dx = x >> shift;
      const dy = y >> shift;
      if (angle >= 0) {
        x = (x - dy) | 0;
        y = (y + dx) | 0;
        angle = (angle - circularAngles[shift]) | 0;
      } else {
        x = (x + dy) | 0;
        y = (y - dx) | 0;
        angle = (angle + circularAngles[shift]) | 0;
      }
    }
    const sine = trigFloat(y);
    if (kind === 'Sin') return sine;
    const cosine = trigFloat(x);
    return kind === 'Cos' ? cosine : cosine === 0 ? 16777215 * Math.pow(2, 39) : floatDivide(sine, cosine);
  }

  function integerOperation(operator, left, right) {
    // Original evaluator: Op_Plus/Op_Moins check overflow, Op_Div returns
    // the signed 32-bit quotient. Op_Modulo divides an unsigned dividend
    // by the divisor's magnitude, retaining the dividend when it is zero.
    const a = integer(left);
    const b = integer(right);
    switch (operator) {
      case '+': return checkedInteger(a + b);
      case '-': return checkedInteger(a - b);
      case '*': {
        // Op_Mult's quick MULU path uses the low 32 bits with no overflow
        // check when both magnitudes fit in 16 bits. Its slow path checks
        // the positive magnitude before restoring the result's sign.
        const magnitudeA = Math.abs(a);
        const magnitudeB = Math.abs(b);
        if (magnitudeA >= 65536 || magnitudeB >= 65536) checkedInteger(magnitudeA * magnitudeB);
        return (a * b) | 0;
      }
      case '/': return Math.trunc(divide(a, b)) | 0;
      case 'Mod': return b === 0 ? a : ((a >>> 0) % Math.abs(b)) | 0;
      default: throw new Error(`Unsupported integer operator ${operator}`);
    }
  }

  function addStrings(left, right) {
    // Op_Plus returns a nonempty operand directly when the other is empty.
    // Only concatenating two nonempty strings checks String_Max (0xffc0).
    if (!left.length) return right;
    if (!right.length) return left;
    if (left.length + right.length >= 65472) throw new Error('String too long');
    return left + right;
  }

  function subtractStrings(left, right) {
    if (!right) return left;
    while (left.includes(right)) left = left.replace(right, '');
    return left;
  }

  function dim(bounds, type) {
    if (!bounds.length || bounds.some(bound => !Number.isInteger(bound) || bound < 0 || bound > 65535)) throw new Error('Invalid array dimensions');
    const dimensions = bounds.map(bound => bound + 1);
    if (!Number.isSafeInteger(dimensions.reduce((total, size) => total * size, 1))) throw new Error('Array dimensions are too large');
    return { dimensions, values: new Map(), defaultValue: type === 'string' ? '' : 0 };
  }

  function arrayIndex(array, indices) {
    if (!array) throw new Error('Array not dimensioned');
    if (array.dimensions.length !== indices.length) throw new Error('Wrong number of array indices');
    let offset = 0;
    indices.forEach((index, i) => {
      if (!Number.isInteger(index) || index < 0 || index >= array.dimensions[i]) throw new Error('Array index out of bounds');
      offset = offset * array.dimensions[i] + index;
    });
    return offset;
  }

  function arrayTargetIndex(array, indices) {
    if (!array) throw new Error('Array not dimensioned');
    if (array.dimensions.length !== indices.length) throw new Error('Wrong number of array indices');
    let offset = 0;
    for (let dimension = 0; dimension < indices.length; dimension++) {
      const index = indices[dimension]();
      if (!Number.isInteger(index) || index < 0 || index >= array.dimensions[dimension]) throw new Error('Array index out of bounds');
      offset = offset * array.dimensions[dimension] + index;
    }
    return offset;
  }

  function arrayGet(array, indices) {
    const index = arrayIndex(array, indices);
    return array.values.has(index) ? array.values.get(index) : array.defaultValue;
  }

  function arraySet(array, indices, value) {
    const index = arrayIndex(array, indices);
    array.values.set(index, value);
  }

  function readData(type) {
    if (state.data.index >= state.data.entries.length) throw new Error('Out of Data');
    const entry = state.data.entries[state.data.index++];
    if (entry.type === 'empty') return type === 'string' ? '' : 0;
    if ((entry.type === 'string') !== (type === 'string')) throw new Error('Data type mismatch');
    const value = entry.read(state);
    return type === 'integer' ? integer(value) : type === 'float' ? float(value, entry.type) : value;
  }

  function nonnegative(value) {
    const length = integer(value);
    if (length < 0) throw new Error('Invalid string length');
    return length;
  }

  function count(value) {
    const length = nonnegative(value);
    // RString allocates using the long count but stores a word length and
    // uses word loop counters. The portable runtime has no AMOS heap model.
    return length & 65535;
  }

  function decimalFloat(text) {
    // ValRout copies at most 33 non-space bytes for a2ffp. That converter
    // accumulates digits with private FFP multiply/add routines, then
    // multiplies by a decimal scale built with repeated FFP operations.
    const match = /^([+-]?)([\d.]*)(?:[eE]([+-]?\d*))?/.exec(text.slice(0, 33));
    const digits = match[2];
    const point = digits.indexOf('.');
    const fractional = point < 0 ? 0 : digits.length - point - 1;
    let mantissa = 0;
    for (const digit of digits) if (digit !== '.') mantissa = floatAdd(floatMultiply(mantissa, 10), Number(digit));
    const exponentText = match[3] || '';
    let exponent = 0;
    for (const digit of exponentText.replace(/^[+-]/, '')) exponent = (exponent * 10 + Number(digit)) & 0xffff;
    if (exponentText[0] === '-') exponent = -exponent;
    const adjustment = ((exponent - fractional) << 16) >> 16;
    let scale = 1;
    for (let i = 0; i < Math.abs(adjustment); i++) {
      const next = adjustment < 0 ? floatDivide(scale, 10) : floatMultiply(scale, 10);
      if (next === scale) break;
      scale = next;
      if (scale === 0) break;
    }
    const result = floatMultiply(mantissa, scale);
    return result === 0 ? 0 : match[1] === '-' ? -result : result;
  }

  function parseNumber(text) {
    const leading = text.replace(/^ +/, '');
    const sign = /^([+-]?) */.exec(leading);
    const body = leading.slice(sign[0].length);
    const negative = sign[1] === '-';
    const boxed = (value, numericType = 'integer') => ({ value, numericType });
    if (body[0] === '$' || body[0] === '%') {
      const hexadecimal = body[0] === '$';
      const rest = hexadecimal ? body.slice(1) : body.slice(1).replace(/ /g, '');
      let magnitude = 0;
      if (hexadecimal) {
        const digits = /^[0-9a-f]*/i.exec(rest)[0];
        if (!digits.length || digits.length > 8) return boxed(0);
        magnitude = parseInt(digits, 16);
      } else {
        let index = 0;
        for (; index < 33 && /[01]/.test(rest[index] || 'x'); index++) {
          if (magnitude >= 2147483648) return boxed(0);
          magnitude = magnitude * 2 + Number(rest[index]);
        }
        if (!index) return boxed(0);
        // binlong branches into declong after its 33rd bit.
        if (index === 33) {
          for (; /\d/.test(rest[index] || 'x'); index++) {
            magnitude = magnitude * 10 + Number(rest[index]);
            if (magnitude > 2147483647) return boxed(0);
          }
        }
      }
      return boxed(((magnitude | 0) * (negative ? -1 : 1)) | 0);
    }
    const clean = (sign[1] + body).replace(/ /g, '');
    const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d*))([eE][+-]?\d*)?/.exec(clean);
    if (!match) return boxed(0);
    const decimal = match[3] != null || match[4] != null || /^[eE](?:[+-]|\d)/.test(match[5] || '');
    if (decimal) return boxed(decimalFloat(match[0]), 'float');
    // declong checks the positive magnitude before ValRout applies a sign.
    const magnitude = Number(match[2]);
    return boxed(magnitude > 2147483647 ? 0 : (negative ? -magnitude : magnitude) || 0);
  }

  function val(text) { return parseNumber(text); }

  function numericUnary(operator, operand) {
    const result = operator === '-' ? -operand.value : operand.value;
    return { value: operand.numericType === 'integer' ? result | 0 : result, numericType: operand.numericType };
  }

  function numericBinary(operator, left, right, leftType, rightType) {
    let a = value(left);
    let b = value(right);
    const type = (leftType === 'dynamic' ? left.numericType : leftType) === 'float' || (rightType === 'dynamic' ? right.numericType : rightType) === 'float' || operator === '^' ? 'float' : 'integer';
    if (operator === 'Mod') return integerOperation(operator, a, b);
    if (type === 'integer' && ['+', '-', '*', '/'].includes(operator)) return { value: integerOperation(operator, a, b), numericType: type };
    if (type === 'float' && !['And', 'Or', 'Xor'].includes(operator)) {
      a = float(left, leftType);
      b = float(right, rightType);
    }
    let result;
    switch (operator) {
      case '+': result = floatAdd(a, b); break;
      case '-': result = floatAdd(a, b, true); break;
      case '*': result = floatMultiply(a, b); break;
      case '/': result = floatDivide(a, b); break;
      case '^': result = floatPower(a, b); break;
      case '=': return a === b ? -1 : 0;
      case '<>': return a !== b ? -1 : 0;
      case '<': return a < b ? -1 : 0;
      case '>': return a > b ? -1 : 0;
      case '<=': case '#<=': return a <= b ? -1 : 0;
      case '>=': case '#>=': return a >= b ? -1 : 0;
      case 'And': return integer(a) & integer(b);
      case 'Or': return integer(a) | integer(b);
      case 'Xor': return integer(a) ^ integer(b);
      default: throw new Error(`Unsupported numeric operator ${operator}`);
    }
    return { value: type === 'integer' ? integer(result) : result, numericType: type };
  }

  function minimumMaximum(left, right, leftType, rightType, maximum) {
    const type = (leftType === 'dynamic' ? left.numericType : leftType) === 'float' || (rightType === 'dynamic' ? right.numericType : rightType) === 'float' ? 'float' : 'integer';
    const a = type === 'float' ? float(left, leftType) : value(left);
    const b = type === 'float' ? float(right, rightType) : value(right);
    const result = maximum ? (a > b ? a : b) : (a < b ? a : b);
    if (leftType !== 'dynamic' && rightType !== 'dynamic') return result;
    return { value: result, numericType: type };
  }

  function replaceSubstring(name, original, args, read) {
    let start = 0;
    let length = args[0];
    if (name === 'Right$') {
      // InRight rejects a negative length before reading the RHS.
      if (length < 0) throw new Error('Invalid substring length');
      start = Math.max(0, original.length - length);
    } else if (name === 'Mid$' || name === 'Mid$2') {
      start = args[0] < 0 ? args[0] : Math.max(0, args[0] - 1);
      length = name === 'Mid$2' ? 65535 : args[1];
    }
    const replacement = read();
    // RInMid2 checks the offset before length. Past-end writes do nothing,
    // even with a negative count; negative offsets always raise an error.
    if (start < 0) throw new Error('Invalid substring position');
    if (start >= original.length) return original;
    if (length < 0) throw new Error('Invalid substring length');
    const count = Math.min(length, original.length - start, replacement.length);
    return original.slice(0, start) + replacement.slice(0, count) + original.slice(start + count);
  }

  function substring(name, original, first, second) {
    let start = 0;
    let length = integer(first);
    if (name === 'Right$') {
      // FnRight checks its count even for an empty destination.
      if (length < 0) throw new Error('Invalid string length');
      start = Math.max(0, original.length - length);
      length = 65535;
    } else if (name === 'Mid$' || name === 'Mid$2') {
      start = length < 0 ? length : Math.max(0, length - 1);
      length = name === 'Mid$2' ? 65535 : integer(second);
    }
    // RFnMid checks the start before the requested length. In particular,
    // Left$("", -1) and Mid$("abc", 99, -1) return empty strings.
    if (start < 0) throw new Error('Invalid string position');
    if (start >= original.length) return '';
    if (length < 0) throw new Error('Invalid string length');
    return original.slice(start, start + length);
  }

  function atString(x = null, y = null) {
    // FnAt encodes a pure byte string; cursor movement occurs only on output.
    const coordinate = value => {
      if (value == null) return null;
      value = integer(value);
      if (value === -2147483648) return null; // EntNul
      if (value < 0 || value > 207) throw new Error('At coordinate must be in 0..207');
      return value;
    };
    y = coordinate(y); x = coordinate(x);
    return (x == null ? '' : '\x1bX' + String.fromCharCode(48 + x)) +
      (y == null ? '' : '\x1bY' + String.fromCharCode(48 + y));
  }
  function stringFunction(name, args) {
    const [a, b, c] = args;
    switch (name) {
      case 'Left$': case 'Right$': case 'Mid$': case 'Mid$2': return substring(name, a, b, c);
      case 'Cup$':return '\x1e'; case 'Cdown$':return '\x1f'; case 'Cleft$':return '\x1d'; case 'Cright$':return '\x1c';
      case 'Flip$': return a.split('').reverse().join('');
      case 'Chr$': {
        const code = integer(a);
        if (code < 0 || code > 255) throw new Error('Invalid character code');
        return String.fromCharCode(code);
      }
      case 'Space$': return ' '.repeat(count(a));
      case 'String$': return a.length ? a[0].repeat(count(b)) : '';
      case 'Err$':return integer(a)===trappedError?trappedMessage:'AMOS error '+integer(a);
      case 'Border$':case 'Zone$':{const limit=name==='Border$'?16:207;if(integer(b)<=0||integer(b)>=limit)throw Error('Invalid text border/zone number');const command=name==='Border$'?'E':'Z';return '\x1b'+command+'0'+a+'\x1b'+command+String.fromCharCode(48+integer(b));}
      case 'Upper$': return a.replace(/[a-z]/g, value => value.toUpperCase());
      case 'Lower$': return a.replace(/[A-Z]/g, value => value.toLowerCase());
      case 'Hex$':case 'Hex$2':{
        const text=(integer(a)>>>0).toString(16).toUpperCase(),digits=name==='Hex$'?-1:integer(b);
        return '$'+(digits<0||digits>8?text:digits===0?'':text.padStart(8,'0').slice(8-digits));
      }
      case 'Str$': return (value(a) < 0 ? '' : ' ') + String(value(a));
      case 'Len': return a.length;
      case 'Asc': return a.length ? a.charCodeAt(0) : 0;
      case 'Instr': case 'Instr3': {
        const start = name === 'Instr3' ? integer(c) : 1;
        if (start < 0) throw new Error('Invalid string position');
        return b.length ? a.indexOf(b, Math.max(0, start - 1)) + 1 : 0;
      }
      default: throw new Error(`Unsupported string function ${name}`);
    }
  }

  function formatUsing(format, read, sourceType) {
    if (typeof format !== 'string' || /[^\x00-\xff]/.test(format)) throw new Error('Print Using requires a byte-string format');
    if (format.length >= 120) throw new Error('Print Using format must be shorter than 120 bytes');
    format = format.split('\0')[0];
    const operand = read(), type = sourceType === 'dynamic' ? operand.numericType : sourceType, item = value(operand);
    if (type === 'string') {
      if (item.length > 121) throw new Error('Long-string Print Using is not implemented');
      const chars = item.split('\0')[0]; let index = 0;
      return format.replace(/~/g, () => index < chars.length ? chars[index++] : ' ');
    }
    if (type === 'float' || (type === 'integer' && /#+\.#+/.test(format))) {
      if (!Number.isFinite(item) || /[;^]/.test(format)) throw new Error('Unsupported floating-point Print Using format');
      const field = /[+-]?#+(?:\.#+)?/.exec(format);
      if (!field || format.slice(field.index + field[0].length).includes('#')) throw new Error('Unsupported floating-point Print Using field');
      const pattern = field[0], dot = pattern.indexOf('.'), decimals = dot < 0 ? 0 : pattern.length - dot - 1;
      if (decimals > 9 || Math.abs(item) >= 1e21) throw new Error('Floating-point Print Using field out of bounds');
      const parts = Math.abs(item).toFixed(decimals).split('.'), split = dot < 0 ? pattern.length : dot;
      const positions = [...pattern.slice(0, split)].filter(c => c === '#').length;
      let before = parts[0].slice(-positions).padStart(positions, ' ');
      if (pattern[0] === '+') before = (item < 0 ? '-' : '+') + before;
      else if (pattern[0] === '-') before = (item < 0 ? '-' : ' ') + before;
      return format.slice(0, field.index) + before + (dot < 0 ? '' : '.' + parts[1]) + format.slice(field.index + pattern.length);
    }
    if (type !== 'integer') throw new Error('Unsupported Print Using value type');
    if (!Number.isInteger(item) || item < -2147483648 || item > 2147483647) throw new Error('Invalid Print Using integer');
    if (/[.;^]/.test(format)) throw new Error('Decimal/exponent Print Using formats are not implemented');
    // LongToAsc's positive prefix is a space; UsingC consumes digits backwards
    // and copies that prefix only for an explicit sign field. Overflow truncates.
    const number = (item < 0 ? '-' : ' ') + String(Math.abs(item));
    let index = number.length;
    const result = Array.from(format);
    for (let at = format.length - 1; at >= 0; at--) {
      const c = format[at];
      if (c === '#') result[at] = index > 0 ? (/^[0-9]$/.test(number[--index]) ? number[index] : ' ') : ' ';
      else if (c === '-') result[at] = number[0];
      else if (c === '+') result[at] = item < 0 ? '-' : '+';
    }
    return result.join('');
  }

  const channels = new Map();
  let inputFormat = null;
  function setInput(first, second) {
    first = integer(first); second = integer(second);
    if (first < 0 || first > 255) throw new Error('Set Input first character must be 0..255');
    inputFormat = { first, skip: (second & 255) < 128 };
  }
  let portsTerminated = false;
  function frameLoad(channel, number, count) {
    if (number < 1 || number >= 1024 || count < 1 || count > 32767) throw new Error('Unsupported Frame Load bank/count');
    const file = fileChannel(channel, 'read');
    if (file.contents.length > 16 * 1024 * 1024) throw new Error('ANIM file exceeds 16 MiB');
    const decoded = animReaderFactory(Uint8Array.from(file.contents, c => c.charCodeAt(0)), { position: file.position, count });
    const bank = { number, type: 'data', memory: 'fast', permanent: false, name: 'Iff     ', data: decoded.raw.slice() };
    installBanks([bank]); animations.set(bank, decoded); file.position = decoded.nextPosition;
    return decoded.frames.length;
  }
  function frameLength(channel, count) {
    const file = fileChannel(integer(channel), 'read');
    const decoded = animReaderFactory(Uint8Array.from(file.contents,c=>c.charCodeAt(0)), {position:file.position,count:integer(count)});
    return decoded.raw.length;
  }
  let frameDelay = 0;
  function rawFrameAnimation(bank) {
    if(!bank||bank.type!=='data')throw Error('Frame Play requires a generic animation bank');
    const data=bank.data,cached=rawAnimations.get(bank);
    if(cached&&cached.sourceBytes.length===data.length&&data.every((v,i)=>v===cached.sourceBytes[i]))return cached;
    if(data.length<24||String.fromCharCode(...data.subarray(0,4))!=='FORM'||String.fromCharCode(...data.subarray(8,12))!=='ANIM')throw Error('Frame Play requires a Frame Load bank or FORM ANIM file bank');
    const end=8+data[4]*16777216+data[5]*65536+data[6]*256+data[7];
    if(end!==data.length&&!(end===data.length-12&&String.fromCharCode(...data.subarray(end,end+4))==='FORM'&&data.subarray(end+4,end+8).every(v=>v===0)&&String.fromCharCode(...data.subarray(end+8,end+12))==='DLTA'))throw Error('Frame Play requires an exact ANIM file and optional FORM/DLTA sentinel');
    const decoded={...animReaderFactory(data.subarray(0,end)),boundaryBase:12,sentinel:end,sourceBytes:data.slice()};
    rawAnimations.set(bank,decoded);return decoded;
  }
  function framePlay(selector, count, screenNumber = null) {
    if (count < 0 || count >= 32768) throw new Error('Invalid Frame Play count');
    const address = bankMemory.address(selector), access = bankMemory.locate(address), loaded = animations.get(access.bank), decoded = loaded || rawFrameAnimation(access.bank);
    if (loaded && (access.bank.data.length !== decoded.raw.length || !access.bank.data.every((v, i) => v === decoded.raw[i]))) throw new Error('Frame Play requires an unchanged Frame Load bank');
    const boundaryBase=decoded.boundaryBase||0;
    const index = decoded.frames.findIndex(frame => frame.offset+boundaryBase === access.offset);
    if (access.offset === decoded.sentinel) return address;
    if (index < 0) throw new Error('Frame Play address is not a frame boundary');
    const selected = decoded.frames.slice(index, index + count);
    if (!selected.length) return address;
    if (screenNumber != null) {
      screenNumber = integer(screenNumber);
      if (screenNumber < 0 || screenNumber > 7) throw Error('Invalid Frame Play screen');
      if (index === 0) display.open(screenNumber, decoded.width, decoded.height, decoded.mode & 0x800 ? 4096 : 1 << decoded.depth, decoded.mode & 0x8000);
      else display.select(screenNumber);
    }
    display.playAnimationFrames(decoded, selected);
    frameDelay = selected[selected.length-1].delay | 0;
    const next = index + selected.length;
    return bankMemory.start(access.bank.number) + (next < decoded.frames.length ? decoded.frames[next].offset+boundaryBase : decoded.sentinel);
  }
  function fileChannel(number, mode = null) {
    if (!Number.isInteger(number) || number < 1 || number > 10) throw new Error('Invalid file channel');
    const file = channels.get(number);
    if (!file) throw new Error('File channel is not open');
    if (file.busy) throw new Error('File channel is busy in a port callback');
    if (mode && file.mode !== mode) throw new Error('Wrong file access mode');
    return file;
  }

  function fileOpen(number, name, mode) {
    if (!Number.isInteger(number) || number < 1 || number > 10) throw new Error('Invalid file channel');
    if (channels.has(number)) throw new Error('File channel is already open');
    if (mode === 'Open Port') {
      if (portsTerminated) throw new Error('Port session has terminated');
      if (typeof name !== 'string' || !name.length || /[^\x01-\xff]/.test(name)) throw new Error('Invalid port device name');
      if (!options.ports || typeof options.ports.open !== 'function') throw new Error('Open Port requires a synchronous ports host adapter');
      const entry = { mode: 'port', name, busy: true }; channels.set(number, entry);
      try {
        const handle = options.ports.open(name, Object.freeze({ channel: number }));
        if (!handle || typeof handle.then === 'function' || typeof handle.write !== 'function' || typeof handle.close !== 'function') throw new Error('Port open must return a synchronous write/close handle');
        entry.handle = handle; entry.busy = false;
        if (portsTerminated) {
          channels.delete(number);
          const result = handle.close();
          if (result && typeof result.then === 'function') throw new Error('Port close must complete synchronously');
          throw new Error('Port session terminated during open');
        }
      } catch (error) { if (channels.get(number) === entry) channels.delete(number); throw error; }
      return;
    }
    if (!options.files || typeof options.files.read !== 'function' || typeof options.files.write !== 'function') throw new Error('File I/O requires a files host adapter');
    name = resolveFileName(name);
    let contents = '';
    if (mode !== 'Open Out') {
      try { contents = options.files.read(name); }
      catch (error) { if (mode !== 'Append' || error.code !== 'ENOENT') throw error; }
    }
    if (typeof contents !== 'string' || /[^\x00-\xff]/.test(contents)) throw new Error('Files host must return a byte string synchronously');
    channels.set(number, { name, mode: mode === 'Open In' ? 'read' : 'write', contents, position: mode === 'Append' ? contents.length : 0 });
  }

  function fileClose(number = null) {
    const entries = number == null ? Array.from(channels) : [[number, fileChannel(number)]];
    for (const [value, expected] of entries) {
      if (channels.get(value) !== expected) continue;
      const file = fileChannel(value);
      if (file.mode === 'port') {
        channels.delete(value); // Consume before notifying the host, as native Close does.
        const result = file.handle.close();
        if (result && typeof result.then === 'function') throw new Error('Port close must complete synchronously');
        continue;
      }
      if (file.mode === 'write') {
        const result = options.files.write(file.name, file.contents);
        if (result && typeof result.then === 'function') throw new Error('Files host must write synchronously');
      }
      channels.delete(value);
    }
  }

  function filePrint(number, values, separators) {
    const file = fileChannel(number);
    if (!['write', 'port'].includes(file.mode)) throw new Error('Wrong file access mode');
    let text = '';
    values.forEach((entry, i) => { text += String(value(entry)); if (separators[i] === ',') text += '\t'; });
    if (!values.length || separators.length < values.length) text += '\r\n';
    if (file.mode === 'port') {
      if (/[^\x00-\xff]/.test(text)) throw new Error('Port output must contain byte characters');
      file.busy = true; let failure = null;
      try {
        const result = file.handle.write(text);
        if (result && typeof result.then === 'function') throw new Error('Port writes must complete synchronously');
      } catch (error) { failure = error; }
      finally { file.busy = false; }
      // Terminal disposal requested inside write takes effect after that callback.
      if (portsTerminated && channels.get(number) === file) {
        channels.delete(number);
        try {
          const result = file.handle.close();
          if (result && typeof result.then === 'function') throw new Error('Port close must complete synchronously');
        } catch (error) { if (!failure) failure = error; }
      }
      if (failure) throw failure;
    } else { file.contents += text; file.position = file.contents.length; }
  }

  function closePorts() {
    portsTerminated = true;
    const pending = [...channels].filter(([, entry]) => entry.mode === 'port' && !entry.busy);
    for (const [number] of pending) channels.delete(number);
    let failure = null;
    for (const [, entry] of pending) try {
      const result = entry.handle.close();
      if (result && typeof result.then === 'function') throw new Error('Port close must complete synchronously');
    } catch (error) { if (!failure) failure = error; }
    if (failure) throw failure;
  }

  function fileDelete(name) {
    name=resolveFileName(name);
    if(!options.files || typeof options.files.remove!=='function')throw Error('Kill requires a synchronous files.remove adapter');
    const result=options.files.remove(name);if(result && typeof result.then==='function')throw Error('File removal must complete synchronously');
  }
  function diskFree() {
    if(!options.files || typeof options.files.freeSpace!=='function')throw Error('Dfree requires a synchronous files.freeSpace adapter');
    const result=options.files.freeSpace(directory);
    if(!Number.isInteger(result) || result<0 || result>2147483647)throw Error('Invalid synchronous Dfree byte count');return result;
  }
  let directoryEntries=[],directoryPosition=0;
  function directoryFirst(name) {
    const resolved=resolveFileName(name);
    if(!options.files || typeof options.files.list!=='function')throw Error('Dir First$ requires a synchronous files.list adapter');
    if(!/[:/]$/.test(resolved))throw Error('Dir First$ currently requires a directory ending in : or /');
    const supplied=options.files.list(resolved);
    if(!Array.isArray(supplied) || supplied.length>4096)throw Error('Invalid synchronous directory listing');
    const next=Array.from(supplied,entry=>{
      if(!entry || typeof entry.name!=='string' || !entry.name || /[\x00-\x1f\/\\:]/.test(entry.name) || /[^\x00-\xff]/.test(entry.name) || typeof entry.directory!=='boolean' || !Number.isInteger(entry.size) || entry.size<0 || entry.size>2147483647)throw Error('Invalid directory entry');
      return {name:entry.name,directory:entry.directory,size:entry.size};
    });
    const key=e=>(e.directory?'\x01':' ')+e.name.replace(/[a-z]/g,c=>String.fromCharCode(c.charCodeAt(0)-32));
    next.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
    directoryEntries=next.map(e=>((e.directory?'*':' ')+e.name).slice(0,30).padEnd(30,' ')+(e.directory?'':String(e.size)).padEnd(8,' '));directoryPosition=0;
    return directoryNext();
  }
  function directoryNext() {return directoryPosition<directoryEntries.length?directoryEntries[directoryPosition++]:'';}
  function fileRead(number, type, wholeLine = false) {
    const file = fileChannel(number, 'read');
    if (file.position >= file.contents.length) throw new Error('End of file');
    let end = file.position;
    while (end < file.contents.length && (inputFormat
      ? file.contents.charCodeAt(end) !== inputFormat.first && (!wholeLine || file.contents.charCodeAt(end) !== 0)
      : file.contents[end] !== '\r' && file.contents[end] !== '\n') && (wholeLine || file.contents[end] !== ',')) end++;
    const value = file.contents.slice(file.position, end);
    file.position = end;
    if (inputFormat) {
      if (file.position < file.contents.length) {
        const terminator = file.contents.charCodeAt(file.position++);
        if (terminator !== (wholeLine ? 0 : 44) && terminator === inputFormat.first && inputFormat.skip) {
          if (file.position >= file.contents.length) throw new Error('End of file');
          file.position++;
        }
      }
    } else if (file.contents[file.position] === ',') file.position++;
    else {
      if (file.contents[file.position] === '\r') file.position++;
      if (file.contents[file.position] === '\n') file.position++;
    }
    if (value.length > 1000) throw new Error('File input too long');
    if (type === 'string') return value;
    const result = parseNumber(value);
    return type === 'integer' ? integer(result) : float(result);
  }

  function fileInfo(name, number) {
    const file = fileChannel(number);
    if (file.mode === 'port') throw new Error('Disc information is not available for ports');
    if (name === 'Eof') return file.position >= file.contents.length ? -1 : 0;
    if (name === 'Lof') return file.contents.length;
    if (name === 'Pof') return file.position;
    throw new Error(`Unsupported file information ${name}`);
  }

  function setMouseAxis(axis, value) {
    if (axis !== 'x' && axis !== 'y') throw new Error('Invalid mouse axis');
    value = integer(value);
    if (value === -2147483648) return; // Native EntNul leaves this axis alone.
    const limits = state.input.mouseLimits;
    if (!limits) throw new Error('Mouse assignment requires explicit Limit Mouse bounds');
    // MSetAb clamps unsigned doubled words in this order, then halves. Host
    // injection intentionally retains its existing, independently bounded path.
    let position = (value << 1) & 65535;
    const low = (limits[`${axis}1`] << 1) & 65535, high = (limits[`${axis}2`] << 1) & 65535;
    if (position < low) position = low;
    if (position >= high) position = high;
    state.input.mouse[axis] = position >>> 1;
  }
  function limitMouse(x1, y1, x2, y2) {
    display.screen();
    const old = state.input.mouseLimits || {x1:0,y1:0,x2:458,y2:312};
    x1=x1==null?old.x1:x1; y1=y1==null?old.y1:y1; x2=x2==null?old.x2:x2; y2=y2==null?old.y2:y2;
    x1 = integer(x1) & 65535; y1 = integer(y1) & 65535;
    x2 = Math.min(458, integer(x2) & 65535); y2 = Math.min(312, integer(y2) & 65535);
    if (x1 & 32768) x1 = 0;
    if (y1 & 32768) y1 = 0;
    if (x1 > x2) [x1, x2] = [x2, x1];
    if (y1 > y2) [y1, y2] = [y2, y1];
    // Like the source, defining limits does not immediately reposition the mouse.
    state.input.mouseLimits = Object.freeze({ x1, y1, x2, y2 });
  }
  function limitMouseScreen(id = null) {
    display.screen();
    if (id != null) { id = integer(id); if (id < 0 || id > 7) throw new Error('Unsupported mouse screen (expected 0..7)'); }
    const target = id == null ? display.screen() : display.screen(id);
    limitMouse(target.hardwareX, target.hardwareY,
      display.coordinate('X Hard', target.id, target.width - 1), display.coordinate('Y Hard', target.id, target.height - 1));
  }
  let trappedError=0,trappedMessage='';
  function raiseError(code){code=integer(code);if(code<1||code>255)throw Error('Error number must be 1..255');const error=Error('AMOS error '+code);error.amosErrorCode=code;throw error;}
  function recordErrorTrap(error) { trappedError = error && error.amosErrorCode || 1; trappedMessage = String(error && error.message || error); }
  function setPattern(number){number=integer(number);const bank=banks.get(1);display.setPattern(number,number<0&&bank&&bank.type==='sprites'?bank.images[-number-1]:null);}
  function inputValue(name) {
    if (name === 'Inkey$') {
      if (!state.input.keys.length) return '';
      const entry = state.input.keys.shift();
      if (entry === '' || (typeof entry === 'object' && entry.scanCode === 0 && entry.key === '\0')) return '';
      state.input.scanCode = typeof entry === 'string' ? 0 : entry.scanCode;
      return typeof entry === 'string' ? entry : entry.key;
    }
    if (name === 'Scancode') { const code = state.input.scanCode; state.input.scanCode = 0; return code; }
    if (name === 'Mouse Zone') display.screen();
    if (name === 'X Mouse' || name === 'Y Mouse' || name === 'Mouse Zone') {
      // Native MousInt clamps even without motion. Reconcile at the portable
      // coordinate-poll boundary so an idle host cannot expose stale limits.
      const limits = state.input.mouseLimits, mouse = state.input.mouse;
      if (limits) {
        mouse.x = Math.max(limits.x1, Math.min(limits.x2, mouse.x));
        mouse.y = Math.max(limits.y1, Math.min(limits.y2, mouse.y));
      }
    }
    if (name === 'X Mouse') return state.input.mouse.x;
    if (name === 'Y Mouse') return state.input.mouse.y;
    if (name === 'Mouse Key') return state.input.mouse.buttons;
    if (name === 'Mouse Zone') return display.mouseZone(state.input.mouse.x, state.input.mouse.y);
    if (name === 'Mouse Click') {
      const now = state.input.mouse.buttons, clicked = now & ~state.input.mouseClick;
      state.input.mouseClick = now;
      return clicked;
    }
    throw new Error(`Unsupported input query ${name}`);
  }

  // Third-party extension helpers retain the recovered integer widths/endpoints.
  function extensionDecimal(value,width,zeros) {
    value=integer(value);width=integer(width);
    if(width<1||width>10)throw Error('AMCAF decimal width requires 1..10');
    // NEG.L keeps $80000000 negative. Preserve the recovered formatter's
    // resulting zero digits, rather than JS Math.abs's extra positive value.
    if(value===-2147483648)return zeros?'-'+'0'.repeat(width-1):' '.repeat(width-1)+'0';
    const negative=value<0, digits=width-(negative?1:0);
    if(!digits)return '-';
    const magnitude=Math.min(Math.abs(value),10**digits-1).toString();
    return zeros?(negative?'-':'')+magnitude.padStart(digits,'0'):((negative?'-':'')+magnitude).padStart(width,' ');
  }
  function extensionPathPart(value,kind) {
    if(typeof value!=='string'||value.length>32760||/[^\x00-\xff]/.test(value))throw Error('AMCAF path helpers require a bounded byte string');
    const slash=value.lastIndexOf('/'),colon=value.lastIndexOf(':');
    if(kind==='filename')return value.slice(Math.max(slash,colon)+1);
    if(kind==='path')return value.slice(0,slash>colon?slash:colon+1);
    return !value.length||/[:/]$/.test(value)?value:value+'/';
  }
  function extensionBytes(value, count) {
    const bits = integer(value);
    return Array.from({ length: count }, (_, i) => String.fromCharCode((bits >>> ((count - i - 1) * 8)) & 255)).join('');
  }
  function extensionAsc(value, count) {
    if (typeof value !== 'string' || value.length < count) throw Error('Extension Asc requires enough string bytes');
    let bits = 0;
    for (let i = 0; i < count; i++) bits = (bits << 8) | (value.charCodeAt(i) & 255);
    return count === 2 ? bits & 65535 : bits;
  }
  function extensionWordHunt(start, end, action, low, high) {
    start = integer(start) & ~1; end = integer(end) & ~1;
    action = integer(action); low = (integer(low) << 16) >> 16; high = (integer(high) << 16) >> 16;
    if (start > end) [start, end] = [end, start];
    const length = Math.max(2, end - start);
    if (length > 1024 * 1024) throw Error('Word Hunt range exceeds 1 MiB');
    // Preflight the complete scan, including the native equal-address read.
    const bytes = bankMemory.read(start, length);
    for (let i = 0; i < length; i += 2) {
      const value = ((bytes[i] * 256 + bytes[i + 1]) << 16) >> 16;
      if (action === 0 ? value === low : action < 0 ? value < low || value > high : value >= low && value <= high) return start + i;
    }
    return 0;
  }

  function amosScreenOpen(number,width,height,colours,mode) {
    [number,width,height,colours,mode] = [number,width,height,colours,mode].map(integer);
    // InScreenOpen -> EcCree masks off the low four width bits before checks.
    width = Math.floor(width / 16) * 16;
    if (width < 16 || width >= 1024 || height < 1 || height >= 1024) throw Error('Invalid AMOS Screen Open dimensions');
    return display.open(number,width,height,colours,mode);
  }

  return {
    amosScreenOpen,
    amosHere:()=>state.system.amosFront?-1:0,amosToBack:()=>systemCommand('Amos To Back'),requestOn:()=>systemCommand('Request On'),
    amosToFront: () => systemCommand('Amos To Front'),
    requestOff: () => systemCommand('Request Off'),
    extensionFlushLibs: () => systemCommand('Flush Libs'),
    extensionAudioLock: () => systemCommand('Audio Lock'),
    extensionAmosPriority:amosPriority,
    deviceFirst,
    ...(omitted.includes('amcaf-dos') ? {} : {
      extensionExamineDir:name=>dos().examineDir(name),extensionExamineNext:()=>dos().next(),extensionExamineStop:()=>dos().stop(),
      extensionObjectType:()=>dos().get().directory?2:-3,extensionObjectName:()=>dos().get().name,
      extensionObjectDate:()=>dos().get().date,extensionObjectTime:()=>dos().get().time,extensionObjectProtection:()=>dos().get().protection,extensionObjectComment:()=>dos().get().comment,
      extensionDateString:value=>dos().dateString(integer(value)),extensionTimeString:value=>dos().timeString(integer(value)),extensionProtectionString:value=>dos().protectionString(integer(value)),
      extensionIoError:()=>dos().error(),extensionIoErrorString:value=>dos().errorString(integer(value)),extensionDiskType:name=>dos().diskType(name),extensionPatternMatch:(value,pattern)=>amcafPatternFactory(value,pattern),
      extensionExamineObject:examineObject,extensionObjectSize:objectSize,extensionObjectSizeNamed(name){examineObject(name);return objectSize();}
    }),
    extensionBzoom:(...args)=>display.bzoom(...args.map(integer)),
    peekString,extensionItemString:itemString,
    extensionBinexp(value){value=integer(value);if(value<0||value>31)throw Error('Binexp requires 0..31');return 1<<value;},
    extensionChangePrintFont:changePrintFont,listBanks,
    ...(omitted.includes('amcaf-bank-font') ? {} : {
      extensionChangeBankFont:changeBankFont,extensionMakeBankFont:makeBankFont
    }),
    extensionChangeFont:(name,height=8,style=0)=>display.changeNamedFont(name,integer(height),integer(style)),
    ...(omitted.includes('amcaf-imploder') ? {} : {
      extensionImploderLoad:imploderLoad,extensionImploderUnpack:imploderUnpack
    }),
    ...(omitted.includes('amcaf-math') ? {} : {
      extensionQsin:(a,r)=>amcafMath().sin(integer(a),integer(r)),
      extensionQcos:(a,r)=>amcafMath().cos(integer(a),integer(r)),
      extensionQsqr:v=>amcafMath().sqr(integer(v)),
      extensionQarc:(x,y)=>amcafMath().arc(integer(x),integer(y))
    }),
    extensionTurboDraw:(...args)=>display.turboDraw(...args.map(integer)),
    extensionTurboPlot:(...args)=>display.turboPlot(...args.map(integer)),
    extensionBlitterFillTo:(s,p,t,q)=>display.fillBitplane(integer(s),integer(p),0,0,null,null,integer(t),integer(q)),
    extensionBlitterFill:(...args)=>display.fillBitplane(...args.map(integer)),
    // The portable blitter completes every write synchronously; this barrier
    // has no outstanding DMA to wait on and does not invent a field delay.
    extensionBlitterWait:()=>display.waitForBlitter(),
    extensionBlitterClear:(...args)=>display.clearBitplane(...args.map(integer)),
    extensionSmouseKey:()=>portButtons(1)&7,
    extensionXfire(port,button){port=joystickPort(integer(port));button=integer(button);if(button<0||button>6)throw Error('Xfire button requires 0..6');return portButtons(port)&(1<<button)?-1:0;},
    extensionPjoy:port=>state.input.parallelJoysticks[joystickPort(integer(port))],
    extensionXSmouse:()=>secondaryMouse.x>>secondaryMouse.speed,
    extensionYSmouse:()=>secondaryMouse.y>>secondaryMouse.speed,
    extensionSmouseX:value=>secondaryAxis('x',value),extensionSmouseY:value=>secondaryAxis('y',value),
    extensionSmouseSpeed:secondarySpeed,extensionLimitSmouse:secondaryLimits,
    extensionRasterWait:rasterWait,
    ...(omitted.includes('amcaf-playback') ? {} : {
      extensionPtSamPlay:ptSamPlay,
      extensionPtCpattern:()=>ptQuery('order'),extensionPtCpos:()=>ptQuery('row'),
      extensionPtCinstr:v=>ptQuery('instrument',v),extensionPtCnote:v=>ptQuery('note',v),extensionPtVu:v=>ptQuery('vu',v),extensionPtSignal:()=>ptQuery('signal'),
      extensionPtPlay:ptPlay,extensionPtVoice:ptVoice,extensionPtStop:ptStop,extensionPtVolume:ptVolume,extensionPtCiaSpeed:ptCiaSpeed,extensionPtSamStop:ptSamStop,extensionPtRawPlay:ptRawPlay,extensionPtSamBank:ptSamBank
    }),
    extensionSetPlanes: value => display.setGraphicsPlanes(integer(value)),
    extensionFastPlot: (x,y,colour) => display.fastPlot(integer(x),integer(y),integer(colour)),
    extensionFastPoint: (x,y) => display.fastPoint(integer(x),integer(y)),
    extensionOdd: value => (integer(value) & 1) ? -1 : 0,
    extensionEven: value => (integer(value) & 1) ? 0 : -1,
    extensionVclip: (value, low, high) => { value = integer(value); low = integer(low); high = integer(high); return Math.max(low, Math.min(high, value)); },
    extensionVin: (value, low, high) => { value = integer(value); low = integer(low); high = integer(high); return value >= low && value <= high ? -1 : 0; },
    extensionWload,extensionWsave,
    extensionLsl:(value,count)=>{value=integer(value);count=integer(count)&63;return count>=32?0:value<<count;},
    extensionLsr:(value,count)=>{value=integer(value);count=integer(count)&63;return count>=32?(value<0?-1:0):value>>count;},
    extensionLsstr:(value,width)=>extensionDecimal(value,width,false),
    extensionLzstr:(value,width)=>extensionDecimal(value,width,true),
    extensionFilename:value=>extensionPathPart(value,'filename'),
    extensionPath:value=>extensionPathPart(value,'path'),
    extensionExtpath:value=>extensionPathPart(value,'extend'),
    extensionChrWord: value => extensionBytes(value, 2), extensionChrLong: value => extensionBytes(value, 4),
    extensionAscWord: value => extensionAsc(value, 2), extensionAscLong: value => extensionAsc(value, 4),
    extensionBankTemporary: number => { const bank = banks.get(integer(number)); if (!bank) throw Error('Bank not reserved'); bank.permanent = false; },
    extensionWordHunt,
    ...(omitted.includes('array-references') ? {} : {
      arrayReference:(array,type,indices,alive)=>references().reference(array,type,indices,alive),
      arrayReferenceValue:(handle,index)=>references().value(integer(handle),integer(index)),
      arrayReferenceInfo:handle=>references().info(integer(handle)),
      interfaceArraySize:handle=>references().size(integer(handle)),
      interfaceArrayRead:(handle,index)=>references().read(integer(handle),integer(index))
    }),
    ...(omitted.includes('interface') ? {} : {
      dialogOpen,dialogClose,dialogVariable,setDialogVariable,
      dialogChannels:()=>interfaces().inspect(),dialogErrorPosition:()=>interfaces().errorPosition()
    }),
    ...(omitted.includes('interface-run') ? {} : { dialogRun }),
    setResourceBank,resourceBank:()=>resourceBankNumber,
    ...(omitted.includes('resource-screen') ? {} : { resourceScreenOpen }),
    ...(omitted.includes('menus') ? {} : {
      menuCommand,menuToBank,bankToMenu,menuBase:(x,y)=>menuCommand('Menu Base',[],[x,y]),
      menuChoice:index=>getMenus().choice(index==null?null:integer(index)),
      setMenuHandlers:targets=>getMenus().handlers(targets),menuSnapshot:()=>getMenus().snapshot()
    }),
    // Driver hooks also run on input, waits and cleanup without a menu.
    menuActive:()=>!!menus&&menus.enabled(),menuService:field=>menus?menus.service(field):null,
    menuReturned:()=>{if(menus)menus.returned();},menuShortcut:(key,scan,shift)=>!!menus&&menus.shortcut(key,scan,shift),
    cancelMenus:()=>{if(menus)menus.cancel();},menuLocation:()=>menuLocation,
    resetMenuInput:()=>{if(menus)menus.resetInput();},
    ...(omitted.includes('amos-3d') ? {} : {
      tdDir: td('dir'), tdLoad: td('load'), tdClearAll: td('clearAll'),
      tdObject: td('object'), tdKill: td('kill'), tdScreenHeight: td('screenHeight'),
      tdMove: td('move'), tdMoveRel: td('moveRel'), tdAngle: td('angle'), tdAngleRel: td('angleRel'),
      tdCls: td('cls'), tdRedraw: td('redraw'), threeDSnapshot: td('snapshot')
    }),
    setDirectory, currentDirectory: () => directory, fileExists,
    // Keep the driver hooks and explicit Stop/Off even without a player.
    ...(omitted.includes('tracker-playback') ? {} : { trackPlay }),
    trackStop, advanceTracker, pauseTracker, resumeTracker,
    requestWorkbench(){systemCommand('Request Wb');state.system.requesterTarget='workbench';}, musicTempo(level){level=integer(level);if(level<0 || level>100)throw Error('Invalid Tempo (expected 0..100)');if(music)music.setTempo(level);},
    ...(omitted.includes('music-playback') ? {} : { musicPlay }),
    musicVolume, musicOff, cancelMusic, advanceMusic, pauseMusic, resumeMusic,
    nextMusicVbl: () => musicNext,
    musicLocation: () => musicLocation,
    nextTrackerVbl: () => tracker&&trackerKind==='amcaf'?tracker.nextField():trackerNext,
    trackerLocation: () => trackerLocation,
    fileSelector,
    rnd, randomize,
    bload, bsave,
    limitMouse, limitMouseScreen,
    dataRegister: index => dataRegisters[registerIndex(index)], setDataRegister: (index, value) => { dataRegisters[registerIndex(index)] = integer(value); }, memoryFree, execall,
    addressRegister:index=>addressRegisters[addressRegisterIndex(index)],setAddressRegister:(index,value)=>{addressRegisters[addressRegisterIndex(index)]=integer(value);},
    variableAddress, screenAddress, nativeCall, doscall, pload, grabBank, takeBank, runRequest,
    amosUnlock: () => systemCommand('Amos Unlock'), breakOn: () => systemCommand('Break On'), closeWorkbench: () => systemCommand('Close Workbench'),
    shiftUp, shiftOff,
    ntsc: () => (options.displayOptions && options.displayOptions.snapshotStandard ? options.displayOptions.snapshotStandard === 'NTSC' : options.audioVblHz === 60) ? -1 : 0,
    flash, flashOff, advancePalette, cancelPaletteEffects,
    nextPaletteVbl: () => { const job = nextPaletteJob(); return job ? job.nextVbl : null; },
    paletteLocation: () => { const job = nextPaletteJob(); return job && job.location; },
    fade, fadeColours, advanceFade, cancelFade,
    nextFadeVbl: () => fading ? fading.nextVbl : null,
    fadeLocation: () => fading && fading.location,
    raiseError,recordErrorTrap,clearErrorTrap:()=>{trappedError=0;trappedMessage="";},errorTrap:()=>trappedError,setPattern,
    display, inputValue, setMouseAxis, banks, loadBanks, saveBanks, eraseBank, eraseTemp, bankLength, swapBanks, shrinkBank,
    eraseAll: () => installBanks([], [], true),
    reserveWork: (number, length) => reserveBank(number, length, false, 'fast'),
    reserveChipWork: (number, length) => reserveBank(number, length, false, 'chip'),
    reserveData: (number, length) => reserveBank(number, length, true, 'fast'),
    reserveChipData: (number, length) => reserveBank(number, length, true, 'chip'),
    sprites, setSprite, spriteInfo, spriteOff, updateSprites, spritePriority, setSpriteBuffer,
    spriteBufferSnapshot: () => spriteBuffer.snapshot(),
    spriteUpdateOn: () => { automaticSprites = true; },
    spriteUpdateOff: () => { automaticSprites = false; },
    hide: () => setPointerCount(pointerCount - 1),
    show: () => setPointerCount(pointerCount + 1),
    hideOn: () => setPointerCount(-1),
    showOn: () => setPointerCount(0),
    mouseVisible: () => pointerVisible,
    changeMouse, mouseShape: () => pointerShape,
    bobs, setBob, configureBob, bobInfo, bobOff, updateBobs, flushBobs, doubleBuffer,
    bobCollision, collisionInfo,
    limitBob: (number, x1, y1, x2, y2) => setBobLimit(number, x1, y1, x2, y2),
    limitBobs: (x1, y1, x2, y2) => setBobLimit(null, x1, y1, x2, y2),
    resetBobLimits: () => setBobLimit(null, null, null, null, null),
    bobUpdateOn: () => { automaticBobs = true; },
    bobUpdateOff: () => { automaticBobs = false; },
    bobClear: () => clearBobs(display.screen()),
    bobDraw: () => { const target = display.screen(); clearBobs(target); drawBobs(target); },
    hotSpot, hotSpotPreset,
    priorityOn: () => { priorityScreen = display.screen(); imageBobsChanged(); },
    priorityOff: () => { priorityScreen = null; imageBobsChanged(); },
    priorityReverseOn: () => { reversePriority = true; imageBobsChanged(); },
    priorityReverseOff: () => { reversePriority = false; imageBobsChanged(); },
    pasteBob: (x, y, number) => pasteImage(1, x, y, number),
    pasteIcon: (x, y, number) => pasteImage(2, x, y, number),
    spritePalette: (mask = -1) => display.bankPalette(imageBank(1).palette, mask),
    ...(omitted.includes('noise-effects') ? {} : { resetDefault }),
    getCblock, putCblock, delCblock, bitIndex, changeBit, modifyMemoryBit, testBit, sortArray, fileDelete, diskFree, directoryFirst, directoryNext,
    getBlock, putBlock, delBlock, delSprite, spriteCollision, unpackExisting, amalFreeze: (number = null) => { amal.freeze(amalSelector(number));refreshAmal(); },
    getIcon: (...args) => captureImage(2, 'Get Icon', ...args),
    getBob: (...args) => captureImage(1, 'Get Bob', ...args),
    getSprite: (...args) => captureImage(1, 'Get Sprite', ...args),
    iconPalette: (mask = -1) => display.bankPalette(imageBank(2).palette, mask),
    imageFlags,
    makeMask: (number = null) => setImageMask(1, true, number),
    noMask: (number = null) => setImageMask(1, false, number),
    makeIconMask: (number = null) => setImageMask(2, true, number),
    noIconMask: (number = null) => setImageMask(2, false, number),
    clearKeys: () => { state.input.keys.length = 0; },
    putKeys: text => {
      if (text.includes('\x01')) throw new Error('Encoded Put Key packets are not implemented');
      state.input.keys.push(...text);
    },
    integer, integerOperation, divide, addStrings, subtractStrings, dim, arrayGet, arraySet, arrayIndex, arrayTargetIndex, readData,
    addInteger(current, delta, low = null, high = null) {
      const result = (current + delta) | 0;
      return low == null ? result : result < low ? high : result > high ? low : result;
    },
    stringBranchTarget(name, labels) {
      if (typeof name !== 'string' || !name.length || name.length >= 32 || /[^\x00-\x7f]/.test(name)) throw new Error('Unsupported string label name');
      const key = name.replace(/[A-Z]/g, c => String.fromCharCode(c.charCodeAt(0) + 32));
      if (!Object.prototype.hasOwnProperty.call(labels, key)) throw new Error(`Undefined string label ${name}`);
      return labels[key];
    },
    value, numberFunction, float, floatAdd, floatMultiply, floatDivide, floatSqrt, naturalLog, floatExp, floatPower, floatTrig, val, numericUnary, numericBinary,
    degree: () => { degrees = true; },
    radian: () => { degrees = false; },
    bankStart: number => bankMemory.start(integer(number)),
    peek: address => bankMemory.peek(integer(address)),
    poke: (address, byte) => bankMemory.poke(integer(address), integer(byte)),
    fillMemory(start, end, pattern) {
      start = integer(start); end = integer(end) >>> 0; pattern = integer(pattern);
      bankMemory.fill(bankMemory.address(start), end, pattern);
    },
    copyMemory: (start, end, destination) => bankMemory.copy(integer(start), integer(end) >>> 0, integer(destination)),
    deek: address => bankMemory.deek(integer(address)),
    leek: address => bankMemory.leek(integer(address)),
    doke: (address, value) => bankMemory.doke(integer(address), integer(value)),
    loke: (address, value) => bankMemory.loke(integer(address), integer(value)),
    keySpeed(delay, interval) {
      delay = integer(delay); interval = integer(interval);
      if (delay < 0 || interval < 0) throw new Error('Invalid Key Speed');
      if (delay > 32767 || interval > 32767 || interval === 0) throw new Error('Unsupported Key Speed range (period must be 1..32767)');
      state.input.keySpeed = Object.freeze({ delay, interval, delayMs: delay * 20, intervalMs: interval * 20 });
      if (options.resetInput) options.resetInput('key-speed');
    },
    setJoystick, joystickInfo, setPortButtons, portButtons, setParallelJoystick, moveSecondaryMouse,
    keyState(code) {
      code = integer(code);
      if (code < 0 || code > 127) throw new Error('Key State code must be in 0..127');
      return state.input.rawKeys[code] ? -1 : 0;
    },
    setJoystickReader(reader) {
      if (reader != null && typeof reader !== 'function') throw new Error('Joystick reader must be a function');
      const binding = { reader }; joystickBinding = binding;
      return () => { if (joystickBinding === binding) joystickBinding = null; };
    },
    amreg: index => amalRegisters[amregIndex(index)],
    amregLocal: (channel,index) => amal.register(channelIndex(channel),integer(index)),
    setAmregLocal: (channel,index,value) => amal.register(channelIndex(channel),integer(index),integer(value)),
    setAmreg: (index, value) => { amalRegisters[amregIndex(index)] = integer(value); },
    installAnim,animOn,animOff,animFreeze,animSnapshot:amal.animSnapshot,
    setChannel, channelBinding, installAmal, amalOn, amalOff, synchro, mixedCollision,
    channelMoving: number => amal.moving(channelIndex(number)) ? -1 : 0,
    amplay(speed = null, direction = null) {
      if(speed != null) speed = integer(speed); if(direction != null)direction = integer(direction);
      if(speed != null && (speed<1 || speed>32767))throw Error('Unsupported Amplay speed');
      if(direction != null && (direction < -32768 || direction>32767))throw Error('Unsupported Amplay direction');
      amal.playSettings(speed,direction);
    },
    synchroOff, synchroOn, nextAmalVbl, advanceAmal, resumeAmal, amalSnapshot:amal.snapshot, amalRandomState:amal.randomState, cancelAmal,
    updateOff:()=>{automaticBobs=automaticSprites=false;},
    update:()=>{updateBobs();updateSprites();},
    audio, loadIff, unpackScreen, saveIff, frameLoad, frameLength, framePlay, frameParam:()=>frameDelay, trackLoad,
    trackLoopOn: () => { state.tracker.loop = true; },
    trackLoopOff: () => { state.tracker.loop = false; },
    samBank: number => audio.selectBank(integer(number)),
    samLoopOn: (mask = 15) => audio.loop(true, integer(mask)),
    samLoopOff: (mask = 15) => audio.loop(false, integer(mask)),
    ...(omitted.includes('bell') ? {} : {
      bell: (note=70) => { sampleDuringMusic(); audio.bell(integer(note)); }
    }),
    ...(omitted.includes('noise-effects') ? {} : {
      shoot: () => {sampleDuringMusic();audio.shoot();},
      boom: () => { sampleDuringMusic(); audio.boom(); }
    }),
    ...(omitted.includes('sample-playback') ? {} : {
      samPlay: number => { sampleDuringMusic(); audio.play(15, integer(number)); },
      samPlayVoices: (mask, number, frequency = null) => { sampleDuringMusic(); audio.play(integer(mask), integer(number), frequency == null ? null : integer(frequency)); }
    }),
    samStop: (mask = 15) => { sampleDuringMusic(); audio.stop(integer(mask)); },
    ledOn: () => audio.filter(true),
    ledOff: () => audio.filter(false),
    amosLock: () => systemCommand('Amos Lock'),
    breakOff: () => systemCommand('Break Off'),
    closeEditor: () => systemCommand('Close Editor'),
    atString, stringFunction, replaceSubstring, formatUsing, fileOpen, fileClose, closePorts, filePrint, fileRead, fileInfo, setInput,
    min: (left, right, aType, bType) => minimumMaximum(left, right, aType, bType, false),
    max: (left, right, aType, bType) => minimumMaximum(left, right, aType, bType, true)
  };
}

if (typeof module === 'object' && module.exports) module.exports = createOperations;
else globalThis.AMOS_OPERATIONS = createOperations;
