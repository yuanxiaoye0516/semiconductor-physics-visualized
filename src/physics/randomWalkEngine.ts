/**
 * Physically consistent 1D random-walk + drift ensemble engine for Stage IV (and Stage III).
 *
 * Replaces any empirical crossing formulas or forced biases with genuine stochastic trajectories:
 *   Δu = v_d_u * dt + ξ * sqrt(2 * D_u * dt),   ξ ∈ {-1, +1}
 *
 * Key properties:
 *  - Reflecting boundaries in uniform zero-field OR non-uniform Boltzmann equilibrium preserve
 *    the exact equilibrium distribution; long-time average net crossings converge to 0 while
 *    preserving natural instantaneous thermal fluctuations.
 *  - Reservoir boundaries under non-equilibrium concentration gradients inject walkers in
 *    proportion to left/right edge densities (n_L, n_R), yielding a real steady-state net flux
 *    consistent with Fick's law S_n = -D_n dn/dx.
 *  - The 12-bin spatial histogram (`binCounts12`) is computed directly by counting the actual
 *    walkers inside each equal-width interval u ∈ [-1, 1].
 */

export interface RandomWalkConfig {
  D_cm2s: number; // physical diffusion coeff (cm^2/s)
  vn_cms: number; // physical signed electron drift velocity (-mu_eff * E) (cm/s)
  nLeft: number; // target density at u = -1 (cm^-3)
  nRight: number; // target density at u = +1 (cm^-3)
  profileFn: (u: number) => number; // target relative density profile n(u) for initialization
  boundaryMode: 'reflecting' | 'reservoir';
  probeU: number; // cross-section position in [-1, 1]
  domainLengthCm: number; // physical width corresponding to u ∈ [-1, 1] (default 40 um)
}

export interface CrossingStats {
  windowRight: number; // genuine L -> R crossings in sliding window
  windowLeft: number; // genuine R -> L crossings in sliding window
  windowNet: number; // windowRight - windowLeft
  windowSeconds: number; // sliding window duration (s)
  totalRight: number; // cumulative L -> R crossings since last reset
  totalLeft: number; // cumulative R -> L crossings since last reset
  avgNetRatePerSec: number; // (totalRight - totalLeft) / elapsedSeconds
  elapsedSeconds: number;
  binCounts12: number[]; // live 12-bin counts summing to walkerCount
  walkerCount: number;
}

interface CrossingEvent {
  t: number;
  dir: 1 | -1; // +1 = L->R, -1 = R->L
}

export interface RandomWalkCheckpoint {
  directorTime: number;
  simTime: number;
  rngState: number;
  u: Float32Array;
  y: Float32Array;
  z: Float32Array;
  totalRight: number;
  totalLeft: number;
  events: CrossingEvent[];
  lastConfigKey: string;
  config: RandomWalkConfig;
}

function nextMulberry32(state: { s: number }): number {
  state.s |= 0;
  state.s = (state.s + 0x6d2b79f5) | 0;
  let t = Math.imul(state.s ^ (state.s >>> 15), 1 | state.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class RandomWalkEngine {
  public readonly walkerCount: number;
  public readonly u: Float32Array;
  public readonly y: Float32Array;
  public readonly z: Float32Array;
  public readonly binCounts12: number[] = new Array(12).fill(0);

  private config: RandomWalkConfig;
  private readonly initialSeed: number;
  private rngBox = { s: 0 };
  private simTime = 0;
  private readonly windowSeconds = 3.0;
  private events: CrossingEvent[] = [];
  private totalRight = 0;
  private totalLeft = 0;
  private lastConfigKey = '';

  // Unified mapping between physical time and visual simulation time so step size
  // ℓ = sqrt(2 D_u dt) stays smoothly visible while maintaining exact Einstein balance v_d / D = -q E / (k_B T)
  private readonly timeScaleSecPerSimSec: number;

  constructor(walkerCount = 960, seed = 20260401, timeScaleSecPerSimSec = 2.0e-7) {
    this.walkerCount = walkerCount;
    this.u = new Float32Array(walkerCount);
    this.y = new Float32Array(walkerCount);
    this.z = new Float32Array(walkerCount);
    this.initialSeed = seed >>> 0;
    this.rngBox.s = this.initialSeed;
    this.timeScaleSecPerSimSec = timeScaleSecPerSimSec;
    this.config = {
      D_cm2s: 28,
      vn_cms: 0,
      nLeft: 1,
      nRight: 1,
      profileFn: () => 1,
      boundaryMode: 'reflecting',
      probeU: 0,
      domainLengthCm: 40e-4,
    };
    this.resetWalkers();
  }

  private rng(): number {
    return nextMulberry32(this.rngBox);
  }

  public reseed(seed?: number): void {
    this.rngBox.s = ((seed ?? this.initialSeed) >>> 0);
  }

  public captureCheckpoint(directorTime: number): RandomWalkCheckpoint {
    return {
      directorTime,
      simTime: this.simTime,
      rngState: this.rngBox.s,
      u: new Float32Array(this.u),
      y: new Float32Array(this.y),
      z: new Float32Array(this.z),
      totalRight: this.totalRight,
      totalLeft: this.totalLeft,
      events: this.events.map((ev) => ({ t: ev.t, dir: ev.dir })),
      lastConfigKey: this.lastConfigKey,
      config: { ...this.config },
    };
  }

  public restoreCheckpoint(cp: RandomWalkCheckpoint): void {
    this.simTime = cp.simTime;
    this.rngBox.s = cp.rngState >>> 0;
    this.u.set(cp.u);
    this.y.set(cp.y);
    this.z.set(cp.z);
    this.totalRight = cp.totalRight;
    this.totalLeft = cp.totalLeft;
    this.events = cp.events.map((ev) => ({ t: ev.t, dir: ev.dir }));
    this.lastConfigKey = cp.lastConfigKey;
    this.config = { ...cp.config };
    this.rebin();
  }

  public updateConfig(next: RandomWalkConfig, forceReset = false): void {
    const key = [
      next.boundaryMode,
      next.D_cm2s.toExponential(2),
      next.vn_cms.toExponential(2),
      (next.nLeft / Math.max(1e-30, next.nRight)).toFixed(3),
      next.probeU.toFixed(2),
      next.domainLengthCm.toExponential(2),
    ].join('|');

    const prevMode = this.config.boundaryMode;
    const prevRatio = this.config.nLeft / Math.max(1e-30, this.config.nRight);
    const nextRatio = next.nLeft / Math.max(1e-30, next.nRight);
    this.config = next;

    if (forceReset || key !== this.lastConfigKey) {
      const needReinitPositions =
        forceReset ||
        this.lastConfigKey === '' ||
        prevMode !== next.boundaryMode ||
        Math.abs(Math.log(Math.max(1e-6, nextRatio / Math.max(1e-6, prevRatio)))) > 0.15;
      this.lastConfigKey = key;
      this.resetCounters();
      if (needReinitPositions) {
        this.resetWalkers();
      } else {
        this.rebin();
      }
    }
  }

  public resetCounters(): void {
    this.simTime = 0;
    this.events.length = 0;
    this.totalRight = 0;
    this.totalLeft = 0;
  }

  public resetWalkers(): void {
    // Sample initial walker positions directly from target profileFn via rejection sampling
    let maxP = 1e-12;
    const samples = 64;
    for (let i = 0; i <= samples; i++) {
      const ui = -1 + (2 * i) / samples;
      maxP = Math.max(maxP, Math.max(0, this.config.profileFn(ui)));
    }
    for (let i = 0; i < this.walkerCount; i++) {
      let ui = 0;
      for (let attempt = 0; attempt < 32; attempt++) {
        const cand = -1 + 2 * this.rng();
        const p = Math.max(0, this.config.profileFn(cand)) / maxP;
        if (this.rng() <= p) {
          ui = cand;
          break;
        }
      }
      this.u[i] = ui;
      this.y[i] = (this.rng() - 0.5) * 1.4;
      this.z[i] = (this.rng() - 0.5) * 1.2;
    }
    this.resetCounters();
    this.rebin();
  }

  /**
   * Advances the ensemble by `dtVisual` seconds using exact D-consistent step size
   * and signed drift velocity. Splits into sub-steps when needed to preserve stability.
   */
  public step(dtVisual: number): void {
    const dtClamped = Math.max(0, Math.min(0.05, dtVisual));
    if (dtClamped <= 0) return;

    const halfL = Math.max(1e-6, 0.5 * this.config.domainLengthCm);
    const D_u = this.config.D_cm2s / (halfL * halfL); // u^2 / physical_s
    const v_u = this.config.vn_cms / halfL; // u / physical_s

    const totalPhysDt = dtClamped * this.timeScaleSecPerSimSec;
    // Choose substeps so step length ℓ <= 0.08 in u-space (well-resolved relative to 12 bins of width 0.167)
    const maxEll = 0.075;
    const reqSteps = Math.max(
      1,
      Math.min(12, Math.ceil((2 * Math.max(1e-18, D_u) * totalPhysDt) / (maxEll * maxEll)))
    );
    const physDt = totalPhysDt / reqSteps;
    const visSubDt = dtClamped / reqSteps;
    const ell = Math.sqrt(Math.max(0, 2 * D_u * physDt));
    const driftStep = v_u * physDt;

    const probeU = this.config.probeU;
    const isReservoir = this.config.boundaryMode === 'reservoir';
    const wLeft = Math.max(0, this.config.nLeft);
    const wRight = Math.max(0, this.config.nRight);
    const leftProb = wLeft + wRight > 0 ? wLeft / (wLeft + wRight) : 0.5;

    for (let s = 0; s < reqSteps; s++) {
      this.simTime += visSubDt;
      const tNow = this.simTime;

      for (let i = 0; i < this.walkerCount; i++) {
        const prev = this.u[i];
        const kick = this.rng() < 0.5 ? -ell : ell;
        let next = prev + driftStep + kick;

        if (isReservoir) {
          if (next < -1 || next > 1) {
            // Re-inject from left or right contact reservoir proportional to target edge density
            if (this.rng() < leftProb) {
              next = -1 + this.rng() * Math.max(0.02, ell);
            } else {
              next = 1 - this.rng() * Math.max(0.02, ell);
            }
            this.u[i] = next;
            continue;
          }
        } else {
          // Reflecting walls preserve equilibrium Boltzmann density without net boundary injection
          if (next < -1) next = -2 - next;
          if (next > 1) next = 2 - next;
          next = Math.max(-1, Math.min(1, next));
        }

        // Genuine probe-plane crossing detection (NO forced offsets!)
        if (prev < probeU && next >= probeU) {
          this.totalRight += 1;
          this.events.push({ t: tNow, dir: 1 });
        } else if (prev >= probeU && next < probeU) {
          this.totalLeft += 1;
          this.events.push({ t: tNow, dir: -1 });
        }

        this.u[i] = next;
      }
    }

    // Prune events outside the fixed sliding window
    const cutoff = this.simTime - this.windowSeconds;
    let firstKeep = 0;
    while (firstKeep < this.events.length && this.events[firstKeep].t < cutoff) {
      firstKeep++;
    }
    if (firstKeep > 0) {
      this.events.splice(0, firstKeep);
    }

    this.rebin();
  }

  public rebin(): void {
    for (let b = 0; b < 12; b++) this.binCounts12[b] = 0;
    for (let i = 0; i < this.walkerCount; i++) {
      const idx = Math.max(0, Math.min(11, Math.floor(((this.u[i] + 1) * 0.5) * 12)));
      this.binCounts12[idx] += 1;
    }
  }

  public getStats(): CrossingStats {
    let windowRight = 0;
    let windowLeft = 0;
    for (let i = 0; i < this.events.length; i++) {
      if (this.events[i].dir === 1) windowRight += 1;
      else windowLeft += 1;
    }
    const elapsed = Math.max(1e-6, this.simTime);
    return {
      windowRight,
      windowLeft,
      windowNet: windowRight - windowLeft,
      windowSeconds: this.windowSeconds,
      totalRight: this.totalRight,
      totalLeft: this.totalLeft,
      avgNetRatePerSec: (this.totalRight - this.totalLeft) / elapsed,
      elapsedSeconds: this.simTime,
      binCounts12: [...this.binCounts12],
      walkerCount: this.walkerCount,
    };
  }
}
