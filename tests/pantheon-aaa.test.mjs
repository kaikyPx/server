import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {classRange,personalProgress,rankingPage,winRate} from '../frontend/src/features/pantheon/presentation.ts';
const require=createRequire(import.meta.url);
const {CLASSES}=require('../src/game/pantheon.rules');
const player=(i,key='beginner',points=0,wins=2,losses=2)=>({user_id:i,username:`Duelista_${i}`,placement:i,points,wins,losses,class_key:key});
test('ranking pagination preserves original placements and clamps stale page',()=>{
 const list=Array.from({length:100},(_,i)=>player(i+1));const a=rankingPage(list,'','',1);assert.equal(a.total,100);assert.equal(a.pages,9);assert.equal(a.rows.length,12);assert.equal(rankingPage(list,'','',99).rows[0].placement,97);assert.equal(rankingPage(list.slice(0,3),'','',9).page,1);assert.equal(rankingPage(list,'','',2).rows[0].placement,13);
});
test('search and class filters combine, case insensitive and no fake results',()=>{
 const list=[player(1,'king',325),player(2,'pharaoh',310),player(21,'pharaoh',280),player(3)];assert.deepEqual(rankingPage(list,'  DUELISTA_2 ','pharaoh',1).rows.map(p=>p.placement),[2,21]);assert.equal(rankingPage(list,'DUELISTA_1','pharaoh',1).total,0);assert.deepEqual(rankingPage(list,'','king',1).rows.map(p=>p.placement),[1]);assert.equal(rankingPage([],'','',4).pages,1);
});
test('progress handles negative scores, class thresholds, throne and nonleader over 300',()=>{
 const neg=personalProgress(CLASSES,player(2,'beginner',-3));assert.equal(neg.value,0);assert.equal(neg.max,20);assert.equal(neg.detail,'Faltam 20 pts');const normal=personalProgress(CLASSES,player(3,'relic',230));assert.equal(normal.max,260);assert.equal(normal.detail,'Faltam 30 pts');const candidate=personalProgress(CLASSES,player(2,'pharaoh',325));assert.equal(candidate.value,300);assert.equal(candidate.detail,'Dispute a liderança');assert.equal(personalProgress(CLASSES,player(1,'king',325)).label,'Você ocupa o trono');
});
test('class labels and win rate reflect official rules',()=>{
 assert.equal(classRange(CLASSES,CLASSES[6]),'260+ pontos · exceto o Rei');assert.match(classRange(CLASSES,CLASSES[7]),/líder exclusivo/);assert.equal(classRange(CLASSES,CLASSES[3]),'90 – 139 pontos');assert.equal(winRate(player(1,'king',230,482,252)),'65,7%');assert.equal(winRate(player(2,'beginner',0,0,0)),'—');assert.equal(winRate(null),'—');
});
test('temple image is optimized and separate from unchanged SVG directory',()=>{
 const b=readFileSync(new URL('../frontend/public/assets/section-heroes/pantheon-temple.webp',import.meta.url));assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length<200*1024);const css=readFileSync(new URL('../frontend/src/features/pantheon/pantheon.css',import.meta.url),'utf8');assert.match(css,/url\('\/assets\/section-heroes\/pantheon-temple\.webp'\)/);assert.match(css,/@container \(max-width:680px\)/);assert.match(css,/prefers-reduced-motion/);
});
