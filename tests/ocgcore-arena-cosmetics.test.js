'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const fr=createRequire(path.join(__dirname,'../frontend/package.json'));
const ts=fr('typescript'), React=fr('react'), {renderToStaticMarkup}=fr('react-dom/server');
const read=f=>fs.readFileSync(path.join(__dirname,'../frontend',f),'utf8');
const prefix='src/features/duel/';
function load(file,mocks={}){
  const {outputText}=ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
  const m={exports:{}};
  new Function('require','module','exports',outputText)(id=>Object.hasOwn(mocks,id)?mocks[id]:fr(id),m,m.exports);
  return m.exports;
}
const art=load(prefix+'utils/sleeveArt.ts');
const c=load(prefix+'components/board/DuelSleeves.tsx',{'../../utils/sleeveArt':art});
const own='/uploads/cosmetics/my_sleeve.webp',opp='/assets/cosmetics/uchiha_bloodline_sleeve.jpg';
const wrap=(...children)=>renderToStaticMarkup(React.createElement(c.DuelSleeves.Provider,{value:{own,opponent:opp,ownSeat:1}},...children));
test('sleeve: catálogo Pegasus tem precedência, fábrica funciona e caminhos inválidos retornam ao padrão',()=>{
  const {sleeveArtFor:f,DEFAULT_CARD_BACK:back}=art;
  assert.equal(f('sleeve_custom',new Map([['sleeve_custom',own]])),own);
  assert.equal(f('sleeve_millennium_eye',undefined),'/assets/cosmetics/millennium_eye_sleeve.jpg');
  assert.equal(f('sleeve_uchiha_bloodline',undefined),opp);
  assert.equal(f('sleeve_millennium_eye',new Map([['sleeve_millennium_eye',own]])),own);
  assert.equal(f('sleeve_absent',new Map()),back);
  for(const key of [null,'deckbox_custom','sleeve_../x'])assert.equal(f(key,new Map([[key,own]])),back);
  for(const url of ['https://example.com/x.jpg','/uploads/cosmetics/../private.jpg','/api/secret'])assert.equal(f('sleeve_custom',new Map([['sleeve_custom',url]])),back);
});
test('sleeve: lados e assentos são independentes e o fallback não entra em loop',()=>{
  const {sleeveForSeat:f,DEFAULT_CARD_BACK:back,restoreDefaultBack}=art;
  for(const seat of [0,1]){assert.equal(f(seat,seat,own,opp),own);assert.equal(f(1-seat,seat,own,opp),opp);}
  assert.equal(f(undefined,1,own,opp),back);
  let writes=0, value=own;const img={getAttribute:()=>value,set src(v){writes++;value=v;}};
  restoreDefaultBack(img);restoreDefaultBack(img);assert.equal(value,back);assert.equal(writes,1);
  const html=wrap(React.createElement(c.SleeveBack,{side:'own',alt:''}),React.createElement(c.SleeveBack,{side:'opponent',alt:''}));
  assert.match(html,/<img[^>]*src="\/uploads\/cosmetics\/my_sleeve.webp"/);
  assert.match(html,/<img[^>]*src="\/assets\/cosmetics\/uchiha_bloodline_sleeve.jpg"/);
});
const cardArt=load(prefix+'utils/cardArt.ts');
const memo=load(prefix+'components/board/boardMemo.ts');
const common={'./DuelSleeves':c,'@/features/duel/components/DuelCounterBadge':{DuelCounterBadge:()=>null},'@/features/duel/components/DuelIcon':{DuelIcon:()=>null},'@/features/duel/components/board/boardMemo':memo,'@/features/duel/utils/cardArt':cardArt,'@/features/duel/components/board/CardInfoBadge':{CardInfoBadge:()=>null},'@/features/duel/utils/duelIcons':{DUEL_ACTION_ICONS:{}}};
test('pilhas e cartas baixadas renderizam o sleeve de cada lado sem expor frente oculta do rival',()=>{
  const {PileZone}=load(prefix+'components/board/PileZone.tsx',common);
  const {BoardZoneButton}=load(prefix+'components/board/BoardZoneButton.tsx',common);
  const card={id:1,faceDown:true,imageUrl:'/front-secret.png',position:'defense'};
  const b={kind:'monster',index:0,card,className:'zone',dropRef:'0:4:0',slot:{controller:0,location:4,sequence:0},name:'Secret',glow:false,mark:null,showInfoBadge:false,onZoneClick(){},onOpenInfo(){}};
  const html=wrap(...['own-deck-zone','opponent-extra-zone'].map(id=>React.createElement(PileZone,{key:id,id,className:'pile',label:'Deck',count:5,cardBack:true,onInspect(){}})),React.createElement(BoardZoneButton,{...b,isOpponent:true}));
  assert.match(html,/<img[^>]*arena-zone-cardback[^>]*src="\/uploads\/cosmetics\/my_sleeve.webp"/);
  assert.match(html,/<img[^>]*arena-zone-cardback[^>]*src="\/assets\/cosmetics\/uchiha_bloodline_sleeve.jpg"/);
  assert.match(html,/<img[^>]*zone-card-back[^>]*src="\/assets\/cosmetics\/uchiha_bloodline_sleeve.jpg"/);
  assert.doesNotMatch(html,/front-secret|Secret/);
  const self=wrap(React.createElement(BoardZoneButton,{...b,isOpponent:false}));assert.match(self,/front-secret/);assert.match(self,/zone-own-facedown-back[^>]*src="\/uploads\/cosmetics\/my_sleeve.webp"/);
  const visible=wrap(React.createElement(BoardZoneButton,{...b,card:{...card,faceDown:false},isOpponent:true}));assert.match(visible,/front-secret/);assert.doesNotMatch(visible,/zone-card-back/);
});
test('playmat: nenhum equipamento gera zero superfícies, um equipamento gera só um lado',()=>{
  const {DuelPlaymatSurfaces:C}=load(prefix+'components/DuelPlaymatSurfaces.tsx');
  const html=(a,b)=>renderToStaticMarkup(React.createElement(C,{ownArt:a,opponentArt:b}));
  assert.equal(html(null,null),'');
  assert.match(html('/own.webp',null),/data-side="own"/);assert.doesNotMatch(html('/own.webp',null),/data-side="opponent"|md-playmat-default/);
  assert.match(html(null,'/opp.webp'),/data-side="opponent"/);assert.doesNotMatch(html(null,'/opp.webp'),/data-side="own"/);
  assert.equal((html('/own.webp','/opp.webp').match(/class="md-playmat-surface"/g)||[]).length,2);
  assert.match(read(prefix+'components/DuelPlaymatSurfaces.tsx'),/const mat = ownRef.current\?\.parentElement \?\? opponentRef.current\?\.parentElement;\s*if \(!mat\) return;/);
});
test('playmat: somente arte equipada, customizada ou de fábrica reconhecida',()=>{
  const {playmatArtFor:f}=load('src/components/shared/cosmetics/useCosmeticCatalog.ts',{'@tanstack/react-query':{},'@/lib/queryClient':{},'@/components/shared/cosmetics/cosmeticAppearance.service':{}});
  assert.equal(f(null,new Map()),null);
  assert.equal(f('playmat_unknown',new Map()),null);
  assert.equal(f('playmat_dark_magician',undefined),'/assets/cosmetics/dark_magician_playmat.webp');
  assert.equal(f('playmat_custom',new Map([['playmat_custom','/uploads/cosmetics/mat.webp']])),'/uploads/cosmetics/mat.webp');
});
test('tela cheia: menu desktop não depende de breakpoint e toggle entra/sai da tela cheia',()=>{
  const css=read('public/css/duel-mobile-landscape-016187.css');
  assert.match(css,/html body #duel-board-view#duel-board-view \.duel-menu-panel \.duel-menu-fullscreen \{ display: flex !important; \}/);
  assert.doesNotMatch(css,/\.duel-menu-fullscreen\s*\{\s*display:\s*none/);
  assert.match(read('src/lib/legacyStyles.ts'),/duel-mobile-landscape-016187\.css\?v=0\.16\.207-cosmetics1/);
  const {toggleFullscreen,DuelSettingsMenu}=load(prefix+'components/board/DuelSettingsMenu.tsx',{'@/features/duel/components/DuelIcon':{DuelIcon:()=>null},'@/features/duel/store/duel.store':{useDuelStore:f=>f({})},'@/features/duel/utils/duelIcons':{DUEL_ARENA_ICONS:{}}});
  assert.match(renderToStaticMarkup(React.createElement(DuelSettingsMenu,{open:true})),/duel-menu-fullscreen[^>]*>.*Tela cheia/);
  const previous=global.document;let enter=0,exit=0;global.document={fullscreenElement:null,documentElement:{requestFullscreen(){enter++;}},exitFullscreen(){exit++;}};
  try{toggleFullscreen();global.document.fullscreenElement={};toggleFullscreen();assert.equal(enter,1);assert.equal(exit,1);}finally{global.document=previous;}
});
test('arena conecta cosméticos equipados às duas mãos/pilhas, espelho, prompt e efeitos de movimento',()=>{
  const board=read(prefix+'components/DuelBoardView.tsx');
  assert.match(board,/sleeveArtFor\(ownLook\?\.sleeve_key, cosmeticArt\)/);assert.match(board,/sleeveArtFor\(rivalLook\?\.sleeve_key, cosmeticArt\)/);
  assert.match(board,/<DuelSleeves.Provider value=\{sleeves\}>/);assert.match(board,/<SleeveBack side="opponent"/);
  assert.match(read(prefix+'components/choice/ChoiceFieldMirror.tsx'),/<SleeveBack side=\{side.isViewer/);
  assert.match(read(prefix+'ocgcore/PromptPanel.tsx'),/code>0\?choiceArt\(code,names\):sleeveForSeat/);
  assert.match(read(prefix+'components/DuelCardMotion.tsx'),/makeGhost\(layer, to, sleeves\[side\], 0/);
});
