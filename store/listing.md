# Chrome Web Store listing: Inboxbar: Unified Inbox for Multiple Gmail Accounts

Everything to paste into the Developer Dashboard. Images are in this folder.

## Store listing tab

**Name** (from manifest): Inboxbar: Unified Inbox for Multiple Gmail Accounts

**Summary** (max 132 characters, from manifest):
Unified inbox for all your Gmail accounts in a side panel: search every account at once, check new mail, copy login codes, reply.

**Category:** Productivity → Communication

**Language:** English

**Description:**

All your Gmail accounts, right next to whatever you're browsing.

Inboxbar puts every Gmail account you're signed in to into Chrome's side panel. One list, one search, no app to install and no slow Gmail tab to open.

★ Login codes in one click
A site sends you a code? It shows up in the panel with a Copy button. Paste it and you're in, without leaving the page.

★ One search, every account
Type once and get results from all your accounts, merged by date. Gmail search words work too: from:anna, has:attachment, older_than:1y.

★ Unread, Inbox, Sent
Switch views in one click. Pick one account or see them all. The toolbar icon shows your unread count across every account.

★ Read and reply without leaving the page
Open any conversation in the panel and send a quick reply from the right account, in the same thread.

★ Comfortable to read
Wide newsletters fit the panel, tiny fine print is made readable, text size is adjustable, emails in other languages translate on your computer, and there's a dark theme.

PRIVATE BY DESIGN
• No servers. Your email goes from Gmail to your browser and nowhere else.
• Chrome itself blocks every connection except Gmail (see the Content Security Policy in manifest.json).
• No account, no sign-up, no passwords, no analytics, no ads.
• Nothing is stored: emails are gone when you close the panel.
• Open code: every store version can be matched file by file to the public code on GitHub.

Works with personal Gmail and Google Workspace accounts signed in to Chrome.

Inboxbar is not made by or affiliated with Google. Gmail is a trademark of Google LLC.

**Images:**
- Store icon: `extension/icons/icon128.png`
- Screenshots (1280x800): `screenshot-1.png` to `screenshot-5.png`
- Small promo tile (440x280): `tile-small-440x280.png`
- Marquee (1400x560, optional): `tile-marquee-1400x560.png`
- Video (optional): upload `promo/inboxbar-promo.mp4` to YouTube and paste the link

**Website:** https://inboxbar.com/
**Support:** https://github.com/midovislam/inboxbar/issues

## Privacy practices tab

**Single purpose:**
Show all the user's signed-in Gmail accounts in Chrome's side panel so they can read, search, copy login codes from and reply to their email without opening Gmail.

**Permission justifications:**
- `sidePanel`: the whole interface lives in Chrome's side panel, next to the page the user is on.
- `alarms`: checks the unread count every 30 seconds to keep the number on the toolbar icon current.
- `clipboardWrite`: the Copy button copies a login code to the clipboard.
- Host permission `https://mail.google.com/*`: reads and sends the user's own email through the Gmail sessions already signed in to in Chrome. It is the only site the extension can access.

**Remote code:** No, I am not using remote code. All code is in the package; the Content Security Policy only allows scripts from the extension itself.

**Data usage, what is collected:** tick only
- Personally identifiable information (email addresses, names of correspondents shown in the inbox)
- Personal communications (emails)

Note for the form: this data is only processed locally in the user's browser to display it; it is never sent to the developer or anyone else.

**Certifications (tick all three):**
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://inboxbar.com/privacy.html

## Distribution tab

- Visibility: Public
- Regions: All regions
- Pricing: Free
