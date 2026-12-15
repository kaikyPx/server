'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const {readIndex,playable}=require('../engine/ocgcore/catalog');
const {driver}=require('../engine/ocgcore/driver');
const {createGame,applyAction,viewFor,closeGame,validateLoadedDeck}=require('../src/game/ocgcore.engine');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const index=readIndex();
const normals=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
const artRoot='frontend/public';
function summonTokens(code=73915051,count=4){
  const deck=[index.get(code),...normals.slice(0,39)];
  // Legal deck, deterministic draw for the real native regression only.
  const native={...driver,createDuel(a,e,b,f){return driver.createDuel([...a].sort((x,y)=>Number(x===code)-Number(y===code)),e,b,f);}};
  const g=createGame({duelId:55,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:deck,deck2:normals},native);
  try{
    for(let n=0;n<20;n++){
      const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;
      if(v.players[11].field.monsters.filter(Boolean).length===count)return g;
      assert.ok(p);let a;
      if(p.kind==='chainPrompt'){
        const i=p.options.findIndex(c=>c.code===code);a={kind:p.kind,index:i<0?null:i};
      }else if(p.kind==='idle'){
        const i=p.activate.findIndex(c=>c.code===code);assert.ok(i>=0);a={kind:p.kind,command:'activate',index:i};
      }else if(p.kind==='place'){
        const zones=[];
        for(const location of [4,8])for(let sequence=0;sequence<5;sequence++)if(!(p.mask&(1<<((location===4?0:8)+sequence))))zones.push({controller:p.player,location,sequence});
        a={kind:p.kind,zones:zones.slice(0,p.count)};
      }else if(p.kind==='selectPosition'){a={kind:p.kind,position:[1,4,8,2].find(x=>p.positions&x)};}else throw Error(`Prompt inesperado: ${p.kind}`);
      const r=applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response:a});
      assert.equal(r.ok,true,r.reason);assert.equal(g.status,'active',g.finishReason);
    }
    throw Error('Fichas não foram criadas');
  }catch(e){closeGame(g);throw e;}
}
test('arena: Bode Expiatório real gera quatro fichas com artes individuais para os dois jogadores',()=>{
  const g=summonTokens();try{
    for(const id of [11,22]){
      const v=viewFor(g,id);const tokens=v.players[11].field.monsters.filter(Boolean);
      assert.deepEqual(tokens.map(c=>c.id).sort((a,b)=>a-b),[73915052,73915053,73915054,73915055]);
      for(const c of tokens){
        assert.equal(c.isToken,true);assert.equal(c.type,'Token Monster');assert.equal(c.frameType,'token');assert.equal(c.position,'defense');assert.equal(c.faceDown,false);assert.equal(c.atk,0);assert.equal(c.def,0);
        assert.equal(c.imageUrl,`/api/deck-share-art/${c.id}`);assert.equal(c.fallbackImageUrl,`/assets/cards/tokens/${c.id}.svg`);
        assert.match(read(artRoot+c.fallbackImageUrl),/FICHA DE OVELHA/);
      }
      assert.deepEqual(v.players[id===11?22:11].hand,[]);
    }
  }finally{closeGame(g);}
});
test('arena: fichas continuam fora da coleção jogável e não podem entrar no deck',()=>{
  for(const id of [73915052,73915053,73915054,73915055,14470846])assert.equal(playable(index.get(id)),false);
  assert.throws(()=>validateLoadedDeck(11,[index.get(73915052),...normals.slice(0,39)],[]));
  assert.match(read(artRoot+'/assets/cards/tokens/token.svg'),/Monstro gerado por efeito/);
});
test('arena: imagem local de reserva só é aplicada uma vez, sem loop',async()=>{
  const src=stripTypeScriptTypes(read('frontend/src/features/duel/ocgcore/model.ts'));
  const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
  const img={src:'https://localhost/api/deck-share-art/73915052'};const fallback='/assets/cards/tokens/73915052.svg';
  m.applyArtFallback(img,fallback);assert.equal(img.src,fallback);
  img.src='https://localhost'+fallback;m.applyArtFallback(img,fallback);assert.equal(img.src,'https://localhost'+fallback);
  const normal={src:'/normal.jpg'};m.applyArtFallback(normal);assert.equal(normal.src,'/normal.jpg');
});
test('arena: lista rolável separada dos controles e confirmação das seleções existentes preservada',()=>{
  const tsx=read('frontend/src/features/duel/ocgcore/PromptPanel.tsx');
  const css=read('frontend/src/features/duel/ocgcore/prompt.css');
  assert.match(tsx,/<div className="md-decision-scroll"[^>]*>\{contents\}<\/div>\{controls\?<div className="md-decision-controls"/);
  for(const name of ['Confirmar (','Confirmar zonas','Confirmar ordem','Confirmar contadores','Não ativar / passar','Concluir seleção'])assert.ok(tsx.includes(name));
  assert.match(css,/\.md-decision-scroll\s*\{[^}]*min-height:0[^}]*overflow-y:auto !important/s);
  assert.match(css,/\.ocg-prompt-options > \.md-decision-controls\s*\{[^}]*flex:0 0 auto/s);
});

test('arena: Santuário do Demônio real usa arte por ID e reserva genérica para outras fichas',()=>{
  const g=summonTokens(24874630,1);try{
    for(const id of [11,22]){const c=viewFor(g,id).players[11].field.monsters.find(Boolean);assert.equal(c.id,24874631);assert.equal(c.isToken,true);assert.equal(c.imageUrl,'/api/deck-share-art/24874631');assert.equal(c.fallbackImageUrl,'/assets/cards/tokens/token.svg');}
  }finally{closeGame(g);}
});
