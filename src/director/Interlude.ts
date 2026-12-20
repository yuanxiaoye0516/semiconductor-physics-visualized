import type {PhysicsSnapshot} from '../physics/snapshot';
import {getChapterScript} from './directorScript';
import type {ChapterId,EvaluatedDirectorFrame} from './DirectorTypes';

const titles:Record<ChapterId,[string,string]>={
 prologue:['',''], lattice:['Si','硅晶格'],doping:['Si : P, B','硅的掺杂与补偿'],
 drift:['E','电场中的漂移'],transport:['∇n','载流子的扩散'],recombination:['τ','产生与复合'],
 pn:['PN','PN 结'],bjt:['BJT','双极型晶体管'],ms:['M–S','金属与半导体接触'],
 jfet:['JFET','结型场效应管'],mesfet:['MESFET','金属半导体场效应管'],
 mos:['MOS','MOS 电容'],mosfet:['MOSFET','绝缘栅场效应管'],solar:['PV','太阳能电池'],epilogue:['Si','回到一块硅']
};
function ease(x:number){x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
export class Interlude{
 private layer=document.createElement('div');
 private sound=document.createElement('button');
 private context?:AudioContext;
 private enabled=false;
 private chapter?:ChapterId;
 private elapsed=0;
 private music?:GainNode;
 private mode=0;
 private loop=0;
 private cue='';

 private note(midi:number,offset:number,volume:number,duration:number,attack=.016){
  const ctx=this.context;
  if(!ctx||!this.enabled||document.hidden)return;
  const t=ctx.currentTime+offset;
  const osc=ctx.createOscillator(),amp=ctx.createGain();
  osc.frequency.value=440*2**((midi-69)/12);
  amp.gain.setValueAtTime(.00001,t);
  amp.gain.exponentialRampToValueAtTime(volume*2.5,t+attack);
  amp.gain.exponentialRampToValueAtTime(.00001,t+duration);
  osc.type="triangle";osc.connect(amp).connect(ctx.destination);osc.start(t);osc.stop(t+duration+.02);
 }
 // Bowed strings have their own harmonic spectrum, vibrato and sustained envelope.
 private bow(midi:number,delay:number,level:number,length:number,lead=false){
   const ctx=this.context;
   if(!ctx||!this.music||document.hidden)return;
   const t=ctx.currentTime+delay,end=t+length;
   const voice=ctx.createOscillator(),amp=ctx.createGain();
   const vib=ctx.createOscillator(),depth=ctx.createGain();
   const harmonics=new Float32Array([0,1,.32,.15,.11,.06,.04,.022,.014,.009,.004]);
   voice.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length),harmonics));
   voice.frequency.value=440*2**((midi-69)/12);
   vib.frequency.value=lead?5.1:4.4;
   depth.gain.setValueAtTime(0,t);
   depth.gain.linearRampToValueAtTime(lead?5:2,t+.42);
   vib.connect(depth).connect(voice.detune);
   amp.gain.setValueAtTime(0,t);
   amp.gain.linearRampToValueAtTime(level,t+(lead?.17:.7));
   amp.gain.linearRampToValueAtTime(level*.75,end-(lead?.34:.8));
   amp.gain.linearRampToValueAtTime(0,end);
   voice.connect(amp).connect(this.music);
   voice.start(t);vib.start(t);voice.stop(end);vib.stop(end);
 }
 // Map both band edges onto a common pentatonic scale. The zero of
 // energy is arbitrary, so pitch follows spatial differences, not offsets.
 private bands?:PhysicsSnapshot;
 private lastPitch=0;
 private lastStage='';
 private phrase=0;
 private pulse=0;
 private musicPaused=false;
 followBands(s:PhysicsSnapshot,paused:boolean){
   this.bands=s;
   this.musicPaused=paused;
 }
 private score(){
  let next=this.context!.currentTime+.1;
  this.lastStage='';this.lastPitch=0;this.phrase=0;
  this.loop=window.setInterval(()=>{
    const s=this.bands,ctx=this.context;
    if(!ctx||!s||this.mode!==2||document.hidden||this.musicPaused)return;
    const now=ctx.currentTime;
    if(now<next-.09)return;
    if(next<now)next=now+.03;
    const {ec_eV:ec,ev_eV:ev}=s.spatial;
    if(!ec.length||ev.length!==ec.length)return;
    const stage=this.chapter??s.stage;
    const index=Math.max(0,Object.keys(titles).indexOf(stage));
    if(stage!==this.lastStage){
      this.lastStage=stage;this.pulse=0;this.phrase++;
    }
    const length=9+(index%4)*2;
    const i=this.pulse++;
    const u=i/(length-1);
    const j=Math.round(u*(ec.length-1));
    const scale=[0,2,4,7,9];
    const pitch=(n:number)=>50+12*Math.floor(n/5)+scale[(n%5+5)%5];
    const root=[0,2,1,4,0,3,2,1,3,0,4,2,0,1,0][index]??0;
    const chord=root+[0,-2,1,-1,2][(this.phrase+index)%5];
    const delta=ec[j]-ec[0],lower=ev[j]-ev[0];
    const degree=(d:number)=>Math.round(5*Math.tanh((Number.isFinite(d)?d:0)*1.55));
    const d=degree(delta),bend=degree(lower);
    const rhythm=[.76,1.12,.58,.85,1.36,.72,.64];
    const beat=rhythm[(i+index+this.phrase*2)%rhythm.length];
    const offset=next-now;
    // Flat regions sustain and leave rests. Bends articulate the melody.
    const note=pitch(chord+5+d);
    if(i===0||note!==this.lastPitch||i===Math.floor(length/2)){
      this.bow(note,offset,.019,beat+1.28,true);
      this.lastPitch=note;
    }
    if(i%4===0){
      this.bow(pitch(chord-5+bend),offset,.016,3.72);
      this.bow(pitch(chord-2+bend),offset+.13,.008,3.31);
    }
    if(i%3===1&&i!==length-1){
      const passing=[0,2,3,5,3,2][(this.phrase+i+index)%6];
      this.bow(pitch(chord+passing+bend),offset+.12,.009,1.66,true);
    }
    next+=beat;
    if(this.pulse>=length){this.pulse=0;this.phrase++;next+=.38}
  },65);
 }

 private async cycle(){
  this.sound.disabled=true;
  try{
    if(this.mode===0){
      const ctx=this.context??=new AudioContext();
      await ctx.resume();
      this.music=ctx.createGain();this.music.connect(ctx.destination);this.mode=2;this.enabled=true;this.play(0);this.score();
    }else if(this.mode===2){
      clearInterval(this.loop);this.music?.gain.setTargetAtTime(0,this.context!.currentTime,.08);this.mode=1;this.note(76,0,.018,.52);
    }else{
      this.enabled=false;this.mode=0;await this.context?.close();this.context=undefined;
    }
    this.sound.textContent=['♫　声音关','♪　仅音效','♫　音乐与音效'][this.mode];
    this.sound.setAttribute('aria-pressed',String(this.enabled));
  }catch{this.sound.textContent='声音不可用'}
  finally{this.sound.disabled=false}
 }

 constructor(){
  this.layer.id='interlude';this.layer.hidden=true;this.layer.setAttribute('aria-hidden','true');
  this.layer.innerHTML='<div><strong></strong><small></small></div>';
  this.sound.id='sound-switch';this.sound.type='button';
  this.sound.setAttribute('aria-pressed','false');this.sound.textContent='♫　声音关';
  this.sound.title='音乐与音效 → 仅音效 → 静音';
  this.sound.onclick=()=>{void this.cycle()};
  document.addEventListener('click',e=>{
    const b=(e.target as Element)?.closest?.('button');
    if(b && b!==this.sound)this.note(b.matches('[data-element]')?76:69,0,.018,.55,.016);
  });
  document.body.append(this.layer,this.sound);
 }
 // An original, sparse three-note figure. No samples or external audio.
 private play(i:number){
  const ctx=this.context;if(!this.enabled||!ctx)return;
  const base=[0,7,4,2,9,7,0,4,7,9,2,4,7,12,0][i]??0;
  [0,7,16].forEach((step,n)=>{
   const t=ctx.currentTime+[0,.19,.49][n];
   for(const partial of [1,2.002]){
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.frequency.value=146.832*Math.pow(2,(base+step)/12)*partial;
    gain.gain.setValueAtTime(.00001,t);
    gain.gain.exponentialRampToValueAtTime(.048/(partial*partial),t+.06);
    gain.gain.exponentialRampToValueAtTime(.00001,t+3.3/partial);
    osc.connect(gain).connect(ctx.destination);osc.start(t);osc.stop(t+3.4);
   }
  });
 }
 clear(){this.layer.hidden=true;this.chapter=undefined;document.body.classList.remove('between-scenes')}
 render(f:EvaluatedDirectorFrame,dt:number,playing:boolean,reduced:boolean,exploring:boolean,continuous=true){
  const id=f.chapterId,t=f.localTimeSec,ch=getChapterScript(id);
  if(this.cue!==f.cueId){
    this.cue=f.cueId;
    if(playing&&t>.15){
      if(f.lawTrackId){
        if(!f.cueId.includes('~')){this.note(69,0,.014,1);this.note(76,.15,.010,1.1)}
      }
      else if(f.highlightRulers.length||['rec-5','dop-5','pn-3','dri-2','bjt-2'].includes(f.cueId))this.note(62,0,.021,1.4);
    }
  }
  if(this.chapter!==id){
    this.chapter=id;this.elapsed=t<.15?0:4;
    const [symbol,name]=titles[id];
    this.layer.querySelector('strong')!.textContent=symbol;
    this.layer.querySelector('small')!.textContent=name;
    if(playing&&t<.15&&id!=='prologue')this.play(Object.keys(titles).indexOf(id));
  }
  if(playing)this.elapsed+=dt;
  if(t>2||exploring||!playing)this.elapsed=4;
  const enter=id!=='prologue'&&!reduced?this.elapsed:4;
  const exit=continuous&&id!=='epilogue'&&!reduced&&playing&&!exploring?ease(1-(ch.durationSec-t)/1.05):0;
  const opacity=Math.max(1-ease((enter-.58)/1.55),exit);
  this.layer.hidden=opacity<=0&&enter>=2.75;
  document.body.classList.toggle('between-scenes',enter<1.6||exit>.55);
  if(this.layer.hidden)return;
  const isLight=document.documentElement.dataset.theme==='light';
  this.layer.style.backgroundColor=(isLight?'rgba(237,232,223,':'rgba(18,19,22,')+opacity+')';
  const text=this.layer.firstElementChild as HTMLElement;
  text.style.opacity=String(ease(enter/.55)*(1-ease((enter-1.32)/1.43)));
  text.style.transform='translateY('+(-13*ease(enter/2.75))+'px)';
 }
 pace(reduced:boolean){
   return reduced||!this.chapter||this.chapter==='prologue'?1:.06+.94*ease((this.elapsed-.92)/1.45);
 }
}
