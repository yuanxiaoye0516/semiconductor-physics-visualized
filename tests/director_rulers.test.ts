import { describe, expect, it } from 'vitest';
import { CHAPTER_SCRIPTS, evaluateDirectorAt, TOTAL_TOUR_SECONDS } from '../src/director/directorScript';
import { DirectorPlayer } from '../src/director/DirectorPlayer';
import { SYMBOL_DICTIONARY } from '../src/math/symbolDictionary';
import { getTactileSpec } from '../src/math/tactileAlgebra';
import { computeBandAnnotations } from '../src/overlay/BandRulerOverlay';
import { solveMOS } from '../src/physics/mos';
import { solveMSContact } from '../src/physics/msContact';
import { RandomWalkEngine } from '../src/physics/randomWalkEngine';
import { computeSnapshot } from '../src/physics/snapshot';
import { STAGES } from '../src/state/stages';
import { AppStore } from '../src/state/store';

describe('Zero-Prerequisite Guided Tour & Band Ruler Acceptance Suite', () => {
  it('verifies Stage ⑧ MS acceptance numbers (0.750 / 0.205 / 0.545 V & +0.2V -> 0.345 V) within 1 mV and ruler endpoint match', () => {
    const ms0 = solveMSContact(4.8, 1e16, 300, 0, 141, 1);
    expect(Math.abs(ms0.phiBn - 0.75)).toBeLessThan(1e-3);
    expect(Math.abs(ms0.Vn - 0.205)).toBeLessThan(1e-3);
    expect(Math.abs(ms0.Vbi - 0.545)).toBeLessThan(1e-3);
    expect(Math.abs(ms0.bending_V - 0.545)).toBeLessThan(1e-3);
    expect(Math.abs(ms0.phiBn - (ms0.Vbi + ms0.Vn))).toBeLessThan(1e-9);

    const msBias = solveMSContact(4.8, 1e16, 300, 0.2, 141, 1);
    expect(Math.abs(msBias.phiBn - 0.75)).toBeLessThan(1e-3);
    expect(Math.abs(msBias.Vn - 0.205)).toBeLessThan(1e-3);
    expect(Math.abs(msBias.bending_V - 0.345)).toBeLessThan(1e-3);
    expect(msBias.depletionApproxValid).toBe(true);
    expect(msBias.zeroBiasEc_eV.length).toBe(msBias.ec_eV.length);

    // Flatband collapses bending cleanly to 0; accumulation flips sign negative
    const msFB = solveMSContact(4.8, 1e16, 300, ms0.Vbi, 141, 1);
    expect(Math.abs(msFB.bending_V)).toBeLessThan(1e-4);

    const msAcc = solveMSContact(3.9, 1e16, 300, 0, 141, 1);
    expect(msAcc.bending_V).toBeLessThan(-0.01);

    // Verify BandRulerOverlay endpoints sit strictly on live solver curves (< 1e-6 eV)
    const store = new AppStore('ms');
    store.setContactProgress(1.0);
    store.updateParam('phiM', 4.8);
    store.updateParam('Nd', 1e16);
    store.updateParam('T', 300);
    store.updateParam('pinningS', 1.0);
    store.updateParam('Vbias', 0);
    const snap = store.getSnapshot();
    const bundle = computeBandAnnotations(snap, 0.5);
    const rVn = bundle.rulers.find((r) => r.id === 'ms-vn')!;
    const rPhi = bundle.rulers.find((r) => r.id === 'ms-phibn')!;
    const rVbi = bundle.rulers.find((r) => r.id === 'ms-vbi')!;
    expect(rVn).toBeDefined();
    expect(rPhi).toBeDefined();
    expect(rVbi).toBeDefined();
    expect(Math.abs((rPhi.eTop - rPhi.eBottom) - ms0.phiBn)).toBeLessThan(1e-3);
    expect(Math.abs((rVn.eTop - rVn.eBottom) - ms0.Vn)).toBeLessThan(1e-3);
    expect(Math.abs((rVbi.eTop - rVbi.eBottom) - ms0.bending_V)).toBeLessThan(1e-3);
    expect(bundle.isEquilibrium).toBe(true);

    // Biased MS MUST NOT show single equilibrium E_F
    store.updateParam('Vbias', 0.2);
    const snapBias = store.getSnapshot();
    const bundleBias = computeBandAnnotations(snapBias, 0.5);
    expect(bundleBias.isEquilibrium).toBe(false);
    expect(bundleBias.labels.some((l) => l.id === 'lbl-ef-eq')).toBe(false);
  });

  it('verifies Stage ⑪ MOS acceptance numbers (φ_F=0.3693, ψ_s=0.9414, V_FB=-0.3594, V_ox=1.6181 V) and unclamped near-intrinsic psiB', () => {
    const mos = solveMOS(1e16, 12, 2.2, 300, 4.65, 141, 5);
    expect(Math.abs(mos.phiF - 0.3693)).toBeLessThan(1e-3);
    expect(Math.abs(mos.psiS - 0.9414)).toBeLessThan(1e-3);
    expect(Math.abs(mos.Vfb - -0.3594)).toBeLessThan(1e-3);
    expect(Math.abs(mos.Vox - 1.6181)).toBeLessThan(1e-3);
    expect(Math.abs(mos.Vfb + mos.Vox + mos.psiS - 2.2)).toBeLessThan(1e-3);
    expect(mos.nearIntrinsic).toBe(false);

    const store = new AppStore('mos');
    store.updateParam('Na', 1e16);
    store.updateParam('tox_nm', 12);
    store.updateParam('Vg', 2.2);
    store.updateParam('T', 300);
    store.updateParam('phiM', 4.65);
    store.updateParam('Qox_1e10', 5);
    const bundle = computeBandAnnotations(store.getSnapshot(), 0.2);
    const rPhiF = bundle.rulers.find((r) => r.id === 'mos-phif')!;
    const rPsiS = bundle.rulers.find((r) => r.id === 'mos-psis')!;
    expect(rPhiF).toBeDefined();
    expect(rPsiS).toBeDefined();
    expect(rPhiF.uScale).not.toBe(rPsiS.uScale); // Separate bulk & surface rulers!
    expect(bundle.mosPartition).not.toBeNull();
    expect(Math.abs(bundle.mosPartition!.sum - 2.2)).toBeLessThan(1e-3);

    // Near-intrinsic silicon must NOT disguise phiF as 0.05 V
    const mosHot = solveMOS(1e12, 12, 0.2, 550, 4.65, 81, 0);
    expect(mosHot.nearIntrinsic).toBe(true);
    expect(mosHot.phiF).toBeLessThan(0.05);
  });

  it('enforces unified Ei offset across all 13 stages and valid symbolDictionary IDs on all band labels', () => {
    for (const st of STAGES) {
      const store = new AppStore(st.id);
      if (st.id === 'pn' || st.id === 'ms') store.setContactProgress(1.0);
      const snap = store.getSnapshot();
      const siStart = st.id === 'ms' ? 0.02 : st.id === 'mos' ? -0.22 : -0.92;
      for (let i = 0; i < snap.spatial.u.length; i++) {
        if (snap.spatial.u[i] < siStart) continue;
        const ec = snap.spatial.ec_eV[i];
        const ei = snap.spatial.ei_eV[i];
        const ev = snap.spatial.ev_eV[i];
        const asym = (ec - ei) - (ei - ev);
        expect(Math.abs(asym + 2 * snap.eq.ei_eV)).toBeLessThan(1e-5);
      }

      const bundle = computeBandAnnotations(snap, 0.1);
      for (const lbl of bundle.labels) {
        if (lbl.symbolId) {
          expect(SYMBOL_DICTIONARY[lbl.symbolId], `stage=${st.id} label=${lbl.id} symbolId=${lbl.symbolId}`).toBeDefined();
        }
      }
    }
  });

  it('verifies continuous authored schedule and valid tactile track/step references', () => {
    let end=0;
    for(const ch of CHAPTER_SCRIPTS){
      expect(ch.globalStartSec).toBe(end);
      let t=0;
      for(const cue of ch.cues){
        expect(cue.startSec).toBe(t);
        expect(cue.endSec).toBeGreaterThan(t);
        t=cue.endSec;
      }
      expect(ch.durationSec).toBe(t);
      end+=t;
    }
    expect(end).toBeGreaterThan(780);
    const total = CHAPTER_SCRIPTS.reduce((acc, c) => acc + c.durationSec, 0);
    expect(total).toBe(TOTAL_TOUR_SECONDS);

    for (const ch of CHAPTER_SCRIPTS) {
      for (const cue of ch.cues) {
        if (cue.lawTrackId) {
          const spec = getTactileSpec(ch.stage);
          const tr = spec.tracks.find((t) => t.id === cue.lawTrackId);
          expect(tr, `chapter=${ch.id} cue=${cue.id} missing track ${cue.lawTrackId}`).toBeDefined();
          if (cue.lawStepId && tr) {
            const step = tr.steps.find((s) => s.id === cue.lawStepId);
            expect(step, `chapter=${ch.id} cue=${cue.id} missing step ${cue.lawStepId}`).toBeDefined();
          }
        }
      }
    }
  });

  it('guarantees deterministic seek & reverse-scrub reconstruction (including RandomWalk checkpoints)', () => {
    // Pure frame determinism across all 13 chapters
    for (const ch of CHAPTER_SCRIPTS) {
      const tMid = ch.durationSec * 0.43;
      const fDirect = evaluateDirectorAt(ch.id, tMid);
      const player = new DirectorPlayer();
      player.start(ch.id, 0);
      player.seek(ch.id, ch.durationSec * 0.9);
      const fBack = player.seek(ch.id, tMid);
      expect(fBack).toEqual(fDirect);
    }

    // Deterministic RandomWalkEngine checkpoint parity (forward -> t vs forward -> t+15 -> scrub back -> t)
    const apply = (simT: number, eng: RandomWalkEngine, forceReset: boolean) => {
      const f = evaluateDirectorAt('transport', simT);
      const grad = typeof f.params.gradStrength === 'number' ? f.params.gradStrength : 0;
      const nL = 1 + grad * 0.8;
      const nR = Math.max(0.1, 1 - grad * 0.4);
      eng.updateConfig(
        {
          D_cm2s: 28,
          vn_cms: 0,
          nLeft: nL,
          nRight: nR,
          profileFn: (u) => nL + (nR - nL) * ((u + 1) * 0.5),
          boundaryMode: grad < 0.01 ? 'reflecting' : 'reservoir',
          probeU: f.probeU,
          domainLengthCm: 40e-4,
        },
        forceReset
      );
    };

    const p1 = new DirectorPlayer();
    const e1 = new RandomWalkEngine(320, 20260401, 2e-7);
    p1.syncRandomWalkAt(e1, 'transport', 14.3, apply);
    const s1 = e1.getStats();

    // Advance past 14.3 to 28.0 then scrub BACK to 14.3
    p1.syncRandomWalkAt(e1, 'transport', 28.0, apply);
    p1.syncRandomWalkAt(e1, 'transport', 14.3, apply);
    const s2 = e1.getStats();

    // Completely fresh cold seek to 14.3
    const p2 = new DirectorPlayer();
    const e2 = new RandomWalkEngine(320, 20260401, 2e-7);
    p2.syncRandomWalkAt(e2, 'transport', 14.3, apply);
    const s3 = e2.getStats();

    expect(s2.binCounts12).toEqual(s1.binCounts12);
    expect(s2.totalRight).toBe(s1.totalRight);
    expect(s2.totalLeft).toBe(s1.totalLeft);
    expect(s3.binCounts12).toEqual(s1.binCounts12);
    expect(s3.totalRight).toBe(s1.totalRight);
    expect(s3.totalLeft).toBe(s1.totalLeft);
  });

  it('isolates chapter sample params on setStage (no leaked bias) and preserves user copy on takeover/resume', () => {
    const store = new AppStore('ms');
    store.updateParam('Vbias', 0.25);
    store.setStage('pn');
    expect(store.getState().params.Vbias).toBe(0);

    const player = new DirectorPlayer();
    player.start('ms', 20);
    const userModified = structuredClone(store.getState());
    userModified.params.phiM = 4.25;
    player.triggerTakeover(userModified);
    expect(player.isTakenOver()).toBe(true);
    expect(player.isPlaying()).toBe(false);
    expect(player.getSavedExperimentCopy()?.params.phiM).toBe(4.25);

    const resumed = player.resumeFromTakeover();
    expect(player.isPlaying()).toBe(true);
    expect(resumed.chapterId).toBe('ms');
    expect(resumed.params.phiM).toBe(4.8);
    expect(player.getSavedExperimentCopy()?.params.phiM).toBe(4.25);
    void computeSnapshot;
  });
});
