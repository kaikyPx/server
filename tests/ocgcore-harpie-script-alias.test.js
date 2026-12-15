'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {spawnSync}=require('node:child_process');
const {driver}=require('../engine/ocgcore/driver');const {readIndex,scriptCode}=require('../engine/ocgcore/catalog');
const root=path.resolve(__dirname,'../engine/ocgcore');
function createWith(id){const d=driver.createDuel([id,...Array(5).fill(46986414)],[],Array(6).fill(46986414),[]);try{assert.equal(d.initial.status,1);}finally{driver.destroyDuel(d.id);}}
test('OCGCore real: Harpie Lady normal não exige script das quatro cartas com alias de nome distante',()=>{
 const index=readIndex(),id=76812113;assert.equal(index.get(id).type,0x11);assert.equal(scriptCode(index.get(id)),id);assert.equal(fs.existsSync(path.join(root,'card-data/CardScripts/official/c76812113.lua')),false);
 for(const other of [27927359,54415063,80316585,91932350]){assert.equal(index.get(other).alias,id);assert.equal(scriptCode(index.get(other)),other);}
 createWith(id);
});
test('OCGCore real: as quatro Harpias com efeito continuam carregando os próprios scripts',()=>{
 for(const id of [27927359,54415063,80316585,91932350]) createWith(id);
});
test('OCGCore real: script obrigatório de Harpie Lady 1 ausente continua bloqueando a partida',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'md-missing-script-'));
 try{const scripts=path.join(root,'card-data/CardScripts');fs.mkdirSync(path.join(temp,'official'));for(const f of fs.readdirSync(scripts))if(f.endsWith('.lua'))fs.copyFileSync(path.join(scripts,f),path.join(temp,f));
 for(const folder of ['official','pre-release','unofficial','pre-errata','goat','rush','skill']){const dir=path.join(scripts,folder);if(!fs.existsSync(dir))continue;fs.mkdirSync(path.join(temp,folder),{recursive:true});for(const f of fs.readdirSync(dir))if(f.endsWith('.lua')&&!/^c[0-9]+\.lua$/.test(f)&&fs.statSync(path.join(dir,f)).isFile())fs.copyFileSync(path.join(dir,f),path.join(temp,folder,f));}
 const code=`const assert=require('node:assert/strict');const n=require(${JSON.stringify(path.join(root,'native/build/Release/metaduel_ocg.node'))});n.initialize(${JSON.stringify(path.join(root,'card-data/cards.cdb'))},${JSON.stringify(temp)});const normal=Array(6).fill(76812113);const d=n.createDuel(normal,[],normal,[]);n.destroyDuel(d.id);assert.throws(()=>n.createDuel([91932350,...normal],[],normal,[]),/Script obrigatório ausente: c91932350\\.lua/);`;
 const r=spawnSync(process.execPath,['-e',code],{encoding:'utf8',timeout:10000});assert.equal(r.status,0,r.stderr||String(r.error));
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
