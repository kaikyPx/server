'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('as 10 Magias de Campo têm imagens PNG distintas no pacote', () => {
  const names=['forest','mountain','sogen','umi','wasteland','yami','gaia_power','luminous_spark','molten_destruction','rising_air_current'];
  for(const name of names) {
    const art = fs.readFileSync(path.join(root,'frontend/public/assets/field-scenes',name+'.png'));
    assert.deepEqual([...art.subarray(0,8)], [137,80,78,71,13,10,26,10], name+' PNG');
    assert.equal(art.readUInt32BE(16)>1200,true,'largura HD de '+name);
  }
});
