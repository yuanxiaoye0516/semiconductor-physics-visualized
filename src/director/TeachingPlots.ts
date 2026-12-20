import type {PhysicsSnapshot} from '../physics/snapshot';
const ink='var(--ink-ivory)',gold='var(--sem-electron)',green='var(--sem-donor)',coral='var(--sem-hole)';
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
export function teachingPlot(id:string,s:PhysicsSnapshot,w:number,h:number,u:number,still:boolean){
 const L=Math.max(42,w*.5-Math.min(w*.31,400)),R=w-L,H=Math.min(204,h*.25),B=h*.60,Y=B-H,W=R-L;
 const items:string[]=[];
 const line=(x:number,y:number,a:number,b:number,c=ink,dash=false)=>items.push(`<path d="M${x} ${y}L${a} ${b}" stroke="${c}" opacity="${dash?.6:.83}" stroke-dasharray="${dash?'4 5':'none'}"/>`);
 const label=(x:number,y:number,t:string,c=ink,anchor='middle')=>items.push(`<text x="${x}" y="${y}" style="text-anchor:${anchor}" fill="${c}">${t}</text>`);
 const dot=(x:number,y:number,c:string)=>items.push(`<circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`);
 const curve=(path:string,c:string)=>items.push(`<path d="${path}" stroke="${c}" stroke-width="2.4" fill="none"/>`);
 const reveal=still?1:clamp((u-.055)/.09);
 if(id==='dop-5')items.push('<g opacity="'+reveal+'">');
 line(L,Y,L,B);line(L,B,R,B);
 if(id==='dop-5'){
   const data=s.tempCurve,first=data[0],last=data[data.length-1];
   const low=Math.floor(Math.min(...data.map(p=>p.log10N))),high=Math.max(low+1,Math.ceil(Math.max(...data.map(p=>p.log10N))));
   const X=(T:number)=>L+W*(T-first.T)/(last.T-first.T),y=(v:number)=>B-H*(v-low)/(high-low);
   const bound1=X((data.find(p=>p.ionRatioD>=.95)??last).T);
   const bound2=X((data.find(p=>p.ni>=s.eq.Nd*.5)??last).T);
   for(let i=low;i<=high;i+=Math.max(1,Math.ceil((high-low)/4))){
     label(L-7,y(i)+4,String(i),ink,'end');line(L,y(i),R,y(i),ink,true)
   }
   for(const k of [bound1,bound2])line(k,Y,k,B,green,true);
   const x=X(s.eq.T),v=y(Math.log10(s.eq.n0));
   const names=['冻结区','杂质电离饱和区','本征区'],section=x<bound1?0:x<bound2?1:2;
   const zones=[L,bound1,bound2,R];
   items.push('</g>');
   // The three terms of the last equation spread into the column headings.
   const v0=still?1:clamp(u/.135),mix=v0*v0*(3-2*v0);
   for(let i=0;i<3;i++){
     const goal=Math.max(L+18,Math.min(R-17,(zones[i]+zones[i+1])/2));
     const start=w/2+(i-1)*Math.min(w*.208,156);
     label(start+(goal-start)*mix,(h*.39)*(1-mix)+(Y-13)*mix,names[i],section===i?gold:ink);
   }
   items.push('<g opacity="'+reveal+'">');
   const path=data.map((p,i)=>(i?'L':'M')+X(p.T)+' '+y(p.log10N));
   curve(path.join(' '),gold);line(x,v,x,B,green,true);dot(x,v,gold);
   label(L,Y-45,'电子浓度  log₁₀(n₀ / cm⁻³)',ink,'start');
   label(R,Y-45,Math.round(s.eq.T)+' K',gold,'end');
   for(const t of [50,200,400,600,720])label(X(t),B+19,String(t));
   label(R,B+40,'温度 T (K)',ink,'end');
   label(w/2,B+67,['升温让更多施主释放电子。','施主几乎都已电离，电子浓度变化很小。','硅自身产生的电子和空穴越来越多。'][section]);
   label(w/2,B+92,'温区之间逐渐过渡，虚线仅作示意。',green);items.push('</g>');
 }else{
   const r=s.recomb,len=r.L_um,extent=Math.max(r.xMax_um,1.5*len),end=L+W*len/extent;
   const progress=still||id==='rec-6'?1:clamp(u/.6);
   const x=L+(end-L)*progress,y=B-H*Math.exp(-progress);
   const c=r.minoritySymbol==='p'?coral:gold;
   label(L,Y-28,'左端持续注入',ink,'start');
   label(R,Y-28,'过剩少子浓度（归一化）',ink,'end');
   const path=Array.from({length:121},(_,i)=>(i?'L':'M')+(L+W*i/120)+' '+(B-H*Math.exp(-extent*i/120/len)));
   curve(path.join(' '),c);dot(x,y,c);
   line(L,y,x,y,ink,true);line(x,y,x,B,ink,true);
   label(L-5,Y+4,'100%',ink,'end');
   label(L-5,y+4,Math.round(100*Math.exp(-progress))+'%',c,'end');
   label(L,B+17,'0');label(R,B+17,'距离 x (μm)',ink,'end');
   if(progress>=1){
     const k=still||id==='rec-6'?1:clamp((u-.60)/.23),e=L+(end-L)*k;
     line(L,B+34,e,B+34,green);for(const a of [L,e])line(a,B+27,a,B+41,green);
     if(k>.98)label((L+end)/2,B+58,r.lengthSymbol+' = '+len.toFixed(1)+' μm',green);
   }
   label(w/2,B+88,progress<1?'沿着晶体，看多出来的少子怎样减少。':'从左端到浓度降为 1/e 的位置，正好是一个扩散长度。');
 }
 return items.join('');
}
