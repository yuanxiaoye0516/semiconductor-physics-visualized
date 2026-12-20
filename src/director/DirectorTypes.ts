import type { AppParams, StageId } from '../state/types';

export type ChapterId = 'prologue' | StageId | 'epilogue';

export type DirectorOverlayMode =
  | 'none'
  | 'prologue-circuit'
  | 'epilogue-return'
  | 'drift-trajectory'
  | 'recomb-trap'
  | 'mesfet-ghost-outline'
  | 'solar-meter-short'
  | 'solar-meter-open'
  | 'solar-meter-load';

export interface DirectorCameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface DirectorCue {
  id: string;
  startSec: number;
  endSec: number;
  phase: '晶格' | '晶体' | '量' | '量一' | '量二' | '式' | '验' | '对照' | '转场' | '回环' | '序幕' | '尾声';
  zoomScale: number;
  emergenceT?: number | [number, number];
  contactProgress?: number | [number, number];
  deviceGrowth?: number | [number, number];
  probeU?: number | [number, number];
  lampOn?: boolean;
  params?: Partial<AppParams>;
  paramRamps?: {
    [K in keyof AppParams]?: [number, number];
  };
  /** Optional dynamic solver hook for exact values like Stage IV cancelling field -D_n(dn/dx)/(n mu_n) */
  useExactCancelField?: boolean;
  lawTrackId?: string;
  lawStepId?: string;
  highlightRulers?: string[];
  highlightedTarget?: string | null;
  cameraPose?: DirectorCameraPose;
  badgeNote?: string | null;
  overlayMode?: DirectorOverlayMode;
  subtitle: string;
  silent?: boolean;
}

export interface ChapterScript {
  id: ChapterId;
  stage: StageId;
  num: string;
  title: string;
  globalStartSec: number;
  durationSec: number;
  baseParams: Partial<AppParams>;
  baseLampOn: boolean;
  baseContactProgress: number;
  cues: DirectorCue[];
}

export interface EvaluatedDirectorFrame {
  chapterId: ChapterId;
  chapterTitle: string;
  chapterNum: string;
  stage: StageId;
  localTimeSec: number;
  globalTimeSec: number;
  durationSec: number;
  cueId: string;
  phase: DirectorCue['phase'];
  zoomScale: number;
  emergenceT: number;
  contactProgress: number;
  deviceGrowth: number;
  probeU: number;
  lampOn: boolean;
  params: Partial<AppParams>;
  useExactCancelField: boolean;
  lawTrackId?: string;
  lawStepId?: string;
  highlightRulers: string[];
  highlightedTarget: string | null;
  cameraPose: DirectorCameraPose | null;
  badgeNote: string | null;
  overlayMode: DirectorOverlayMode;
  subtitle: string;
  silent: boolean;
}

export interface SavedTourProgress {
  chapterId: ChapterId;
  localTimeSec: number;
  updatedAt: number;
}
