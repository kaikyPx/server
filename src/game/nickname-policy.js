'use strict';
/**
 * Política para nicknames NOVOS. Nomes já existentes com _ continuam utilizáveis.
 * - 2 caracteres: obrigatoriamente 2 letras ASCII (A-Z)
 * - 3–32 caracteres: letras e algarismos ASCII, com espaços simples internos
 * Sem sublinhados, acentos, emojis, controles ou símbolos especiais em novos nomes.
 */
const NICKNAME_PATTERN = /^(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)(?![\s\S])/;
function validNickname(value) {
  return typeof value === 'string' && NICKNAME_PATTERN.test(value);
}
module.exports = { validNickname, NICKNAME_PATTERN };
