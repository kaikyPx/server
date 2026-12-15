'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const css = read('frontend/src/features/duel/ocgcore/prompt.css');
const base = 'html body.duel-immersive #duel-board-view#duel-board-view ';
function rule(selector) {
  const start = css.lastIndexOf(selector + ' {');
  assert.notEqual(start, -1, `Regra ausente: ${selector}`);
  return css.slice(start + selector.length + 2, css.indexOf('}', start));
}
test('arena mobile: wrapper intermediário vence o CSS legado e não leva o rodapé para fora da tela', () => {
  const block = rule(base + '.duel-activation-window.ocg-decision:not(.is-chainPrompt) > .activation-window-panel > .activation-window-content');
  for (const declaration of ['display: flex', 'flex-direction: column', 'flex: 1 1 auto', 'min-height: 0', 'overflow: hidden']) {
    assert.ok(block.includes(declaration + ' !important'), declaration);
  }
  const scroll = rule(base + '.ocg-decision .ocg-prompt-options > .md-decision-scroll');
  for (const declaration of ['flex: 1 1 auto', 'min-height: 0', 'overflow-y: auto', 'overflow-x: hidden', 'touch-action: pan-y']) {
    assert.ok(scroll.includes(declaration + ' !important'), declaration);
  }
});
test('arena mobile: confirmação fora da lista, sem encolher e com área de toque de 44px nas duas orientações', () => {
  const tsx = read('frontend/src/features/duel/ocgcore/PromptPanel.tsx');
  assert.match(tsx, /<div className="md-decision-scroll"[^>]*>\{contents\}<\/div>\{controls\?<div className="md-decision-controls"/);
  assert.match(css, /@media \(max-width: 767px\), \(orientation: landscape\) and \(max-height: 500px\)/);
  assert.match(rule(base + '.ocg-decision .ocg-prompt-options > .md-decision-controls'), /flex: 0 0 auto !important/);
  assert.match(rule(base + '.ocg-decision .md-decision-controls > button'), /min-height: 44px !important/);
});
