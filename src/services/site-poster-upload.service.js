'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const PUBLIC_POSTER_DIR = path.join(__dirname, '..', '..', 'public', 'uploads', 'site-posters');
const MAX_POSTER_BYTES = 5 * 1024 * 1024;
const FORMATS = Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'});
function validatePoster(bytes,mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>MAX_POSTER_BYTES || !Object.hasOwn(FORMATS,mime))
    throw Object.assign(new Error('Envie PNG, JPEG ou WebP de até 5 MB.'), {status:400});
  const valid = mime==='image/png' ? bytes.length>=24 && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
    : mime==='image/jpeg' ? bytes.length>=4 && bytes[0]===0xff && bytes[1]===0xd8 && bytes[bytes.length-2]===0xff && bytes[bytes.length-1]===0xd9
    : bytes.length>=16 && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP';
  if(!valid) throw Object.assign(new Error('A extensão ou assinatura da imagem é inválida.'), {status:400});
  return FORMATS[mime];
}
async function storePoster(bytes,mime) {
  const extension=validatePoster(bytes,mime);
  await fs.mkdir(PUBLIC_POSTER_DIR,{recursive:true});
  const name=crypto.randomBytes(16).toString('hex')+'.'+extension;
  await fs.writeFile(path.join(PUBLIC_POSTER_DIR,name),bytes,{flag:'wx',mode:0o644});
  return '/uploads/site-posters/'+name;
}
module.exports={MAX_POSTER_BYTES,validatePoster,storePoster};
