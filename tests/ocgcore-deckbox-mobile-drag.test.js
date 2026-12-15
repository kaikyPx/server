'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const frontRequire = createRequire(path.join(__dirname, '../frontend/package.json'));
const ts = frontRequire('typescript');
const React = frontRequire('react');
const { renderToStaticMarkup } = frontRequire('react-dom/server');
const root = path.join(__dirname, '..');
const front = path.join(root,'frontend/src');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
function load(name,mocks={}) {
  const source=fs.readFileSync(path.join(front,name),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
  const mod={exports:{}};
  new Function('require','module','exports',outputText)(id=>Object.hasOwn(mocks,id)?mocks[id]:frontRequire(id),mod,mod.exports);
  return mod.exports;
}
const base='features/duel/';
const artMap = new Map([['deckbox_custom','/uploads/cosmetics/custom.webp'],['deckbox_obsidian','/assets/cosmetics/deckbox_obsidian.png'],['deckbox_bad','https://invalid.example/a.png']]);
const artResolver=load('components/shared/cosmetics/cosmeticArt.ts');
const artModule=load(base+'components/DuelDeckboxArt.tsx',{'@/components/shared/cosmetics/useCosmeticCatalog':{useCosmeticArt:()=>artMap},'@/components/shared/cosmetics/cosmeticArt':artResolver});
const art=key=>renderToStaticMarkup(React.createElement(artModule.DuelDeckboxArt,{deckboxKey:key,fallbackId:'fallback'}));
test('deckbox real resolve imagem cadastrada, arte de fábrica e padrão seguro',()=>{
  assert.match(art('deckbox_custom'),/<img[^>]*src="\/uploads\/cosmetics\/custom.webp"/);
  assert.match(art('deckbox_obsidian'),/<img[^>]*src="\/assets\/cosmetics\/deckbox_obsidian.png"/);
  assert.match(art('deckbox_pharaoh'),/<img[^>]*src="\/assets\/cosmetics\/deckbox_pharaoh.png"/);
  for(const key of [null,'deckbox_bad','invalid','deckbox_unknown'])assert.match(art(key),/<span id="fallback"/);
});
const players={1:{id:1,username:'A',isMe:true,cosmetics:{deckbox_key:'deckbox_custom'}},2:{id:2,username:'B',isMe:false,cosmetics:{deckbox_key:'deckbox_obsidian'}}};
const common={
  '@/lib/rankTiers':{tierForRating:()=>({name:'Teste',image:'/rank.png'})},
  '@/features/auth/hooks/useSession':{useSession:()=>({data:{id:1,username:'A'}})},
  '@/components/shared/cosmetics/cosmeticAppearance.store':{usePlayerAppearance:()=>({deckbox_key:'deckbox_unrelated'})},
  './DuelDeckboxArt':artModule,
};
test('jokenpô real renderiza a deckbox de cada deck, não a aparência global',()=>{
  const state={janken:{matchId:'x',me:{id:1,deckboxKey:'deckbox_custom'},opponent:{id:2,deckboxKey:'deckbox_obsidian'}},jankenClockOffset:0};
  const C=load(base+'components/JankenView.tsx',{...common,
    '@/lib/legacyStyles':{useHtmlClass(){}},'./jankenCountdown.css':{},
    '@/features/duel/store/duel.store':{useDuelStore:f=>f(state)},
    '@/features/duel/components/DuelIcon':{DuelIcon:()=>null},'@/features/duel/components/DuelMusicToggle':{DuelMusicToggle:()=>null},
    '@/features/duel/utils/duelIcons':{DUEL_ARENA_ICONS:{}},'@/features/duel/hooks/useDuelPresenceCountdown':{useDuelPresenceCountdown:()=>45}}).JankenView;
  const html=renderToStaticMarkup(React.createElement(C,{onChoose(){},onChooseTurnOrder(){},onCancel(){}}));
  assert.match(html,/janken-player-deckbox[^>]*><img[^>]*src="\/uploads\/cosmetics\/custom.webp"/);
  assert.match(html,/janken-player-deckbox[^>]*><img[^>]*src="\/assets\/cosmetics\/deckbox_obsidian.png"/);
  assert.match(html,/role="timer"[^>]*>45s/);
});
test('cerimônia real mostra as duas deckboxes e o ouro efetivamente recebido',()=>{
  for(const [winner,coins] of [[1,500],[2,200]]) {
    const state={duelState:{duelId:9,players,winnerId:winner,resultReward:{coinsEarned:coins}},resetToLobby(){}};
    const C=load(base+'components/DuelResultCeremony.tsx',{...common,'react-router':{useNavigate:()=>()=>{}},'@/features/duel/store/duel.store':{useDuelStore:f=>f(state)},'../utils/resultCondition':{isExodiaWin:()=>false}}).DuelResultCeremony;
    const html=renderToStaticMarkup(React.createElement(C));
    assert.match(html,/duel-result-duelist-deckbox[^>]*><img[^>]*src="\/uploads\/cosmetics\/custom.webp"/);
    assert.match(html,/duel-result-duelist-deckbox[^>]*><img[^>]*src="\/assets\/cosmetics\/deckbox_obsidian.png"/);
    assert.match(html,new RegExp(`id="duel-result-coins-value">\\+${coins} ◈`));
  }
});
test('arrasto mobile não consulta jogadas nem instala listeners, em ambas as orientações',()=>{
  for(const [coarse,ua,width,height] of [[true,'Android',390,844],[true,'iPhone',844,390],[false,'iPhone',844,390],[true,'Mozilla',390,844]]){
    let calls=0,listener=0;
    const prev=Object.getOwnPropertyDescriptor(global,'navigator');
    Object.defineProperty(global,'navigator',{configurable:true,value:{userAgent:ua}});
    const old=global.window;global.window={innerWidth:width,innerHeight:height,matchMedia:()=>({matches:coarse}),addEventListener(){listener++;}};
    try{
      const hook=load(base+'hooks/useHandCardDrag.ts',{react:{useRef:v=>({current:v}),useEffect(){}},'@/features/duel/utils/dropHandoff':{}}).useHandCardDrag;
      hook(()=>{calls++;return {};}).onPointerDown(0,'x',{pointerType:'touch',button:0});
      assert.equal(calls,0);assert.equal(listener,0);
    }finally{global.window=old; if(prev)Object.defineProperty(global,'navigator',prev);else delete global.navigator;}
  }
});
test('mouse do PC mantém a sessão de arrasto mesmo com janela estreita',()=>{
  let calls=0;const listeners=new Map();const old=global.window;
  global.window={innerWidth:400,innerHeight:700,matchMedia:()=>({matches:false}),addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n)};
  try{
    const hook=load(base+'hooks/useHandCardDrag.ts',{react:{useRef:v=>({current:v}),useEffect(){}},'@/features/duel/utils/dropHandoff':{}}).useHandCardDrag;
    hook(()=>{calls++;return {legal:()=>true,drop(){}};}).onPointerDown(0,'x',{pointerType:'mouse',pointerId:1,button:0,clientX:1,clientY:1,currentTarget:{}});
    assert.equal(calls,1);assert.ok(listeners.has('pointermove'));assert.ok(listeners.has('pointerup'));
    listeners.get('pointercancel')({pointerId:1});assert.equal(listeners.size,0);
  }finally{global.window=old;}
});
test('chave do pareamento é reutilizada na arena/resultado; nulo explícito não volta à deckbox global',()=>{
  const socket=read('src/sockets/duel.socket.js');
  assert.match(socket,/player\.deckboxKey = row\.deckbox_key \|\| null/);
  assert.match(socket,/appearances\[entry\.userId\]\.deckbox_key = entry\.deckboxKey \|\| null/);
  assert.match(socket,/rating: entry\.rating, deckboxKey: entry\.deckboxKey \|\| null/);
});
test('CSS horizontal mostra a deckbox nas duas cerimônias e não ocupa a coluna do nome',()=>{
  const j=read('frontend/public/css/duel-mobile-landscape-016187.css');
  const r=read('frontend/public/css/duel-result-mobile-016188.css');
  assert.doesNotMatch(j,/\.janken-footer, \.janken-player-deckbox/);
  assert.match(j,/\.janken-player-deckbox \{ display: grid !important; grid-column: 2 !important/);
  assert.match(j,/\.janken-player-details \{[^}]*grid-column: 3 !important/);
  assert.match(r,/\.duel-result-duelist-deckbox \{ display: grid !important/);
  assert.doesNotMatch(r,/\.duel-result-duelist-deckbox \{ display: none/);
});
