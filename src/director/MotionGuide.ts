import {teachingPlot} from './TeachingPlots';
import type {EvaluatedDirectorFrame} from './DirectorTypes';
import {getChapterScript,findCueAt} from './directorScript';
import type {SiliconWorld3D} from '../world3d/SiliconWorld3D';
import type {PhysicsSnapshot} from '../physics/snapshot';

// Moving marks indicate direction, not a physical scale for speed.
export class MotionGuide {
 private svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 private old='';
 constructor(){
   this.svg.id='motion-guide';this.svg.setAttribute('aria-hidden','true');
   document.body.append(this.svg);
 }
 clear(){this.svg.style.display='none'}
 draw(world:SiliconWorld3D,f:EvaluatedDirectorFrame,s:PhysicsSnapshot,reduced:boolean,adjusting:boolean){
   const {width:w,height:h,halfX}=world.getDimensions();
   const cue=findCueAt(getChapterScript(f.chapterId),f.localTimeSec);
   const t=f.localTimeSec-cue.startSec,u=t/(cue.endSec-cue.startSec);
   const id=f.cueId;
   const a=world.projectToScreen([-halfX*.66,0,0]),b=world.projectToScreen([halfX*.66,0,0]);
   const plot=['dop-5','rec-5','rec-6'].includes(id);
   if(!plot&&(!a.visible||!b.visible||f.zoomScale<.32)){this.clear();return}
   const x=(a.x+b.x)/2,y=(a.y+b.y)/2,span=Math.min(Math.abs(b.x-a.x)*.42,w*.25);
   if(!plot&&span<50){this.clear();return}
   const gold='var(--sem-electron)',red='var(--sem-hole)',teal='var(--sem-donor)',ink='var(--ink-ivory)';
   const layers:string[]=[];
   const arrow=(from:number,to:number,dy:number,color:string,label:string,start=0,charge=false)=>{
     if(adjusting)start=0;
     if(u<start||Math.abs(from-to)<.01)return;
     const dir=Math.sign(to-from),l=Math.abs(to-from)*span,X=x+span*from,Y=y+dy;
     const phase=reduced||adjusting?1:Math.min(1,(u-start)*9);
     const d=l*(1-Math.pow(1-phase,3));
     const beads=Array.from({length:charge?3:1},(_,i)=>{
       const z=reduced?(i+1)/(charge?4:2):((u-start)*3.4+i/3)%1;
       const px=X+dir*z*d;
       return '<g transform="translate('+px+' '+Y+')" opacity="'+Math.min(1,z*8,(1-z)*8)+'"><circle r="'+(charge?6:3)+'" fill="'+color+'"/>'+(charge?'<path d="M-3 0h6" stroke="var(--bg-obsidian)" stroke-width="1.5"/>':'')+'</g>';
     }).join('');
     layers.push(`<g opacity="${phase}"><path d="M${X} ${Y}h${dir*d}m${-dir*7} -4l${dir*7} 4 ${-dir*7} 4" stroke="${color}" fill="none" stroke-width="1.6"/>${beads}<text x="${X+dir*l/2}" y="${Y-12}" fill="${color}">${label}</text></g>`);
   };
   const drift=id==='dri-2' || (adjusting&&id.startsWith('dri-'));
   this.svg.classList.toggle('is-plot',plot);
   if(plot){
     layers.push(teachingPlot(id,s,w,h,u,reduced));
   }else if(drift){
     const dir=Math.sign(s.drift.Efield_Vcm);
     if(dir){
       arrow(-dir,dir,-42,teal,'电场 E');
       arrow(dir,-dir,0,gold,'电子的平均运动',.18,true);
       arrow(-dir,dir,42,ink,'电流 J',.52);
     }else layers.push(`<text x="${x}" y="${y}" fill="${ink}">电场为零，没有净漂移</text>`);
   }else if(id==='pn-2'&&s.contact.gapNorm===0&&u<.5){
      arrow(-.85,.42,-22,red,'空穴扩散');arrow(.85,-.42,24,gold,'电子扩散',.22,true);
   }else if(id==='pn-2'||id==='pn-5'){
      arrow(.46,-.46,-18,teal,'内建电场',id==='pn-2'?.5:0);
      if(id==='pn-2')for(const sign of [-1,1])layers.push(`<text x="${x+sign*span*.52}" y="${y-14}" fill="${sign<0?red:teal}">${sign<0?'−':'+'}</text>`);
      if(id==='pn-5'){arrow(-.65,.65,22,gold,'电子漂移',.18,true);arrow(.65,-.65,62,gold,'电子扩散',.42,true)}
   }else if(id==='tr-5'||id==='tr-6'){
      const j=s.probe.JnDrift,k=s.probe.JnDiff,scale=Math.max(1e-10,Math.abs(j),Math.abs(k));
      arrow(0,-k/scale,-24,gold,'电子扩散',0,true);
      arrow(0,-j/scale,22,teal,'电子漂移',.2,true);
   }else if(id==='bjt-2'||id==='bjt-3'){
      arrow(-1,-.08,-12,gold,'从发射区注入',0,true);arrow(.08,1,-12,gold,'被集电区收集',.35,true);
   }else if(id==='mf-2'||id==='mf-5'){
      if(s.mosfet && s.mosfet.Vds>0 && s.mosfet.regime!=='cutoff-subthreshold')arrow(-1,1,0,gold,'电子从源极流向漏极',0,true);
   }else if(id==='sol-1'){
      arrow(0,.96,-8,gold,'电子到 N 区',.18,true);arrow(0,-.96,-8,red,'空穴到 P 区',.18);
   }else if(id==='ms-2'&&s.contact.gapNorm===0&&s.contact.progress<1){
      arrow(.62,-.62,0,gold,'电子移向金属',.35,true);
   }else if(['jf-2','jf-4','me-4','mf-4','mos-1','lat-1','dop-1','tr-3'].includes(id)){
      const p=id==='tr-3'?world.getConcCurveWorldPos(f.probeU):f.zoomScale>1.35?world.getEntryBondWorldMid():[halfX*(id.endsWith('-4')?.48:0),0,0] as [number,number,number];
      const pos=world.projectToScreen(p);
      const len=reduced?20:14+10*Math.sin(Math.PI*u);
      if(pos.visible)layers.push(`<path transform="translate(${pos.x} ${pos.y})" stroke="${gold}" stroke-width="1.4" fill="none" d="M${-len} -14h-6v28h6 M${len} -14h6v28h-6"/>`);
   }
   if(!layers.length){this.clear();return}
   this.svg.style.display='block';
   const html=layers.join('');
   if(this.old!==html){this.old=html;this.svg.innerHTML=html}
   this.svg.style.opacity=String(reduced||adjusting?1:id==='dop-5'?Math.min(1,u*24,(1-u)*10):id==='rec-5'?Math.min(1,u*8):id==='rec-6'?Math.min(1,(1-u)*8):Math.max(0,Math.min(1,u*10,(1-u)*10)));
   this.svg.setAttribute('viewBox','0 0 '+w+' '+h);
 }
}

