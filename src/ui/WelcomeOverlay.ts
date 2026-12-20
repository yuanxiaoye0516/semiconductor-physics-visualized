import {portrait} from './SiliconPortrait';
import { DirectorPlayer } from '../director/DirectorPlayer';
import type { ChapterId } from '../director/DirectorTypes';

export interface WelcomeOverlayCallbacks {
  onStartTour: (chapterId: ChapterId, localTimeSec: number) => void;
  onOpenChapterMap: () => void;
  onEnterFreeDirect: () => void;
}

export class WelcomeOverlay {
  private dispose?:()=>void;
  private el: HTMLElement;
  private cb: WelcomeOverlayCallbacks;

  constructor(container: HTMLElement, cb: WelcomeOverlayCallbacks) {
    this.cb = cb;
    const el = document.createElement('div');
    el.id = 'welcome-overlay';
    el.className = 'welcome-overlay hidden';
    container.appendChild(el);
    this.el = el;
  }

  private render(): void {
    const saved = DirectorPlayer.loadSavedProgress();
    const hasSaved = Boolean(saved && (saved.chapterId !== 'prologue' || saved.localTimeSec > 2));

    this.el.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'welcome-card';

    const title = document.createElement('h1');
    title.className = 'welcome-title';
    title.textContent = '半导体';

    const actions = document.createElement('div');
    actions.className = 'welcome-actions';

    if (hasSaved && saved) {
      const btnCont = document.createElement('button');
      btnCont.type = 'button';
      btnCont.id = 'btn-tour-continue';
      btnCont.className = 'welcome-btn primary';
      btnCont.textContent = `继续上次（${DirectorPlayer.formatClock(saved.localTimeSec)}）`;
      btnCont.addEventListener('click', () => {
        this.hide();
        this.cb.onStartTour(saved.chapterId, saved.localTimeSec);
      });

      const btnRestart = document.createElement('button');
      btnRestart.type = 'button';
      btnRestart.id = 'btn-tour-start';
      btnRestart.className = 'welcome-btn';
      btnRestart.textContent = '从头看';
      btnRestart.addEventListener('click', () => {
        this.hide();
        this.cb.onStartTour('prologue', 0);
      });
      actions.append(btnCont, btnRestart);
    } else {
      const btnFollow = document.createElement('button');
      btnFollow.type = 'button';
      btnFollow.id = 'btn-tour-start';
      btnFollow.className = 'welcome-btn primary';
      btnFollow.textContent = '开始观看　▷';
      btnFollow.addEventListener('click', () => {
        this.hide();
        this.cb.onStartTour('prologue', 0);
      });
      actions.appendChild(btnFollow);
    }

    const btnTry = document.createElement('button');
    btnTry.type = 'button';
    btnTry.id = 'btn-welcome-try';
    btnTry.className = 'welcome-btn';
    btnTry.textContent = '选择章节';
    btnTry.addEventListener('click', () => {
      this.cb.onOpenChapterMap();
    });
    actions.appendChild(btnTry);

    const directLink = document.createElement('button');
    directLink.type = 'button';
    directLink.id = 'btn-enter-free-direct';
    directLink.className = 'welcome-direct-link';
    directLink.textContent = '自由探索　→';
    directLink.addEventListener('click', () => {
      this.hide();
      this.cb.onEnterFreeDirect();
    });

    actions.append(directLink);
    card.append(title,actions);
    this.el.appendChild(card);
  }

  show(): void {
    this.dispose?.();
    this.render();
    this.dispose=portrait(this.el);
    this.el.classList.remove('hidden');
  }

  hide(): void {
    if(this.isVisible()&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const fade=this.el.animate([{opacity:1},{opacity:0}],{duration:780,easing:'ease-in-out'});
      this.el.inert=true;
      this.el.style.pointerEvents='none';
      fade.onfinish=()=>{
        this.dispose?.();this.dispose=undefined;
        this.el.classList.add('hidden');this.el.inert=false;this.el.style.pointerEvents='';
      };
      return;
    }
    this.dispose?.();this.dispose=undefined;
    this.el.classList.add('hidden');
  }

  isVisible(): boolean {
    return !this.el.classList.contains('hidden');
  }
}
