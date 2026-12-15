'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('categoria Modo Blitz reaproveita o identificador flash sem migração',()=>{
  const service=read('src/services/tournament-hub-016153.service.js');
  assert.match(service,/flash:'Modo Blitz'/);
});
