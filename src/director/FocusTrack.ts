import type { EvaluatedDirectorFrame } from './DirectorTypes';
import { findCueAt, getChapterScript } from './directorScript';
import type { SiliconWorld3D } from '../world3d/SiliconWorld3D';

// A beat follows a region of the sample, an actual SVG ruler or a math token.
// Codes are local to this film. Slash separates successive observations.
const script:Record<string,string[]>={
 "pro": [
  "C 一块硅里有这么多电子，为什么能导电的却很少？",
  "B 靠近看。相邻的硅原子之间，电子在做什么？",
  ""
 ],
 "lat": [
  "B 每个硅原子都和四个邻居共享电子。",
  "U 原子靠近时，原来的能级分裂开来。/许多能级紧挨在一起，就形成了能带。",
  "U 下面是填满电子的价带，上面是空着的导带。",
  "F 导带底与价带顶的能量差，就是禁带宽度。",
  "B 电子离开后，旁边的电子来补位。/你看，空出来的位置也往前走了。",
  "C 纯硅里，一个电子被激发，就留下一个空穴。"
 ],
 "dop": [
  "B 磷和硅一样结了四个键，还多出一个电子。",
  "R 磷的电子只要获得这一点能量，就能进入导带。",
  "R 硼从价带接走一个电子，留下一个空穴。",
  "F 算总电荷时，别漏掉留在原位的离子。",
  "G 升温后，越来越多的杂质释放电子。/能释放的电子差不多都出来了，曲线慢了下来。/再升温，硅本身也开始大量产生电子和空穴。",
  "C 接上电源，这些电子会往哪边走？"
 ],
 "dri": [
  "C 电子一直在动，整体却没有往哪边走。",
  "C 电场指向右边。/电子带负电，平均向左移动。/负电荷向左走，电流就向右。",
  "C 一次散射，就可能让电子拐个弯。",
  "F 电场一样强，迁移率越大，电子平均漂移得越快。",
  "G 电场还在增强，电子的平均速度却快到上限了。",
  "C 关掉电场，电子也不会停下来。"
 ],
 "tr": [
  "C 看这条线。每一刻都有电子从两边穿过。",
  "L 左边的电子多，从左往右穿过的机会也多。",
  "S 从左往右，平均每走一段，电子浓度降了多少？",
  "F 每个电子带的电荷都是 −q。把电子数乘以 −q，就得到了电荷量。",
  "F 一个负号来自扩散，另一个来自电子。",
  "F 电子向右扩散，扩散电流就向左。",
  "C 这里，向左的漂移恰好抵消向右的扩散。",
  "C 即使达到平衡，电子仍然在来回穿行。"
 ],
 "rec": [
  "C 一束光，让硅里成对地多出电子和空穴。",
  "C 缺陷先后俘获电子和空穴，它们就复合了。",
  "F 关灯后，多出来的空穴按指数规律减少。",
  "G 经过一个寿命，多出来的载流子还剩约 37%。",
  "S 让左端一直亮着。/这次，沿着晶体找降到 37% 的位置。",
  "C 到这里的距离，就是扩散长度。"
 ],
 "pn": [
  "L 左边的 P 区空穴多，右边的 N 区电子多。",
  "C 接触后，空穴向右扩散，电子向左扩散。/交界处留下的正、负离子，让电场从右指向左。",
  "U 先由空间电荷求电场，再由电场求电势。",
  "F 电势升高时，导带底和价带顶一起降低。",
  "R 电子从右边过来，要越过这道势垒。",
  "R 加上正向电压，电子要跨过的高度就降低了。"
 ],
 "bjt": [
  "C 在薄薄的基区另一边，再接一个结。",
  "L 电子从发射区进入基区。",
  "C 有些电子还没走到另一头，就复合了。",
  "F 基区越薄，通常就有越多电子能穿过去。",
  "H 基极电流变一点，集电极电流就可能变化很多。",
  "H 顺着引线，看金属和硅接触的地方。"
 ],
 "ms": [
  "U 接触前，两边的费米能级并不一样高。",
  "C 接触后，一部分电子从硅移到金属，直到两边达到热平衡。",
  "R 先看远离界面的硅，量出导带底和费米能级的距离。",
  "R 回到界面，再量一次。",
  "F 两把尺从同一条费米能级量起。",
  "F 两段高度相减，就知道能带弯曲了多少。",
  "R 加上正向电压，能带弯曲得少了。",
  "R 再看界面，势垒高度没有变。"
 ],
 "jf": [
  "C 通道边缘的耗尽区里，能导电的电子很少。",
  "C 反向电压越大，留给电子的路越窄。",
  "F 栅极电压相同，沟道各处的电势却不同。",
  "H 靠近漏极的地方，通道最窄。",
  "H 漏端夹断了，仍然有电流。/当源端也难以送入电子，电流才接近零。",
  "C 留下这条通道，把栅极换成金属。"
 ],
 "me": [
  "C 现在，金属直接接触硅。",
  "R 硅里的能带弯曲得越明显，耗尽区通常越深。",
  "F 其他条件不变，通道厚度加倍，耗尽它需要四倍的电势差。",
  "C 通道很薄时，不加栅压也可能完全耗尽。",
  "C 电流有时也会穿过金属栅和硅的界面。",
  "C 如果在中间放一层绝缘材料呢？"
 ],
 "mos": [
  "C 栅极带负电，空穴就聚到硅表面。",
  "R 先看硅的深处，记住本征能级和费米能级相隔多远。",
  "R 表面的两条线相遇时，电子和空穴一样多。",
  "F 表面势达到两倍体费米势，通常就算进入强反型。",
  "U 栅压还有一部分落在氧化层上。",
  "C 给这层电子接上一个入口和一个出口。"
 ],
 "mf": [
  "C 通道已经形成，但两端电势相同，还没有净电流。",
  "L 提高漏极电势，电子就从源极往漏极走。",
  "F 越靠近漏极，栅极能吸引来的电子越少。",
  "H 反型层在漏端变得很薄，沟道在这里夹断。",
  "H 电场继续带走抵达末端的电子，所以电流还在。",
  "C 这一次，让光来供能。"
 ],
 "sol": [
  "C 光生电子和空穴扩散到结区，电场把它们分开。",
  "C 两端短接，电流表有读数，电压却是零。",
  "C 断开导线，电流归零，电压升了起来。",
  "F 光照下，电子和空穴的准费米能级分开了。",
  "G 接入负载。这个矩形越大，输出功率越大。",
  "B 还是最初的那片硅。"
 ],
 "epi": [
  "B 还记得那个空出来的位置吗？",
  "",
  "B 现在，轮到你了。"
 ]
};
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const smooth=(x:number)=>{x=clamp(x,0,1);return x*x*(3-2*x)};
export class FocusTrack {
 private root=document.createElement('div');
 private line=document.createElement('div');
 private phrase=document.createElement('span');
 private key='';
 private shade=document.createElement('div');
 private size=0;
 private left=0; private top=0;
 constructor(){
   this.root.id='focus-track';
   this.root.setAttribute('aria-hidden','true');
   this.root.append(this.line,this.phrase);
   this.shade.id='focus-light';
   document.body.append(this.shade,this.root);
 }
 clear(){this.shade.style.opacity='0';this.root.style.visibility='hidden';this.key=''}
 draw(world:SiliconWorld3D,f:EvaluatedDirectorFrame,full:boolean,reduced:boolean,paused:boolean){
   const ch=getChapterScript(f.chapterId), cue=findCueAt(ch,f.localTimeSec);
   const t=f.localTimeSec-cue.startSec, duration=cue.endSec-cue.startSec;
   const raw=f.lawTrackId?'F '+f.subtitle:script[f.cueId.split('-')[0]]?.[ch.cues.filter(c=>!c.id.includes('~')).indexOf(cue)] || '';
   if(['dop-5','rec-5','rec-6'].includes(f.cueId)||!raw||f.silent){this.clear();return}
   const mode=raw[0],parts=(full||f.lawTrackId)?[f.subtitle]:raw.slice(2).split('/');
   const beat=duration/parts.length, index=Math.min(parts.length-1,Math.floor(t/beat));
   let text=parts[index]; const time=t-index*beat;
   const {width:w,height:h,halfX}=world.getDimensions();
   const b=world.getWaferScreenBounds();
   const law=f.zoomScale<.32;
   const ruler=mode==='R'?document.querySelector<SVGTextElement>('#world-svg [data-measure]'):null;
   const formula=law?document.querySelector<HTMLElement>('.tactile-equation'):null;
   const chart=mode==='G'?document.querySelector<HTMLElement>('#trace-ghost-wrap canvas'):null;
   const side=mode==='L'?-.52:mode==='H'?.52:0;
   const point=world.projectToScreen(mode==='B'?world.getEntryBondWorldMid():mode==='S'?world.getConcCurveWorldPos(f.probeU):[side*halfX,0,0]);
   let x=point.visible?point.x:w/2,y=point.visible?point.y:h/2;
   let dir=mode==='U'||mode==='S'?-1:1;
   let ty=dir<0?b.top-26:b.bottom+22;
   if(mode==='U')y=b.top+26;
   if(mode==='B')ty=y+h*.138;
   const counter=mode==='C' && f.stage==='transport'?document.querySelector<SVGTextElement>('[data-crossings]'):null;
   const ref=formula||ruler||chart||counter;
   let inline=false;
   const numeric=ruler?.dataset.energy;
   if(!full && (f.cueId==='dri-2'||f.cueId==='dri-5') && t<duration*.65){this.clear();return}
   if(!full && f.cueId==='dri-2')text='电子带负电，所以它们产生的电流方向和漂移方向相反。';
   if(!full && f.cueId==='dri-5')text='电场继续增强，漂移速度却越来越接近上限。';
   const measures: Record<string,string>={
     'mos-2':'体内的费米势 φF','mos-3':'表面势 ψs','pn-5':'内建势垒','pn-6':'正偏后的势垒',
     'ms-3':'体内能量差','ms-4':'界面势垒','ms-6':'能带弯曲量','ms-7':'界面势垒',
     'dop-2':'施主电离能','dop-3':'受主电离能'
   };
   if(ruler && numeric && !full && !law) {
     text=(measures[f.cueId]??text)+'  '+(f.stage==='mos'?numeric.replace(/ eV$/,' V'):numeric);
     inline=true;
   }
   if(ruler && inline) ruler.style.opacity='0';
   if(ref){
     const r=ref.getBoundingClientRect();
     if(r.width>0&&r.height>0){
       x=r.left+r.width/2;y=r.bottom;
       if(formula){
         const symbol=f.cueId==='tr-4a'?'qneg':f.cueId==='tr-4c'?'jn':null;
         const token=symbol?formula.querySelector('[data-token-id='+symbol+']')?.getBoundingClientRect():null;
         if(token)x=token.left+token.width/2;
         ty=y+26;
       }
       else if(ruler){
         x=Number(ruler.dataset.ax); y=Number(ruler.dataset.ay);
         ty=y;
       }
       else if(chart){ty=y+32;x=clamp(x,w*.22,w*.82)}
       else{ty=y+26}
     }
   }
   if(!Number.isFinite(ty))ty=h*.68;
   const focusX=clamp(x,0,w),focusY=clamp(y,0,h);
   if(!reduced){
     const radius=law?.27:mode==='R'?.19:mode==='B'?.23:.36;
     const k=Math.round(Math.min(w,h)*radius);
     this.shade.style.background='radial-gradient(ellipse '+Math.round(k*1.6)+'px '+k+'px at '+Math.round(focusX)+'px '+Math.round(focusY)+'px, transparent 34%, var(--bg-obsidian) 148%)';
     this.shade.style.opacity=String((law?.42:mode==='R'?.24:.12)*smooth(t/.8)*smooth((duration-t)/.7));
   }else this.shade.style.opacity='0';
   const key=f.cueId+':'+index+':'+full+':'+w;
   const changed=key!==this.key;
   if(changed||this.phrase.textContent!==text){
     this.phrase.textContent=text;
     this.root.dataset.mode=mode;this.root.classList.toggle('integrated',inline);
     this.size=this.phrase.offsetWidth;
     this.key=key;
   }
   const maxY=h-(law?70:96)-this.phrase.offsetHeight/2;
   ty=clamp(ty,Math.min(76,h*.17),Math.max(90,maxY));
   if(mode==='B'&&!law){
     const aim=world.projectToScreen(world.getEntryBondWorldMid());
     if(aim.visible){x=aim.x;y=aim.y;ty=clamp(y-90,90,h*.45)}
   }
   if(inline && t/duration>.42 && t/duration<.95 && !full){
     const explain:Record<string,string>={'ms-6':'加上正向电压，能带弯曲的幅度变小了。','ms-3':'这是硅内部的导带底到费米能级的距离。','ms-4':'从同一条费米能级量到界面的导带底。','ms-7':'界面处的势垒高度没有变。','mos-3':'两条线相遇时，电子和空穴一样多。','mos-2':'远离表面，这段距离保持不变。','pn-5':'电子从右往左扩散，要越过这道势垒。','pn-6':'正向电压让这道势垒降低了。','dop-2':'磷的电子只需这点能量就能进入导带。','dop-3':'硼接受电子，价带里就留下空穴。'};
     this.phrase.dataset.explain=explain[f.cueId]??'';
   }else this.phrase.dataset.explain='';
   if(ruler && !law && !full){
     ty=clamp(y,66,h-72);
   }else if(ruler && full){ty=clamp(b.top-26,80,h*.24)}
   if(inline && w<650)ty=clamp(Math.min(b.top-142,y-70),88,h*.26);
   const offset=inline && w>=650?(x+this.size+25>w*.92?-1:1)*(this.size/2+15):0;
   const tx=clamp(x+offset,18+this.size/2,w-18-this.size/2);
   const k=changed||paused||reduced?1:.18;
   this.left+=(tx-this.left)*k;this.top+=(ty-this.top)*k;
   this.root.style.visibility='visible';
   this.root.style.transform='translate3d('+this.left+'px,'+this.top+'px,0)';
   const fade=paused||reduced||full?1:smooth((time-.08)/.46)*smooth((beat-time)/.42);
   this.root.style.opacity=String(fade);
   const dy=y-this.top,dx=x-this.left;
   const dist=Math.hypot(dx,dy);
   const gap=this.phrase.offsetHeight*.5+6;
   const len=Math.min(52,dist-gap-3);
   this.line.hidden=(inline&&w>=650)||law||len<8||Math.abs(dx)>90||!!chart;
   if(!this.line.hidden){
     this.line.style.width=len+'px';
     this.line.style.transform='rotate('+Math.atan2(dy,dx)+'rad) translateX('+gap+'px) scaleX('+fade+')';
   }
 }
}

