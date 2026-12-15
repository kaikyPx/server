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
const root = path.join(__dirname, '../frontend/src/features/duel');
function load(name, mocks = {}) {
  const source = fs.readFileSync(path.join(root, name), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function('require','module','exports',outputText)(id => Object.hasOwn(mocks,id) ? mocks[id] : frontRequire(id), mod, mod.exports);
  return mod.exports;
}
const clock = load('utils/jankenCountdown.ts');
const clockModule = '@/features/duel/utils/jankenCountdown';
test('jokenpô: relógios diferentes no cliente não alteram os 20 segundos e o prazo de 25 segundos', () => {
  const server = 100_000, local = 10_000;
  const offset = clock.jankenClockOffset(server, local, 0);
  assert.equal(clock.remainingSeconds(server + 20_000, offset, local), 20);
  assert.equal(clock.remainingSeconds(server + 20_000, offset, local + 10_500), 10);
  assert.equal(clock.remainingSeconds(server + 20_000, offset, local + 60_000), 0);
  assert.equal(clock.remainingSeconds(server + 25_000, offset, local), 25);
  assert.equal(clock.remainingSeconds(null, offset, local), null);
  assert.equal(clock.remainingSeconds(NaN, offset, local), null);
  assert.equal(clock.jankenClockOffset(undefined, local + 500, offset), offset);
});
test('jokenpô: retomada da rodada preserva prazo e escolhas confirmadas', () => {
  const s = clock.jankenReadyState({ matchId:'x', resumed:true, round:3, deadlineAt: 120_000, serverNow: 110_000, myChoiceSubmitted:true, opponentReady:false });
  assert.equal(s.round,3); assert.equal(s.myChoiceSubmitted,true); assert.equal(s.opponentReady,false);
  assert.equal(s.deadlineAt,120_000); assert.equal(s.winnerId,null);
  assert.equal(clock.remainingSeconds(s.deadlineAt, clock.jankenClockOffset(s.serverNow, 1_000, 0), 1_000),10);
});
test('jokenpô: retomada durante definição de turno e ordem já definida', () => {
  const p = {matchId:'x', resumed:true, round:2, deadlineAt: 120_000, result:{winnerId:2, tie:false, choices:{1:'rock',2:'paper'},message:'Escolha a ordem'}};
  const s = clock.jankenReadyState(p);
  assert.equal(s.winnerId,2); assert.equal(s.firstPlayerId,null); assert.equal(s.deadlineAt,120_000);
  assert.deepEqual(s.choices,p.result.choices);
  const done = clock.jankenReadyState({...p,deadlineAt:null,turnChoice:{firstPlayerId:1,firstPlayerName:'A'}});
  assert.equal(done.firstPlayerId,1); assert.equal(done.deadlineAt,null);
  const fresh = clock.jankenReadyState({matchId:'y',deadlineAt:150_000});
  assert.equal(fresh.round,1); assert.equal(fresh.myChoiceSubmitted,false); assert.equal(fresh.winnerId,null);
});
test('hook do relógio: atualiza por prazo absoluto, sem acumular deriva, e limpa intervalo', () => {
  let interval, cleaned, cleanup, value, now = 1000;
  const realDateNow = Date.now; const realWindow = global.window;
  Date.now = () => now;
  global.window = { setInterval(fn, ms) { assert.equal(ms,500); interval=fn; return 77; }, clearInterval(id) { cleaned=id; } };
  try {
    const hook = load('hooks/useDuelPresenceCountdown.ts', {
      [clockModule]:clock,
      react:{useState(init){value=init();return [value, v=>{value=v;}];},useEffect(fn){cleanup=fn();}},
    }).useDuelPresenceCountdown;
    assert.equal(hook(31_000,10_000),20);
    now=12_250; interval(); assert.equal(value,9);
    now=100_000; interval(); assert.equal(value,0);
    cleanup(); assert.equal(cleaned,77);
  } finally {Date.now=realDateNow; if(realWindow===undefined) delete global.window; else global.window=realWindow;}
});
function markup(janken, clockOffset=0) {
  const state={janken,jankenClockOffset:clockOffset};
  const hook=load('hooks/useDuelPresenceCountdown.ts', {[clockModule]:clock}).useDuelPresenceCountdown;
  const Component=load('components/JankenView.tsx', {
    '@/components/shared/player-name/PlayerName':{PlayerName:()=>null},
    '@/lib/legacyStyles':{useHtmlClass:()=>{}},
    './DuelDeckboxArt':{DuelDeckboxArt:()=>null},
    '@/lib/rankTiers':{tierForRating:()=>({name:'Teste',image:'/rank.png'})},
    '@/features/auth/hooks/useSession':{useSession:()=>({data:{id:1,username:'A'}})},
    '@/features/duel/store/duel.store':{useDuelStore:selector=>selector(state)},
    '@/components/shared/cosmetics/cosmeticAppearance.store':{usePlayerAppearance:()=>null},
    '@/features/duel/components/DuelIcon':{DuelIcon:()=>null},
    '@/features/duel/components/DuelMusicToggle':{DuelMusicToggle:()=>null},
    '@/features/duel/utils/duelIcons':{DUEL_ARENA_ICONS:{}},
    '@/features/duel/hooks/useDuelPresenceCountdown':{useDuelPresenceCountdown:hook},
    './jankenCountdown.css':{},
  }).JankenView;
  return renderToStaticMarkup(React.createElement(Component,{onChoose(){},onChooseTurnOrder(){},onCancel(){}}));
}
test('componente real renderiza os segundos para os dois jogadores, inclusive após escolha', () => {
  const real=Date.now; Date.now=()=>1000;
  try {
    const base={matchId:'x',deadlineAt:31000,myChoiceSubmitted:true,me:{id:1},opponent:{id:2}};
    assert.match(markup(base,10000),/role="timer"[^>]*>20s<\/strong>/);
    assert.match(markup(base,10000),/Aguardando a escolha do adversário/);
    assert.match(markup({...base,deadlineAt:36000,winnerId:2},10000),/role="timer"[^>]*>25s<\/strong>/);
    assert.match(markup({...base,deadlineAt:36000,winnerId:1},10000),/role="timer"[^>]*>25s<\/strong>/);
  } finally {Date.now=real;}
});
test('componente real: sinal de urgência, expiração e fim da decisão sem prazo falso', () => {
  const real=Date.now; Date.now=()=>1000;
  try {
    const b={matchId:'x',deadlineAt:6000,me:{id:1},opponent:{id:2}};
    assert.match(markup(b),/md-janken-clock-urgent[^>]*>5s<\/strong>/);
    assert.match(markup({...b,deadlineAt:1000}),/Tempo encerrado · aguardando servidor/);
    assert.match(markup({...b,firstPlayerId:2}),/Ordem do duelo definida/);
    assert.match(markup({...b,deadlineAt:null}),/role="timer"[^>]*>—<\/strong>/);
  } finally {Date.now=real;}
});
