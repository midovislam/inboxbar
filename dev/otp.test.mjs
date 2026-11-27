// Login-code finder checks. Run: node dev/otp.test.mjs
import { findCode } from '../extension/otp.js';
const cases = [
  ['Квитанция об оплате + бонус', 'Сумма заказа 2 990,00 ₽ Карта •••• 2116 Номер заказа 294753 Номер транзакции 3917222688 Код авторизации 559917', null],
  ['Your Acme verification code', 'Your verification code is 482913. It expires in 10 minutes.', '482913'],
  ['Ваш код', 'Код для входа: 731 204', '731204'],
  ['Order shipped', 'Use promo code 4455 for 10% off. Tracking code 99887766', null],
  ['G-123456 is your Google verification code', '', '123456'],
  ['Código de verificação', 'Seu código é 5521', '5521'],
  ['Receipt', 'Authorization code: 559917. Your login code is 112233', '112233'],
];
let fail = 0;
for (const [s, t, want] of cases) { const got = findCode(s, t); if (got !== want) { fail++; console.log('FAIL', s, got, want); } }
console.log(fail ? `${fail} failed` : `all ${cases.length} pass`);
process.exitCode = fail ? 1 : 0;
