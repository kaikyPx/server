'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const {MAX_CLAN_MEMBERS} = require('../src/game/clan.rules');
const {validClanLogoUrl, storeClanLogo} = require('../src/services/clan-logo-upload.service');
const read = file => fs.readFileSync(path.join(__dirname, '..', file),'utf8');
const card = (id,name,type,extra={}) => ({id,name,type,level:4,atk:1000,def:1000,description:'',ownerId:11,...extra});
function fresh(){
 const game=createGame({duelId:1621,user1:{id:11,username:'P1'},user2:{id:22,username:'P2'},deck1:Array.from({length:40},(_,i)=>card(i+1000,'A'+i,'Normal Monster')),deck2:Array.from({length:40},(_,i)=>card(i+2000,'B'+i,'Normal Monster',{ownerId:22}))});
 game.turn=2;game.phase='MAIN1';game.activePlayerId=11;
 const p=game.players[11];p.hand=[];p.field.spells=[null,null,null,null,null];p.field.monsters=[null,null,null,null,null];return {game,p};
}
test('0.16.21: Polimerização baixada faz Fusão em Defesa e vai ao cemitério',()=>{
 const {game,p}=fresh();
 p.extraDeck=[card(100,'Blue-Eyes Ultimate Dragon','Fusion Monster',{description:'3 "Blue-Eyes White Dragon"\nMust be Fusion Summoned.'})];
 p.field.spells[1]=card(24094653,'Polymerization','Spell Card',{faceDown:true,activated:false,setTurn:2,description:'Fusion Summon 1 Fusion Monster using monsters from your hand or field.'});
 p.hand=[card(1,'Blue-Eyes White Dragon','Normal Monster'),card(2,'Blue-Eyes White Dragon','Normal Monster'),card(3,'Blue-Eyes White Dragon','Normal Monster')];
 const result=applyAction(game,11,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellSlot:1,materials:[{source:'hand',index:0},{source:'hand',index:1},{source:'hand',index:2}],position:'defense'});
 assert.equal(result.ok,true,result.reason);
 assert.equal(p.field.monsters.find(Boolean)?.position,'defense');
 assert.equal(p.field.spells[1],null);
 assert.equal(p.graveyard.filter(c=>c.id===24094653).length,1);
 assert.equal(p.hand.length,0);
});
test('0.16.21: Ritual baixado faz Invocação em Defesa e consome Magia uma vez',()=>{
 const {game,p}=fresh();
 p.field.spells[2]=card(80811661,'Hamburger Recipe','Spell Card',{faceDown:true,activated:false,setTurn:2});
 p.hand=[card(30243636,'Hungry Burger','Ritual Monster',{level:6}),card(44,'Tributo','Normal Monster',{level:6})];
 const result=applyAction(game,11,{type:'RITUAL_SUMMON',ritualMonsterHandIndex:0,ritualSpellSlot:2,materials:[{source:'hand',index:1}],position:'defense'});
 assert.equal(result.ok,true,result.reason);
 assert.equal(p.field.monsters.find(Boolean)?.id,30243636);
 assert.equal(p.field.monsters.find(Boolean)?.position,'defense');
 assert.equal(p.field.spells[2],null);
 assert.equal(p.graveyard.filter(c=>c.id===80811661).length,1);
});
test('0.16.21: evita ativar magia não baixada e não consome materiais quando inválida',()=>{
 const {game,p}=fresh();
 p.extraDeck=[card(100,'Blue-Eyes Ultimate Dragon','Fusion Monster',{description:'3 "Blue-Eyes White Dragon"\nMust be Fusion Summoned.'})];
 p.field.spells[0]=card(24094653,'Polymerization','Spell Card',{faceDown:false});
 p.hand=[card(1,'Blue-Eyes White Dragon','Normal Monster'),card(2,'Blue-Eyes White Dragon','Normal Monster'),card(3,'Blue-Eyes White Dragon','Normal Monster')];
 const result=applyAction(game,11,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellSlot:0,materials:[{source:'hand',index:0},{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});
 assert.equal(result.ok,false);
 assert.equal(p.hand.length,3);assert.ok(p.field.spells[0]);assert.equal(p.extraDeck.length,1);
});
test('0.16.21: recursos de interface e imagem de clãs/torneios foram conectados',()=>{
 assert.equal(MAX_CLAN_MEMBERS,10);
 assert.equal(validClanLogoUrl('/uploads/clan-logos/'+'a'.repeat(32)+'.webp'),true);
 assert.equal(validClanLogoUrl('https://example.com/logo.png'),false);
 assert.ok(read('database/migrations/055_clan_logo_and_tournament_banner.sql').includes('banner_url'));
});
test('0.16.21: upload inválido nunca grava arquivo de clã',async()=>{
 await assert.rejects(storeClanLogo(Buffer.from('não é imagem'),'image/png'), /assinatura|inválida/i);
 await assert.rejects(storeClanLogo(Buffer.alloc(2*1024*1024+1),'image/png'), /2 MB/i);
});
