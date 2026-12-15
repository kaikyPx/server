'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs=require('node:fs');const path=require('node:path');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard}=require('../src/game/card-eligibility');
const root=path.join(__dirname,'..');
const auditFile=toolingFile('AUDITORIA_PSV_01578.json');
const report=auditFile.exists?JSON.parse(auditFile.read()):null;
test('PSV 0.16.14: auditoria contém 105 cartas, zero efeitos pendentes e Imperial Order proibida',{skip:auditFile.skip},()=>{
  assert.equal(report.cards.length,105);
  const totals={};for(const row of report.cards)totals[row.status]=(totals[row.status]||0)+1;
  assert.equal(totals.efeito_validado,79);assert.equal(totals.monstro_normal_aprovacao_automatica,25);
  assert.equal(totals['colecionável_proibida'],1);assert.equal(totals.efeito_pendente||0,0);
  assert.deepEqual(report.stats,{...totals,efeito_pendente:0});
  assert.equal(report.cards.find(row=>row.name==='Imperial Order').status,'colecionável_proibida');
});
test('PSV 0.16.14: duas cartas aparecem na whitelist e no catálogo pelo passcode canônico',()=>{
  const checks=[{name:'Major Riot',id:9074847,num:'PSV-029',key:'major_riot'},
    {name:'Magical Hats',id:81210420,num:'PSV-033',key:'magical_hats'}];
  for(const info of checks){
    const card={id:info.id,name:info.name,type:'Trap Card',first_tcg_date:'2002-10-20'};
    assert.equal(getEffectDefinition(card)?.key,info.key);
    assert.equal(isApprovedGameCard(card),true);
    assert.equal(isApprovedGameCard({...card,id:info.id+1}),false);
    if(report){
      assert.equal(report.cards.find(row=>row.psv_number===info.num)?.status,'efeito_validado');
      assert.equal(report.cards.find(row=>row.psv_number===info.num)?.effect_key,info.key);
    }
    assert.equal(buildPsvCandidates([card,card],[card]).filter(entry=>Number(entry.id)===info.id).length,1);
  }
});
