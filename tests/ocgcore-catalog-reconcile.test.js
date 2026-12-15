'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {readIndex,playable,planRelease}=require('../engine/ocgcore/catalog');
const {reconcileRelease,dates,variants,eligibleIdsHash}=require('../engine/ocgcore/catalog-reconcile');
const index=readIndex();
function candidate(id,date,images=[id]){return {id,name:index.get(id)?.name||'Barrel Dragon',type:'Effect Monster',misc_info:[{tcg_date:date}],card_images:images.map(id=>({id,image_url:`https://example.invalid/${id}.jpg`}))};}
const data=[candidate(81480461,'2002-06-26',[81480461,81480460]),...variants.map(([id,src])=>candidate(src,'2002-03-08',[src,id])),candidate(10000000,'2010-01-01'),candidate(10000010,'2011-01-01'),candidate(10000020,'2012-08-27')];
const existing=variants.map(([id])=>({id,is_in_game:1}));
test('catálogo: 21 correções/variantes preservam os IDs originais, excluem os deuses e não criam variantes ausentes',()=>{const plan=planRelease(data,2003);const r=reconcileRelease(plan,existing);assert.equal(r.corrected.length,9);assert.equal(r.retained.length,12);assert.equal(r.accepted.length,33);for(const id of [...dates.map(x=>x[0]),...variants.map(x=>x[0])])assert.ok(r.accepted.some(x=>x.card.id===id&&playable(x.raw)));for(const id of [81480461,10000000,10000010,10000020])assert.ok(!r.accepted.some(x=>x.card.id===id));assert.equal(reconcileRelease(plan).accepted.length,21);assert.equal(r.excluded.length,0);});
test('catálogo: não aceita variante sem prova de imagem/alias, e mantém o corte anual',()=>{const plan=planRelease(data,2002);const r=reconcileRelease(plan,existing);assert.ok(!r.accepted.some(x=>x.card.id===53582587));const broken=structuredClone(data);broken.find(x=>x.id===46986414).card_images=[];assert.throws(()=>reconcileRelease(planRelease(broken,2003),existing),/Equivalência/);});
test('catálogo: hash determinístico da elegibilidade muda se qualquer ID mudar',()=>{assert.equal(eligibleIdsHash(new Set([3,1,2])),eligibleIdsHash(new Set([1,2,3])));assert.notEqual(eligibleIdsHash(new Set([1,2,3])),eligibleIdsHash(new Set([1,2,4])));});
