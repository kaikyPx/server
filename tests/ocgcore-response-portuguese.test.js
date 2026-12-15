'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {descriptionLabel,decoratePrompt}=require('../engine/ocgcore/prompt-labels');
const {readIndex}=require('../engine/ocgcore/catalog');
const {encodeResponse}=require('../engine/ocgcore/dist/responses');
const index=readIndex(),lookup=id=>index.get(id),desc=(id,slot=0)=>String((BigInt(id)<<20n)|BigInt(slot));
test('BabelCDB real: rótulos em português sem alterar descrições de origem',()=>{
 const cases=[[8842266,0,'Recuperar 1200 PV'],[8842266,1,'Causar 800 de dano ao oponente'],[11384280,0,'Causar dano'],[423705,0,'Destruir a(s) Carta(s) de Equipamento'],[2460565,0,'Invocar por Invocação-Especial'],[7572887,0,'Banir'],[26931058,2,'Invocar por Invocação-Especial 1 Monstro União equipado'],[32807846,0,'Adicionar 1 monstro Guerreiro de Nível 4 ou menor do Deck à mão'],[50412166,0,'Impedir que seus monstros "Gravekeeper\'s" sejam destruídos em batalha até a Fase Final']];
 for(const [id,slot,label] of cases){assert.equal(descriptionLabel(desc(id,slot),lookup),label);assert.notEqual(lookup(id)[`str${slot+1}`].trim(),label);}
 assert.equal(descriptionLabel(desc(8842266),()=>({str1:'Different effect'})),'Different effect');
});
test('Opções de Poison of the Old Man, Formation Union e Gamble: mesmos índices e bytes',()=>{
 for(const [id,slots] of [[8842266,[0,1]],[26931058,[1,2]],[37313786,[1,2]]]){
  const p={kind:'option',player:0,options:slots.map(slot=>desc(id,slot))},before=structuredClone(p),q=decoratePrompt(p,lookup);
  assert.deepEqual(p,before);assert.deepEqual(q.options,p.options);for(let i=0;i<slots.length;i++){assert.notEqual(q.optionLabels[i],lookup(id)[`str${slots[i]+1}`]);assert.deepEqual(encodeResponse(q,{kind:'option',index:i}),encodeResponse(p,{kind:'option',index:i}));}
 }
});
test('Respostas sim/não e correntes: metadados traduzidos, nenhuma opção ou código alterado',()=>{
 const p={kind:'effectYesNo',player:0,description:desc(6733059),code:6733059};const q=decoratePrompt(p,lookup);assert.match(q.question,/Ativar o efeito/);assert.equal(q.description,p.description);for(const yes of [true,false])assert.deepEqual(encodeResponse(p,{kind:p.kind,yes}),encodeResponse(q,{kind:q.kind,yes}));
 const c={kind:'chainPrompt',player:0,forced:false,options:[{code:11384280,controller:0,location:4,sequence:0,description:desc(11384280)}]};const d=decoratePrompt(c,lookup);assert.equal(d.options[0].label,'Causar dano');assert.deepEqual({...d.options[0],label:undefined},{...c.options[0],label:undefined});assert.deepEqual(encodeResponse(c,{kind:c.kind,index:0}),encodeResponse(d,{kind:d.kind,index:0}));
});
