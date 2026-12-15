'use strict';

// Alguns testes verificam ferramentas operacionais (scripts/*.js, relatórios de auditoria)
// citadas no package.json, mas que não estão versionadas neste repositório. Em vez de apagar
// esses testes, eles são pulados com o motivo explícito e voltam a rodar sozinhos quando o
// arquivo for adicionado ao repositório.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');

function toolingFile(relativePath) {
  const absolute = path.join(root, relativePath);
  const exists = fs.existsSync(absolute);
  return {
    exists,
    absolute,
    /** Valor para a opção `skip` de node:test: false quando o arquivo existe. */
    skip: exists ? false : `${relativePath} não está versionado neste repositório`,
    read: () => fs.readFileSync(absolute, 'utf8'),
  };
}

module.exports = { toolingFile };
