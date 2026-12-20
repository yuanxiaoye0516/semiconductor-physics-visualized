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
 constructor(){
  this.layer.id='interlude';this.layer.hidden=true;this.layer.setAttribute('aria-hidden','true');
  this.layer.innerHTML='<div><strong></strong><small></small></div>';
  this.sound.id='sound-switch';this.sound.type='button';
  this.sound.setAttribute('aria-pressed','false');this.sound.textContent='♫　声音关';
  this.sound.onclick=async()=>{
   try{
    const ctx=this.context??=new AudioContext();
    if(!this.enabled)await ctx.resume();
    else {await ctx.close();this.context=undefined}
    this.enabled=!this.enabled;
    this.sound.textContent=this.enabled?'♫　声音开':'♫　声音关';
    this.sound.setAttribute('aria-pressed',String(this.enabled));
    if(this.enabled)this.play(0);
   }catch{this.sound.textContent='声音不可用'}
  };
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
    gain.gain.exponentialRampToValueAtTime(.027/(partial*partial),t+.06);
    gain.gain.exponentialRampToValueAtTime(.00001,t+3.3/partial);
    osc.connect(gain).connect(ctx.destination);osc.start(t);osc.stop(t+3.4);
   }
  });
 }
 clear(){this.layer.hidden=true;this.chapter=undefined;document.body.classList.remove('between-scenes')}
 render(f:EvaluatedDirectorFrame,dt:number,playing:boolean,reduced:boolean,exploring:boolean){
  const id=f.chapterId,t=f.localTimeSec,ch=getChapterScript(id);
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
  const exit=id!=='epilogue'&&!reduced&&playing&&!exploring?ease(1-(ch.durationSec-t)/1.05):0;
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
