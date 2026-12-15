'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {CLASSES}=require('../src/game/pantheon.rules');
const root=path.join(__dirname,'../frontend/public/assets/pantheon-emblems');
test('exactly one valid 384x384 WebP emblem per official class',()=>{
 const expected=CLASSES.map(c=>c.key+'.webp').sort();
 assert.deepEqual(fs.readdirSync(root).sort(),expected);
 let total=0; const hashes=new Set();
 for(const name of expected){const b=fs.readFileSync(path.join(root,name));total+=b.length;
  assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.equal(b.readUInt32LE(4)+8,b.length);
  assert.equal(b.toString('ascii',12,16),'VP8 ');assert.equal(b.readUIntLE(23,3),0x2a019d);
  assert.equal(b.readUInt16LE(26)&0x3fff,384);assert.equal(b.readUInt16LE(28)&0x3fff,384);
  hashes.add(require('node:crypto').createHash('sha256').update(b).digest('hex'));
 }
 assert.equal(hashes.size,8);assert.ok(total<512*1024,`Total: ${total}`);
});
test('all class artwork references use new folder; temple and trophy artwork unaffected',()=>{
 const read=n=>fs.readFileSync(path.join(__dirname,'../frontend/src/features/pantheon',n),'utf8');
 const page=read('PantheonPage.tsx'),profile=read('PantheonProfile.tsx');
 for(const [s,count] of [[page,4],[profile,1]]){assert.equal((s.match(/\/assets\/pantheon-emblems\//g)||[]).length,count);assert.doesNotMatch(s,/\/assets\/pantheon\//);}
 assert.match(read('pantheon.css'),/\/assets\/pantheon\/temple\.svg/);assert.ok(page.includes('src={r.image_url}'));assert.ok(page.includes('src={a.image_url}'));
 // Honrarias e Títulos passou a delegar a renderização da imagem a HonorArt.
 if(!profile.includes('src={a.image_url}')){
  assert.match(profile,/import\s*\{HonorArt\}\s*from ['"]@\/features\/profile\/components\/ProfileIdentity['"]/);
  assert.match(profile,/<HonorArt item=\{\{[^}]*imageUrl:a\.image_url[^}]*\}\}/);
  const identity=fs.readFileSync(path.join(__dirname,'../frontend/src/features/profile/components/ProfileIdentity.tsx'),'utf8');
  assert.match(identity,/function HonorArt\(/);assert.match(identity,/<Artwork item=\{item\}/);assert.match(identity,/src=\{item\.imageUrl(?:\|\|fallback)?\}/);
 }
});
