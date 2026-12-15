'use strict';
function normalizeClanChatMessage(input) {
  if (typeof input !== 'string') return null;
  const message = input.trim();
  if (!message || [...message].length > 400 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(message)) return null;
  return message;
}
module.exports = { normalizeClanChatMessage };
