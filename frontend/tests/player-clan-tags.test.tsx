import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlayerName, formatPlayerName, playerKey, formatDuelSystemText } from '../src/components/shared/player-name/PlayerName';
test('prefixo é apenas visual e não duplica a tag',()=>{
 assert.equal(formatPlayerName('Blue_Eyes','MOD'),'[MOD] Blue_Eyes');assert.equal(formatPlayerName('Blue_Eyes',null),'Blue_Eyes');assert.equal(formatPlayerName('[MOD] Blue_Eyes','MOD'),'[MOD] Blue_Eyes');assert.equal(formatPlayerName('Blue_Eyes','<x>'),'Blue_Eyes');
});
test('prefere ID do jogador e aceita nickname legado quando não há ID',()=>{
 assert.equal(playerKey('Blue_Eyes',19),'i:19');assert.equal(playerKey('Blue_Eyes'),'n:blue_eyes');assert.equal(playerKey('A definir'),null);assert.equal(playerKey('IA • Mestre'),null);assert.equal(playerKey('Bot',2**52),null);assert.equal(playerKey('IA • Mestre',19),null);
});
test('sem resposta da API, renderiza nome original e não altera marcação',()=>{
 assert.equal(renderToStaticMarkup(<strong><PlayerName name="Blue_Eyes" userId={19}/></strong>),'<strong>Blue_Eyes</strong>');
 assert.equal(renderToStaticMarkup(<PlayerName name="IA • Mestre" userId={2**52}/>),'IA • Mestre');
});

test('registros do motor recebem a tag somente nos campos de nome conhecidos',()=>{
 const players=[{username:'AB',label:'[MOD] AB'},{username:'CD',label:'[DRG] CD'}];
 assert.equal(formatDuelSystemText('Vitória de AB.',players),'Vitória de [MOD] AB.');
 assert.equal(formatDuelSystemText('AB declarou: CD',players),'[MOD] AB declarou: CD');
 assert.equal(formatDuelSystemText('Resultado registrado. Pontos de ranking: AB +30; CD -20.',players),'Resultado registrado. Pontos de ranking: [MOD] AB +30; [DRG] CD -20.');
 assert.equal(formatDuelSystemText('AB é o nome de uma carta.',players),'AB é o nome de uma carta.');
});
