export type HintId = 'orbit' | 'zoom' | 'handle' | 'level' | 'timeline';

interface HintDef {
  id: HintId;
  text: string;
  anchorClass: string;
}

const HINTS: HintDef[] = [
  { id: 'orbit', text: '拖动空白转动视角', anchorClass: 'hint-orbit' },
  { id: 'zoom', text: '滚轮或双指缩放切换晶格 / 晶体 / 法则环', anchorClass: 'hint-zoom' },
  { id: 'handle', text: '拖动发光把手改变实验条件', anchorClass: 'hint-handle' },
  { id: 'level', text: '点能级文字查看物理含义', anchorClass: 'hint-level' },
  { id: 'timeline', text: '拖时间轴可随时暂停或回看', anchorClass: 'hint-timeline' },
];

const STORAGE_KEY = 'semi_hints_v1';

export class OnboardingHints {
  private el: HTMLElement;
  private completed = new Set<HintId>();
  private skipped = false;
  private activeHint: HintId | null = null;

  constructor(container: HTMLElement) {
    this.load();
    const el = document.createElement('div');
    el.id = 'onboarding-hint-chip';
    el.className = 'onboarding-hint-chip hidden';
    container.appendChild(el);
    this.el = el;
  }

  private load(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { completed?: HintId[]; skipped?: boolean };
      if (Array.isArray(parsed.completed)) {
        parsed.completed.forEach((h) => this.completed.add(h));
      }
      this.skipped = Boolean(parsed.skipped);
    } catch {
      // ignore
    }
  }

  private save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ completed: [...this.completed], skipped: this.skipped })
      );
    } catch {
      // ignore
    }
  }

  complete(id: HintId): void {
    if (this.completed.has(id)) return;
    this.completed.add(id);
    this.save();
    if (this.activeHint === id) {
      this.activeHint = null;
      this.el.classList.add('hidden');
    }
  }

  skipAll(): void {
    this.skipped = true;
    this.activeHint = null;
    this.save();
    this.el.classList.add('hidden');
  }

  replay(): void {
    this.skipped = false;
    this.completed.clear();
    this.activeHint = null;
    this.save();
    this.showNext(true);
  }

  showNext(enabled: boolean): void {
    if (!enabled || this.skipped) {
      this.el.classList.add('hidden');
      return;
    }
    const next = HINTS.find((h) => !this.completed.has(h.id));
    if (!next) {
      this.activeHint = null;
      this.el.classList.add('hidden');
      return;
    }
    if (this.activeHint === next.id && !this.el.classList.contains('hidden')) return;
    this.activeHint = next.id;
    this.el.className = `onboarding-hint-chip ${next.anchorClass}`;
    this.el.innerHTML = '';

    const txt = document.createElement('span');
    txt.textContent = next.text;

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'hint-skip-btn';
    skip.textContent = '跳过提示';
    skip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skipAll();
    });

    this.el.append(txt, skip);
  }

  hide(): void {
    this.el.classList.add('hidden');
  }
}
