'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const zlib=require('node:zlib');
const root=path.resolve(__dirname,'..');
const text=p=>fs.readFileSync(path.join(root,p),'utf8');
const server=text('src/sockets/duel.socket.js');
const kinds=['attack','battlePhase','bounce','cancel','destroyEffect','cardEffect','chainLink','coinToss','confirm','damage','draw','equip','error','exodia1','exodia2','exodia3','exodia4','exodia5','fieldSpell','flip','fusionComplete','fusion','lpIncrease','destroyBattle','selectHand','specialSummon','start','swords','tribute','turnChange'];
const fileOf=kind=>kind.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'-016140.mp3';
test('jogadas rejeitadas nao produzem SFX de cartas; audio de validacao so apos applyAction.ok',()=>{
  const validated=server.indexOf('if (!result.ok) return callback');
  const event=server.indexOf("audioKind: activationAudioKind");
  assert.ok(validated>0&&event>validated);
  assert.match(server,/audioKind: 'tribute'/);
  assert.match(server,/72302403 \? 'swords'/);
  assert.match(server,/action.type === 'ACTIVATE_FIELD_SPELL' \? 'fieldSpell'/);
});

test('30 arquivos MP3 reais estao no pacote com os nomes originais',()=>{
  assert.equal(kinds.length,30);
  for(const kind of kinds){
    const name=fileOf(kind);
    const buf=fs.readFileSync(path.join(root,'frontend/public/assets/audio',name));
    assert.ok(buf.length>2800,name);
    assert.match(buf.subarray(0,4).toString('latin1'),/ID3|\xFF\xFB/,name);
  }
});
