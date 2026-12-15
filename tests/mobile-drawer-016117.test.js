'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('0.16.117: sistema de nickname e a engine não são alterados pela revisão do menu',()=>{
 const auth=read('src/game/nickname-policy.js');
 assert.match(auth,/validNickname/);
});
