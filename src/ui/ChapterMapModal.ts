import { getChapterScript } from '../director/directorScript';
import { STAGES } from '../state/stages';
import type { StageId } from '../state/types';

export interface ChapterMapCallbacks {
  onTryStage: (stage: StageId) => void;
  onWatchChapter: (stage: StageId) => void;
  onEnterCurrentDirect: () => void;
}

export class ChapterMapModal {
  private el: HTMLElement;
  private cb: ChapterMapCallbacks;

  constructor(container: HTMLElement, cb: ChapterMapCallbacks) {
    this.cb = cb;
    const el = document.createElement('div');
    el.id = 'chapter-map-modal';
    el.className = 'modal-backdrop hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '章节现象地图');
    el.addEventListener('click', (e) => {
      if (e.target === el) this.hide();
    });
    container.appendChild(el);
    this.el = el;
    this.render();
  }

  private render(): void {
    const titles = ['硅晶格','掺杂','漂移','扩散','产生与复合','PN 结','双极型晶体管','金属与硅','结型场效应管','金属栅场效应管','MOS 电容','MOSFET','太阳电池'];
    const lines = ['一个空位，怎样在晶格中移动？','一个原子的差别，改变了谁在导电。','电场不断加速电子，速度却有上限。','每一步都随机，为什么会有方向？','光熄灭后，载流子还能走多远？','两块硅相接，电场从哪里来？','能穿过薄薄基区的电子有多少？','从硅内部走向金属，要跨过多高的势垒？','用电场改变一条通道的宽度。','换掉栅极，通道还能导电吗？','隔着绝缘层，电荷怎样重新排列？','沟道在漏端夹断，电流为何还在？','一束光，怎样为电路供能？'];
    this.el.innerHTML = `<div class="atlas"><header>硅的十三幕<button id="btn-close-chapter-map" aria-label="关闭">×</button></header>
      <nav></nav><article><small></small><h2></h2><p></p><footer><button>进入实验 ↗</button><button>▷ 观看</button></footer></article></div>`;
    const nav = this.el.querySelector('nav')!;
    const detail = this.el.querySelector('article')!;
    let selected = 0;
    const select = (i:number) => {
      selected=i;
      const ch=getChapterScript(STAGES[i].id);
      Array.from(nav.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      detail.querySelector('small')!.textContent = String(i+1).padStart(2,'0')+'   /   '+(i<5?'载流子':i<8?'结与势垒':i<12?'电场控制':'光与电');
      detail.querySelector('h2')!.textContent=titles[i];
      detail.querySelector('p')!.textContent=lines[i];
      detail.querySelectorAll('button')[1].textContent='▷ 观看  '+ch.durationSec+' s';
    };
    STAGES.forEach((st,i)=>{
      const b=document.createElement('button');
      b.dataset.stage=st.id;
      b.innerHTML='<span>'+String(i+1).padStart(2,'0')+'</span>'+titles[i];
      b.onclick=()=>select(i);
      b.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault();const j=(i+(e.key==='ArrowDown'?1:12))%13;select(j);(nav.children[j] as HTMLElement).focus();
      }};
      nav.append(b);
    });
    select(0);
    this.el.querySelector('header button')!.addEventListener('click',()=>this.hide());
    detail.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
      this.hide(); if(i)this.cb.onWatchChapter(STAGES[selected].id);else this.cb.onTryStage(STAGES[selected].id);
    });
  }

  show(): void {
    this.el.classList.remove('hidden');
  }

  hide(): void {
    this.el.classList.add('hidden');
  }

  isVisible(): boolean {
    return !this.el.classList.contains('hidden');
  }
}
