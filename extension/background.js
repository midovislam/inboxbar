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
chrome.runtime.onMessage.addListener(m => { if (m === 'badge') updateBadge(); });
ensureAlarm();
