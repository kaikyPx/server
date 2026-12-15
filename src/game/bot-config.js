'use strict';
// Private, atomic local configuration for the single MetaDuel server process.
const fs=require('node:fs');const path=require('node:path');const {randomUUID}=require('node:crypto');
const file=()=>process.env.METADUEL_BOT_CONFIG_PATH||path.resolve(__dirname,'../../runtime/bots.json');
const difficulties=['easy','normal','hard','master'];
function defaults(env=process.env){return {revision:0,enabled:env.METADUEL_CASUAL_AI==='1',rankedEnabled:false,waitSeconds:20,maxMatches:Math.max(1,Math.min(4,Math.floor(Number(env.METADUEL_AI_MAX_MATCHES)||2))),bots:[{id:'classic',name:'Mestre',enabled:true,difficulty:'master',deckName:'Controle clássico',main:[],extra:[]}]};}
function invalid(message){throw Object.assign(Error(message),{status:400});}
function validate(input){
 if(!input||typeof input.enabled!=='boolean'||!Number.isInteger(input.waitSeconds)||input.waitSeconds<20||input.waitSeconds>180||!Number.isInteger(input.maxMatches)||input.maxMatches<1||input.maxMatches>4||!Array.isArray(input.bots)||input.bots.length<1||input.bots.length>8)invalid('Configuração inválida: 20–180 segundos, 1–4 partidas e 1–8 bots.');
 if(input.rankedEnabled!==undefined&&typeof input.rankedEnabled!=='boolean')invalid('Opção ranqueada inválida.');
 const ids=new Set();const bots=input.bots.map(b=>{
  if(!b||typeof b.id!=='string'||!/^[a-z0-9_-]{1,40}$/.test(b.id)||ids.has(b.id)||typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>40||typeof b.enabled!=='boolean'||!difficulties.includes(b.difficulty)||typeof b.deckName!=='string'||!b.deckName.trim()||b.deckName.trim().length>80)invalid('Perfil de bot inválido.');ids.add(b.id);
  for(const [k,max] of [['main',60],['extra',15]])if(!Array.isArray(b[k])||b[k].length>max||b[k].some(id=>!Number.isSafeInteger(id)||id<=0||id>0x7fffffff))invalid('IDs ou tamanho do deck inválidos.');
  if((b.main.length&&b.main.length<40)||(!b.main.length&&b.extra.length))invalid('Deck personalizado exige 40–60 cartas principais.');
  return {id:b.id,name:b.name.trim(),enabled:b.enabled,difficulty:b.difficulty,deckName:b.deckName.trim(),main:[...b.main],extra:[...b.extra]};
 });return {enabled:input.enabled,rankedEnabled:input.rankedEnabled===true,waitSeconds:input.waitSeconds,maxMatches:input.maxMatches,bots};
}
let cachedPath,cached=null,broken=false;
function getConfig(env=process.env){const f=file();if(cachedPath!==f){cachedPath=f;cached=null;broken=false;try{const raw=JSON.parse(fs.readFileSync(f,'utf8'));if(!Number.isSafeInteger(raw.revision)||raw.revision<1)throw Error('revision');cached={...validate(raw),revision:raw.revision};}catch(e){if(e.code!=='ENOENT'){broken=true;console.error('[bot-config] Configuração inválida; IA desativada.');}}}return cached||{...defaults(env),...(broken?{enabled:false,storageError:true}:{})};}
function saveConfig(input,env=process.env){const current=getConfig(env);if(input.revision!==current.revision)throw Object.assign(Error('Configuração alterada por outro administrador. Recarregue a página.'),{status:409});const next={...validate(input),revision:current.revision+1};const f=file(),tmp=`${f}.${randomUUID()}.tmp`;fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});try{fs.writeFileSync(tmp,JSON.stringify(next,null,2)+'\n',{mode:0o600,flag:'wx'});fs.renameSync(tmp,f);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}cached=next;broken=false;return next;}
function active(config){return config.enabled&&config.bots.some(b=>b.enabled);}
module.exports={defaults,validate,getConfig,saveConfig,active,difficulties};
