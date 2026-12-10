// Everything that talks to Gmail lives in this one file.
// Gmail has no public API for signed-in browser sessions, so this uses the same
// internal endpoints the Gmail web app uses. If Gmail changes, fix it here.

const ORIGIN = 'https://mail.google.com';
const MAX_ACCOUNTS = 10;

const SEARCH_BODY = '[[79,51,null,"__Q__",[null,null,null,null,0,null,null,null,null,null,null,__NOW__,__TZOFF__,null,null,null,null,null,null,null,null,null,null,0,0,0,0],"itemlist-ViewType(79)-8",1,2000,null,0,null,null,null,1,null,[1,0,0,null,null,null,1,null,null,1,null,null,1,null,1,null,null,null,null,null,0],null,null,1,null,null,0,1,0,[],0,0,null,null,null,null,null,[__NOW__,null,null,596]],null,[0,5,null,null,1,1,1]]';

const tzOffsetMs = () => -new Date().getTimezoneOffset() * 60000;
const tzName = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const isMsgId = x => typeof x === 'string' && /^msg-[fa]:(r-?)?\d+$/.test(x); // msg-a:r-123 is a just-sent message
const isPerson = p => Array.isArray(p) && typeof p[1] === 'string' && p[1].includes('@');

export class SignedOutError extends Error {}

// ---------- accounts ----------

// Find every Gmail account signed in to this Chrome profile, with its inbox unread count.
// Account slots are numbered 0, 1, 2... and the first missing one redirects to a login page.
export async function discoverAccounts() {
  // Check all slots at once, then keep them in order up to the first empty one.
  const slots = await Promise.all(Array.from({ length: MAX_ACCOUNTS }, (_, n) => probeSlot(n)));
  const accounts = [];
  for (const [n, slot] of slots.entries()) {
    if (slot === 'signed-out') continue; // a session Gmail no longer accepts: skip it, keep looking
    if (!slot || accounts.some(a => a.email === slot.email)) break;
    accounts.push({ n, ...slot });
  }
  return accounts;
}

async function probeSlot(n) {
  try {
    const r = await fetch(`${ORIGIN}/mail/u/${n}/feed/atom`, { credentials: 'include', redirect: 'manual' });
    // 401: the slot exists but its session expired. Gmail asks for a password here, and
    // rules.json strips that request so Chrome does not pop up a sign-in box.
    if (r.status === 401) return 'signed-out';
    if (r.type === 'opaqueredirect' || r.status !== 200) return null;
    const xml = await r.text();
    const m = xml.match(/Inbox for ([^<]+)</);
    if (!m) return null;
    const c = xml.match(/<fullcount>(\d+)<\/fullcount>/);
    return { email: m[1].trim(), unread: c ? Number(c[1]) : 0, latest: feedEntries(xml) };
  } catch (e) {
    return null;
  }
}

// The feed also lists the newest unread inbox emails (up to 20). Used for desktop notifications.
const unxml = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()]
  ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));
function feedEntries(xml) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const tag = t => unxml((e.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [, ''])[1]).trim();
    const author = (e.match(/<author>([\s\S]*?)<\/author>/) || [, ''])[1];
    const name = unxml((author.match(/<name>([\s\S]*?)<\/name>/) || [, ''])[1]).trim();
    const email = unxml((author.match(/<email>([\s\S]*?)<\/email>/) || [, ''])[1]).trim();
    return { id: tag('id'), subject: tag('title'), snippet: tag('summary'), from: name || email, date: Date.parse(tag('issued')) || 0 };
  }).filter(x => x.id);
}

// ---------- session ----------

// Per-account values Gmail expects on every request. They come from the Gmail page itself.
async function loadSession(n) {
  const r = await fetch(`${ORIGIN}/mail/u/${n}/`, { credentials: 'include' });
  // A signed-out slot silently redirects to /u/0 or to a login page.
  if (!new URL(r.url).pathname.startsWith(`/mail/u/${n}/`)) throw new SignedOutError();
  const html = await r.text();
  const w = html.match(/"w43KIf":\["sdpc","([^"]+)","([^"]+)"/);
  const build = html.match(/gmail\.pinto-server_\d{8}\.\d{2}_p\d+/);
  const g = html.match(/var GLOBALS=\[null,null,(\d+)/);
  if (!w || !build || !g) throw new SignedOutError();
  return { token: w[1], key: w[2], build: build[0], g2: Number(g[1]) };
}

function btai(s) {
  return JSON.stringify([null, null, null, null, s.key, null, 25, s.build, 1, 5, '', tzOffsetMs(), tzName(),
    null, null, s.g2, '', '', Date.now(), null, null]);
}

const sessions = new Map(); // account slot -> promise of session values

async function post(n, path, body, signal) {
  if (!sessions.has(n)) sessions.set(n, loadSession(n));
  let s;
  try { s = await sessions.get(n); } catch (e) { sessions.delete(n); throw e; }
  return fetch(`${ORIGIN}/sync/u/${n}/i/${path}?hl=en&c=1&rt=r&pt=ji`, {
    method: 'POST', credentials: 'include', signal,
    headers: { 'Content-Type': 'application/json', 'X-Framework-Xsrf-Token': s.token, 'X-Gmail-BTAI': btai(s) },
    body,
  });
}

// Send a request, reloading stale session values once (Gmail answers 400, 432, 449 or 500).
async function call(account, path, body, signal, { once = false } = {}) {
  let r = await post(account.n, path, body, signal);
  // A stale session is rejected with a 4xx before anything happens, so retrying is safe.
  // For sending (once=true) a 5xx might mean it went out, so never resend then.
  if (!r.ok && !(once && r.status >= 500)) {
    sessions.delete(account.n);
    r = await post(account.n, path, body, signal);
  }
  if (r.status === 401 || r.status === 403) throw new SignedOutError();
  if (!r.ok) throw new Error(`Gmail answered ${r.status}`);
  const text = await r.text();
  if (text.startsWith('["er"')) throw new Error('Gmail returned an error');
  return JSON.parse(text);
}

// ---------- search ----------

function searchBody(q) {
  return SEARCH_BODY.replaceAll('"__Q__"', JSON.stringify(q))
    .replaceAll('__NOW__', String(Date.now()))
    .replaceAll('__TZOFF__', String(tzOffsetMs()));
}

// Search one account. Returns up to about 50 threads.
export async function searchAccount(account, q, signal) {
  return parseThreads(await call(account, 'bv', searchBody(q), signal), account);
}

// Gmail's response moves things around between versions, so find threads by their shape
// instead of by a fixed path. A thread looks like [subject, snippet, dateMs, "thread-f:123", messages, ...].
export function parseThreads(resp, account) {
  const seen = new Set(), out = [];
  // thread-f:123 is a received conversation; thread-a:r123 (or r-123) is one this account started.
  const isThread = t => Array.isArray(t) && typeof t[3] === 'string' && /^thread-[fa]:(r-?)?\d+/.test(t[3]);
  (function walk(x, depth) {
    if (!Array.isArray(x) || depth > 8) return;
    if (isThread(x[0])) {
      const t = x[0];
      const tid = t[3].split('|')[0];
      const id = tid.slice(tid.indexOf(':') + 1);
      if (seen.has(id)) return;
      seen.add(id);
      const msgs = Array.isArray(t[4]) ? t[4].filter(Array.isArray) : [];
      out.push({
        key: `${account.n}:${id}`,
        id, tid,
        account,
        msgIds: msgs.map(m => m[0]).filter(isMsgId),
        subject: typeof t[0] === 'string' ? t[0] : '',
        snippet: typeof t[1] === 'string' ? t[1] : '',
        date: typeof t[2] === 'number' ? t[2] : 0,
        from: senders(msgs.map(m => m[1]), account.email),
        count: msgs.length,
        unread: msgs.some(m => Array.isArray(m[10]) && m[10].includes('^u')),
        url: threadUrl(account, id, msgs.map(m => m[0])),
      });
      return;
    }
    for (const y of x) walk(y, depth + 1);
  })(resp, 0);
  return out;
}

// Gmail links take a hex id. Started-here threads (r123) have none, but Gmail also
// opens a conversation from any of its received message ids, so use one of those.
export function threadUrl(account, id, msgIds = []) {
  const base = `${ORIGIN}/mail/?authuser=${encodeURIComponent(account.email)}`;
  const num = /^\d+$/.test(id) ? id : msgIds.map(m => /^msg-f:(\d+)$/.exec(m)?.[1]).find(Boolean);
  return num ? `${base}#all/${BigInt(num).toString(16)}` : `${base}#inbox`;
}

// "Maria Santos", or the last two people in a conversation like "Maria, me", similar to Gmail.
function senders(people, self) {
  const names = [];
  for (const p of people) {
    if (!isPerson(p)) continue;
    const isMe = p[1].toLowerCase() === self.toLowerCase();
    const name = isMe ? 'me' : (typeof p[2] === 'string' && p[2]) || p[1];
    if (!names.includes(name)) names.push(name);
  }
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  return names.map(n => (n === 'me' ? n : n.split(/[\s@]/)[0])).slice(-2).join(', ');
}

// ---------- reading a conversation ----------

// Load every message of a conversation: sender, recipients, date, HTML body, attachments.
export async function getThread(thread) {
  const resp = await call(thread.account, 'fd', JSON.stringify([[[thread.tid, 1]], 1]));
  const summaries = new Map(), details = new Map();
  (function walk(x, depth) {
    if (!Array.isArray(x) || depth > 12) return;
    // Summary: ["msg-f:1", [1, email, name], dateMs, [labels], ...]
    if (isMsgId(x[0]) && isPerson(x[1]) && typeof x[2] === 'number') summaries.set(x[0], x);
    // Detail: ["msg-f:1", [to, ..., body parts at 5, ...]]
    else if (isMsgId(x[0]) && Array.isArray(x[1]) && Array.isArray(x[1][5])) details.set(x[0], x[1]);
    for (const y of x) walk(y, depth + 1);
  })(resp, 0);

  const ids = [...new Set([...summaries.keys(), ...details.keys()])];
  const messages = ids.map(id => {
    const s = summaries.get(id) || [], d = details.get(id) || [];
    const from = isPerson(s[1]) ? s[1] : (isPerson(d[11]) ? d[11] : [null, '', '']);
    const parts = Array.isArray(d[5]?.[1]) ? d[5][1] : [];
    return {
      id,
      fromEmail: from[1] || '',
      fromName: (typeof from[2] === 'string' && from[2]) || from[1] || '',
      to: (Array.isArray(d[0]) ? d[0] : []).filter(isPerson).map(p => p[2] || p[1]),
      toPeople: (Array.isArray(d[0]) ? d[0] : []).filter(isPerson).map(p => ({ email: p[1], name: typeof p[2] === 'string' ? p[2] : '' })),
      messageId: typeof d[7] === 'string' && d[7].startsWith('<') ? d[7] : '', // the email's Message-ID header
      date: typeof s[2] === 'number' ? s[2] : (typeof d[16] === 'number' ? d[16] : 0),
      unread: Array.isArray(s[3]) && s[3].includes('^u'),
      snippet: typeof d[6] === 'string' ? d[6] : '',
      // Part kind 0 is the message itself, 1 is quoted earlier text that Gmail hides behind "...".
      parts: parts.filter(p => typeof p?.[2]?.[1] === 'string').map(p => ({ quoted: p[0] === 1, html: p[2][1] })),
      attachments: (Array.isArray(d[13]) ? d[13] : [])
        .map(a => a?.[0]?.[3]).filter(a => Array.isArray(a) && typeof a[2] === 'string')
        .map(a => ({ name: a[2], type: typeof a[3] === 'string' ? a[3] : '' })),
    };
  }).sort((a, b) => a.date - b.date);
  return { ...thread, messages };
}

// ---------- read / unread ----------

// Add and remove Gmail system labels on every message of a thread.
async function changeLabels(thread, add, remove) {
  const body = JSON.stringify([null, [[[4, [thread.tid, [null, null, null, null, null, null, [add, remove, thread.msgIds]]]]]],
    [1, Date.now(), null, null, [null, 0], null, 1], null, 2]);
  await call(thread.account, 's', body);
}

export async function setUnread(thread, unread) {
  await (unread ? changeLabels(thread, ['^u'], null) : changeLabels(thread, null, ['^u']));
}

// Report spam the way Gmail does: move to Spam, out of the inbox. undo puts it back.
export async function setSpam(thread, spam) {
  await (spam ? changeLabels(thread, ['^s'], ['^i']) : changeLabels(thread, ['^i'], ['^s']));
}

// Archive the way Gmail does: out of the inbox, nothing else changes. undo puts it back.
export async function setArchived(thread, archived) {
  await (archived ? changeLabels(thread, null, ['^i']) : changeLabels(thread, ['^i'], null));
}

// ---------- reply ----------

const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const randomDigits = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b % 10).join('');
const randomHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 16).toString(16)).join('');

// Who a reply goes to: the sender of the last message, or, if that was you, the people you wrote to.
export function replyTarget(thread, messages) {
  const self = thread.account.email.toLowerCase();
  const last = [...messages].reverse().find(m => m.fromEmail) || messages.at(-1);
  if (!last) return null;
  const fromMe = last.fromEmail.toLowerCase() === self;
  const to = fromMe ? last.toPeople.filter(p => p.email.toLowerCase() !== self) : [{ email: last.fromEmail, name: last.fromName }];
  return { message: last, to: to.length ? to : [{ email: last.fromEmail, name: last.fromName }] };
}

// Send a plain-text reply in a conversation, the same way Gmail's own Send button does.
// Gmail threads it and keeps a copy in Sent.
export async function sendReply(thread, messages, text) {
  const target = replyTarget(thread, messages);
  if (!target) throw new Error('Nothing to reply to');
  const { message: orig, to } = target;
  const when = new Date(orig.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const quote = `<br><div class="gmail_quote"><div dir="ltr" class="gmail_attr">On ${escapeHtml(when)} ${escapeHtml(orig.fromName || orig.fromEmail)} &lt;${escapeHtml(orig.fromEmail)}&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">${originalHtml(orig)}</blockquote></div>`;
  const subject = /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`;
  await send(thread, messages, orig, to, subject, [[0, textHtml(text)], [2, quote]], text, 2);
  return { to };
}

// Forward one email of a conversation with an optional note on top, the way Gmail's Forward does:
// the "Forwarded message" header and the original email go in the body. Attachments are not carried over.
export async function sendForward(thread, messages, orig, to, text = '') {
  const when = new Date(orig.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(/, (\d+:)/, ' at $1');
  const toLine = orig.toPeople.map(p => `${escapeHtml(p.name || '')} &lt;${escapeHtml(p.email)}&gt;`).join(', ');
  const head = `---------- Forwarded message ---------<br>From: <strong class="gmail_sendername" dir="auto">${escapeHtml(orig.fromName || orig.fromEmail)}</strong> <span dir="auto">&lt;${escapeHtml(orig.fromEmail)}&gt;</span><br>Date: ${escapeHtml(when)}<br>Subject: ${escapeHtml(thread.subject || '')}<br>To: ${toLine}<br>`;
  const note = text ? `${escapeHtml(text).replace(/\r?\n/g, '<br>')}<br><br>` : '';
  const html = `<div dir="ltr">${note}<div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">${head}</div><br><br>${originalHtml(orig)}</div></div>`;
  const subject = /^fwd?:/i.test(thread.subject) ? thread.subject : `Fwd: ${thread.subject}`;
  await send(thread, messages, orig, to, subject, [[0, html]], text, 3);
  return { to };
}

const textHtml = text => `<div dir="ltr">${escapeHtml(text).replace(/\r?\n/g, '<br>')}</div>`;
const originalHtml = m => m.parts.filter(p => !p.quoted).map(p => p.html).join('');

// One outgoing message in the conversation. kind 2 = reply, 3 = forward (as Gmail marks them).
async function send(thread, messages, orig, to, subject, parts, text, kind) {
  const me = thread.account.email;
  const myName = messages.find(m => m.fromEmail.toLowerCase() === me.toLowerCase())?.fromName || null;
  const now = Date.now();
  const id = `msg-a:r-${randomDigits(19)}`;
  const syncId = `s:${randomHex(16)}|#${id}|0`;

  const msg = new Array(78).fill(null);
  msg[0] = id;
  msg[1] = [1, me, myName, null, null, null, null, null, null, me];
  msg[2] = to.map(p => [1, p.email, p.name || null]);
  msg[6] = now;
  msg[7] = subject;
  msg[8] = [null, parts, null, null, null, null, 1];
  msg[10] = ['^all', '^pfg', '^f_bt', '^f_btns', '^f_cl'];
  if (orig.messageId) msg[15] = orig.messageId;
  msg[17] = now;
  msg[35] = [null, null, null, null, null, 0];
  msg[36] = [null, null, null, 0];
  msg[41] = 0;
  msg[42] = [0, 0, text.length, null, 0];
  msg[51] = syncId;
  msg[74] = kind;
  msg[76] = [null, null, null, null, null, null, syncId];
  msg[77] = [];

  const action = new Array(14).fill(null);
  action[13] = [msg, orig.id, 1, null, [orig.date]];
  const req = [[null, null, 2], [[[5, [thread.tid, action]]]], null, [null, 1, now, 1, 94], 2];
  await call(thread.account, 's', JSON.stringify(req), undefined, { once: true });
}
