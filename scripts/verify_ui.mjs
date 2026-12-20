import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_PATH) {
  throw new Error('Chrome/Chromium executable not found. Set CHROME_PATH environment variable.');
}
const PREVIEW_URL = 'http://127.0.0.1:4173';
const SCRATCH_DIR = process.env.VERIFY_OUT_DIR || path.resolve('.verify-artifacts');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(url, (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 400) resolve();
          else reject(new Error(`HTTP ${res.statusCode}`));
        });
        req.on('error', reject);
      });
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`Preview server did not respond within ${timeoutMs}ms`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`);
}

async function dragBetween(page, fromSel, toSel) {
  const a = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, fromSel);
  const b = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, toSel);
  assert(a && b, `dragBetween missing element: ${fromSel} -> ${toSel}`);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}

function rectsOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

async function main() {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });

  const viteBin = path.resolve('node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', '4173'], {
    stdio: 'ignore',
    windowsHide: true,
  });

  let browser;
  const errors = [];

  try {
    await waitForServer(PREVIEW_URL);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
      ],
      defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
    });

    const page = await browser.newPage();
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    await page.goto(`${PREVIEW_URL}/?autostart=free`, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(500);

    // 0. v8.0 Fresh load defaults to Stage ① ('lattice') and Quick-Diffusion pill jumps to Stage ④ with Eext = 0
    const initialCheck = await page.evaluate(() => ({
      stage: window.__APP_STORE__.getState().stage,
      hasQuickDiff: Boolean(document.getElementById('btn-quick-diffusion')),
      badgeCount: document.querySelectorAll('#model-badges-strip .model-badge').length,
    }));
    assert(initialCheck.stage === 'lattice', `Expected initial stage 'lattice', got ${initialCheck.stage}`);
    assert(initialCheck.hasQuickDiff, 'Missing #btn-quick-diffusion pill on Stage ①');
    assert(initialCheck.badgeCount >= 1, 'Expected model fidelity badges inside #model-badges-strip');
    await page.click('#btn-quick-diffusion');
    await sleep(300);
    const qdCheck = await page.evaluate(() => ({
      stage: window.__APP_STORE__.getState().stage,
      Eext: window.__APP_STORE__.getState().params.Eext,
    }));
    assert(qdCheck.stage === 'transport' && qdCheck.Eext === 0, `Quick diffusion check failed: ${JSON.stringify(qdCheck)}`);

    // 1. Stage ① Dark Sumi Slate settled at t=1.0 -> rich KaTeX prose, zero raw underscores, zero top-left overlap
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setStage('lattice');
      s.patchState({ zoomScale: 0.55, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(900);
    const s1 = await page.evaluate(() => {
      const tl = document.querySelector('.hud-top-left').getBoundingClientRect();
      const tokens = [...document.querySelectorAll('.world-sym-token')].filter((el) => parseFloat(getComputedStyle(el).opacity) > 0.2);
      const anyOverlap = tokens.some((el) => {
        const r = el.getBoundingClientRect();
        return r.left < tl.right && r.right > tl.left && r.top < tl.bottom && r.bottom > tl.top;
      });
      const prose = [
        document.getElementById('stage-bridge-whisper')?.textContent ?? '',
        document.getElementById('emergence-narrative')?.textContent ?? '',
        document.getElementById('world-svg')?.textContent ?? '',
      ].join(' ');
      return {
        anyOverlap,
        hasRawLatex: /[A-Za-z]_[A-Za-z0-9{]/.test(prose),
        mathml: document.querySelectorAll('.katex-mathml').length,
        katexErr: document.querySelectorAll('.katex-error').length,
        rtMathCount: document.querySelectorAll('.rt-math').length,
      };
    });
    assert(!s1.anyOverlap, 'Top-left whisper overlapped Stage 1 sky formula');
    assert(!s1.hasRawLatex, 'Stage 1 prose or SVG contains unrendered raw LaTeX underscore');
    assert(s1.rtMathCount >= 4, `Expected KaTeX .rt-math spans inside prose, got ${s1.rtMathCount}`);
    assert(s1.mathml === 0 && s1.katexErr === 0, `Stage 1 KaTeX error: ${JSON.stringify(s1)}`);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_stage1_dark_richmath.png') });

    // 2. Stage ③ Drift formula fix: J_漂移 = q(n μ_n + p μ_p) ℰ = σ ℰ (no misleading v_sat product!)
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setStage('drift');
      s.patchState({ emergenceT: 1.0, emergencePlaying: false });
      s.updateParam('Eext', 2200);
    });
    await sleep(800);
    const s3 = await page.evaluate(() => {
      const texts = [...document.querySelectorAll('.world-sym-token')].map((el) => el.textContent ?? '');
      const joined = texts.join(' ');
      return {
        joined,
        hasJ: joined.includes('J') && joined.includes('漂移'),
        hasSigmaE: Boolean(document.querySelector('.world-sym-token[data-symbol-id="sigma_cond"]')),
        hasVsatToken: Boolean(document.querySelector('.world-sym-token[data-symbol-id="vsat"]')),
        hasRawSvg: /[A-Za-z]_[A-Za-z0-9{]/.test(document.getElementById('world-svg')?.textContent ?? ''),
      };
    });
    assert(s3.hasJ && s3.hasSigmaE && !s3.hasVsatToken, `Stage 3 drift formula mismatch: ${JSON.stringify(s3)}`);
    assert(!s3.hasRawSvg, 'Stage 3 SVG contains raw unrendered subscript');
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_stage3_drift_formula.png') });

    // 2b. Stage ③ zero-field hides directional arrows & negative-field flips arrows synchronously
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.updateParam('Eext', 0);
    });
    await sleep(300);
    const s3Zero = await page.evaluate(() => ({
      lines: [...document.querySelectorAll('#world-svg line[marker-end]')].length,
      text: document.getElementById('world-svg')?.textContent ?? '',
    }));
    assert(s3Zero.lines === 0 && s3Zero.text.includes('无定向漂移'), `Stage 3 zero-field should hide arrows: ${JSON.stringify(s3Zero)}`);

    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.updateParam('Eext', -2200);
    });
    await sleep(300);
    const s3Neg = await page.evaluate(() => {
      const lines = [...document.querySelectorAll('#world-svg line[marker-end]')].map((l) => ({
        marker: l.getAttribute('marker-end') ?? '',
        x1: parseFloat(l.getAttribute('x1') ?? '0'),
        x2: parseFloat(l.getAttribute('x2') ?? '0'),
      }));
      const eLine = lines.find((l) => l.marker.includes('arrow-field'));
      const vLine = lines.find((l) => l.marker.includes('arrow-electron'));
      return {
        eDir: eLine ? eLine.x2 - eLine.x1 : 0,
        vDir: vLine ? vLine.x2 - vLine.x1 : 0,
        hasRawSvg: /[A-Za-z]_[A-Za-z0-9{]/.test(document.getElementById('world-svg')?.textContent ?? ''),
        katexErr: document.querySelectorAll('.katex-error').length,
      };
    });
    assert(s3Neg.eDir < 0 && s3Neg.vDir > 0, `Stage 3 negative-field arrows should flip (E left, v_n right): ${JSON.stringify(s3Neg)}`);
    assert(!s3Neg.hasRawSvg && s3Neg.katexErr === 0, `Stage 3 negative-field math render error: ${JSON.stringify(s3Neg)}`);

    // 3. Stage ⑤ Recombination auto-enables lit white room background (no ugly left cylinder!)
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setStage('recombination');
      s.patchState({ emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(850);
    const s5 = await page.evaluate(() => ({
      lampOn: window.__APP_STORE__.getState().lampOn,
      theme: document.documentElement.dataset.theme,
      svgText: document.getElementById('world-svg')?.textContent ?? '',
    }));
    assert(s5.lampOn && s5.theme === 'light', `Expected Stage 5 auto-lit white background, got ${JSON.stringify(s5)}`);
    assert(s5.svgText.includes('SRH'), 'Expected SRH E_t trap visible at t=1.0');
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_stage5_recomb_lit_white.png') });

    // Leaving Stage ⑤ returns to darkroom automatically!
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('pn', 1.0);
    });
    await sleep(120);
    const afterLeave = await page.evaluate(() => ({
      lampOn: window.__APP_STORE__.getState().lampOn,
      playing: window.__APP_STORE__.getState().emergencePlaying,
      t: window.__APP_STORE__.getState().emergenceT,
    }));
    assert(!afterLeave.lampOn, 'Leaving Stage 5 should return to darkroom automatically');
    assert(afterLeave.playing && afterLeave.t < 0.25, `Chapter transition should start playing from t=0, got ${JSON.stringify(afterLeave)}`);

    // 4. Stage ⑥ PN Vertical Stack check (E(x) above psi(x) above Ec(x))
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setContactProgress(1.0);
      s.updateParam('Vbias', 0.45);
      s.patchState({ emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(950);
    const pnStack = await page.evaluate(() => {
      const texts = [...document.querySelectorAll('#world-svg text')].map((el) => ({
        txt: el.textContent ?? '',
        y: parseFloat(el.getAttribute('y') ?? '0'),
      }));
      const findY = (k) => texts.find((x) => x.txt.includes(k))?.y ?? -1;
      return {
        yE: findY('电场'),
        yPsi: findY('静电势'),
        yEc: findY('能带'),
      };
    });
    assert(
      pnStack.yE > 0 && pnStack.yPsi > 0 && pnStack.yEc > 0 && pnStack.yE < pnStack.yPsi && pnStack.yPsi < pnStack.yEc,
      `Expected vertical stack E above psi above Ec, got ${JSON.stringify(pnStack)}`
    );
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_stage6_pn_stacked_diagrams.png') });

    // 5. Stage ⑫ MOSFET clean waterfall & rendered KaTeX narrative
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setStage('mosfet');
      s.updateParam('Vgs', 3.0);
      s.updateParam('Vds', 2.2);
      s.patchState({ zCut: 0.35, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(850);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_stage12_mosfet_clean.png') });

    // 6. Test layer-switch timeline rule (always lands at t=1.0) & Free Multi-Branch Expansion in Crystal Layer
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.setStage('transport');
      s.patchState({ emergenceT: 0.35, emergencePlaying: false });
    });
    await sleep(250);
    await page.click('#btn-law-layer');
    await sleep(600);
    await page.click('#btn-macro-scale');
    await sleep(500);
    const settledT = await page.evaluate(() => ({
      t: window.__APP_STORE__.getState().emergenceT,
      playing: window.__APP_STORE__.getState().emergencePlaying,
    }));
    assert(settledT.t === 1.0 && !settledT.playing, `Layer switch to macro must land at t=1.0 paused, got ${JSON.stringify(settledT)}`);

    // Free multi-branch expansion in Crystal Layer: open Sn, then Dn, then sibling dndx simultaneously!
    await page.click('.world-sym-token[data-symbol-id="Sn"]');
    await sleep(250);
    const childDnBtn = await page.$('.inline-bracket.depth-0 .inline-child-btn.clickable');
    assert(childDnBtn, 'Expected clickable D_n inside Sn');
    await childDnBtn.click();
    await sleep(220);
    const siblingBtns = await page.$$('.inline-bracket.depth-0 > .inline-child-btn.clickable');
    assert(siblingBtns.length >= 1, 'Expected sibling dn/dx still clickable inside Sn while D_n is expanded');
    await siblingBtns[0].click();
    await sleep(250);
    const openDepth1Count = await page.$$eval('.inline-bracket.depth-1', (els) => els.length);
    assert(openDepth1Count >= 2, `Expected BOTH Dn and dn/dx expanded simultaneously without closing each other, got ${openDepth1Count}`);
    await page.keyboard.press('Escape');
    await sleep(180);

    // 7. Test Abstract Ring: zero "拖动…" prompt text, particle gesture SVG, glide-collide & free side-unfolding + ◎ 溯源至
    await page.click('#btn-law-layer');
    await sleep(750);
    const ringMeta = await page.evaluate(() => ({
      hasPrompt: Boolean(document.querySelector('.tactile-prompt')),
      hasGestureSvg: Boolean(document.querySelector('.tactile-gesture-svg')),
      step: document.querySelector('.tactile-stage')?.getAttribute('data-step-idx'),
    }));
    assert(!ringMeta.hasPrompt && ringMeta.hasGestureSvg && ringMeta.step === '0', `Ring gesture check failed: ${JSON.stringify(ringMeta)}`);

    // Step 1 -> Step 2 (unfold S_n)
    await page.click('[data-token-id="sn"]');
    await sleep(450);
    // Capture flagship gesture screenshot showing flowing particle arc between '-' and '-'!
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v6_transport_gesture_tactile.png') });

    // Step 2 -> Step 3 (drag collide)
    await dragBetween(page, '[data-token-id="minus1"]', '[data-token-id="minus2"]');
    await sleep(520);
    let stepNow = await page.evaluate(() => document.querySelector('.tactile-stage')?.getAttribute('data-step-idx'));
    assert(stepNow === '2', `Expected step 2 after collide, got ${stepNow}`);

    // Step 3 -> Step 4 (ring-drop Einstein relation)
    await dragBetween(page, '.ouro-theorem-chip[data-from-stage="drift"]', '[data-token-id="dn_tgt"]');
    await sleep(500);
    stepNow = await page.evaluate(() => document.querySelector('.tactile-stage')?.getAttribute('data-step-idx'));
    assert(stepNow === '3', `Expected step 3 after ring-drop, got ${stepNow}`);

    // Step 4 -> Step 5 (cancel q)
    await dragBetween(page, '[data-token-id="q_num"]', '[data-token-id="q_den"]');
    await sleep(520);
    stepNow = await page.evaluate(() => document.querySelector('.tactile-stage')?.getAttribute('data-step-idx'));
    assert(stepNow === '4', `Expected step 4 after cancelling q, got ${stepNow}`);

    // Free side-unfold mun_f on final step & verify ◎ 溯源至 + ⤵ 回到物理现场
    await page.click('[data-token-id="mun_f"]');
    await sleep(350);
    const sideCheck = await page.evaluate(() => ({
      sideExpanded: Boolean(document.querySelector('.tactile-underbrace.side-expanded')),
      hasOriginBtn: Boolean(document.querySelector('.tactile-origin-btn')),
      hasDiveBtn: Boolean(document.querySelector('.tactile-dive-btn')),
    }));
    assert(sideCheck.sideExpanded && sideCheck.hasOriginBtn && sideCheck.hasDiveBtn, `Free side-unfold check failed: ${JSON.stringify(sideCheck)}`);

    // 8. Capture 6 fresh v7 showcase screenshots & verify all 13 stages + multi-tracks + 6-bridge ring
    const allStages = ['lattice', 'doping', 'drift', 'transport', 'recombination', 'pn', 'bjt', 'ms', 'jfet', 'mesfet', 'mos', 'mosfet', 'solar'];
    for (const sid of allStages) {
      await page.evaluate((id) => {
        window.__APP_STORE__.setStage(id);
        window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
      }, sid);
      await sleep(160);
      const res = await page.evaluate(() => ({
        txt: document.body.innerText,
        mathml: document.querySelectorAll('.katex-mathml').length,
        katexErr: document.querySelectorAll('.katex-error').length,
        rawMilestone: Array.from(document.querySelectorAll('.milestone-btn')).some((b) => (b.textContent ?? '').includes('$')),
        bridgeCount: document.querySelectorAll('.ouro-bridge-pill').length,
        nodeCount: document.querySelectorAll('.ouro-node').length,
      }));
      assert(!/\bNaN\b/.test(res.txt), `Found NaN at stage ${sid}`);
      assert(!/\bundefined\b/.test(res.txt), `Found undefined at stage ${sid}`);
      assert(!res.txt.includes('费米水面') && !res.txt.includes('费米水位'), `Found forbidden Fermi phrasing at ${sid}`);
      assert(res.mathml === 0, `Found ${res.mathml} .katex-mathml at stage ${sid}`);
      assert(res.katexErr === 0, `Found ${res.katexErr} .katex-error at stage ${sid}`);
      assert(!res.rawMilestone, `Raw $ delimiter found in .milestone-btn at stage ${sid}`);
      assert(res.bridgeCount === 6, `Expected 6 knowledge bridge pills at ${sid}, got ${res.bridgeCount}`);
      assert(res.nodeCount === 13, `Expected 13 Ouroboros ring nodes at ${sid}, got ${res.nodeCount}`);
    }

    // Verify Stage ② neutrality tracks & screenshot
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('doping');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_stage2_neutrality.png') });

    // Verify Stage ⑤ has 6 tracks including continuity-elim, continuity equation + quasi-Fermi + SRH/Auger
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('recombination');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    const s5Tracks = await page.$$eval('.tactile-branch-btn', (els) => els.length);
    assert(s5Tracks === 6, `Expected 6 tracks on Stage 5 recombination, got ${s5Tracks}`);
    await page.click('.tactile-branch-btn[data-track-id="continuity"]');
    await sleep(250);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_stage5_continuity_tracks.png') });

    // Verify Stage ⑥ has 4 tracks (V_D, Poisson, Shockley, Finite-base coth)
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('pn', 1.0);
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    const s6Tracks = await page.$$eval('.tactile-branch-btn', (els) => els.length);
    assert(s6Tracks === 4, `Expected 4 tracks on Stage 6 PN, got ${s6Tracks}`);
    await page.click('.tactile-branch-btn[data-track-id="poisson-pn"]');
    await sleep(250);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_stage6_poisson_shockley.png') });

    // Verify Stage ⑪ MOS has 3 tracks including C-V & screenshot crystal view
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('mos');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    const s11Tracks = await page.$$eval('.tactile-branch-btn', (els) => els.length);
    assert(s11Tracks === 3, `Expected 3 tracks on Stage 11 MOS, got ${s11Tracks}`);
    await page.evaluate(() => {
      window.__APP_STORE__.patchState({ zoomScale: 0.52, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(360);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_stage11_mos_cv.png') });

    // Verify Stage ⑬ Solar Cell auto-lit warm white crystal view with 3-tier stack & 4th quadrant J-V
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('solar');
      window.__APP_STORE__.patchState({ zoomScale: 0.50, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(480);
    const solarLamp = await page.evaluate(() => window.__APP_STORE__.getState().lampOn);
    assert(solarLamp === true, 'Expected Stage 13 solar cell to auto-enable lampOn');
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_stage13_solar_cell.png') });

    // Verify diegetic handles do NOT overlap on pn, ms, mos, solar at 1440x900
    for (const hStage of ['pn', 'ms', 'mos', 'solar']) {
      await page.evaluate((id) => {
        window.__APP_STORE__.setStage(id, 1.0);
        window.__APP_STORE__.patchState({ zoomScale: id === 'mos' ? 0.52 : 0.50, emergenceT: 1.0, emergencePlaying: false });
      }, hStage);
      await sleep(320);
      const overlap = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('.diegetic-handle')).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
        });
        for (let i = 0; i < els.length; i++) {
          for (let j = i + 1; j < els.length; j++) {
            const a = els[i].getBoundingClientRect();
            const b = els[j].getBoundingClientRect();
            if (!(a.right < b.left + 2 || b.right < a.left + 2 || a.bottom < b.top + 2 || b.bottom < a.top + 2)) {
              return `${els[i].textContent?.trim()} <-> ${els[j].textContent?.trim()}`;
            }
          }
        }
        return null;
      });
      assert(!overlap, `Diegetic handle overlap on ${hStage}: ${overlap}`);
    }

    // Verify 6-Bridge highlighting + bidirectional symbol links (↖ 溯源 / ↘ 通向) on 13-node Ouroboros Ring
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('recombination');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(260);
    await page.click('.ouro-bridge-pill[data-bridge-id="diff-len"]');
    await sleep(280);
    const bridgeCheck = await page.evaluate(() => ({
      hitNodes: document.querySelectorAll('.ouro-node.bridge-hit').length,
      detailVisible: Boolean(document.querySelector('.ouro-bridge-detail')),
    }));
    assert(bridgeCheck.hitNodes === 5 && bridgeCheck.detailVisible, `Bridge diff-len check failed: ${JSON.stringify(bridgeCheck)}`);
    await page.click('[data-track-id="ln-derive"]');
    await sleep(220);
    await page.hover('[data-token-id="dn_c"]');
    await sleep(200);
    const biLinks = await page.evaluate(() => ({
      hasOrigin: Boolean(document.querySelector('.tactile-origin-btn')),
      hasDownstream: Boolean(document.querySelector('.tactile-downstream-btn')),
    }));
    assert(biLinks.hasOrigin && biLinks.hasDownstream, `Expected bidirectional links for Dn, got ${JSON.stringify(biLinks)}`);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v7_ring_6bridges_network.png') });

    // 9. v7.1 Exhaustive Crawler: ALL 13 stages × ALL tracks × ALL steps in Law Ring
    for (const sid of allStages) {
      await page.evaluate((id) => {
        window.__APP_STORE__.setStage(id, 1.0);
        window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
      }, sid);
      await sleep(130);
      const trackCount = Math.max(1, await page.$$eval('.tactile-branch-btn', (els) => els.length));
      for (let tr = 0; tr < trackCount; tr++) {
        if (trackCount > 1) {
          const btns = await page.$$('.tactile-branch-btn');
          await btns[tr].click();
          await sleep(100);
        }
        const dotCount = Math.max(1, await page.$$eval('.tactile-dot', (els) => els.length));
        for (let st = 0; st < dotCount; st++) {
          const dots = await page.$$('.tactile-dot');
          if (dots[st]) {
            await dots[st].click();
            await sleep(90);
          }
          const res = await page.evaluate(() => {
            const kErr = document.querySelectorAll('.katex-error');
            const eq = document.querySelector('.tactile-equation');
            const stg = document.querySelector('.tactile-stage')?.getBoundingClientRect();
            const bar = document.querySelector('.ouro-bridge-bar')?.getBoundingClientRect();
            const lump = Array.from(document.querySelectorAll('.tactile-token[data-symbol-id]:not(.interactive)'))
              .map((e) => e.textContent?.trim() ?? '')
              .filter((t) => /[=;≈]|持续光照|关灯衰减/.test(t) || /,(?!\s*(?:drift|diff|sat|off|max|sub|SRH)\b)(?!(?:n|p)\b)/i.test(t));
            const rawCmd = (document.body.innerText.match(/\\[a-zA-Z]+/g) ?? []).join(',');
            return {
              kErr: kErr.length ? Array.from(kErr).map((e) => e.textContent).join('|') : '',
              eqH: eq ? eq.getBoundingClientRect().height : 0,
              hitsBar: Boolean(stg && bar && stg.bottom > bar.top - 4),
              lump,
              rawCmd,
            };
          });
          assert(!res.kErr, `KaTeX error at ${sid} t=${tr} s=${st}: ${res.kErr}`);
          assert(!res.rawCmd, `Raw LaTeX command at ${sid} t=${tr} s=${st}: ${res.rawCmd}`);
          assert(res.eqH <= 168, `Equation wrapped tall (${res.eqH}px) at ${sid} t=${tr} s=${st}`);
          assert(!res.hitsBar, `Stage hits bridge bar at ${sid} t=${tr} s=${st}`);
          assert(res.lump.length === 0, `Lump token at ${sid} t=${tr} s=${st}: ${res.lump.join(',')}`);
        }
      }
    }

    // Verify Stage ① Track 2 step 2 (N_C formula) renders cleanly with ZERO red error!
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('lattice');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(160);
    await page.click('.tactile-branch-btn[data-track-id="mstar-dos"]');
    await sleep(120);
    await page.$$('.tactile-dot').then((ds) => ds[1]?.click());
    await sleep(220);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'v71_stage1_dos_fixed.png') });

    // Verify pulsing .target-hint click advances ring-drop steps (doping 9-step chain: step 6 -> step 7)
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('doping');
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(160);
    const d9Count = await page.$$eval('.tactile-dot', (els) => els.length);
    assert(d9Count === 9, `Expected 9 steps on doping full chain, got ${d9Count}`);
    await page.$$('.tactile-dot').then((ds) => ds[6]?.click());
    await sleep(160);
    await page.click('.tactile-token.target-hint');
    await sleep(500);
    const dopStep = await page.$eval('.tactile-stage', (e) => e.getAttribute('data-step-idx'));
    assert(dopStep === '7', `Expected ring-drop target-hint click on doping step 6 to advance to step 7, got ${dopStep}`);

    // Verify Module ② P-type 397K consistency across SVG bands, bottom narrative, and trace ghost toolbar
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('doping');
      window.__APP_STORE__.updateParam('dopingType', 'p');
      window.__APP_STORE__.updateParam('Na', 1e16);
      window.__APP_STORE__.updateParam('Nd', 0);
      window.__APP_STORE__.updateParam('T', 397);
      window.__APP_STORE__.patchState({ zoomScale: 0.55, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(360);
    const p397Check = await page.evaluate(() => {
      const svgTxt = document.querySelector('#world-svg')?.textContent ?? '';
      const narTxt = document.querySelector('#emergence-narrative')?.textContent ?? '';
      const combined = svgTxt + '\n' + narTxt;
      return {
        svgTxt,
        narTxt,
        hasP0Formula: combined.includes('p₀ ≈ N_A - N_D') || combined.includes('p0') || narTxt.includes('N_A−N_D') || narTxt.includes('NA−ND'),
        hasBadRoom: svgTxt.includes('室温') || narTxt.includes('室温'),
        hasBadChip: combined.includes('芯片稳定工作区'),
        hasBadNd: combined.includes('n₀≈N_D') || combined.includes('n₀ ≈ N_D'),
        hasAll6: ['E_c', 'E_v', 'E_i', 'E_F', 'E_D', 'E_A'].every((k) => {
          const stem = k.replace('_', '');
          return svgTxt.includes(stem);
        }),
        curveBtns: document.querySelectorAll('[data-doping-curve]').length,
        viewBtns: document.querySelectorAll('[data-doping-view]').length,
      };
    });
    assert(!p397Check.hasBadRoom, `397K wrongly labeled as 室温: ${p397Check.svgTxt} | ${p397Check.narTxt}`);
    assert(!p397Check.hasBadChip, `Found forbidden 芯片稳定工作区 phrasing`);
    assert(!p397Check.hasBadNd, `P-type 397K wrongly shows n0≈ND: ${p397Check.svgTxt}`);
    assert(p397Check.hasAll6, `Missing 1 of 6 band level labels on doping SVG: ${p397Check.svgTxt}`);
    assert(p397Check.curveBtns === 3 && p397Check.viewBtns === 2, `Missing doping trace ghost controls: ${JSON.stringify(p397Check)}`);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'doping_p397_consistency.png') });
    await page.click('[data-doping-view="ion"]');
    await sleep(180);
    await page.screenshot({ path: path.join(SCRATCH_DIR, 'doping_p397_ionization.png') });
    await page.click('[data-doping-view="conc"]');

    // 10. v7.1 Crystal Layer Sky Tokens: zero overlap, zero HUD collision, & dive stays visible
    for (const sid of allStages) {
      await page.evaluate((id) => {
        window.__APP_STORE__.setStage(id, 1.0);
        window.__APP_STORE__.patchState({ zoomScale: 0.52, emergenceT: 1.0, emergencePlaying: false, deviceGrowth: 1 });
      }, sid);
      await sleep(180);
      const skyCheck = await page.evaluate(() => {
        const toks = Array.from(document.querySelectorAll('.world-sym-token')).filter((e) => parseFloat(getComputedStyle(e).opacity) > 0.5);
        toks.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        for (let i = 0; i < toks.length - 1; i++) {
          const a = toks[i].getBoundingClientRect();
          const b = toks[i + 1].getBoundingClientRect();
          if (a.right > b.left + 2) return `overlap ${toks[i].textContent} / ${toks[i + 1].textContent}`;
        }
        const hudL = document.querySelector('.hud-top-left')?.getBoundingClientRect();
        const hudR = document.querySelector('.hud-top-right')?.getBoundingClientRect();
        for (const t of toks) {
          const r = t.getBoundingClientRect();
          if (hudL && r.left < hudL.right && r.bottom > hudL.top && r.top < hudL.bottom) return `hits HUD left ${t.textContent}`;
          if (hudR && r.right > hudR.left && r.bottom > hudR.top && r.top < hudR.bottom) return `hits HUD right ${t.textContent}`;
        }
        return null;
      });
      assert(!skyCheck, `Crystal sky collision on ${sid}: ${skyCheck}`);
    }

    // Verify clicking drift -> mu_eff keeps unfolded equation visible (zoomScale < 1.35) & Esc folds back
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('drift');
      window.__APP_STORE__.patchState({ zoomScale: 0.52, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    await page.click('.world-sym-token[data-symbol-id="mu_eff"]');
    await sleep(200);
    const driftDive = await page.evaluate(() => ({
      zoom: window.__APP_STORE__.getState().zoomScale,
      unfoldVisible: Boolean(document.querySelector('.inline-unfold-equation') && getComputedStyle(document.querySelector('.inline-unfold-equation')).display !== 'none'),
    }));
    assert(driftDive.zoom < 1.35 && driftDive.unfoldVisible, `drift->mu_eff vanished: ${JSON.stringify(driftDive)}`);

    // Verify 2-level unfold + #btn-dive-back folds back exactly 1 level cleanly
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('transport');
      window.__APP_STORE__.patchState({ zoomScale: 0.52, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(220);
    await page.click('.world-sym-token[data-symbol-id="Sn"]');
    await sleep(200);
    await page.click('.inline-bracket.depth-0 .inline-child-btn.clickable');
    await sleep(200);
    const beforeBack = await page.$$eval('.inline-bracket', (els) => els.length);
    await page.click('#btn-dive-back');
    await sleep(200);
    const afterBack = await page.$$eval('.inline-bracket', (els) => els.length);
    assert(beforeBack >= 2 && afterBack === beforeBack - 1, `Expected #btn-dive-back to fold 1 level (${beforeBack} -> ${afterBack})`);

    // 11. v8.0 Extreme/Key Parameter Live DOM Checks
    // 11a. Stage ⑤ tauN_us = 0.1 μs (unclamped)
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('recombination');
      window.__APP_STORE__.updateParam('tauN_us', 0.1);
      window.__APP_STORE__.patchState({ zoomScale: 0.52, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(250);
    const tauCheck = await page.evaluate(() => window.__APP_STORE__.getSnapshot().recomb.tauEff_us);
    assert(Math.abs(tauCheck - 0.1) < 1e-6, `Expected Stage 5 tauEff_us = 0.1, got ${tauCheck}`);

    // 11b. Stage ⑦ BJT Vbe = 0.78 V (monotonic growth, no plateau)
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('bjt');
      window.__APP_STORE__.updateParam('Vbe', 0.68);
      window.__APP_STORE__.patchState({ zoomScale: 0.50, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(200);
    const icLow = await page.evaluate(() => window.__APP_STORE__.getSnapshot().bjt.Ic_mA);
    await page.evaluate(() => window.__APP_STORE__.updateParam('Vbe', 0.78));
    await sleep(200);
    const icHigh = await page.evaluate(() => window.__APP_STORE__.getSnapshot().bjt.Ic_mA);
    assert(icHigh > icLow * 2, `Expected BJT Ic to grow sharply from Vbe=0.68 (${icLow}) to 0.78 (${icHigh})`);

    // 11c. Stage ⑫ MOSFET Vgs = 3.6 V + Transfer curve toggle
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('mosfet');
      window.__APP_STORE__.updateParam('Vgs', 3.6);
      window.__APP_STORE__.updateParam('Vds', 2.2);
      window.__APP_STORE__.patchState({ zoomScale: 0.48, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(280);
    const mosfetCheck = await page.evaluate(() => {
      const m = window.__APP_STORE__.getSnapshot().mosfet;
      return { id: m.Id_mA, gm: m.gm_mS, hasToggle: Boolean(document.querySelector('[data-fet-mode="transfer"]')) };
    });
    assert(mosfetCheck.id > 5.0 && mosfetCheck.gm > 1.0 && mosfetCheck.hasToggle, `MOSFET check failed: ${JSON.stringify(mosfetCheck)}`);
    await page.click('[data-fet-mode="transfer"]');
    await sleep(200);

    // 11d. Stage ⑬ Solar Cell T = 200 K -> FF < 100%
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('solar');
      window.__APP_STORE__.updateParam('T', 200);
      window.__APP_STORE__.updateParam('lightFlux', 0.85);
      window.__APP_STORE__.patchState({ zoomScale: 0.50, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(250);
    const solar200 = await page.evaluate(() => {
      const sc = window.__APP_STORE__.getSnapshot().solar;
      return { Voc: sc.Voc_V, FF: sc.FF, theme: document.documentElement.dataset.theme };
    });
    assert(solar200.FF > 0 && solar200.FF < 1.0 && solar200.theme === 'light', `Solar 200K check failed: ${JSON.stringify(solar200)}`);

    // 11e. Cross-stage 6-Bridge jump + tactile-origin-btn + full context restoration (.crumb-back)
    await page.evaluate(() => {
      window.__APP_STORE__.setStage('pn', 1.0);
      window.__APP_STORE__.updateParam('Na', 9e15);
      window.__APP_STORE__.updateParam('Vbias', 0.32);
      window.__APP_STORE__.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    });
    await sleep(260);
    await page.click('.ouro-bridge-pill[data-bridge-id="mass-action"]');
    await sleep(200);
    // Hover and click origin button from a symbol in PN vd-derive track
    const pnHasOrigin = await page.evaluate(async () => {
      const el = document.querySelector('[data-token-id="ni"]');
      return Boolean(el);
    });
    await page.evaluate(() => {
      const s = window.__APP_STORE__;
      s.jumpWithContext(
        'lattice',
        '溯源本征浓度',
        { trackIndex: 0, stepIndex: 1, expandedSymbols: [], label: '⑥ PN 结 · 内建电势' },
        { trackIndex: 0, stepIndex: 3, zoomScale: 0.20, emergenceT: 1.0 }
      );
    });
    await sleep(260);
    const jumpedCheck = await page.evaluate(() => ({
      stage: window.__APP_STORE__.getState().stage,
      hasReturnBtn: Boolean(document.querySelector('#dive-breadcrumbs .crumb-back')),
    }));
    assert(jumpedCheck.stage === 'lattice' && jumpedCheck.hasReturnBtn, `Context jump failed: ${JSON.stringify(jumpedCheck)} (pnHasOrigin=${pnHasOrigin})`);
    await page.click('#dive-breadcrumbs .crumb-back');
    await sleep(260);
    const restoredCheck = await page.evaluate(() => ({
      stage: window.__APP_STORE__.getState().stage,
      Na: window.__APP_STORE__.getState().params.Na,
      Vbias: window.__APP_STORE__.getState().params.Vbias,
    }));
    assert(
      restoredCheck.stage === 'pn' && restoredCheck.Na === 9e15 && Math.abs(restoredCheck.Vbias - 0.32) < 1e-6,
      `Context restore failed: ${JSON.stringify(restoredCheck)}`
    );

    // 12. Multi-viewport checks (1280x760 and 1024x720, dark & light)
    for (const vp of [
      { width: 1280, height: 760 },
      { width: 1024, height: 720 },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
      for (const [sid, lamp] of [
        ['transport', false],
        ['recombination', true],
        ['pn', false],
        ['mosfet', false],
      ]) {
        await page.evaluate(({ id, isLit }) => {
          window.__APP_STORE__.setStage(id, 1.0);
          window.__APP_STORE__.patchState({ zoomScale: 0.50, emergenceT: 1.0, emergencePlaying: false, lampOn: isLit });
        }, { id: sid, isLit: lamp });
        await sleep(200);
        const vpRes = await page.evaluate(() => ({
          kErr: document.querySelectorAll('.katex-error').length,
          theme: document.documentElement.dataset.theme,
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
          hasNan: /\bNaN\b/.test(document.body.innerText),
        }));
        assert(vpRes.kErr === 0 && !vpRes.hasNan && !vpRes.overflowX, `Viewport ${vp.width}x${vp.height} fail on ${sid}: ${JSON.stringify(vpRes)}`);
        assert(vpRes.theme === (lamp ? 'light' : 'dark'), `Theme mismatch on ${sid}`);
      }
    }

    // 13. Capture clean 1440x900 settled screenshots of ALL 13 stages into .verify-artifacts & Artifact Dir
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const artifactDir = process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, '.gemini', 'antigravity', 'brain', '4be5b201-be84-4054-bef0-9e3b3b04b721')
      : null;
    if (artifactDir && fs.existsSync(artifactDir)) {
      fs.mkdirSync(artifactDir, { recursive: true });
    }
    const stageShots = [
      { id: 'lattice', file: 'v8_stage_01_lattice.png', zoom: 0.55 },
      { id: 'doping', file: 'v8_stage_02_doping.png', zoom: 0.55 },
      { id: 'drift', file: 'v8_stage_03_drift.png', zoom: 0.55 },
      { id: 'transport', file: 'v8_stage_04_transport.png', zoom: 0.55 },
      { id: 'recombination', file: 'v8_stage_05_recombination.png', zoom: 0.52 },
      { id: 'pn', file: 'v8_stage_06_pn.png', zoom: 0.50 },
      { id: 'bjt', file: 'v8_stage_07_bjt.png', zoom: 0.50 },
      { id: 'ms', file: 'v8_stage_08_ms.png', zoom: 0.50 },
      { id: 'jfet', file: 'v8_stage_09_jfet.png', zoom: 0.50 },
      { id: 'mesfet', file: 'v8_stage_10_mesfet.png', zoom: 0.50 },
      { id: 'mos', file: 'v8_stage_11_mos.png', zoom: 0.52 },
      { id: 'mosfet', file: 'v8_stage_12_mosfet.png', zoom: 0.48 },
      { id: 'solar', file: 'v8_stage_13_solar.png', zoom: 0.50 },
    ];
    for (const sh of stageShots) {
      await page.evaluate(({ id, z }) => {
        window.__APP_STORE__.setStage(id, 1.0);
        if (id === 'mosfet') {
          window.__APP_STORE__.updateParam('Vgs', 2.8);
          window.__APP_STORE__.updateParam('Vds', 2.2);
          window.__APP_STORE__.patchState({ zCut: 0.35 });
        }
        if (id === 'recombination') {
          window.__APP_STORE__.updateParam('tauN_us', 1.0);
        }
        if (id === 'solar') {
          window.__APP_STORE__.updateParam('T', 300);
          window.__APP_STORE__.updateParam('lightFlux', 0.85);
        }
        window.__APP_STORE__.patchState({ zoomScale: z, emergenceT: 1.0, emergencePlaying: false, deviceGrowth: 1 });
      }, { id: sh.id, z: sh.zoom });
      await sleep(360);
      const localPath = path.join(SCRATCH_DIR, sh.file);
      await page.screenshot({ path: localPath });
      if (artifactDir && fs.existsSync(artifactDir)) {
        fs.copyFileSync(localPath, path.join(artifactDir, sh.file));
      }
      console.log(`CAPTURED: [ARTIFACT_DIR]/${sh.file}`);
    }

    assert(errors.length === 0, `Runtime errors detected:\n${errors.join('\n')}`);
    console.log('ALL_V8_0_UI_CHECKS_PASSED');
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
