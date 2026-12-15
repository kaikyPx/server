const test=require('node:test');
const assert=require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const validatorFile=toolingFile('scripts/validate-effects-baseline-01657.js');
const validator=validatorFile.absolute;
function makeLog(failures=[],actual='0',expected='1'){
 const tests=49;
 return ['TAP version 13',...Array.from({length:tests},(_,i)=>{
   const name=i===13?'Monstro Renascido valida alvo e recupera um monstro do Cemitério ao resolver':`Teste ${i}`;
   return `${failures.includes(i)?'not ok':'ok'} ${i+1} - ${name}`;
 }), failures.length?`  actual: ${actual}`:'', failures.length?`  expected: ${expected}`:'',
 `# tests ${tests}`,`# pass ${tests-failures.length}`,`# fail ${failures.length}`].join('\n');
}
function run(pre,post){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'metaduel-check-'));
 try {
 const f1=path.join(folder,'pre.tap'),f2=path.join(folder,'post.tap');
 fs.writeFileSync(f1,pre); fs.writeFileSync(f2,post);
 return cp.spawnSync(process.execPath,[validator,'compare',f1,f2],{encoding:'utf8'});
 } finally {fs.rmSync(folder,{recursive:true,force:true});}
}
test('01657: aceita suíte que passou antes e depois',{skip:validatorFile.skip},()=>assert.equal(run(makeLog(),makeLog()).status,0));
test('01657: aceita apenas a mesma falha de Monster Reborn já presente na base',{skip:validatorFile.skip},()=>assert.equal(run(makeLog([13]),makeLog([13])).status,0));
test('01657: barra regressão quando o teste era aprovado antes',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog(),makeLog([13])).status,0));
test('01657: barra falha adicional depois da atualização',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog([13]),makeLog([13,16])).status,0));
test('01657: barra falha diferente mesmo quando conta de falhas não mudou',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog([13]),makeLog([17])).status,0));
test('01657: barra diferença de valores no mesmo teste',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog([13]),makeLog([13],'2','1')).status,0));
test('01657: barra baseline com falha desconhecida',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog([8]),makeLog([8])).status,0));
test('01657: barra logs incompletos',{skip:validatorFile.skip},()=>assert.notEqual(run(makeLog([13]),'not ok 14 - Monstro Renascido valida alvo e recupera um monstro do Cemitério ao resolver').status,0));
