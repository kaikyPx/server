'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {stripTypeScriptTypes}=require('node:module');
const {decodeOcgFrame,projectOcgEvent}=require('../engine/ocgcore/dist/protocol');
const {consumeVisual,newVisualState}=require('../engine/ocgcore/dist/visual-events');
const {driver}=require('../engine/ocgcore/driver');
const {DuelSession}=require('../engine/ocgcore/dist/session');
const {createGame,applyAction,viewFor,closeGame}=require('../src/game/ocgcore.engine');
const {readIndex}=require('../engine/ocgcore/catalog');
const root=path.join(__dirname,'..');const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const front='frontend/src/features/duel/';
function hint(location=8,position=1,count=0,hintType=1){const b=Buffer.alloc(20);b[0]=160;b[1]=0;b[2]=location;b.writeUInt32LE(0,3);b.writeUInt32LE(position,7);b[11]=hintType;b.writeBigUInt64LE(BigInt(count),12);return decodeOcgFrame({type:160,payload:b});}
const field={controller:0,location:8,sequence:0,position:1};
test('CHINT_TURN lê zero e contadores reais; hints de mão, cartas ocultas e outras categorias não vazam',()=>{
 for(const count of [0,1,2,65535]){const e=hint(8,1,count);assert.deepEqual(e,{kind:'turnCounter',card:field,count});for(const viewer of [0,1])assert.deepEqual(projectOcgEvent(e,viewer),e);}
 for(const e of [hint(2,1,3),hint(8,8,3),hint(8,1,65536),hint(8,1,123,2)]){assert.equal(e.kind,'presentationHint');assert.equal(projectOcgEvent(e,0),null);assert.equal(projectOcgEvent(e,1),null);}
});
test('turnos persistem entre revisões, atualizam apenas com o core e desaparecem se a carta sair ou virar para baixo',()=>{
 const s=newVisualState();consumeVisual(s,hint(8,1,0));assert.deepEqual(s.turnCounters,[{card:{controller:0,location:8,sequence:0},count:0}]);
 consumeVisual(s,{kind:'turn',player:1});assert.equal(s.turnCounters[0].count,0);
 consumeVisual(s,hint(8,1,1));assert.equal(s.turnCounters[0].count,1);
 consumeVisual(s,{kind:'move',code:72302403,from:field,to:{controller:0,location:16,sequence:0,position:1},reason:0});assert.deepEqual(s.turnCounters,[]);
 consumeVisual(s,hint(8,1,0));consumeVisual(s,{kind:'position',card:{...field,position:8},code:72302403,previousPosition:1});assert.deepEqual(s.turnCounters,[]);
 consumeVisual(s,hint(8,1,0));consumeVisual(s,{kind:'set',card:{...field,position:8},code:1});assert.deepEqual(s.turnCounters,[]);
});
function gameUsing(first,second){const index=readIndex();const normals=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);return createGame({duelId:834,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:normals,deck2:normals},{...driver,createDuel(){return driver.createDuel(Array(40).fill(first),[],Array(40).fill(second),[]);}});}
function current(g){return viewFor(g,g.waitingPlayerId);}
function submit(g,response){const v=current(g);assert.equal(v.ocgPrompt.kind,response.kind);const r=applyAction(g,g.waitingPlayerId,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);assert.equal(g.status,'active',g.finishReason);return current(g);}
function playSpell(g){submit(g,{kind:'idle',command:'activate',index:0});submit(g,{kind:'place',zones:[{controller:0,location:8,sequence:0}]});}
function finishTurn(g){for(let i=0;i<30;i++){const v=current(g),p=v.ocgPrompt;const old=g.turn;let response;if(p.kind==='idle'||p.kind==='battlePrompt')response={kind:p.kind,command:'end'};else if(p.kind==='selectCard')response={kind:p.kind,indices:Array.from({length:p.min},(_,i)=>i)};else if(p.kind==='chainPrompt'&&!p.forced)response={kind:p.kind,index:null};else throw Error(p.kind);submit(g,response);if(g.turn!==old)return;}throw Error('turn did not advance');}
test('OCGCore real + adaptador: Espadas conta somente finais adversários, ambos veem 3/3, 2/3, 1/3 e a destruição',()=>{
 const g=gameUsing(72302403,46986414);try{playSpell(g);const assertCount=n=>{for(const id of [11,22]){const card=viewFor(g,id).players[11].field.spells[0];assert.equal(card.turnCounter,n);assert.equal(card.turnCounterLimit,3);}};
 assertCount(0);finishTurn(g);assertCount(0);finishTurn(g);assertCount(1);finishTurn(g);assertCount(1);finishTurn(g);assertCount(2);finishTurn(g);assertCount(2);finishTurn(g);
 for(const id of [11,22]){const v=viewFor(g,id);assert.equal(v.players[11].field.spells[0],null);assert.ok(v.players[11].graveyard.some(c=>c.id===72302403));assert.equal(v.ocgVisual.turnCounters.length,0);}
 }finally{closeGame(g);}
});
test('OCGCore real: Canhão de Ondas conta preparações do controlador sem inventar prazo de expiração',()=>{
 const g=gameUsing(38992735,46986414);try{playSpell(g);const count=()=>viewFor(g,22).players[11].field.spells[0];assert.equal(count().turnCounter,0);assert.equal(count().turnCounterLimit,undefined);finishTurn(g);assert.equal(count().turnCounter,0);finishTurn(g);assert.equal(count().turnCounter,1);}finally{closeGame(g);}
});
const pref=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(front+'ocgcore/responsePreference.ts'))).toString('base64'));
test('modo Essenciais passa janelas livres rotineiras; não passa gatilhos, escolhas ou ataques',async()=>{
 const {mayAutoPassFreeResponse:pass}=await pref;
 const view={status:'active',phase:'DRAW',viewerId:11,ocgWaitingPlayerId:11,ocgRevision:4,chain:null};
 const p={kind:'chainPrompt',player:0,forced:false,specialCount:0,timing:0,opponentTiming:0,options:[{code:12607053,mode:0}]};
 for(const timing of [0,1,2,4,8,16,512,1024,2048,0x8000,0x10000,0x210000,0x4000000])assert.equal(pass({...p,opponentTiming:timing},view),true);
 for(const timing of [32,64,128,256,0x1000,0x2000,0x4000,0x200000,0x80000,0x100000,0x800000,0x210040])assert.equal(pass({...p,timing},view),false);
 for(const change of [{forced:true},{specialCount:1},{options:[]},{options:[{mode:1}]},{options:[{code:12607053}]},{kind:'effectYesNo'},{kind:'selectCard'},{timing:undefined}])assert.equal(pass({...p,...change},view),false);
 for(const change of [{ocgWaitingPlayerId:22},{status:'finished'},{chain:{links:[{}]}},{ocgVisual:{attack:{}}}])assert.equal(pass(p,{...view,...change}),false);
});
test('modo Essenciais é padrão e Todas é vinculada ao duelo; o core ainda recebe revisão e pode rejeitar resposta',()=>{
 const board=read(front+'components/DuelBoardView.tsx');assert.match(board,/useState<number\|null>\(null\)/);assert.match(board,/essentialResponsesEnabled\(duelState\?\.duelId,allResponsesDuelId\)/);assert.match(board,/autoPassedRevision\.current!==key/);assert.match(board,/sendOcgResponse\(\{kind:'chainPrompt',index:null\}\)/);assert.match(board,/ocgRevision: current\.ocgRevision/);
});
test('Ver campo preserva seleção e o mesmo prompt até a próxima revisão; não envia ação ao motor',()=>{
 const shell=read(front+'components/decision/DecisionShell.tsx');assert.match(shell,/hidden=\{minimized\}/);assert.match(shell,/onClick=\{\(\) => onMinimize\(true\)\}/);assert.match(shell,/onClick=\{\(\) => onMinimize\(false\)\}/);assert.doesNotMatch(shell,/if \(minimized\) \{\s*return/);assert.match(read(front+'ocgcore/prompt.css'),/\.duel-activation-window\[hidden\] \{ display:none !important/);assert.match(read(front+'components/DuelBoardView.tsx'),/<OcgDecisionWindow key=\{`\$\{view.duelId\}:\$\{view.ocgRevision\}`\}/);
});
test('inspetor fecha por clique/toque fora nas duas plataformas e não modifica seleções do motor',()=>{
 const board=read(front+'components/DuelBoardView.tsx');assert.match(board,/useDismissOnOutsideTap\(Boolean\(inspectedCard\) && \(!compactInspector \|\| mobileInspectorOpen\)/);assert.match(board,/setMobileInspectorOpen\(false\);setInspectedCard\(null\);\}, compactInspector/);
 const hook=read(front+'hooks/useDismissOnOutsideTap.ts');assert.match(hook,/target\.closest\(panelSelector\)/);assert.match(hook,/swallowCards && Boolean\(target\.closest\(SWALLOW_TARGETS\)\)/);
});
test('mobile mantém animações com menos partículas e imagens pequenas, sem alterar valores desktop',()=>{
 const motion=read(front+'components/DuelCardMotion.tsx');assert.match(motion,/const sparks = isMobileArenaDevice\(\) \? 3 : 6/);assert.match(motion,/const rows = isMobileArenaDevice\(\) \? 2 : 3/);assert.match(read(front+'ocgcore/PromptPanel.tsx'),/isMobileArenaDevice\(\)\?boardCardArt\(fullArt\)\|\|fullArt:fullArt/);assert.match(read(front+'components/DuelCardMotion.tsx'),/boardSignature\(duelState\) === prev.sig/);
});

test('Essenciais inicia cada duelo, Todas é opt-in e a alternância pode restaurar Essenciais',async()=>{
 const {essentialResponsesEnabled:enabled,toggleAllResponsesDuel:toggle}=await pref;
 let all=null;
 assert.equal(enabled(undefined,all),false);
 assert.equal(enabled(101,all),true);
 all=toggle(101,all);
 assert.equal(all,101);
 assert.equal(enabled(101,all),false);
 assert.equal(enabled(102,all),true);
 assert.equal(toggle(undefined,all),all);
 all=toggle(101,all);
 assert.equal(all,null);
 assert.equal(enabled(101,all),true);
 all=toggle(102,all);
 assert.equal(enabled(102,all),false);
 assert.equal(enabled(103,all),true);
 const board=read(front+'components/DuelBoardView.tsx');
 assert.match(board,/onAutoFree=\{\(\)=>setAllResponsesDuelId\(null\)\}/);
 assert.match(board,/toggleAllResponsesDuel\(duelState\?\.duelId,id\)/);
 const menu=read(front+'components/board/DuelSettingsMenu.tsx');
 assert.match(menu,/autoFreeResponses\?'Essenciais':'Todas'/);
 assert.match(read(front+'components/ocg/OcgChainPanel.tsx'),/Essenciais: passar janelas rotineiras/);
});
