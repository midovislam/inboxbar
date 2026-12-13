import { discoverAccounts, searchAccount, getThread, setUnread, setSpam, setArchived, threadUrl, sendReply, sendForward, replyTarget, SignedOutError } from './gmail.js';
import { findCode, htmlToText } from './otp.js';

// A Gmail link that opens the conversation on this one email. Messages sent from here have no Gmail id yet: open the conversation.
const messageUrl = (t, m) => (/^thread-f:\d+$/.test(t.tid) && /^msg-f:\d+$/.test(m.id)
  ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(t.account.email)}#all/${t.tid}|${m.id}` // Gmail's own link to one email
  : t.url);

const COLORS = ['#1a73e8', '#188038', '#e37400', '#a142f4', '#d93025', '#007b83', '#c5221f', '#9334e6', '#b06000', '#1967d2'];
const DEBOUNCE_MS = 450;
const REFRESH_MS = 60 * 1000;
// What the list shows when the search box is empty. Searching always looks everywhere.
const VIEWS = {
  unread: { q: 'in:inbox is:unread', label: 'Unread' },
  inbox: { q: 'in:inbox', label: 'Inbox' },
  sent: { q: 'in:sent', label: 'Sent' },
};
// "Primary tab only" hides Promotions, Social and Updates from Unread and Inbox.
let primaryOnly = localStorage.primaryOnly === '1';
const usesPrimary = () => primaryOnly && state.view !== 'sent';
const viewQuery = () => VIEWS[state.view].q + (usesPrimary() ? ' category:primary' : '');
const viewLabel = () => VIEWS[state.view].label + (usesPrimary() ? ' · Primary' : '');

const $ = id => document.getElementById(id);
const input = $('q'), list = $('list'), meta = $('meta'), alerts = $('alerts');
const omni = $('form'), scopeBtn = $('scope'), accBtn = $('accBtn'), viewMenu = $('viewMenu'), accMenu = $('accMenu');
const clearBtn = $('clear'), refreshBtn = $('refresh');

// ---------- theme ----------
// "auto" follows the computer's light or dark setting; the button cycles auto, dark, light.
const THEMES = {
  auto: { label: 'Theme: same as your computer', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-2V4a8 8 0 0 1 0 16z' },
  dark: { label: 'Theme: dark', icon: 'M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z' },
  light: { label: 'Theme: light', icon: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM2 13h2a1 1 0 0 0 0-2H2a1 1 0 0 0 0 2zm18 0h2a1 1 0 0 0 0-2h-2a1 1 0 0 0 0 2zM11 2v2a1 1 0 0 0 2 0V2a1 1 0 0 0-2 0zm0 18v2a1 1 0 0 0 2 0v-2a1 1 0 0 0-2 0zM5.99 4.58a1 1 0 0 0-1.41 1.41l1.06 1.06a1 1 0 0 0 1.41-1.41L5.99 4.58zm12.37 12.37a1 1 0 0 0-1.41 1.41l1.06 1.06a1 1 0 0 0 1.41-1.41l-1.06-1.06zm1.06-10.96a1 1 0 0 0-1.41-1.41l-1.06 1.06a1 1 0 0 0 1.41 1.41l1.06-1.06zM7.05 18.36a1 1 0 0 0-1.41-1.41l-1.06 1.06a1 1 0 0 0 1.41 1.41l1.06-1.06z' },
};
let themePref = THEMES[localStorage.theme] ? localStorage.theme : 'auto';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => themePref === 'dark' || (themePref === 'auto' && darkQuery.matches);
function applyTheme() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  const b = $('theme');
  b.title = b.ariaLabel = THEMES[themePref].label;
  b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="${THEMES[themePref].icon}"/></svg>`;
  reader.querySelectorAll('iframe').forEach(f => f._theme?.());
}
darkQuery.addEventListener('change', applyTheme);
$('theme').addEventListener('click', () => {
  themePref = { auto: 'dark', dark: 'light', light: 'auto' }[themePref];
  localStorage.theme = themePref;
  applyTheme();
  toast(THEMES[themePref].label);
});

// ---------- desktop notifications switch ----------
// The background shows the notifications; this button only turns them on or off.
const BELL = {
  on: 'M12 22c1.1 0 2-.9 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
};
let notifyOn = false;
function applyNotify() {
  const b = $('notify');
  b.title = b.ariaLabel = notifyOn ? 'Desktop notifications: on' : 'Desktop notifications: off';
  // Off: the same bell, faded, with a line through it.
  b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" opacity="${notifyOn ? 1 : .45}" d="${BELL.on}"/>`
    + (notifyOn ? '' : '<path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>') + '</svg>';
}
applyNotify();
if (globalThis.chrome?.storage) chrome.storage.local.get('notify').then(v => { notifyOn = v.notify === true; applyNotify(); });
else $('notify').hidden = true;
$('notify').addEventListener('click', () => {
  notifyOn = !notifyOn;
  chrome.storage.local.set({ notify: notifyOn });
  applyNotify();
  toast(notifyOn ? 'Desktop notifications on' : 'Desktop notifications off');
});

const listView = $('listView'), readView = $('readView'), reader = $('reader');
applyTheme();

const COPY_SVG = '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>';
const READ_SVG = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M18.83 7h-2.6L10.5 4 4 7.4V17c-1.1 0-2-.9-2-2V7.17c0-.53.32-1.09.8-1.34L10.5 2l7.54 3.83c.43.23.73.7.79 1.17zM20 8H7c-1.1 0-2 .9-2 2v9c0 1.1.9 2 2 2h13c1.1 0 2-.9 2-2v-9c0-1.1-.9-2-2-2zm0 3.67L13.5 15 7 11.67V10l6.5 3.33L20 10v1.67z"/></svg>';
const SPAM_SVG = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M15.73 3H8.27L3 8.27v7.46L8.27 21h7.46L21 15.73V8.27L15.73 3zM19 14.9 14.9 19H9.1L5 14.9V9.1L9.1 5h5.8L19 9.1v5.8zM11 7h2v6h-2zm0 8h2v2h-2z"/></svg>';
const ARCHIVE_SVG = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="m20.54 5.23-1.39-1.68C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27zM6.24 5h11.52l.81.97H5.44l.8-.97zM5 19V8h14v11H5zm8.45-9h-2.9v3H8l4 4 4-4h-2.55z"/></svg>';
const UNREAD_SVG = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M22 8.98V18c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2h10.1c-.06.32-.1.66-.1 1 0 1.48.65 2.79 1.67 3.71L12 11 4 6v2l8 5 5.3-3.32c.54.2 1.1.32 1.7.32 1.13 0 2.16-.39 3-1.02zM16 5c0 1.66 1.34 3 3 3s3-1.34 3-3-1.34-3-3-3-3 1.34-3 3z"/></svg>';

const state = {
  accounts: [],          // [{ n, email, unread, color, label }]
  threads: [],           // results of the current view, all accounts
  failed: [],            // [{ account, signedOut }]
  filter: null,          // account slot to show alone, or null for all
  query: '',             // the search the list currently shows ('' = the view below)
  view: 'unread',        // unread, inbox or sent, used while the search box is empty
  open: null,            // thread open in the reader
};
let accountsReady = null;
let current = null;      // AbortController for the load in flight
let timer = null;

// ---------- small helpers ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function iconButton(svg, title, cls = 'ic') {
  const b = el('button', cls);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = svg; // static icon markup from this file only
  return b;
}

function formatDate(ms, long) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (!long && d.toDateString() === y.toDateString()) return 'Yesterday';
  const opts = d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' };
  const date = long ? d.toLocaleDateString([], opts) : (d.getFullYear() === now.getFullYear()
    ? d.toLocaleDateString([], opts) : d.toLocaleDateString([], { year: '2-digit', month: 'numeric', day: 'numeric' }));
  return long ? `${date}, ${time}` : date;
}

let toastTimer = null;
// An optional undo shows an Undo button and keeps the message up longer.
function toast(text, undo) {
  const t = $('toast');
  t.replaceChildren(text);
  if (undo) {
    const b = el('button', 'undo', 'Undo');
    b.addEventListener('click', () => { t.hidden = true; undo(); });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 1800);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${text}`);
  } catch (e) {
    toast('Could not copy');
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- accounts ----------

function labelAccounts(accts) {
  const base = a => {
    const [local, domain] = a.email.split('@');
    return /^(gmail|googlemail)\.com$/i.test(domain) ? local : domain.replace(/\.[^.]+$/, '');
  };
  const counts = {};
  accts.forEach(a => { counts[base(a)] = (counts[base(a)] || 0) + 1; });
  accts.forEach((a, i) => {
    a.color = COLORS[i % COLORS.length];
    const b = base(a);
    a.label = counts[b] > 1 ? `${a.email.split('@')[0]}@${b}` : b;
  });
  return accts;
}

async function loadAccounts() {
  try {
    // Inside the extension, ask the background (see background.js); the dev preview has no background.
    const found = globalThis.chrome?.runtime?.id ? await chrome.runtime.sendMessage('accounts') : await discoverAccounts();
    state.accounts = labelAccounts(found || []);
  } catch (e) {
    state.accounts = [];
  }
  if (state.filter != null && !state.accounts.some(a => a.n === state.filter)) state.filter = null;
  updateBadge();
  return state.accounts;
}

function updateBadge() {
  if (!globalThis.chrome?.action) return;
  const total = state.accounts.reduce((s, a) => s + (a.unread || 0), 0);
  chrome.action.setBadgeText({ text: total ? (total > 999 ? '999+' : String(total)) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
}

// ---------- list ----------

const CARET = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5z"/></svg>';
const VIEW_ICONS = {
  unread: '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M22 8.98V18c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2h10.1c-.06.32-.1.66-.1 1 0 1.48.65 2.79 1.67 3.71L12 11 4 6v2l8 5 5.3-3.32c.54.2 1.1.32 1.7.32 1.13 0 2.16-.39 3-1.02zM16 5c0 1.66 1.34 3 3 3s3-1.34 3-3-1.34-3-3-3-3 1.34-3 3z"/></svg>',
  inbox: '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M19 3H5a2 2 0 0 0-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5a2 2 0 0 0-2-2zm0 12h-4c0 1.66-1.35 3-3 3s-3-1.34-3-3H5V5h14v10z"/></svg>',
  sent: '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z"/></svg>',
};
const PRIMARY_SVG = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M3 4h18v2H3zm3 7h12v2H6zm3 7h6v2H9z"/></svg>';
const unreadCount = n => state.accounts.filter(a => n == null || a.n === n).reduce((s, a) => s + (a.unread || 0), 0);
const countText = n => (n > 99 ? '99+' : String(n));

// Left end of the bar: "Unread 3", "Inbox" or "Sent", opens the view menu.
function renderScope() {
  scopeBtn.replaceChildren(viewLabel());
  const n = state.view === 'unread' && !primaryOnly ? unreadCount(state.filter) : 0; // Gmail's count covers every tab
  if (n) scopeBtn.append(el('span', 'cnt', countText(n)));
  scopeBtn.insertAdjacentHTML('beforeend', CARET);
  viewMenu.replaceChildren();
  for (const [k, v] of Object.entries(VIEWS)) {
    const b = el('button', 'item' + (k === state.view && !input.value.trim() ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.innerHTML = VIEW_ICONS[k];
    b.append(v.label);
    if (k === 'unread' && unreadCount()) b.append(el('span', 'k', countText(unreadCount())));
    b.addEventListener('click', () => {
      closeMenus();
      state.view = k;
      input.value = ''; // a view replaces any search
      onInput();
    });
    viewMenu.append(b);
  }
  const p = el('button', 'item' + (primaryOnly ? ' on' : ''));
  p.type = 'button';
  p.setAttribute('role', 'menuitemcheckbox');
  p.setAttribute('aria-checked', String(primaryOnly));
  p.innerHTML = PRIMARY_SVG;
  p.append('Primary tab only');
  p.title = 'Hide Promotions, Social and Updates in Unread and Inbox';
  p.addEventListener('click', () => {
    closeMenus();
    primaryOnly = !primaryOnly;
    localStorage.primaryOnly = primaryOnly ? '1' : '0';
    input.value = '';
    onInput();
  });
  viewMenu.append(el('div', 'sep'), p);
}

// Right end of the bar: account faces, opens the account menu.
function renderAccounts() {
  accBtn.replaceChildren();
  accMenu.replaceChildren();
  accBtn.hidden = state.accounts.length < 2;
  if (accBtn.hidden) return;
  const face = (a, cls = 'face') => { const f = el('span', cls, a.label[0].toUpperCase()); f.style.background = a.color; return f; };
  const failedOf = a => state.failed.find(f => f.account.n === a.n);
  const sel = state.accounts.find(a => a.n === state.filter);
  const shown = sel ? [sel] : state.accounts.slice(0, 3);
  for (const a of shown) accBtn.append(face(a));
  if (!sel && state.accounts.length > 3) accBtn.append(el('span', 'more', `+${state.accounts.length - 3}`));
  if (state.failed.length) accBtn.append(el('span', 'warn', '!'));
  accBtn.title = sel ? `Showing ${sel.email} only` : 'Showing all accounts';

  const pick = n => { closeMenus(); state.filter = n; renderList(); setMeta(null, state.accounts.length); };
  const all = el('button', 'item' + (state.filter == null ? ' on' : ''), 'All accounts');
  all.type = 'button';
  if (state.view !== 'sent' && unreadCount()) all.append(el('span', 'k', countText(unreadCount())));
  all.addEventListener('click', () => pick(null));
  accMenu.append(all);
  for (const a of state.accounts) {
    const b = el('button', 'item' + (state.filter === a.n ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    const failed = failedOf(a);
    b.append(face(a, 'face sm'), el('span', 'em', a.email));
    if (failed) b.append(el('span', 'k bad', failed.signedOut ? 'sign in' : 'error'));
    else if (state.view !== 'sent' && a.unread) b.append(el('span', 'k', countText(a.unread)));
    b.addEventListener('click', () => pick(a.n));
    accMenu.append(b);
  }
}

function renderBar() {
  renderScope();
  renderAccounts();
  omni.classList.toggle('searching', document.activeElement === input || !!input.value);
}

function closeMenus() { viewMenu.hidden = accMenu.hidden = true; }
function toggleMenu(m) {
  const open = m.hidden;
  closeMenus();
  m.hidden = !open;
  if (open) m.querySelector('.item.on, .item')?.focus();
}

function visibleThreads() {
  const ts = state.filter == null ? state.threads : state.threads.filter(t => t.account.n === state.filter);
  return ts.slice().sort((x, y) => y.date - x.date);
}

function row(t) {
  const a = el('a', 'r' + (t.unread ? ' unread' : ''));
  a.href = t.url;
  a.dataset.key = t.key;
  a.title = t.account.email;
  const bar = el('span', 'bar'); bar.style.background = t.account.color;
  const from = el('span', 'from', t.from || '(unknown sender)');
  if (t.count > 1) from.append(el('span', 'cnt', String(t.count)));
  from.append(el('span', 'acct', t.account.label));
  const line2 = el('div', 'line2');
  line2.append(el('span', 's', t.subject || '(no subject)'));
  if (t.snippet) line2.append(` - ${t.snippet}`);
  // Quick actions on hover. Archive and spam make no sense for your own sent mail.
  const acts = el('span', 'acts');
  const quick = [[t.unread ? READ_SVG : UNREAD_SVG, t.unread ? 'Mark as read' : 'Mark as unread', 'toggle']];
  if (state.view !== 'sent' || state.query) quick.unshift([ARCHIVE_SVG, 'Archive', 'archive'], [SPAM_SVG, 'Report spam', 'spam']);
  for (const [svg, title, action] of quick) {
    const b = iconButton(svg, title);
    b.dataset.action = action;
    acts.append(b);
  }
  a.append(bar, from, el('span', 'date', formatDate(t.date)), line2, acts);
  if (t.code === undefined) t.code = findCode(t.subject, t.snippet);
  if (t.code) {
    const chip = el('button', 'codechip');
    chip.type = 'button';
    chip.dataset.action = 'copy';
    chip.title = 'Copy code';
    chip.innerHTML = COPY_SVG;
    chip.append(t.code);
    a.append(chip);
  }
  return a;
}

function renderList() {
  renderBar();
  const ts = visibleThreads();
  const scroll = list.scrollTop;
  const focusKey = document.activeElement?.closest?.('a.r')?.dataset.key;
  if (!ts.length) {
    const box = el('div', 'empty');
    if (!state.accounts.length) {
      box.append(el('h3', null, 'No Gmail accounts found'), el('div', null, 'Sign in to Gmail in this Chrome profile, then press the refresh button above.'));
    } else if (state.query) {
      box.append(el('h3', null, 'No matches'), el('div', null, `Nothing matched "${state.query}".`));
      const tip = el('div', 'tip');
      tip.append('Gmail search words work here too, like ', el('code', null, 'from:anna'), ' ', el('code', null, 'has:attachment'), ' or ', el('code', null, 'older_than:1y'), '.');
      box.append(tip);
    } else if (state.view === 'unread') {
      box.append(el('h3', null, 'All caught up'), el('div', null, 'No unread email in the inbox. New mail shows up here on its own.'));
    } else if (state.view === 'sent') {
      box.append(el('h3', null, 'Nothing sent'), el('div', null, 'No sent email in these accounts.'));
    } else {
      box.append(el('h3', null, 'Inbox is empty'), el('div', null, 'Nothing in the inbox of these accounts.'));
    }
    list.replaceChildren(box);
  } else {
    const frag = document.createDocumentFragment();
    for (const t of ts) frag.append(row(t));
    list.replaceChildren(frag);
    list.scrollTop = scroll;
    if (focusKey) list.querySelector(`a.r[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
  const allRead = meta.querySelector('.allread');
  if (allRead) allRead.hidden = !ts.some(t => t.unread);
  renderAlerts();
}

function renderAlerts() {
  alerts.replaceChildren();
  for (const { account, signedOut } of state.failed) {
    if (state.filter != null && state.filter !== account.n) continue;
    const div = el('div', 'alert');
    div.append(el('span', null, signedOut ? `${account.email} needs you to sign in again` : `Could not load ${account.email}`));
    const link = el('a', null, signedOut ? 'Sign in' : 'Retry');
    link.href = '#';
    link.addEventListener('click', e => {
      e.preventDefault();
      if (signedOut) openUrl(`https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(account.email)}&continue=${encodeURIComponent('https://mail.google.com/mail/')}`, true);
      else load({ quiet: false });
    });
    div.append(link);
    alerts.append(div);
  }
}

function showSkeleton() {
  list.replaceChildren();
  for (let i = 0; i < 8; i++) {
    const s = el('div', 'skel');
    const a = el('i'); a.style.width = `${40 + (i * 13) % 30}%`;
    const b = el('i'); b.style.width = `${70 + (i * 7) % 25}%`;
    s.append(a, b);
    list.append(s);
  }
}

function setMeta(started, done) {
  const n = visibleThreads().length;
  const total = state.accounts.length, ok = total - state.failed.length;
  const where = state.filter != null ? state.accounts.find(a => a.n === state.filter)?.email : plural(ok, 'account');
  if (done < total) { meta.textContent = `${plural(n, 'result')} so far, ${total - done} still loading…`; return; }
  const secs = started ? ` · ${((performance.now() - started) / 1000).toFixed(1)}\u00a0s` : ''; // no-break space: the s never wraps alone
  meta.textContent = state.query ? `${plural(n, 'result')} in ${where}${secs}` : `${viewLabel()} · ${plural(n, 'conversation')} · ${where}${secs}`;
  if (visibleThreads().some(t => t.unread)) {
    const b = el('button', 'allread', 'Mark all read');
    b.type = 'button';
    b.title = 'Mark every unread conversation in this list as read';
    b.addEventListener('click', markAllRead);
    meta.append(b);
  }
}

// Load the current view: the unified inbox when the box is empty, otherwise the search.
// quiet = background refresh: keep the list on screen and swap it in when everything arrives.
async function load({ quiet } = {}) {
  clearTimeout(timer);
  if (current) current.abort();
  const ctrl = new AbortController();
  current = ctrl;
  const query = input.value.trim();
  const started = performance.now();
  if (!quiet) {
    state.query = query;
    state.threads = [];
    state.failed = [];
    meta.textContent = query ? 'Searching…' : `Loading ${viewLabel().toLowerCase()}…`;
    alerts.replaceChildren();
    showSkeleton();
    refreshBtn.classList.add('spin');
  }

  await accountsReady;
  if (ctrl.signal.aborted) return;
  if (!state.accounts.length) { state.query = query; state.threads = []; refreshBtn.classList.remove('spin'); renderList(); meta.textContent = ''; return; }

  const threads = [], failed = [];
  let done = 0;
  await Promise.all(state.accounts.map(async account => {
    try {
      const found = await searchAccount(account, query || viewQuery(), ctrl.signal);
      if (ctrl.signal.aborted) return;
      threads.push(...found);
    } catch (e) {
      if (ctrl.signal.aborted || e.name === 'AbortError') return;
      failed.push({ account, signedOut: e instanceof SignedOutError });
    }
    done++;
    if (quiet || ctrl.signal.aborted) return;
    // Paint as soon as any account answers, then again as the rest arrive.
    if (threads.length || done === state.accounts.length) {
      state.threads = threads.slice();
      state.failed = failed.slice();
      renderList();
      setMeta(null, done);
    }
  }));
  if (ctrl.signal.aborted) return;

  // Keep codes already found, so rows don't flicker on refresh.
  const old = new Map(state.threads.map(t => [t.key, t]));
  for (const t of threads) if (old.has(t.key) && old.get(t.key).snippet === t.snippet) t.code = old.get(t.key).code;
  state.query = query;
  state.threads = threads;
  state.failed = failed;
  refreshBtn.classList.remove('spin');
  renderList();
  setMeta(quiet ? null : started, state.accounts.length);
}

// ---------- read / unread ----------

async function toggleRead(t, unread) {
  const before = t.unread;
  if (before === unread) return;
  t.unread = unread;
  t.account.unread = Math.max(0, (t.account.unread || 0) + (unread ? 1 : -1));
  updateBadge();
  renderList();
  try {
    await setUnread(t, unread);
  } catch (e) {
    t.unread = before;
    t.account.unread = Math.max(0, (t.account.unread || 0) + (unread ? -1 : 1));
    updateBadge();
    renderList();
    toast(e instanceof SignedOutError ? 'Sign in to this account again' : 'Could not update Gmail');
  }
}

// Every unread conversation in the list at once, a few requests at a time. Undo puts them back.
async function markAllRead() {
  const ts = visibleThreads().filter(t => t.unread);
  if (!ts.length) return;
  const flip = (list, unread) => {
    for (const t of list) {
      t.unread = unread;
      t.account.unread = Math.max(0, (t.account.unread || 0) + (unread ? 1 : -1));
    }
    updateBadge();
    renderList();
    setMeta(null, state.accounts.length);
  };
  const send = async (list, unread) => {
    const failed = [];
    for (let i = 0; i < list.length; i += 4) {
      await Promise.all(list.slice(i, i + 4).map(t => setUnread(t, unread).catch(() => failed.push(t))));
    }
    return failed;
  };
  flip(ts, false);
  const failed = await send(ts, false);
  if (failed.length) {
    flip(failed, true);
    toast(`Could not mark ${plural(failed.length, 'conversation')} as read`);
    return;
  }
  toast(`Marked ${plural(ts.length, 'conversation')} as read`, async () => {
    flip(ts, true);
    const back = await send(ts, true);
    if (back.length) { flip(back, false); toast('Could not update Gmail'); }
  });
}

// ---------- spam and archive ----------

// Take a conversation out of the list right away, then tell Gmail. Undo puts it back.
async function removeThread(t, apply, done, undone) {
  const i = state.threads.indexOf(t);
  const restore = () => {
    if (!state.threads.includes(t)) state.threads.splice(Math.max(0, i), 0, t);
    if (t.unread) t.account.unread = (t.account.unread || 0) + 1;
    updateBadge();
    renderList();
  };
  if (i >= 0) state.threads.splice(i, 1);
  if (t.unread) t.account.unread = Math.max(0, (t.account.unread || 0) - 1);
  if (state.open === t) closeReader();
  updateBadge();
  renderList();
  try {
    await apply(t, true);
  } catch (e) {
    restore();
    toast(e instanceof SignedOutError ? 'Sign in to this account again' : 'Could not update Gmail');
    return;
  }
  toast(done, async () => {
    restore();
    try { await apply(t, false); toast(undone); }
    catch (e) { toast('Could not update Gmail'); }
  });
}
const reportSpam = t => removeThread(t, setSpam, 'Reported as spam', 'Moved back to the inbox');
const archive = t => removeThread(t, setArchived, 'Archived', 'Moved back to the inbox');

// ---------- translate ----------
// Chrome's own on-device translator (Chrome 138+): the email text never leaves
// the computer. Without it, the button opens the email in Gmail, which has Translate.

const myLang = (navigator.language || 'en').split('-')[0];
const langName = code => { try { return new Intl.DisplayNames([navigator.language], { type: 'language' }).of(code); } catch { return code; } };

async function detectLang(text) {
  text = text.replace(INVISIBLE, '').trim().slice(0, 1500);
  if (!text) return null;
  // Chrome's extension language check: built in, no download needed.
  try {
    const r = await chrome.i18n.detectLanguage(text);
    const top = r?.languages?.sort((a, b) => b.percentage - a.percentage)[0];
    if (top && top.language !== 'und' && top.percentage >= 40 && scriptFits(top.language, text)) return top.language.split('-')[0];
  } catch {}
  if (!('LanguageDetector' in self)) return null;
  try {
    const det = await LanguageDetector.create();
    const [top] = await det.detect(text);
    det.destroy?.();
    return top && top.confidence > 0.4 && top.detectedLanguage !== 'und' && scriptFits(top.detectedLanguage, text) ? top.detectedLanguage.split('-')[0] : null;
  } catch { return null; }
}

// Every visible text piece in the open email: subject plus each message frame.
function textNodes() {
  const out = [];
  const take = root => {
    if (!root) return;
    const w = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.textContent.trim() && !/^(SCRIPT|STYLE)$/.test(n.parentNode?.nodeName) ? 1 : 2,
    });
    while (w.nextNode()) out.push(w.currentNode);
  };
  take(reader.querySelector('.subj'));
  reader.querySelectorAll('.msg .sn').forEach(take);
  reader.querySelectorAll('.mbody iframe').forEach(f => take(f.contentDocument?.body));
  return out;
}

// One translation state for the open conversation.
let tr = null; // { t, full, from, originals, busy, links: [] }

// Newsletters hide a preview line padded with invisible characters (U+034F, soft hyphens,
// zero-width spaces). A sample made mostly of those reads as Japanese to Chrome, so drop
// hidden elements and invisible characters before guessing the language.
const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;
function visibleText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,head,title,[hidden]').forEach(e => e.remove());
  doc.querySelectorAll('[style]').forEach(e => {
    if (/display\s*:\s*none|visibility\s*:\s*hidden|max-height\s*:\s*0|font-size\s*:\s*0|opacity\s*:\s*0(?![.\d])/i.test(e.getAttribute('style'))) e.remove();
  });
  // Keep words in neighboring cells and paragraphs apart ("Cancelada" + "Conta", not "CanceladaConta").
  doc.querySelectorAll('td,th,p,div,li,h1,h2,h3,h4,h5,h6,br,tr').forEach(e => e.after(' '));
  return (doc.body?.textContent || '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
}

function sampleText(t, full) {
  // The newest message, start of it: footers often repeat legal text in other languages.
  const last = full.messages.at(-1);
  const body = last ? visibleText(last.parts.filter(p => !p.quoted).map(p => p.html).join(' ')).slice(0, 1200) : '';
  return `${t.subject || ''}\n${body}`;
}

// A guess must match the letters actually used: Japanese needs kana or kanji, Russian Cyrillic,
// and so on. A language written in Latin letters needs mostly Latin letters.
const SCRIPTS = [
  [/^(ja|zh|ko)$/, /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g],
  [/^(ru|uk|bg|sr|be|mk|kk|ky|mn|tg)$/, /[\u0400-\u04ff]/g],
  [/^(ar|fa|ur|ps)$/, /[\u0600-\u06ff]/g],
  [/^(he|yi)$/, /[\u0590-\u05ff]/g],
  [/^el$/, /[\u0370-\u03ff]/g],
  [/^th$/, /[\u0e00-\u0e7f]/g],
  [/^(hi|mr|ne)$/, /[\u0900-\u097f]/g],
];
function scriptFits(lang, text) {
  const letters = (text.match(/\p{L}/gu) || []).length || 1;
  const rule = SCRIPTS.find(([re]) => re.test(lang));
  const share = re => (text.match(re) || []).length / letters;
  return rule ? share(rule[1]) > 0.3 : share(/[A-Za-z\u00C0-\u024F]/g) > 0.5;
}

const trLabel = () => `Translate to ${langName(myLang)}`;
function setTrLinks(text) { for (const b of tr?.links || []) b.textContent = text; }

async function offerTranslation(t, full, bar) {
  tr = { t, full, from: undefined, originals: null, busy: false, links: [] };
  $('translate').hidden = false;
  $('translate').title = trLabel();
  const from = await detectLang(sampleText(t, full));
  if (tr?.t !== t) return;
  tr.from = from;
  $('translate').title = from ? `${trLabel()} (looks like ${langName(from)})` : trLabel();
  if (!from || from === myLang) return;
  const btn = el('button', 'link', trLabel());
  btn.type = 'button';
  btn.addEventListener('click', translateOpen);
  tr.links.push(btn);
  bar.replaceChildren(el('span', null, langName(from)), btn);
  bar.hidden = false;
}

async function translateOpen() {
  if (!tr || tr.busy) return;
  const { t } = tr;
  if (tr.originals) { // back to the original
    for (const [n, txt] of tr.originals) n.textContent = txt;
    tr.originals = null;
    refitFrames();
    setTrLinks(trLabel());
    return;
  }
  if (tr.from === undefined) tr.from = await detectLang(sampleText(t, tr.full));
  const from = tr.from;
  if (!from) { toast('Could not tell which language this is'); return; }
  if (from === myLang) { toast(`This looks like ${langName(myLang)} already`); return; }
  if (!('Translator' in self)) { toast('This Chrome has no built-in translator. Opening Gmail'); openUrl(t.url, true); return; }
  tr.busy = true;
  setTrLinks('Translating…');
  try {
    const tor = await Translator.create({ sourceLanguage: from, targetLanguage: myLang });
    const saved = new Map();
    for (const n of textNodes()) {
      if (tr?.t !== t) return;
      const src = n.textContent;
      const lead = src.match(/^\s*/)[0], tail = src.match(/\s*$/)[0];
      const out = await tor.translate(src.trim());
      saved.set(n, src);
      n.textContent = lead + out + tail;
    }
    tr.originals = saved;
    refitFrames();
    setTrLinks('Show original');
  } catch (e) {
    console.warn('translate failed', e);
    toast(`Could not translate (${e?.message || e}). Opening Gmail`);
    openUrl(t.url, true);
    setTrLinks(trLabel());
  } finally {
    if (tr?.t === t) tr.busy = false;
  }
}

// ---------- reader ----------

const PALETTE = ['#5f6368', '#0b8043', '#c5221f', '#1967d2', '#e37400', '#8430ce', '#007b83', '#b06000'];
const avatarColor = s => PALETTE[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];

// Squeeze anything wider than the panel: fixed-width tables, cells, boxes.
function reflow(d, avail) {
  for (const n of d.body.querySelectorAll('*')) {
    if (n.offsetWidth <= avail && n.scrollWidth <= avail + 2) continue;
    const tag = n.tagName;
    if (tag === 'IMG' || tag === 'svg') {
      // Usually capped by the img rule, but an inline max-width (Attio: 536px) beats it.
      n.style.setProperty('max-width', '100%', 'important');
      n.style.setProperty('height', 'auto', 'important');
      continue;
    }
    n.removeAttribute('width');
    n.style.setProperty('min-width', '0', 'important');
    if (tag === 'TABLE') n.style.setProperty('width', '100%', 'important');
    else if (tag === 'TD' || tag === 'TH') n.style.setProperty('width', 'auto', 'important');
    else { n.style.setProperty('width', 'auto', 'important'); n.style.setProperty('max-width', '100%', 'important'); }
    if (tag === 'PRE') n.style.whiteSpace = 'pre-wrap';
  }
}

// Email text size. Fine print (8 to 10 px) is lifted to 12 px, then everything
// is multiplied by the size picked with the A- / A+ buttons (saved for next time).
let textScale = Math.min(2, Math.max(0.7, +localStorage.textScale || 1));
const hasText = n => [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());

function applyTextSize(d) {
  if (!d?.body) return;
  const win = d.defaultView;
  const nodes = [d.body, ...d.body.querySelectorAll('*')].filter(hasText);
  // Read every original size before changing any, so nested sizes don't stack.
  for (const n of nodes) {
    if (n.dataset.fs) continue;
    const cs = win.getComputedStyle(n);
    n.dataset.fs = parseFloat(cs.fontSize) || 14;
    n.dataset.lh = parseFloat(cs.lineHeight) || 0; // 0 = "normal"
  }
  for (const n of nodes) {
    const size = Math.max(12, +n.dataset.fs) * textScale;
    n.style.setProperty('font-size', `${size.toFixed(1)}px`, 'important');
    const lh = +n.dataset.lh;
    if (lh) n.style.setProperty('line-height', `${Math.max(lh * textScale, size * 1.3).toFixed(1)}px`, 'important');
  }
}

function setTextScale(next) {
  textScale = Math.round(Math.min(2, Math.max(0.7, next)) * 10) / 10;
  localStorage.textScale = textScale;
  reader.querySelectorAll('iframe').forEach(f => { applyTextSize(f.contentDocument); f._fit?.(); });
  toast(`Text size ${Math.round(textScale * 100)}%`);
}

// Resize every open email frame: after the panel width changes or text is translated.
const refitFrames = () => reader.querySelectorAll('iframe').forEach(f => f._fit?.());
let refitQueued = false;
addEventListener('resize', () => {
  if (refitQueued) return;
  refitQueued = true;
  setTimeout(() => { refitQueued = false; refitFrames(); }, 100);
});

function emailFrame(html) {
  const f = document.createElement('iframe');
  // No scripts, ever. Same origin only so the panel can measure the height.
  f.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">
<style>html,body{margin:0;padding:0}body{font:14px/1.5 Roboto,Arial,sans-serif;color:#1f1f1f;overflow-wrap:break-word}
img{max-width:100%;height:auto}pre{white-space:pre-wrap}a{color:#0b57d0}blockquote{margin:0 0 0 8px;padding-left:8px;border-left:1px solid #ccc}
html{background:transparent}html.dark{color-scheme:dark}html.dark body{color:#e8eaed}html.dark a{color:#a8c7fa}html.dark blockquote{border-color:#555}html.card body{padding:12px}</style>
</head><body>${html}</body></html>`;
  // Dark theme: a plain email (no colors of its own) gets light text on the dark panel.
  // A designed email keeps its own colors on a white card, so nothing becomes unreadable.
  const designed = /bgcolor|background|color\s*[:=]|<font[^>]+color/i.test(html);
  f._theme = () => {
    const d = f.contentDocument;
    const dark = isDark();
    f.classList.toggle('card', dark && designed);
    if (!d?.documentElement) return;
    d.documentElement.classList.toggle('dark', dark && !designed);
    d.documentElement.classList.toggle('card', dark && designed);
  };
  const fit = () => {
    const d = f.contentDocument;
    if (!d || !d.body) return;
    const old = d.body.style.zoom;
    d.body.style.zoom = '';
    const avail = f.clientWidth;
    // Wide emails (fixed 600px tables): first let them reflow to the panel width,
    // like Gmail's phone app. Shrinking the whole page made the text tiny.
    // An email that hides its own overflow does not scroll, so also look for wide pictures.
    if (d.documentElement.scrollWidth > avail + 2 || [...d.images].some(i => i.offsetWidth > avail + 2)) reflow(d, avail);
    // Whatever still does not fit gets shrunk, as a last resort.
    const w = d.documentElement.scrollWidth;
    const zoom = w > avail + 2 ? String(avail / w) : '';
    d.body.style.zoom = zoom;
    const h = `${Math.ceil(d.documentElement.scrollHeight)}px`;
    if (f.style.height !== h) f.style.height = h;
    if (old !== zoom) setTimeout(fit); // height changes after zoom applies
  };
  f._theme();
  f.addEventListener('load', () => {
    f._theme();
    applyTextSize(f.contentDocument);
    fit();
    const d = f.contentDocument;
    d?.querySelectorAll('img').forEach(img => img.addEventListener('load', fit));
    // No ResizeObserver: watching a frame's body from the panel made Chrome log
    // "ResizeObserver loop" errors. Sizes only change on these events anyway.
    d?.fonts?.ready.then(fit);
    f._fit = fit;
  });
  return f;
}

function renderMessage(m, t, expanded, isLast) {
  const box = el('div', 'msg');
  const head = el('div', 'mh');
  const av = el('div', 'av', (m.fromName || m.fromEmail || '?')[0].toUpperCase());
  av.style.background = avatarColor(m.fromEmail || m.fromName);
  const who = el('div', 'mwho');
  const isMe = m.fromEmail.toLowerCase() === t.account.email.toLowerCase();
  const nm = el('div', 'nm', isMe ? 'me' : m.fromName);
  if (!isMe && m.fromEmail && m.fromName !== m.fromEmail) nm.append(el('span', null, m.fromEmail));
  who.append(nm);
  const sub = expanded ? el('div', 'to', m.to.length ? `to ${m.to.join(', ')}` : '') : el('div', 'sn', m.snippet);
  who.append(sub);
  // Open this one message in Gmail (not just the conversation), for forwarding, printing and the rest.
  const one = el('button', 'ic mopen');
  one.type = 'button';
  one.title = 'Open this email in Gmail';
  one.setAttribute('aria-label', one.title);
  one.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg>';
  one.addEventListener('click', e => { e.stopPropagation(); openUrl(messageUrl(t, m), true); });
  head.append(av, who, el('div', 'mdate', formatDate(m.date, true)), one);
  box.append(head);

  if (!expanded) {
    head.addEventListener('click', () => box.replaceWith(renderMessage(m, t, true, isLast)));
    return box;
  }
  if (!isLast) head.addEventListener('click', () => box.replaceWith(renderMessage(m, t, false, isLast)));

  const body = el('div', 'mbody');
  const main = m.parts.filter(p => !p.quoted).map(p => p.html).join('');
  const quoted = m.parts.filter(p => p.quoted).map(p => p.html).join('');
  body.append(emailFrame(main || '<p style="opacity:.6">(no content)</p>'));
  if (quoted) {
    const more = el('button', 'trim', '•••');
    more.type = 'button';
    more.title = 'Show trimmed content';
    more.addEventListener('click', () => { more.replaceWith(emailFrame(quoted)); });
    body.append(more);
  }
  if (m.attachments.length) {
    const atts = el('div', 'atts');
    for (const a of m.attachments) {
      const b = el('button', 'att');
      b.type = 'button';
      b.title = `${a.name}. Opens in Gmail`;
      b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5a2.5 2.5 0 0 1 5 0v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5a2.5 2.5 0 0 0 5 0V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6h-1.5z"/></svg>';
      b.append(el('span', null, a.name));
      b.addEventListener('click', () => openUrl(t.url, true));
      atts.append(b);
    }
    body.append(atts);
  }
  box.append(body);
  return box;
}

let lastOpenKey = null;
async function openThread(t) {
  state.open = t;
  lastOpenKey = t.key;
  listView.hidden = true;
  readView.hidden = false;
  readView.querySelector('.name').textContent = '';
  reader.replaceChildren(el('div', 'empty', 'Loading…'));
  reader.scrollTop = 0;
  $('markUnread').hidden = false;
  $('translate').hidden = true;
  tr = null;

  let full;
  try {
    full = await getThread(t);
  } catch (e) {
    if (state.open !== t) return;
    const box = el('div', 'empty');
    box.append(el('h3', null, 'Could not open this email'), el('div', null, e instanceof SignedOutError ? 'This account needs you to sign in again.' : 'Gmail did not answer. Try again, or open it in Gmail.'));
    const b = el('button', 'pill', 'Open in Gmail'); b.style.marginTop = '14px';
    b.addEventListener('click', () => openUrl(t.url, true));
    box.append(b);
    reader.replaceChildren(box);
    return;
  }
  if (state.open !== t) return;
  // Use every message id (search results list at most 10) for read/unread.
  if (full.messages.length) t.msgIds = full.messages.map(m => m.id);

  const frag = document.createDocumentFragment();
  frag.append(el('h1', 'subj', t.subject || '(no subject)'));
  const tag = el('div', 'subjtag');
  const dot = el('span', 'dot'); dot.style.background = t.account.color;
  tag.append(dot, t.account.email);
  frag.append(tag);
  const trBar = el('div', 'translate');
  trBar.hidden = true;
  frag.append(trBar);

  const last = full.messages.at(-1);
  if (last) {
    const lastText = htmlToText(last.parts.filter(p => !p.quoted).map(p => p.html).join(' '));
    const code = findCode(t.subject, lastText);
    if (code) {
      const banner = el('div', 'codebanner');
      const txt = el('div');
      txt.append(el('div', 'lbl', 'Code'), el('div', 'val', code));
      const b = el('button', null, 'Copy');
      b.type = 'button';
      b.addEventListener('click', () => copy(code));
      banner.append(txt, b);
      frag.append(banner);
    }
  }

  full.messages.forEach((m, i) => {
    const isLast = i === full.messages.length - 1;
    frag.append(renderMessage(m, t, isLast || m.unread, isLast));
  });

  const bar = el('div', 'replybar');
  const pill = (svg, label) => { const b = el('button', 'pill'); b.type = 'button'; b.innerHTML = svg; b.append(label); return b; };
  const reply = pill('<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/></svg>', 'Reply');
  const forward = pill('<svg width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M14 9V5l7 7-7 7v-4.1c-5 0-8.5 1.6-11 5.1 1-5 4-10 11-11z"/></svg>', 'Forward');
  const inGmail = el('button', 'pill', 'Open in Gmail');
  inGmail.type = 'button';
  inGmail.addEventListener('click', () => openUrl(t.url, true));
  bar.append(reply, forward, inGmail);
  frag.append(bar);
  // One box at a time under the conversation; Cancel brings the buttons back.
  const show = box => { bar.hidden = true; box.hidden = false; box.querySelector('input, textarea').focus(); box.scrollIntoView({ block: 'nearest' }); };
  const hide = box => () => { box.hidden = true; bar.hidden = false; };
  const target = replyTarget(t, full.messages);
  if (target) {
    const box = composer(t, full, { target, onCancel: () => hide(box)() });
    box.hidden = true;
    reply.addEventListener('click', () => show(box));
    frag.append(box);
  } else {
    reply.addEventListener('click', () => openUrl(t.url, true));
  }
  const fwdOrig = [...full.messages].reverse().find(m => m.fromEmail) || null;
  if (fwdOrig && !fwdOrig.attachments?.length) {
    const box = composer(t, full, { forward: fwdOrig, onCancel: () => hide(box)() });
    box.hidden = true;
    forward.addEventListener('click', () => show(box));
    frag.append(box);
  } else {
    // Attachments can't be carried over from here: forward in Gmail, opened on that email.
    forward.addEventListener('click', () => {
      if (fwdOrig) toast('Has attachments: forward it in Gmail');
      openUrl(fwdOrig ? messageUrl(t, fwdOrig) : t.url, true);
    });
  }
  reader.replaceChildren(frag);
  offerTranslation(t, full, trBar);

  if (t.unread) toggleRead(t, false);
}

// The reply or forward box under a conversation: plain text, Send or Cmd/Ctrl+Enter.
// A forward asks who to send to and forwards one email (opts.forward) with an optional note.
function composer(t, full, { target, forward, onCancel }) {
  const box = el('div', 'compose');
  const from = el('div', 'to');
  from.append(el('span', 'lbl', 'From'), t.account.email);
  const head = el('div', 'to');
  let toInput = null;
  if (forward) {
    toInput = el('input', 'toinput');
    toInput.type = 'text';
    toInput.placeholder = 'Email addresses, separated by commas';
    toInput.spellcheck = false;
    toInput.setAttribute('aria-label', 'Forward to');
    head.append(el('span', 'lbl', 'To'), toInput);
  } else {
    head.append(el('span', 'lbl', 'To'), target.to.map(p => p.name ? `${p.name} <${p.email}>` : p.email).join(', '));
  }
  const ta = el('textarea');
  ta.rows = 5;
  ta.placeholder = forward ? 'Add a note (optional)' : 'Write a reply';
  // Grow with the text (CSS caps it at 60% of the panel), so long replies don't scroll in a small box.
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; });
  const row = el('div', 'actions');
  const send = el('button', 'send', 'Send');
  send.type = 'button';
  const cancel = el('button', 'pill', 'Cancel');
  cancel.type = 'button';
  const hint = el('span', 'hint', navigator.platform.includes('Mac') ? '⌘ Enter' : 'Ctrl Enter');
  row.append(send, cancel, hint);
  box.append(from, head, ta, row);

  let busy = false;
  const recipients = () => (toInput.value.match(/[^\s,;<>"]+@[^\s,;<>"]+\.[^\s,;<>"]+/g) || []).map(email => ({ email, name: '' }));
  async function go() {
    const text = ta.value.trim();
    if (busy) return;
    if (forward && !recipients().length) { toInput.focus(); toast('Add an email address'); return; }
    if (!forward && !text) { ta.focus(); return; }
    busy = true;
    send.disabled = cancel.disabled = ta.disabled = true;
    if (toInput) toInput.disabled = true;
    send.textContent = 'Sending…';
    try {
      if (forward) await sendForward(t, full.messages, forward, recipients(), text);
      else await sendReply(t, full.messages, text);
      toast(forward ? 'Forwarded' : 'Reply sent');
      if (state.open === t) openThread(t); // show it in the conversation
    } catch (e) {
      busy = false;
      send.disabled = cancel.disabled = ta.disabled = false;
      if (toInput) toInput.disabled = false;
      send.textContent = 'Send';
      toast(e instanceof SignedOutError ? 'Sign in to this account again' : 'Not sent. Try again or open in Gmail');
    }
  }
  send.addEventListener('click', go);
  cancel.addEventListener('click', () => { ta.value = ''; if (toInput) toInput.value = ''; onCancel(); });
  for (const f of [ta, toInput].filter(Boolean)) f.addEventListener('keydown', e => {
    e.stopPropagation(); // keep list shortcuts (c, Escape) out of the text box
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); }
    if (e.key === 'Escape') { e.preventDefault(); cancel.click(); }
  });
  return box;
}

function closeReader() {
  state.open = null;
  readView.hidden = true;
  tr = null;
  listView.hidden = false;
  reader.replaceChildren();
  list.querySelector('a.r[data-key="' + CSS.escape(lastOpenKey || '') + '"]')?.focus() || input.focus({ preventScroll: true });
}

$('back').addEventListener('click', closeReader);
$('openGmail').addEventListener('click', () => state.open && openUrl(state.open.url, true));
$('translate').addEventListener('click', translateOpen);
$('textDown').addEventListener('click', () => setTextScale(textScale - 0.1));
$('textUp').addEventListener('click', () => setTextScale(textScale + 0.1));
$('spam').addEventListener('click', () => {
  const t = state.open;
  if (t) reportSpam(t);
});
$('markUnread').addEventListener('click', () => {
  const t = state.open;
  if (!t) return;
  toggleRead(t, true);
  closeReader();
  toast('Marked as unread');
});

// ---------- opening in Gmail ----------

async function openUrl(url, newTab) {
  if (!globalThis.chrome?.tabs) { window.open(url, '_blank'); return; }
  if (!newTab) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Reuse the current tab when it is already Gmail, so clicks don't pile up tabs.
    if (tab && tab.url && tab.url.startsWith('https://mail.google.com/')) {
      chrome.tabs.update(tab.id, { url });
      return;
    }
  }
  chrome.tabs.create({ url });
}

// ---------- list events ----------

const threadFor = a => state.threads.find(t => t.key === a.dataset.key);

list.addEventListener('click', e => {
  const a = e.target.closest('a.r');
  if (!a) return;
  e.preventDefault();
  const t = threadFor(a);
  if (!t) return;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'copy') { copy(t.code); return; }
  if (action === 'toggle') { toggleRead(t, !t.unread); return; }
  if (action === 'archive') { archive(t); return; }
  if (action === 'spam') { reportSpam(t); return; }
  if (e.metaKey || e.ctrlKey) { openUrl(t.url, true); return; }
  openThread(t);
});
list.addEventListener('auxclick', e => {
  const a = e.target.closest('a.r');
  if (!a || e.button !== 1) return;
  e.preventDefault();
  openUrl(a.href, true);
});

// ---------- keyboard ----------

input.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') {
    const first = list.querySelector('a.r');
    if (first) { e.preventDefault(); first.focus(); }
  } else if (e.key === 'Escape' && input.value) {
    e.preventDefault();
    input.value = '';
    onInput();
  }
});
list.addEventListener('keydown', e => {
  const a = e.target.closest('a.r');
  if (!a) return;
  const t = threadFor(a);
  if (e.key === 'ArrowDown' && a.nextElementSibling) { e.preventDefault(); a.nextElementSibling.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); (a.previousElementSibling || input).focus(); }
  else if (e.key === 'Enter' && t) { e.preventDefault(); if (e.metaKey || e.ctrlKey) openUrl(t.url, true); else openThread(t); }
  else if (e.key === 'c' && t?.code) { e.preventDefault(); copy(t.code); }
});
document.addEventListener('keydown', e => {
  if (!readView.hidden && (e.key === 'Escape' || (e.key === 'ArrowLeft' && e.altKey))) { e.preventDefault(); closeReader(); }
});

// ---------- wiring ----------

scopeBtn.addEventListener('click', e => { e.stopPropagation(); toggleMenu(viewMenu); });
accBtn.addEventListener('click', e => { e.stopPropagation(); toggleMenu(accMenu); });
document.addEventListener('click', e => { if (!e.target.closest('.menu')) closeMenus(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && (!viewMenu.hidden || !accMenu.hidden)) { e.stopImmediatePropagation(); closeMenus(); } }, true);
// While typing, the view button folds away so search gets the whole bar.
input.addEventListener('focus', () => { closeMenus(); omni.classList.add('searching'); });
input.addEventListener('blur', () => omni.classList.toggle('searching', !!input.value));

function onInput() {
  clearBtn.hidden = !input.value;
  renderBar();
  clearTimeout(timer);
  timer = setTimeout(() => load(), input.value.trim() ? DEBOUNCE_MS : 0);
}

input.addEventListener('input', onInput);
$('form').addEventListener('submit', e => { e.preventDefault(); load(); });
clearBtn.addEventListener('click', () => { input.value = ''; onInput(); input.focus(); });
refreshBtn.addEventListener('click', () => {
  accountsReady = loadAccounts();
  load();
});

// Live refresh while the panel is visible: new mail and one-time codes show up on their own.
setInterval(() => {
  if (document.visibilityState !== 'visible' || refreshBtn.classList.contains('spin')) return;
  accountsReady = loadAccounts();
  load({ quiet: true });
}, REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { accountsReady = loadAccounts(); load({ quiet: true }); }
});

accountsReady = loadAccounts();
renderBar();
load();
