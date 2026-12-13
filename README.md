# Inboxbar: Unified Inbox for Multiple Gmail Accounts

<img src="docs/img/icon.png" width="72" align="right" alt="">

**[Add to Chrome](https://chromewebstore.google.com/detail/inboxbar-for-gmail/gpfgphiokokkefekmckcjdchmjkhlieb)** · [Website](https://inboxbar.com/) · [Privacy policy](PRIVACY.md) · [How to verify it](#proof-that-nothing-leaves-your-browser)

**All your Gmail accounts, right next to whatever you're browsing.**

One search across every account. No app to install, no slow Gmail tab to open. The fastest way to copy a login code, and one-line replies without leaving the page. Free, open code, nothing leaves your browser.

If you're signed in to several Gmail accounts in Chrome, checking mail means switching tabs and accounts all day. This extension puts all of them in Chrome's side panel, next to the site you're on:

- A site asks for a login code? It's already in the panel. One click copies it.
- Looking for an email? One search covers every account, results in about two seconds.
- Need to answer? Type one line under the email and press Send, from the right account.

## What it does

- **One list for every account.** Open the panel and see your unread inbox emails from all your signed-in Gmail accounts in one list. The button at the left of the bar switches to Inbox or Sent. Searching looks through all mail, and the button folds away while you type.
- **Search everywhere at once.** Type once, get results from every account merged and sorted by date. Gmail search words work too: `from:anna`, `has:attachment`, `older_than:1y`.
- **Read without leaving the page.** Click an email to read it inside the panel, with the full conversation and attachments listed. Wide newsletters reflow to fit the panel, tiny fine print is lifted to a readable size, and the A- and A+ buttons at the top make email text smaller or bigger (it remembers your choice).
- **Translate.** The translate icon at the top of an open email translates it into your language. If the email is clearly in another language, a "Translate to English" link also appears under the subject. It uses Chrome's built-in translator, which runs on your computer, so the email never goes to a translation service. Click again to see the original.
- **One-click login codes.** Waiting for a verification code? It shows up in the list with a copy button, and in a big "Copy" box when you open the email. The panel refreshes every minute on its own.
- **Pick accounts.** The faces at the right of the bar open a list of your accounts with their unread counts. Pick one to see only it, or "All accounts" to see everything again.
- **Unread count on the icon.** The toolbar icon shows how many unread inbox emails you have across all accounts, checked every 30 seconds. Hover it to see the count per account.
- **Mark read or unread.** Opening an email marks it read, like Gmail. Hover a row to mark it read or unread.
- **Reply inside the panel.** Type a reply under the conversation and press Send (or Cmd/Ctrl+Enter). It goes out from the right account, in the same conversation, with a copy in Sent, exactly like replying in Gmail. "Open in Gmail" is there for anything more.
- **Dark theme.** Follows your computer's light or dark setting. The moon button at the top switches between automatic, dark and light. Plain emails turn dark; designed emails keep their own colors on a white card so nothing becomes unreadable.
- **Sign-in alerts.** If an account needs you to sign in again, the panel tells you and gives you a one-click sign-in link.
- **Keyboard.** Arrow down from the search box to move through results, Enter to open, `c` to copy a code, Escape to go back.

## Install

**From the Chrome Web Store:** [Inboxbar for Gmail](https://chromewebstore.google.com/detail/inboxbar-for-gmail/gpfgphiokokkefekmckcjdchmjkhlieb).

**From a release:** download the latest `inboxbar-x.y.z.zip` from [Releases](https://github.com/midovislam/inboxbar/releases), unzip it, then follow steps 2 to 6 below and pick the unzipped folder.

**From this code (load unpacked):**

1. Download this repository (green **Code** button, then **Download ZIP**) and unzip it, or `git clone` it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `extension` folder inside this repository.
5. Pin the extension: click the puzzle icon in the toolbar, then the pin next to **Inboxbar**.
6. Click the pinned icon. The panel opens on the right side of the window.

Requires Chrome 116 or newer.

## Privacy

- **Nothing leaves your browser.** There is no server, no analytics, no tracking and no cloud AI (Translate uses Chrome's own on-device translator). The only network requests go from your browser straight to `mail.google.com`, the same requests Gmail itself makes.
- **No passwords or sign-in.** It uses the Gmail sessions you're already signed in to in Chrome. It never sees your password.
- **Nothing is stored.** Emails live in the panel's memory and are gone when you close it. The extension doesn't save your emails, your searches or your account list.
- **Emails are shown safely.** Email content is displayed in a locked-down frame where scripts can't run. Images load through Google's own image proxy, as they do in Gmail.
- **Few permissions.** Access to `mail.google.com` only (it can't read any other website), the side panel, a timer for the unread count on the icon, and the clipboard so "Copy" works.
- **It only sends when you press Send.** It never deletes or moves email. The only other change it makes to your mailbox is marking emails read or unread.
- **Open code.** Everything is in the `extension` folder. Everything that talks to Gmail is in [`extension/gmail.js`](extension/gmail.js).

Full policy: [PRIVACY.md](PRIVACY.md).

## Proof that nothing leaves your browser

1. **Chrome blocks every other connection.** [`extension/manifest.json`](extension/manifest.json) sets a Content Security Policy with `connect-src https://mail.google.com https://accounts.google.com` and images only from Google's image proxy. Chrome enforces it, so the extension cannot reach any other server, even by mistake. The release workflow fails if that line is ever loosened.
2. **Watch it yourself.** On `chrome://extensions` turn on Developer mode, click **service worker** on the Inboxbar card, and right-click the side panel and choose **Inspect**. The **Network** tab shows every request: only `mail.google.com` and Google's image proxy.
3. **Match the store version to this code.** Each version tag is built by [GitHub Actions](.github/workflows/release.yml) into a reproducible zip with a published SHA-256 (`python3 scripts/package.py` gives the same hash on your machine), and that zip is what goes to the Chrome Web Store. To compare the installed store version with this code, file by file, straight from Google's update server:

   ```bash
   python3 scripts/verify-store.py
   ```

## How it works

Gmail has no public API for accounts that are signed in to the browser. The official Gmail API needs a Google Cloud project and an OAuth review for every user. So this extension uses the same internal endpoints the Gmail web app uses. For each signed-in account it:

1. Finds the account and its unread count by reading the account's inbox feed (`/mail/u/N/feed/atom`).
2. Reads a few session values from the account's Gmail page. These are the same values Gmail's own page uses for its requests.
3. Sends searches, opens conversations, marks emails read or unread and sends replies through Gmail's own sync endpoints.

Because these endpoints aren't public, Google can change them at any time. If that breaks something, the fix belongs in `extension/gmail.js`.

## Limits

- Shows up to about 50 conversations per account for each view. Narrow the search with Gmail search words to dig deeper.
- Attachments are listed but open in Gmail.
- Replies are plain text and go to the last sender (no reply-all, attachments or formatting yet). Use "Open in Gmail" for those.
- Works with accounts signed in to the current Chrome profile, on desktop Chrome.

## Development

`dev/preview.html` loads the real panel with Gmail replaced by made-up data, so you can work on the look without touching a real inbox:

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765/dev/preview.html.

- `node dev/otp.test.mjs` checks the login-code finder.
- `python3 scripts/package.py` builds the store zip in `dist/`.
- `node store/make-assets.mjs` (with the server running) remakes the store screenshots and tiles.
- `node dev/record.mjs promo` (with the server running) re-records the promo video; `python3 dev/music.py 30 music.wav` makes its original background track.

## License

Free to use, change and share. You may not sell it or charge for a product or service that is mostly this extension. It's MIT with the Commons Clause; see [LICENSE](LICENSE).
