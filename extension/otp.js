// Find a one-time code (login, verification, 2FA) in an email's text.
// Returns the code as a string, or null when the email doesn't look like a code email.

// Words that sit next to a one-time code. Loose words like "confirmed" or "token" were
// tested on real inboxes and mostly matched order numbers, so they are left out.
const KEYWORDS = /(?<![\p{L}\p{N}])(code|otp|one[- ]time|passcode|pass code|verification|verify|security code|login|log in|sign[- ]in|2fa|two[- ]factor|c[oó]digo|codice|kod|код\p{L}*|コード|验证码)(?![\p{L}\p{N}])/giu;

// 4 to 8 digits, optionally split in two groups ("123 456", "123-456"), or Google style "G-123456".
// Letter-and-digit codes are skipped: on real inboxes they were mostly promo codes and booking references.
const CANDIDATE = /(?<![\w.,$€£/:-])(\d{3,4}[ -]\d{3,4}|\d{4,8}|[A-Z]{1,3}-\d{4,8})(?![\w$€£%/:]|[.,]\d)/g;

// "Code" next to these words is not a login code: payment authorization codes on receipts,
// promo and discount codes, postal codes, tracking numbers.
const NOT_LOGIN = /authori[sz]|approval|auth\.? code|promo|discount|coupon|voucher|gift|postal|zip|tracking|product|авториз|одобрен|промо|скидк|купон|почтов|отслеж|подразделен|autoriza|desconto|postal|rastreio|cupom/iu;

function isLoginKeyword(text, index, length) {
  const around = text.slice(Math.max(0, index - 30), index + length + 30);
  return !NOT_LOGIN.test(around);
}

function looksLikeNoise(code, text, index) {
  const digits = code.replace(/\D/g, '');
  if (/^(19|20)\d\d$/.test(code)) return true;                       // a year
  if (/^0+$/.test(digits)) return true;
  const before = text.slice(Math.max(0, index - 12), index);
  if (/[$€£#+]\s*$/.test(before)) return true;                         // price, order number, phone
  if (/(order|invoice|ticket|booking|ref|tel|phone|zip|no\.?)\s*:?\s*$/i.test(before)) return true;
  return false;
}

export function findCode(subject, text) {
  const all = `${subject || ''}\n${text || ''}`.replace(/\s+/g, ' ');
  const keywords = [...all.matchAll(KEYWORDS)].filter(m => isLoginKeyword(all, m.index, m[0].length)).map(m => m.index);
  if (!keywords.length) return null;
  let best = null;
  for (const m of all.matchAll(CANDIDATE)) {
    const code = m[1];
    if (looksLikeNoise(code, all, m.index)) continue;
    // Prefer the candidate closest to a keyword: within 120 characters before it or 60 after it.
    let distance = Infinity;
    for (const k of keywords) {
      const d = k < m.index ? m.index - k : (k - m.index - code.length) * 2;
      if (d >= 0 && d < distance) distance = d;
    }
    if (distance > 120) continue;
    const score = distance;
    if (!best || score < best.score) best = { code, score };
  }
  return best ? normalize(best.code) : null;
}

// "123 456" and "123-456" become "123456"; Google style "G-123456" becomes "123456".
function normalize(code) {
  if (/^[\d -]+$/.test(code)) return code.replace(/[ -]/g, '');
  if (/^[A-Z]{1,3}-\d+$/.test(code)) return code.replace(/^[A-Z]+-/, '');
  return code;
}

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,head,title').forEach(e => e.remove());
  return (doc.body?.innerText || doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
}
