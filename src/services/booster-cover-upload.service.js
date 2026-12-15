'use strict';
const path=require('node:path');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const {validatePoster,MAX_POSTER_BYTES}=require('./site-poster-upload.service');
const DIR=path.join(__dirname,'..','..','public','uploads','booster-covers');
async function storeBoosterCover(bytes,mime){
  const ext=validatePoster(bytes,mime);
  await fs.mkdir(DIR,{recursive:true});
  const filename=crypto.randomBytes(16).toString('hex')+'.'+ext;
  await fs.writeFile(path.join(DIR,filename),bytes,{flag:'wx',mode:0o644});
  return '/uploads/booster-covers/'+filename;
}
module.exports={storeBoosterCover,MAX_BOOSTER_COVER_BYTES:MAX_POSTER_BYTES};
