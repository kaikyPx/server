import test from 'node:test';
import assert from 'node:assert/strict';
import {copyIdentity,countDeckIdentities,availableCopies} from '../frontend/src/features/decks/utils/copyLimits.ts';
const ids={83764718:'monster reborn',83764719:'monster reborn',89631139:'blue eyes white dragon',89631140:'blue eyes white dragon'};
test('UI soma versões nas três seções com os mesmos dados da API',()=>{
 const main=[{cardId:89631139,name:'Dragão Branco',quantity:2}],side=[{cardId:89631140,name:'Blue-Eyes',quantity:1}];
 const counts=countDeckIdentities([...main,...side],ids);
 assert.equal(counts.get(ids[89631139]),3);
 assert.equal(availableCopies(10,1,3,3),0);
 assert.equal(availableCopies(10,0,1,1),0);
 assert.equal(availableCopies(10,0,2,3),1);
});
test('inventário continua individual por arte, sem emprestar cópias de outro ID',()=>{
 assert.equal(availableCopies(1,1,1,3),0);
 assert.equal(availableCopies(1,0,1,3),1);
 assert.equal(availableCopies(10,0,0,0),0);
 assert.equal(copyIdentity(83764719,'Reviver Monstro',ids),copyIdentity(83764718,'Monster Reborn',ids));
});
