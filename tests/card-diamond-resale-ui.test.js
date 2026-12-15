'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
let ts;try{ts=require('../frontend/node_modules/typescript');}catch{ts=require('typescript');}
const file=path.join(__dirname,'../frontend/src/features/shop/components/card-trade/SellSingleCardModal.tsx');
function harness(lots,variantMax=4){
 let index=0,state=[],called=[];const module={exports:{}};
 const jsx=(type,props)=>({type,props});
 const stubNames={useCardNames:()=>({name:c=>c.name})};
 const compiled=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
 vm.runInNewContext(compiled.outputText,{module,exports:module.exports,require(n){
  if(n==='react/jsx-runtime')return {jsx,jsxs:jsx};
  if(n==='react')return {useEffect(){},useState(v){const i=index++;if(state[i]===undefined)state[i]=v;return [state[i],value=>{state[i]=value;}];}};
  if(n.endsWith('gameIcons'))return {GAME_ICONS:{ouro:'gold.png',diamantes:'diamond.png'}};
  if(n.endsWith('useCardNames'))return stubNames;
  if(n.endsWith('shopIcons'))return {ShopActionButton:'Action'};
  if(n.endsWith('ShopQuantitySelect'))return {ShopQuantitySelect:'Qty'};
  if(n.endsWith('CardTradeModalShell'))return {CardTradeModalShell:'Shell'};
  if(n.endsWith('WalletBar'))return {WalletBar:'Wallet'};
  throw Error(n);
 }});
 const render=()=>{index=0;return module.exports.SellSingleCardModal({card:{id:42,name:'Monster Reborn',diamondResaleLots:lots},rarity:'rare',ownedQty:5,variantMax,requiredCopies:1,unitSellPrice:800,walletCoins:1000,walletDiamonds:100,isPending:false,onSell:(...args)=>called.push(args),onClose(){}});};
 function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);if(!tree||typeof tree!=='object')return [];return [tree,...nodes(tree.props?.children)];}
 return {render,called,nodes};
}
test('gold-only modal offers no diamond selection',()=>{const h=harness([]);const tree=h.nodes(h.render());assert.equal(tree.filter(n=>n.type==='button').length,0);tree.find(n=>n.type==='Action'&&n.props.variant==='vender').props.onClick();assert.deepEqual(h.called[0],[42,'rare',1,'gold',undefined]);});
test('mixed origins: diamond selector caps quantity and sends exact quote from paid lots',()=>{const h=harness([{quantity:1,unitPrice:25},{quantity:2,unitPrice:40}],2);let tree=h.nodes(h.render());tree.find(n=>n.type==='button'&&String(n.props.children).includes('Diamantes')).props.onClick();tree=h.nodes(h.render());const q=tree.find(n=>n.type==='Qty');assert.equal(q.props.max,2);q.props.onChange(2);tree=h.nodes(h.render());tree.find(n=>n.type==='Action'&&n.props.variant==='vender').props.onClick();assert.deepEqual(h.called[0],[42,'rare',2,'diamonds',65]);});
test('zero-value purchase is not offered for diamond sale',()=>{const h=harness([{quantity:1,unitPrice:0}]);assert.equal(h.nodes(h.render()).filter(n=>n.type==='button').length,0);});
