#!/usr/bin/env node
'use strict';
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {requireOffline}=require('./reset-beta-launch');
const {preview}=require('../src/services/launch-reset.service');
const {initialize,cursor,MAX}=require('../src/services/official-user-ids.service');
function mysql(sql){const r=spawnSync('mysql',['--no-defaults','--protocol=socket','--user=root','--batch','--skip-column-names','--execute',sql],{encoding:'utf8'});if(r.status!==0||r.error)throw Error('Não foi possível conferir o MySQL local como root.');return String(r.stdout).trim();}
async function assertExclusive(cn,database){
 if(!/^[a-zA-Z0-9_]+$/.test(database)||['mysql','sys','information_schema','performance_schema'].includes(database.toLowerCase()))throw Error('Banco inválido.');
 const [[identity]]=await cn.query('SELECT @@server_uuid AS uuid, CONNECTION_ID() AS id');
 if(mysql('SELECT @@server_uuid')!==identity.uuid)throw Error('Conexão da aplicação não corresponde ao MySQL local.');
 const id=Number(identity.id);if(!Number.isSafeInteger(id)||id<=0)throw Error('Conexão inválida.');
 if(mysql(`SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID<>${id} AND ID<>CONNECTION_ID() AND DB='${database}'`)!=='0')throw Error('Há outras conexões abertas no banco. Feche clientes MySQL e serviços antes de continuar.');
}
function parseArgs(args){
 const usage=()=>Error('Uso: node scripts/ativar-ids-oficiais.js --dry-run | --apply [--preserve-user=ID]');
 if(args.length<1||args.length>2||!['--dry-run','--apply'].includes(args[0]))throw usage();
 const preserveIds=[];
 if(args.length===2){const m=/^--preserve-user=([1-9]\d*)$/.exec(args[1]);if(!m)throw usage();const id=Number(m[1]);if(!Number.isSafeInteger(id)||id<=1||id>MAX)throw usage();preserveIds.push(id);}
 return {apply:args[0]==='--apply',preserveIds};
}
async function main(){
 const {apply,preserveIds}=parseArgs(process.argv.slice(2));
 require('dotenv').config({path:path.resolve(__dirname,'../.env')});
 const port=Number(process.env.PORT||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT inválida.');
 if(!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||Number(process.env.DB_PORT||3306)!==3306)throw Error('Ativação exclusiva para banco local.');
 requireOffline(port);
 const {pool}=require('../src/config/database');let cn;
 try{
  cn=await pool.getConnection();await cn.beginTransaction();
  const next=await cursor(cn);
  if(next!==null){await cn.rollback();console.log(JSON.stringify({alreadyEnabled:true,nextId:next},null,2));return;}
  const p=await preview(cn,process.env);
  const info=await initialize(cn,p,false,preserveIds);
  console.log(JSON.stringify({database:p.database,...info},null,2));
  if(!apply){await cn.rollback();console.log('SIMULAÇÃO: nenhuma alteração realizada.');return;}
  if(!process.stdin.isTTY||!process.stdout.isTTY||process.getuid?.()!==0)throw Error('Use um terminal interativo como root.');
  await assertExclusive(cn,p.database);
  const {createInterface}=require('node:readline/promises');const rl=createInterface({input:process.stdin,output:process.stdout});let answer;
  try{answer=await rl.question('Confirme backup e encerramento dos pagamentos do Beta. Digite ATIVAR IDS OFICIAIS: ');}finally{rl.close();}
  if(answer!=='ATIVAR IDS OFICIAIS')throw Error('Confirmação incorreta.');
  requireOffline(port);
  await assertExclusive(cn,p.database);
  // Reopen the transaction to get a new consistent snapshot after confirmation.
  await cn.rollback();await cn.beginTransaction();
  const refreshed=await preview(cn,process.env);
  if(refreshed.fingerprint!==p.fingerprint)throw Error('O diagnóstico mudou. Refaça a simulação.');
  const result=await initialize(cn,refreshed,true,preserveIds);
  await cn.commit();console.log(JSON.stringify(result,null,2));console.log('Sequência oficial ativada. Não execute ALTER TABLE users AUTO_INCREMENT nem reinicie o contador.');
 }catch(e){if(cn)try{await cn.rollback();}catch{}throw e;}finally{if(cn)cn.release();await pool.end();}
}
module.exports={parseArgs};
if(require.main===module)main().catch(e=>{console.error('Ativação interrompida:',e.message);process.exitCode=1;});
