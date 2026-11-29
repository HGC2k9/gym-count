import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

function resolveBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

const distDir = path.resolve('dist');
if (!fs.existsSync(distDir)) {
  throw new Error('dist/ not found — run npm run build first');
}

// Verify lean dist/ bundle (< 500 KB and zero ONNX/WASM files)
function getDistStats(dir) {
  let bytes = 0;
  const heavy = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = getDistStats(full);
      bytes += sub.bytes;
      heavy.push(...sub.heavy);
    } else {
      bytes += fs.statSync(full).size;
      if (/\.(onnx|wasm)$/i.test(entry.name)) heavy.push(entry.name);
    }
  }
  return { bytes, heavy };
}

const distStats = getDistStats(distDir);
if (distStats.heavy.length > 0 || distStats.bytes >= 500 * 1024) {
  throw new Error(`Bundle bloat detected: ${JSON.stringify(distStats)}`);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.svg': 'image/svg+xml'
};

const requestedAssets = new Set();
const failedRequests = [];

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.join(distDir, rel);
  requestedAssets.add(rel);

  if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    failedRequests.push(`404 ${rel}`);
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}/`;

const executablePath = resolveBrowserExecutable();
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
});

const results = {
  distBytes: distStats.bytes,
  viewports: {},
  flows: {},
  requestedAssets: [],
  consoleErrors: [],
  pageErrors: [],
  failedRequests
};

try {
  for (const vp of [
    { name: '375x812', width: 375, height: 812 },
    { name: '430x932', width: 430, height: 932 }
  ]) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') results.consoleErrors.push(`[${vp.name}] ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      results.pageErrors.push(`[${vp.name}] ${err.message}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().startsWith(baseUrl)) {
        failedRequests.push(`[${vp.name}] ${res.status()} ${res.url()}`);
      }
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });

    const checkOverflow = async (label) =>
      page.evaluate((lbl) => {
        const docEl = document.documentElement;
        const winW = window.innerWidth;
        const offenders = [];
        document.querySelectorAll('header, nav, section, .aim-bar, .template-bar, .modal-sheet, input, select').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && (r.right > winW + 0.5 || r.left < -0.5)) {
            offenders.push(`${el.tagName}.${el.className}#${el.id}: left=${r.left.toFixed(1)} right=${r.right.toFixed(1)} win=${winW}`);
          }
        });
        return { label: lbl, winW, docScrollW: docEl.scrollWidth, overflowPx: docEl.scrollWidth - winW, offenders };
      }, label);

    const checks = [];
    checks.push(await checkOverflow('tab:workout'));

    await page.click('#btn-open-aim-modal');
    checks.push(await checkOverflow('modal:aim'));
    await page.click('#btn-close-modals');

    await page.click('#btn-open-custom-modal');
    checks.push(await checkOverflow('modal:custom'));
    await page.click('#btn-close-modals');

    await page.click('[data-tab="stats"]');
    checks.push(await checkOverflow('tab:stats'));

    await page.click('[data-tab="vault"]');
    checks.push(await checkOverflow('tab:vault'));

    await page.click('[data-tab="settings"]');
    checks.push(await checkOverflow('tab:settings'));

    const timeInputBox = await page.evaluate(() => {
      const inp = document.querySelector('#input-reminder-time');
      const card = inp?.closest('.card');
      if (!inp || !card) return null;
      const ir = inp.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      return { inputWidth: Math.round(ir.width), fitsInsideCard: ir.right <= cr.right - 1 };
    });
    results.flows[`timeInput_${vp.name}`] = timeInputBox;
    results.viewports[vp.name] = checks;

    if (vp.name === '375x812') {
      await page.click('[data-tab="workout"]');

      // Verify 17 exercises
      const exCheck = await page.evaluate(() => {
        const names = [];
        for (const g of Array.from(document.querySelectorAll('[data-group-id]'))) {
          g.click();
          document.querySelectorAll('[data-exercise-id]').forEach((b) => names.push(b.textContent?.trim() || ''));
        }
        document.querySelector('[data-group-id]')?.click();
        return { count: names.length };
      });
      if (exCheck.count !== 17) throw new Error(`Expected 17 exercises, got ${exCheck.count}`);
      results.flows.exercisesCount = exCheck.count;

      // Test 3D Exercise Demo Simulator modal & live animated canvas frames
      await page.click('#btn-open-demo-modal');
      checks.push(await checkOverflow('modal:demo-3d'));
      await page.waitForSelector('#demo-canvas', { timeout: 3000 });
      const snap1 = await page.evaluate(() => document.querySelector('#demo-canvas')?.toDataURL() || '');
      await page.click('#btn-demo-speed');
      await page.click('[data-demo-view="side"]');
      await page.waitForTimeout(250);
      const snap2 = await page.evaluate(() => document.querySelector('#demo-canvas')?.toDataURL() || '');
      if (!snap1 || !snap2 || snap1 === snap2) {
        throw new Error('3D demo canvas did not animate/update between frames');
      }
      results.flows.demo3dAnimated = true;
      await page.click('#btn-close-modals');

      // Test Workout Template activation & 1-tap next exercise
      await page.click('[data-template-id="tpl_push"]');
      await page.waitForSelector('#active-routine-box', { timeout: 3000 });
      const beforeEx = await page.textContent('.counter-exercise-label');
      await page.click('#btn-routine-next');
      const afterEx = await page.textContent('.counter-exercise-label');
      if (beforeEx === afterEx) throw new Error('Expected routine next button to advance exercise');
      results.flows.templateRoutineNext = true;

      // Toggle Rest Day today
      await page.click('#btn-toggle-rest-today');
      const restPressed = await page.getAttribute('#btn-toggle-rest-today', 'aria-pressed');
      if (restPressed !== 'true') throw new Error(`Expected Rest Day active, got ${restPressed}`);
      results.flows.restDayToday = true;

      // Dynamic PR + Undo delete + Rest timer Pause
      await page.click('[data-delta="5"]');
      await page.click('.card:not(.hidden) [data-action="save-set"]');
      await page.click('[data-delta="10"]');
      await page.click('[data-delta="10"]');
      await page.click('.card:not(.hidden) [data-action="save-set"]');
      await page.click('.sets-list [data-delete-id]');
      const prAfterDelete = await page.textContent('#manual-pr-val');
      if (prAfterDelete !== '5') throw new Error(`Expected PR 5 after delete, got ${prAfterDelete}`);

      await page.click('#btn-toast-undo');
      const prAfterUndo = await page.textContent('#manual-pr-val');
      if (prAfterUndo !== '20') throw new Error(`Expected PR 20 after undo, got ${prAfterUndo}`);

      await page.click('#btn-rest-pause');
      const pausedText = await page.textContent('#rest-live-row');
      results.flows.restPauseWorking = /tạm dừng|Paused/i.test(pausedText || '');
      await page.click('#btn-rest-next');

      // Heatmap tap -> Daily Detail Modal + Rest Day cell
      await page.click('[data-tab="stats"]');
      const d = new Date();
      const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      await page.click(`[data-heatmap-date="${todayKey}"]`);
      await page.waitForSelector('#day-detail-title', { timeout: 3000 });
      checks.push(await checkOverflow('modal:day-detail'));
      results.flows.heatmapDayDetailModal = true;
      await page.click('#btn-close-modals');

      // Swipeable Photo Vault + Lightbox Zoom
      await page.click('[data-tab="vault"]');
      for (const note of ['Stack Photo 1', 'Stack Photo 2']) {
        await page.fill('#vault-note-input', note);
        await page.click('#btn-vault-camera');
        await page.waitForSelector('#vault-live-video', { timeout: 5000 });
        await page.waitForFunction(() => (document.querySelector('#vault-live-video')?.videoWidth ?? 0) > 0, null, { timeout: 10000 });
        await page.click('#btn-vault-shutter');
        await page.waitForSelector('#vault-live-video', { state: 'detached', timeout: 5000 });
      }
      checks.push(await checkOverflow('tab:vault-card-stack'));

      const card = page.locator('.vault-card--pos-0');
      await card.scrollIntoViewIfNeeded();
      const box = await card.boundingBox();
      await page.mouse.move(box.x + box.width * 0.78, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.5, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(300);
      const counterNext = await page.textContent('#vault-deck-counter');
      if (counterNext !== '2 / 2') throw new Error(`Expected 2 / 2 after swipe, got ${counterNext}`);

      await page.locator('.vault-card--pos-0 .vault-card-img').click();
      await page.waitForSelector('#lightbox-title', { timeout: 3000 });
      await page.click('#btn-close-modals');

      await page.click('[data-tab="settings"]');
      await page.click('[data-set-lang="en"]');
      const langAttr = await page.getAttribute('html', 'lang');
      if (langAttr !== 'en') throw new Error(`Expected html lang="en", got ${langAttr}`);
      await page.click('[data-set-lang="vi"]');
      results.flows.i18nToggle = true;
    }

    const overflowFailures = checks.filter((c) => c.overflowPx > 0 || c.offenders.length > 0);
    if (overflowFailures.length > 0) {
      throw new Error(`Horizontal overflow on ${vp.name}: ${JSON.stringify(overflowFailures)}`);
    }

    await context.close();
  }
} finally {
  results.requestedAssets = Array.from(requestedAssets).sort();
  await browser.close();
  server.close();
}

if (results.consoleErrors.length > 0 || results.pageErrors.length > 0 || results.failedRequests.length > 0) {
  throw new Error(`Runtime errors: ${JSON.stringify(results)}`);
}

console.log(JSON.stringify(results, null, 2));
