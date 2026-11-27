# Inboxbar privacy policy

Last updated: November 27, 2026

**Short version: Inboxbar has no servers. Your email goes from Gmail to your browser and nowhere else.**

## What Inboxbar reads

To show your inboxes, Inboxbar reads from Gmail, in your browser, using the Gmail sessions you are already signed in to in Chrome:

- which Gmail accounts are signed in, and their unread counts
- the list of conversations you ask for (Unread, Inbox, Sent, or a search)
- the full conversation when you open one
- when you press Send, it sends your reply through Gmail

## Where that data goes

Nowhere except your own browser.

- **No servers.** The makers of Inboxbar run no server that receives anything from the extension. There is no account, no sign-up, no analytics, no crash reporting, no ads and no tracking.
- **Chrome enforces it.** The extension's settings file ([`manifest.json`](extension/manifest.json)) contains a Content Security Policy that allows network connections only to `mail.google.com` and `accounts.google.com` (the second one only to notice when an account is signed out). Images in emails may load only from Google's own image proxy. Chrome blocks every other connection, so the extension cannot send data anywhere else, even by mistake.
- **Nothing is stored.** Emails live in the panel's memory and are gone when you close it. The extension saves only two display settings on your computer: theme and text size. No emails, searches or account lists are saved.
- **Translation stays on your computer.** The Translate button uses Chrome's built-in translator, which runs on your device. Chrome may download a language pack from Google the first time; the email text itself is not sent.
- **Links you click** in an email open in a normal new tab, like in Gmail.

## What Inboxbar changes in your mailbox

Only what you ask for: marking conversations read or unread, and sending a reply when you press Send. It never deletes, moves or labels email.

## Sharing and selling

Inboxbar does not sell, share or transfer your data to anyone. It does not use your data for advertising, for credit decisions, or to train AI models. Inboxbar's use of information received from Gmail adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.

## How to check this yourself

The full source code is public in this repository, and every store version can be matched to it file by file. See [How to verify](https://midovislam.github.io/inboxbar/#verify).

## Contact

Questions or concerns: [open an issue](https://github.com/midovislam/inboxbar/issues).
