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
].filter(Boolean);
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_PATH) {
  throw new Error('Chrome/Chromium executable not found.');
}

const PREVIEW_URL = 'http://127.0.0.1:4174';
const OUT_DIR = process.env.TOUR_OUT_DIR || path.resolve('.verify-artifacts/tour');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`);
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
  throw new Error(`Preview server timeout at ${url}`);
}

async function recordDirectorChapterWebM(browser, appPage, chapterId, durationSec, outPath, logLabel) {
  const width = 960;
  const height = 540;
  await appPage.setViewport({ width, height, deviceScaleFactor: 1 });
  await appPage.goto(`${PREVIEW_URL}/?tour=1&chapter=${chapterId}&t=0`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await appPage.waitForFunction(() => Boolean(window.__DIRECTOR__), { timeout: 15000 });
  await sleep(600);

  // Open dedicated encoder page hosting a real Chromium MediaRecorder VP8 WebM pipeline (zero AI video models, zero ffmpeg!)
  const encPage = await browser.newPage();
  await encPage.setViewport({ width, height, deviceScaleFactor: 1 });
  await encPage.setContent(`<!doctype html><html><body style="margin:0;background:#121316"><canvas id="c" width="${width}" height="${height}"></canvas></body></html>`);

  await encPage.evaluate(async (fps) => {
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(fps);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_600_000 });
    const chunks = [];
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    const stopped = new Promise((res) => {
      rec.onstop = () => res();
    });
    rec.start(500);
    window.__ENC__ = {
      ctx,
      rec,
      chunks,
      stopped,
      drawBase64: async (b64) => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + b64;
        await img.decode();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      },
      finish: async () => {
        rec.stop();
        await stopped;
        const blob = new Blob(chunks, { type: mime });
        const ab = await blob.arrayBuffer();
        const bytes = new Uint8Array(ab);
        let bin = '';
        const chunkSz = 32768;
        for (let i = 0; i < bytes.length; i += chunkSz) {
          bin += String.fromCharCode(...bytes.subarray(i, i + chunkSz));
        }
        return btoa(bin);
      },
    };
  }, 10);

  // Deterministic 0.5 s stepping captures EVERY beat including multi-step FLIP transitions & post-fix rulers
  const totalSteps = Math.round(durationSec * 2);
  let frames = 0;
  for (let k = 0; k <= totalSteps; k++) {
    const t0 = Date.now();
    const t = Math.min(durationSec, k * 0.5);
    await appPage.evaluate((ch, ts) => window.__DIRECTOR__.seek(ch, ts), chapterId, t);
    await appPage.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    const b64 = await appPage.screenshot({ type: 'jpeg', quality: 82, optimizeForSpeed: true, encoding: 'base64' });
    await encPage.evaluate((data) => window.__ENC__.drawBase64(data), b64);
    frames += 1;
    const spent = Date.now() - t0;
    if (spent < 500) await sleep(500 - spent);
  }

  const webmB64 = await encPage.evaluate(() => window.__ENC__.finish());
  const buf = Buffer.from(webmB64, 'base64');
  fs.writeFileSync(outPath, buf);
  await encPage.close();
  console.log(`RECORDED_WEBM: ${logLabel} (${durationSec}s, ${frames} frames, ${(buf.length / (1024 * 1024)).toFixed(2)} MB)`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const viteBin = path.resolve('node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', '4174'], {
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
      defaultViewport: { width: 1366, height: 768, deviceScaleFactor: 1 },
    });

    const page = await browser.newPage();
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    });

    // 1. Welcome Screen & Chapter Map & Entry Verification
    await page.goto(PREVIEW_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(600);
    const welcomeOk = await page.evaluate(() => {
      const ov = document.getElementById('welcome-overlay');
      const title = ov?.querySelector('.welcome-title')?.textContent?.trim();
      const follow = Boolean(document.getElementById('btn-tour-start'));
      const tryBtn = Boolean(document.getElementById('btn-welcome-try'));
      const direct = Boolean(document.getElementById('btn-enter-free-direct'));
      return { visible: !ov?.classList.contains('hidden'), title, follow, tryBtn, direct };
    });
    assert(welcomeOk.visible && welcomeOk.title === '一块硅，怎样变成芯片？', `Welcome title mismatch: ${JSON.stringify(welcomeOk)}`);
    assert(welcomeOk.follow && welcomeOk.tryBtn && welcomeOk.direct, 'Missing welcome primary buttons');
    await page.screenshot({ path: path.join(OUT_DIR, 'tour_welcome_lattice.png') });
    console.log('CAPTURED: tour_welcome_lattice.png');

    // Open Chapter Map & verify 13 chapters
    await page.click('#btn-welcome-try');
    await sleep(300);
    const mapCount = await page.evaluate(() => document.querySelectorAll('.chapter-map-cell').length);
    assert(mapCount === 13, `Expected 13 chapters in map, got ${mapCount}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'tour_chapter_map.png') });
    console.log('CAPTURED: tour_chapter_map.png');
    await page.click('#btn-close-chapter-map');

    // Verify return-visit 继续上次 / 从头看 after saving progress
    await page.evaluate(() => {
      localStorage.setItem('semi_tour_progress_v1', JSON.stringify({ chapterId: 'ms', localTimeSec: 22, updatedAt: Date.now() }));
    });
    await page.reload({ waitUntil: 'networkidle0', timeout: 30000 });
    await sleep(400);
    const hasContinue = await page.evaluate(() => Boolean(document.getElementById('btn-tour-continue')));
    assert(hasContinue, 'Expected #btn-tour-continue on return visit');

    // Verify Takeover & Pause Footer ("自己试" / "为什么")
    await page.evaluate(() => window.__DIRECTOR__.start('ms', 20));
    await sleep(350);
    await page.evaluate(() => window.__DIRECTOR__.takeover());
    await sleep(250);
    const takeoverVisible = await page.evaluate(
      () => !document.getElementById('director-takeover-bar')?.classList.contains('hidden')
    );
    assert(takeoverVisible, 'Takeover bar should show when taken over');
    await page.click('#btn-try-goal');
    await sleep(150);
    const tryText = await page.evaluate(() => document.getElementById('pause-meta-body')?.textContent ?? '');
    assert(tryText.includes('自己试：'), 'Pause meta should reveal 自己试 micro-goal');
    await page.click('#btn-takeover-leave');
    await sleep(200);

    // 2. Multi-State Screenshots: Stage ⑥ (PN)
    await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
    const pnStates = [
      { name: 'tour_pn_01_precontact.png', t: 2 },
      { name: 'tour_pn_02_zero_bias_eq.png', t: 46 },
      { name: 'tour_pn_03_forward_bias.png', t: 58 },
    ];
    for (const s of pnStates) {
      await page.evaluate((ts) => window.__DIRECTOR__.seek('pn', ts), s.t);
      await sleep(750);
      const katexErr = await page.evaluate(() => document.querySelectorAll('.katex-error').length);
      assert(katexErr === 0, `KaTeX error on PN t=${s.t}`);
      await page.screenshot({ path: path.join(OUT_DIR, s.name) });
      console.log(`CAPTURED: ${s.name}`);
    }

    // 3. Multi-State Screenshots: Stage ⑪ (MOS)
    const mosStates = [
      { name: 'tour_mos_01_accum.png', t: 5 },
      { name: 'tour_mos_02_flatband.png', t: 19 },
      { name: 'tour_mos_03_intrinsic.png', t: 30 },
      { name: 'tour_mos_04_strong_inv_2p2V.png', t: 56 },
    ];
    for (const s of mosStates) {
      await page.evaluate((ts) => window.__DIRECTOR__.seek('mos', ts), s.t);
      await sleep(750);
      const katexErr = await page.evaluate(() => document.querySelectorAll('.katex-error').length);
      assert(katexErr === 0, `KaTeX error on MOS t=${s.t}`);
      await page.screenshot({ path: path.join(OUT_DIR, s.name) });
      console.log(`CAPTURED: ${s.name}`);
    }

    // 4. Three-Viewport Comparison Screenshots (Dark & Light Themes)
    const viewports = [
      { w: 1366, h: 768, tag: '1366x768', expectDock: 'right' },
      { w: 1920, h: 1080, tag: '1920x1080', expectDock: 'right' },
      { w: 390, h: 844, tag: '390x844', expectDock: 'top' },
    ];
    for (const vp of viewports) {
      await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1 });
      for (const theme of ['dark', 'light']) {
        await page.evaluate((lamp) => {
          window.__DIRECTOR__.seek('mos', 56);
          window.__DIRECTOR__.setTheme(lamp);
        }, theme === 'light');
        await sleep(750);
        const dock = await page.evaluate(() => document.getElementById('trace-ghost-wrap')?.dataset.dockMode);
        assert(dock === vp.expectDock, `Viewport ${vp.tag} ${theme} expected dockMode=${vp.expectDock}, got ${dock}`);
        const fname = `tour_vp_${vp.tag}_${theme}.png`;
        await page.screenshot({ path: path.join(OUT_DIR, fname) });
        console.log(`CAPTURED: ${fname} (dock=${dock})`);
      }
    }

    // 5. Key FLIP snapshots & full continuous .webm video recordings for Flagship ④ (48s) and ⑧ (50s)
    await recordDirectorChapterWebM(
      browser,
      page,
      'transport',
      48,
      path.join(OUT_DIR, 'tour_stage04_transport_48s.webm'),
      'tour_stage04_transport_48s.webm'
    );
    await recordDirectorChapterWebM(
      browser,
      page,
      'ms',
      50,
      path.join(OUT_DIR, 'tour_stage08_ms_50s.webm'),
      'tour_stage08_ms_50s.webm'
    );

    assert(errors.length === 0, `Runtime errors detected:\n${errors.join('\n')}`);
    console.log('ALL_TOUR_VERIFICATION_AND_RECORDING_PASSED');
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
