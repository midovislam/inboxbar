// Captures the Chrome Web Store images at their exact sizes with headless Chrome.
// Usage: serve the repo root on :8765 (python3 -m http.server 8765), then
//   node store/make-assets.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://localhost:8765/store/';
const OUT = new URL('.', import.meta.url).pathname;
const SHOTS = [
  ...[1, 2, 3, 4, 5].map(n => ({ url: `shots.html?shot=${n}`, w: 1280, h: 800, file: `screenshot-${n}.png` })),
  { url: 'tile.html?size=small', w: 440, h: 280, file: 'tile-small-440x280.png' },
  { url: 'tile.html?size=marquee', w: 1400, h: 560, file: 'tile-marquee-1400x560.png' },
];

const profile = join(OUT, '.chrome-profile');
mkdirSync(profile, { recursive: true });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch('http://127.0.0.1:9334/json')).json(); if (targets.length) break; } catch {}
  await sleep(200);
}
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

await send('Page.enable');
let failed = 0;
for (const s of SHOTS) {
  // The store wants these exact pixel sizes, so no retina scaling.
  await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + s.url });
  await sleep(300);
  while (!(await evaluate('window.__ready === true'))) await sleep(100);
  const err = await evaluate('window.__error || null');
  if (err) { failed++; console.error(s.file, 'failed:', err); continue; }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: s.w, height: s.h, scale: 1 } });
  writeFileSync(join(OUT, s.file), Buffer.from(shot.result.data, 'base64'));
  console.log('saved', s.file);
}
ws.close();
chrome.kill();
process.exitCode = failed ? 1 : 0;
