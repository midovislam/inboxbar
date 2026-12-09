// Clicking the toolbar icon opens the side panel, and the icon shows the total
// number of unread inbox conversations across all signed-in accounts.
import { discoverAccounts } from './gmail.js';

const ALARM = 'unread';
const EVERY_MINUTES = 0.5; // Chrome's shortest allowed alarm period (30 seconds)

async function updateBadge() {
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  try {
    const accounts = await discoverAccounts();
    if (!accounts.length) {
      await chrome.action.setTitle({ title: `Inboxbar\nNo signed-in Gmail found (${time})` });
      return;
    }
    await notifyNew(accounts).catch(() => {});
    const total = accounts.reduce((s, a) => s + (a.unread || 0), 0);
    await chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setBadgeText({ text: total ? (total > 999 ? '999+' : String(total)) : '' });
    const lines = accounts.map(a => `${a.email}: ${a.unread || 0}`).join('\n');
    await chrome.action.setTitle({ title: `Inboxbar\n${total} unread, checked ${time}\n${lines}` });
  } catch (e) {
    // Offline or signed out: keep the last number, but say why in the tooltip.
    await chrome.action.setTitle({ title: `Inboxbar\nCould not check at ${time}: ${e.message || e}` });
  }
}

// ---------- desktop notifications ----------
// One notification per new unread inbox email. Seen emails are remembered for this
// browser session only, so the first check after Chrome starts stays quiet.
// Off until the user turns it on with the bell button in the panel (stored as notify: true).

async function notifyNew(accounts) {
  const { notify = false } = await chrome.storage.local.get('notify');
  const { seen = {} } = await chrome.storage.session.get('seen');
  const fresh = [];
  for (const a of accounts) {
    const ids = (a.latest || []).map(e => e.id);
    if (seen[a.email]) {
      const before = new Set(seen[a.email]);
      // Older than a day means it was unread before and only came back (marked unread, moved back).
      fresh.push(...a.latest.filter(e => !before.has(e.id) && Date.now() - e.date < 864e5).map(e => ({ ...e, account: a })));
    }
    seen[a.email] = [...new Set([...ids, ...(seen[a.email] || [])])].slice(0, 200);
  }
  await chrome.storage.session.set({ seen });
  if (!notify || !fresh.length) return;
  const many = accounts.length > 1;
  if (fresh.length > 3) {
    chrome.notifications.create('inboxbar-many-' + Date.now(), {
      type: 'basic', iconUrl: 'icons/icon128.png', title: `${fresh.length} new emails`,
      message: fresh.slice(0, 4).map(e => `${e.from}: ${e.subject}`).join('\n'), priority: 1,
    });
    return;
  }
  for (const e of fresh) {
    chrome.notifications.create('inboxbar-' + e.account.n + '-' + e.id, {
      type: 'basic', iconUrl: 'icons/icon128.png', title: e.from || e.account.email,
      message: e.subject || '(no subject)', contextMessage: many ? e.account.email : (e.snippet || '').slice(0, 120), priority: 1,
    });
  }
}

// Clicking a notification opens the side panel; if Chrome refuses, it opens Gmail.
chrome.notifications.onClicked.addListener(async id => {
  chrome.notifications.clear(id);
  const win = await chrome.windows.getLastFocused().catch(() => null);
  try {
    await chrome.sidePanel.open({ windowId: win.id });
    if (win) chrome.windows.update(win.id, { focused: true });
  } catch (e) {
    const n = id.match(/^inboxbar-(\d+)-/)?.[1] ?? 0;
    chrome.tabs.create({ url: `https://mail.google.com/mail/u/${n}/#inbox` });
  }
});

// Make sure the timer exists every time the background wakes up, not only on
// install: Chrome can drop alarms after an update or a crash.
async function ensureAlarm() {
  const a = await chrome.alarms.get(ALARM);
  if (!a || a.periodInMinutes !== EVERY_MINUTES) {
    await chrome.alarms.create(ALARM, { periodInMinutes: EVERY_MINUTES, delayInMinutes: EVERY_MINUTES });
  }
}

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.alarms.onAlarm.addListener(a => { if (a.name === ALARM) updateBadge(); });
chrome.runtime.onInstalled.addListener(() => updateBadge());
chrome.runtime.onStartup.addListener(() => updateBadge());
// The panel asks for a fresh count after it marks something read or unread.
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m === 'badge') updateBadge();
  // The panel asks here for the account list. Checked from a page, an expired session makes
  // Chrome pop up a username and password box; the background has no page, so it never does.
  if (m === 'accounts') { discoverAccounts().then(reply, () => reply([])); return true; }
});
ensureAlarm();
