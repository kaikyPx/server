'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readIndex } = require('../engine/ocgcore/catalog');
const b = require('../src/game/banlist');
const t = require('../src/game/tournament-banlist');
const main=83764718, alt=83764719, dragon=89631139, dragonAlt=89631140;
const names = new Map([[main,'Monster Reborn'],[alt,'Reviver Monstro'],[dragon,'Dragão Branco de Olhos Azuis'],[dragonAlt,'Blue-Eyes White Dragon']]);
const counts=(...entries)=>new Map(entries);
test('CDB real: todas as variantes com alias presente compartilham identidade',()=>{
  const index=readIndex(); let verified=0;
  for(const card of index.values()) if(card.alias && index.has(card.alias)) {
    assert.equal(b.getCardCopyIdentity(card.id,'nome traduzido'),b.getCardCopyIdentity(card.alias,'outra tradução'),String(card.id)); verified++;
  }
  assert.ok(verified>400); assert.equal(index.get(alt).alias,main);
});
test('Monster Reborn: 3+3 bloqueadas mesmo com nomes em idiomas distintos e sem nomes',()=>{
  assert.equal(b.validateDeckCardLimits(counts([main,3],[alt,3]),names).ok,false);
  assert.equal(b.validateDeckCardLimits(counts([main,1],[alt,1])).maxCopies,1);
  assert.equal(b.getCardBanlistInfo(alt,'Reviver Monstro').maxCopies,1);
  assert.equal(b.validateDeckCardLimits(counts([alt,1]),names).ok,true);
});
test('carta livre aceita 2+1, rejeita 2+2 e 3+3 independentemente da seção',()=>{
  assert.equal(b.validateDeckCardLimits(counts([dragon,2],[dragonAlt,1]),names).ok,true);
  for(const n of [2,3]) assert.equal(b.validateDeckCardLimits(counts([dragon,n],[dragonAlt,n]),names).maxCopies,3);
  assert.notEqual(b.getCardCopyIdentity(dragon),b.getCardCopyIdentity(main));
});
test('restrição do Pegasus em qualquer arte vale para toda a identidade; conflitos conservadores',()=>{
  try {
    for(const [status,limit] of [['forbidden',0],['limited',1],['semi-limited',2],['unlimited',3]]) {
      b.replaceAdminBanlistOverrides([{cardId:alt,name:'Reviver Monstro',status}]);
      assert.equal(b.getCardBanlistInfo(main).maxCopies,limit);
      assert.equal(b.getCardBanlistInfo(alt).maxCopies,limit);
      assert.equal(b.validateDeckCardLimits(counts([main,2],[alt,2]),names).ok,false);
    }
    b.replaceAdminBanlistOverrides([{cardId:main,status:'unlimited'},{cardId:alt,status:'limited'}]);
    assert.equal(b.getCardBanlistInfo(main).maxCopies,1);
  } finally { b.replaceAdminBanlistOverrides([]); }
});
test('snapshot de torneio respeita alias traduzido e regras próprias',()=>{
  const cards=[...names].map(([id,name])=>({id,name,is_in_game:true}));
  const snapshot=t.createTournamentBanlist(cards,{mode:'unlimited',overrides:[{cardId:alt,status:'semi-limited'}]});
  assert.equal(t.validateTournamentDeck(counts([main,1],[alt,1]),names,snapshot).ok,true);
  assert.equal(t.validateTournamentDeck(counts([main,2],[alt,1]),names,snapshot).maxCopies,2);
  assert.equal(t.publicTournamentBanlist(snapshot).entries.filter(e=>e.copyIdentity===b.getCardCopyIdentity(main)).length,1);
  assert.throws(()=>t.createTournamentBanlist(cards,{mode:'unlimited',overrides:[{cardId:main,status:'limited'},{cardId:alt,status:'unlimited'}]}));
  const legacy={version:1,rules:[{cardId:main,name:'Monster Reborn',status:'limited'},{cardId:alt,name:'Reviver Monstro',status:'unlimited'}]};
  assert.equal(t.createTournamentBanlistResolver(legacy)(alt,'Reviver Monstro').maxCopies,1);
});
test('validação continua instalada nas rotas de salvar, ativar, inscrição e matchmaking',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const routes=read('src/routes/decks.routes.js');
  assert.match(routes,/validateDeckCardLimits\(totalsByCard, namesByCard\)/);
  assert.match(routes,/copyIdentities: Object.fromEntries/);
  assert.match(read('src/sockets/duel.socket.js'),/validateDeckCardLimits\(banlistTotals, banlistNames\)/);
  assert.match(read('src/services/tournament.service.js'),/validateTournamentDeck\(totals, names, snapshot\)/);
  const ui=read('frontend/src/features/decks/pages/DecksPage.tsx');
  assert.match(ui,/if \(availability\(card\) <= 0\)/);
  assert.match(ui,/countDeckIdentities\(all, copyIdentities\)/);
});
