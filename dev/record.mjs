// Records dev/promo.html to frames with headless Chrome, then makes an MP4 and a GIF with ffmpeg.
// Usage: serve the repo root on :8765 (python3 -m http.server 8765), then
//   node dev/record.mjs <output folder> [page url]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || 'promo-out';
const FRAMES = join(OUT, 'frames');
const FPS = 25;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL_ = process.argv[3] || 'http://localhost:8765/dev/promo.html'; // e.g. ...promo.html?ru for the Russian cut

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });
const profile = join(OUT, 'chrome-profile');

const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profile}`,
  '--window-size=1280,720', '--hide-scrollbars', '--force-device-scale-factor=2', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch('http://127.0.0.1:9333/json')).json(); if (targets.length) break; } catch {}
  await sleep(200);
}
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
await send('Page.enable');
await send('Page.navigate', { url: URL_ });
while (!(await evaluate('window.__start === true'))) await sleep(50);

// Chrome pushes a frame on every repaint (screencast). Each frame lands in the
// time slot it was painted in; empty slots repeat the previous frame.
const shots = [];
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.method !== 'Page.screencastFrame') return;
  shots.push({ t: m.params.metadata.timestamp * 1000, data: m.params.data });
  ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: m.params.sessionId } }));
});
await send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 2560, maxHeight: 1440, everyNthFrame: 1 });
while (!(await evaluate('window.__done === true'))) await sleep(100);
const doneAt = Date.now(); // a still end card sends no new frames, so end on the clock
await send('Page.stopScreencast');
const t0 = shots[0].t, tEnd = Math.max(shots.at(-1).t + 400, doneAt);
// Scene start times in seconds from the first frame, for placing a voice-over.
writeFileSync(join(OUT, 'marks.json'), JSON.stringify(((await evaluate('window.__marks')) || []).map(m => +((m - t0) / 1000).toFixed(3))));
let n = 0, k = 0;
for (let t = t0; t <= tEnd; t += 1000 / FPS, n++) {
  while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
  writeFileSync(join(FRAMES, `f${String(n).padStart(5, '0')}.jpg`), Buffer.from(shots[k].data, 'base64'));
}
const err = await evaluate('window.__error || null');
ws.close();
chrome.kill();
if (err) { console.error('promo failed:', err); process.exit(1); }
console.log(`${n} frames, ${(n / FPS).toFixed(1)} s`);

const run = args => new Promise((res, rej) => {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
  p.on('exit', c => (c ? rej(new Error('ffmpeg ' + c)) : res()));
});
await run(['-framerate', String(FPS), '-i', join(FRAMES, 'f%05d.jpg'), '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', join(OUT, 'inboxbar-promo.mp4')]);
await run(['-framerate', String(FPS), '-i', join(FRAMES, 'f%05d.jpg'), '-vf', 'fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a', join(OUT, 'inboxbar-promo.gif')]);
console.log('done:', OUT);
