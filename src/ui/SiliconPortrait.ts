import {SILICON_EQUILIBRIUM_PARAMS as si} from '../physics/silicon';
// Diamond cubic lattice. Coordinates in quarters of the conventional cell.
const atoms:number[][]=[];
for(let x=-9;x<=9;x++)for(let y=-5;y<=5;y++)for(let z=-5;z<=5;z++){
 const b=x&1;
 if((y&1)===b&&(z&1)===b&&(x+y+z-3*b)%4===0 && x*x*.24+y*y+z*z<=21)atoms.push([x,y,z]);
}
const edges=atoms.flatMap(([x,y,z],i)=>atoms.flatMap(([a,b,c],j)=>
 j>i&&(x-a)**2+(y-b)**2+(z-c)**2===3?[[i,j]]:[]));
export function portrait(root:HTMLElement){
 const canvas=document.createElement('canvas');
 canvas.className='silicon-portrait';canvas.setAttribute('aria-hidden','true');root.prepend(canvas);
 const ctx=canvas.getContext('2d')!;
 const panel=document.createElement('div');
 panel.className='crystal-lab';
 panel.innerHTML=`<div class="elements" aria-label="替换当前原子"><button data-element="0">Si 硅</button><button data-element="1">P 磷</button><button data-element="2">B 硼</button></div>
 <div class="bands"><div class="edge conduction">E<sub>C</sub>　导带底</div>
 <div class="level donor">E<sub>D</sub>　施主能级　↓ ${Math.round(si.deltaEd_eV*1000)} meV</div>
 <div class="level acceptor">E<sub>A</sub>　受主能级　↑ ${Math.round(si.deltaEa_eV*1000)} meV</div>
 <div class="edge valence">E<sub>V</sub>　价带顶</div>
 <span class="transition"></span><small>能量 ↑　间距示意</small></div>
 <div class="lab-note" aria-live="polite"></div>`;
 root.append(panel);
 const note=panel.querySelector<HTMLElement>('.lab-note')!;
 const buttons=Array.from(panel.querySelectorAll('button'));
 const types=atoms.map(()=>0),colors=['#fff1bc','#80e7ed','#ffa886'];
 let selected=atoms.findIndex(a=>a.every(v=>!v)),hover=-1;
 let raf=0,last=-100,ax=0,ay=0,auto=0,stopped=false;
 const still=matchMedia('(prefers-reduced-motion: reduce)');
 let hits:{x:number,y:number,i:number,d:number}[]=[];
 function update(){
  last=-100;
  const k=types[selected],p=types.includes(1),b=types.includes(2);
  buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===k)));
  panel.classList.toggle('has-p',p);panel.classList.toggle('has-b',b);
  panel.dataset.kind=String(k);
  note.textContent=p&&b?'磷的电子可以填入硼的受主能级，形成补偿。':p?'磷多出的电子只需很少的能量，就能进入导带。':b?'硼接受价带中的电子，价带里就留下一个空穴。':'拖动晶格旋转　·　点原子换元素';
  const dot=panel.querySelector<HTMLElement>('.transition')!;
  dot.getAnimations().forEach(a=>a.cancel());
  if(!still.matches&&p!==b&&k)dot.animate([{top:p?'31%':'100%',opacity:0},{opacity:1,offset:.25},{top:p?'0%':'69%',opacity:1,offset:.8},{top:p?'0%':'69%',opacity:0}],{duration:1550,iterations:2,easing:'ease-in-out'});
 }
 buttons.forEach((btn,i)=>btn.onclick=()=>{stopped=true;types[selected]=i;update()});
 update();
 function pick(e:PointerEvent){
  let id=-1,dist=e.pointerType==='touch'?24:16;
  for(const p of hits){
    const r=Math.hypot(e.clientX-p.x,e.clientY-p.y);
    if(r<dist){id=p.i;dist=r}
  }
  return id;
 }
 let press:{x:number,y:number,a:number,b:number,id:number,drag:boolean}|null=null;
 canvas.onpointerdown=e=>{
   if(press||e.button!==0)return;
   canvas.setPointerCapture(e.pointerId);stopped=true;
   press={x:e.clientX,y:e.clientY,a:ax,b:ay,id:e.pointerId,drag:false};
 };
 canvas.onpointermove=e=>{
   if(press&&press.id===e.pointerId){
     const x=e.clientX-press.x,y=e.clientY-press.y;
     if(Math.hypot(x,y)>5)press.drag=true;
     if(press.drag){ax=press.a+x*.008;ay=press.b+y*.008;hover=-1}
   }else hover=pick(e);
   canvas.style.cursor=press?'grabbing':hover>=0?'pointer':'grab';last=-100;
 };
 canvas.onpointerleave=()=>{hover=-1;last=-100};
 canvas.onpointercancel=()=>{press=null};
 canvas.onpointerup=e=>{
   if(press?.id!==e.pointerId)return;
   const i=pick(e);
   if(!press.drag&&i>=0){selected=i;types[i]=(types[i]+1)%3;update()}
   press=null;canvas.style.cursor='grab';
 };
 const draw=(ms:number)=>{
   raf=requestAnimationFrame(draw);
   const w=innerWidth,h=innerHeight,r=Math.min(2,devicePixelRatio);
   const dirty=canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*.481*r);
   if(!dirty&&(ms-last<30||(still.matches||stopped)&&last>0))return;
   if(!stopped&&!still.matches&&last>0)auto+=Math.min(70,ms-last)*.000072;
   last=ms;
   if(dirty){canvas.width=Math.round(w*r);canvas.height=Math.round(h*.481*r)}
   ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
   const scale=Math.min(w*.062,h*.043);
   ctx.translate(w*.5,h*.238);
   const a=.39+auto+ax,b=.24+ay;
   const points=atoms.map(([x,y,z],i)=>{
     const u=x*Math.cos(a)+z*Math.sin(a),v=z*Math.cos(a)-x*Math.sin(a);
     const d=v*Math.cos(b)-y*Math.sin(b),k=scale*26/(26-d);
     return {i,x:u*k,y:(y*Math.cos(b)+v*Math.sin(b))*k,d,k,core:x*x+y*y+z*z<=3};
   });
   hits=points.map(p=>({...p,x:p.x+w*.5,y:p.y+h*.238})).sort((a,b)=>b.d-a.d);
   const tau=2*Math.PI;
   for(const [i,j] of edges){
     const p=points[i],q=points[j],near=i===selected||j===selected;
     ctx.lineWidth=near?1.8:1;ctx.globalAlpha=near?1:Math.max(.09,.36+(p.d+q.d)*.04);
     ctx.strokeStyle=near?colors[types[selected]]:'#adced4';ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
   }
   for(const p of [...points].sort((a,b)=>Number(a.i===selected)-Number(b.i===selected)||a.d-b.d)){
     const {x,y,d,k,i}=p,kind=types[i],active=i===selected||i===hover,lit=active||kind;
     const R=lit?Math.max(12,k*.36):Math.max(3,k*(p.core?.19:.14));
     ctx.globalAlpha=lit?1:Math.min(1,.67+d*.08);
     const g=ctx.createRadialGradient(x-R*.28,y-R*.36,0,x,y,R);
     g.addColorStop(0,'#fff');g.addColorStop(.47,lit?colors[kind]:'#a5bcc8');g.addColorStop(1,lit?colors[kind]+'94':'#263b46');
     ctx.fillStyle=g;ctx.shadowBlur=lit?26:7;ctx.shadowColor=lit?colors[kind]:'#87abae80';
     ctx.beginPath();ctx.arc(x,y,R,0,tau);ctx.fill();ctx.shadowBlur=0;
     if(lit){
      ctx.fillStyle='#121c26';ctx.textAlign='center';ctx.font='bold 13px system-ui';ctx.fillText(['Si','P','B'][kind],x,y+4);
      if(active){ctx.strokeStyle=colors[kind];ctx.lineWidth=1;for(let j=0;j<4;j++){ctx.beginPath();ctx.arc(x,y,R+6,j*tau/4+.29,j*tau/4+1.28);ctx.stroke()}}
     }
   }
   ctx.globalAlpha=1;
 };
 raf=requestAnimationFrame(draw);
 return ()=>{cancelAnimationFrame(raf);panel.remove();canvas.remove()};
}
