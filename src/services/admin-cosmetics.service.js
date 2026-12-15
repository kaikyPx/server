'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {pool}=require('../config/database');
const {validKey,validAsset,listItems,TYPES,registerCatalogItem}=require('../game/cosmetics.catalog');
const MAX_IMAGE_BYTES=5*1024*1024;
const fail=(status,message)=>{const e=new Error(message);e.status=status;return e};
function validate(raw,editing=false){
 const key=String(raw?.key||'').trim().toLowerCase();
 const type=String(raw?.type||'');
 const name=String(raw?.name||'').trim();
 const price=Number(raw?.price),diamonds=Number(raw?.priceDiamonds);
 const image=raw?.imageUrl?String(raw.imageUrl):null;
 const color=raw?.colorHex?String(raw.colorHex):null;
 const sort=Number(raw?.sortOrder??100);
 if(!validKey(key)||!TYPES.includes(type)||!key.startsWith(type+'_'))throw fail(400,'Chave inválida: use prefixo do tipo, letras, números e _.');
 if(name.length<3||name.length>100)throw fail(400,'Nome deve ter 3 a 100 caracteres.');
 if(![price,diamonds].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000)||price+diamonds<=0)throw fail(400,'Informe pelo menos um preço positivo em Ouro ou Diamantes.');
 if(image&&!validAsset(image))throw fail(400,'Use uma arte enviada pelo painel ou uma arte interna em /assets/cosmetics/.');
 if(!editing&&type!=='color'&&!image)throw fail(400,'Envie uma imagem para o novo cosmético.');
 if(color&&!/^#[a-fA-F0-9]{6}$/.test(color))throw fail(400,'A cor deve estar no formato #RRGGBB.');
 if(type==='color'&&!color)throw fail(400,'Selecione o código hexadecimal da cor do nome.');
 if(!Number.isSafeInteger(sort)||sort<-10000||sort>10000)throw fail(400,'Ordem inválida.');
 return {key,type,name,price,diamonds,image,color,sort,active:raw?.active===true||raw?.active===1,exclusive:raw?.exclusive===true||raw?.exclusive===1};
}
async function writeItem(raw,keyFromUrl=null){
 const d=validate(raw,Boolean(keyFromUrl));
 if(keyFromUrl&&d.key!==keyFromUrl)throw fail(400,'A chave do cosmético não pode ser alterada.');
 if(keyFromUrl){
  const [rows]=await pool.execute('SELECT type FROM game_cosmetic_catalog WHERE item_key=?',[keyFromUrl]);
  if(!rows.length)throw fail(404,'Cosmético não encontrado.');
  if(rows[0].type!==d.type)throw fail(400,'O tipo do cosmético não pode mudar após a criação.');
  await pool.execute(`UPDATE game_cosmetic_catalog SET name=?,price_coins=?,price_diamonds=?,image_url=?,color_hex=?,sort_order=?,is_active=?,is_exclusive=? WHERE item_key=?`,
   [d.name,d.price,d.diamonds,d.image,d.color,d.sort,d.active?1:0,d.exclusive?1:0,d.key]);
 }else{
  await pool.execute(`INSERT INTO game_cosmetic_catalog(item_key,type,name,price_coins,price_diamonds,preview,image_url,color_hex,sort_order,is_active,is_exclusive) VALUES(?,?,?,?,?,'✦',?,?,?,?,?)`,
   [d.key,d.type,d.name,d.price,d.diamonds,d.image,d.color,d.sort,d.active?1:0,d.exclusive?1:0]);
 }
 registerCatalogItem(d);
 return d;
}
async function disableItem(key){
 if(!validKey(key))throw fail(400,'Chave inválida.');
 const [result]=await pool.execute('UPDATE game_cosmetic_catalog SET is_active=0 WHERE item_key=?',[key]);
 if(!result.affectedRows)throw fail(404,'Cosmético não encontrado.');
 return {ok:true,key,retired:true};
}
function detectImage(buffer,contentType){
 if(!Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>MAX_IMAGE_BYTES)throw fail(400,'Imagem ausente ou maior que 5 MB.');
 if(contentType==='image/png'&&buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'png';
 if(contentType==='image/jpeg'&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255)return 'jpg';
 if(contentType==='image/webp'&&buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')return 'webp';
 throw fail(400,'Imagem inválida. Envie PNG, JPG ou WebP válido.');
}
async function storeCosmeticImage(buffer,contentType){
 const ext=detectImage(buffer,contentType);
 const dir=path.join(__dirname,'../../public/uploads/cosmetics');
 await fs.mkdir(dir,{recursive:true});
 const filename=crypto.randomUUID()+'.'+ext;
 await fs.writeFile(path.join(dir,filename),buffer,{flag:'wx',mode:0o644});
 return '/uploads/cosmetics/'+filename;
}
module.exports={writeItem,disableItem,storeCosmeticImage,MAX_IMAGE_BYTES,detectImage,validate,listItems};
