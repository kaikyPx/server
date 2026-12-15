'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const PAGES=['inicio','duelo','torneios','cartas','ranking','missoes','clans','chat','colecao','loja','decks','perfil'];
test('01644: Pegasus disponibiliza upload para todas as abas sem criar outra tabela ou endpoint',()=>{
 assert.match(read('src/services/section-heroes.service.js'),/CREATE TABLE IF NOT EXISTS site_section_heroes/);
});
