#!/usr/bin/env node
'use strict';
// Local operator only. No HTTP endpoint ever performs deletion.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {createInterface}=require('node:readline/promises');
const {preview,applyReset,quote}=require('../src/services/launch-reset.service');
const root=path.resolve(__dirname,'..');
const flag=path.join(root,'.launch-reset.lock');
function command(exe,args,options={}){const r=spawnSync(exe,args,{encoding:'utf8',maxBuffer:16*1024*1024,...options});if(r.error||r.status!==0)throw Error(`${exe} falhou (código ${r.status??'indisponível'}). ${String(r.stderr||r.error?.message||'').slice(0,400)}`);return String(r.stdout||'').trim();}
const mysqlArgs=['--no-defaults','--protocol=socket','--user=root'];
function mysql(sql){return command('mysql',[...mysqlArgs,'--batch','--skip-column-names','--execute',sql]);}
function requireOffline(port){const listeners=command('ss',['-H','-ltn','sport = :'+port]);if(listeners)throw Error('O servidor ainda está escutando na porta '+port+'. Pare PM2/Nodemon primeiro.');}
function noConnections(database,connectionId){const q=quote(database);const result=mysql(`SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID<>${connectionId} AND ID<>CONNECTION_ID() AND DB='${database}'`);if(result!=='0')throw Error('Outras conexões abertas no banco '+q+'. Pare todos os processos e feche clientes MySQL.');}
async function hashFile(file){const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))h.update(chunk);return h.digest('hex');}
function backupAndRestoreCheck(database,report){
 // Backup outside the web root; never include credentials on a command line.
 const parent=path.join(os.homedir(),'metaduel-launch-backups');fs.mkdirSync(parent,{recursive:true,mode:0o700});
 const st=fs.lstatSync(parent);if(!st.isDirectory()||st.isSymbolicLink()||st.uid!==process.getuid()||(st.mode&0o077)!==0)throw Error('Diretório de backup deve pertencer ao operador e ter permissão 700.');
 const dir=fs.mkdtempSync(path.join(parent,'beta-'));fs.chmodSync(dir,0o700);
 const dump=path.join(dir,'database.sql');const fd=fs.openSync(dump,'wx',0o600);
 try{command('mysqldump',[...mysqlArgs,'--single-transaction','--quick','--no-tablespaces','--skip-add-locks','--set-gtid-purged=OFF','--skip-triggers',database],{stdio:['ignore',fd,'pipe']});fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 if(fs.statSync(dump).size<100)throw Error('Backup vazio ou incompleto.');
 const temp='md_launch_verify_'+crypto.randomBytes(10).toString('hex');let created=false;
 try{
  mysql('CREATE DATABASE '+quote(temp)+' CHARACTER SET utf8mb4');created=true;
  const fdIn=fs.openSync(dump,'r');try{command('mysql',[...mysqlArgs,'--database',temp],{stdio:[fdIn,'ignore','pipe']});}finally{fs.closeSync(fdIn);}
  const list=mysql(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${temp}' ORDER BY TABLE_NAME`).split('\n').filter(Boolean);
  if(JSON.stringify(list)!==JSON.stringify(report.details.map(t=>t.table).sort()))throw Error('Backup restaurado com tabelas divergentes.');
  for(const item of report.details){const n=mysql('SELECT COUNT(*) FROM '+quote(temp)+'.'+quote(item.table));if(n!==String(item.rows))throw Error('Contagem divergente no backup restaurado: '+item.table);}
 }finally{if(created)mysql('DROP DATABASE '+quote(temp));}
 return {dir,dump};
}
async function main(){
 const args=process.argv.slice(2);
 if(new Set(args).size!==args.length||args.some(a=>!['--apply','--dry-run','--test-finance'].includes(a))||(args.includes('--apply')&&args.includes('--dry-run')))throw Error('Uso: node scripts/reset-beta-launch.js [--dry-run | --apply] [--test-finance]');
 const apply=args.includes('--apply'),testFinance=args.includes('--test-finance'),options={testFinance};
 if(apply&&(!process.stdin.isTTY||!process.stdout.isTTY||process.getuid?.()!==0))throw Error('Execução exige terminal interativo como root (sudo no WSL).');
 require('dotenv').config({path:path.join(root,'.env')});
 const {pool}=require('../src/config/database');let cn,lockOwned=false;
 try{
  cn=await pool.getConnection();
  if(apply){
   if(!['127.0.0.1','localhost','::1'].includes(process.env.DB_HOST||'127.0.0.1')||Number(process.env.DB_PORT||3306)!==3306)throw Error('Reset somente para MySQL local na porta 3306.');
   if(!/^[a-zA-Z0-9_]+$/.test(process.env.DB_NAME||'duel_online'))throw Error('Nome de banco inválido.');
   const port=Number(process.env.PORT||3000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT inválida.');
   requireOffline(port);
   const lock=fs.openSync(flag,'wx',0o600);lockOwned=true;try{fs.writeFileSync(lock,JSON.stringify({pid:process.pid,at:new Date().toISOString()}));}finally{fs.closeSync(lock);}
   requireOffline(port);
  }
  const p=await preview(cn,process.env,options);console.log(JSON.stringify(p,null,2));
  if(!apply){console.log('SIMULAÇÃO: nenhuma alteração realizada.');return;}
  if(p.blockers.length||p.active.length)throw Error('Reset bloqueado. Resolva todas as pendências da simulação.');
  if(['mysql','sys','performance_schema','information_schema'].includes(p.database.toLowerCase()))throw Error('Banco de sistema proibido.');
  const [[identity]]=await cn.query('SELECT @@server_uuid AS uuid, CONNECTION_ID() AS id');
  if(mysql('SELECT @@server_uuid')!==identity.uuid)throw Error('O MySQL local não é o mesmo banco da aplicação.');
  // Exclude routines/events from an automatic reset rather than silently omitting them from a backup.
  if(mysql(`SELECT (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='${p.database}')+(SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA='${p.database}')+(SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA='${p.database}')`)!=='0')throw Error('Rotinas, eventos ou triggers exigem backup/auditoria manual.');
  if(mysql(`SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_NAME IS NOT NULL AND ((TABLE_SCHEMA='${p.database}' AND REFERENCED_TABLE_SCHEMA<>'${p.database}') OR (REFERENCED_TABLE_SCHEMA='${p.database}' AND TABLE_SCHEMA<>'${p.database}'))`)!=='0')throw Error('Relacionamentos entre bancos exigem auditoria manual.');
  const rootTables=mysql(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA='${p.database}' ORDER BY TABLE_NAME`).split('\n').filter(Boolean);
  if(JSON.stringify(rootTables)!==JSON.stringify(p.details.map(t=>t.table).sort()))throw Error('O usuário da aplicação não visualiza todas as tabelas do banco.');
  noConnections(p.database,Number(identity.id));
  console.log(`\nA exclusão é permanente. ${p.accountsToDelete} conta(s) serão apagadas; ${p.adminIds.length} administrador(es) preservados e reiniciados.`);
  if(testFinance)console.log("ATENÇÃO: todos os registros financeiros locais serão removidos no reset. Confirme que são exclusivamente testes, sem valores de terceiros, cobranças pendentes, links ativos ou estornos a tratar no Mercado Pago. O backup integral será preservado. O reset não cancela nem estorna pagamentos no provedor.");
  const phrase=`WIPE ${testFinance?'TESTES FINANCEIROS ':''}${p.database} ${p.fingerprint.slice(0,12)}`;
  const rl=createInterface({input:process.stdin,output:process.stdout});let answer;try{answer=await rl.question(`Digite exatamente ${phrase} para criar o backup e executar: `);}finally{rl.close();}
  if(answer!==phrase)throw Error('Confirmação incorreta. Nenhuma exclusão executada.');
  requireOffline(Number(process.env.PORT||3000));noConnections(p.database,Number(identity.id));
  if((await preview(cn,process.env,options)).fingerprint!==p.fingerprint)throw Error('Plano alterado desde a confirmação.');
  const {dir,dump}=backupAndRestoreCheck(p.database,p);
  const sha256=await hashFile(dump);fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({database:p.database,sha256,verifiedRestore:true,createdAt:new Date().toISOString(),plan:p},null,2),{flag:'wx',mode:0o600});
  console.log('Backup restaurado e conferido: '+dump+'\nSHA256: '+sha256);
  requireOffline(Number(process.env.PORT||3000));noConnections(p.database,Number(identity.id));
  if(await hashFile(dump)!==sha256)throw Error('Backup alterado.');
  const result=await applyReset(cn,p.fingerprint,process.env,options);console.log('RESET CONCLUÍDO: '+JSON.stringify(result)+'\nReinicie o jogo manualmente e inicie as temporadas oficiais no Pegasus.');
 }finally{if(cn)cn.release();await pool.end();if(lockOwned)fs.unlinkSync(flag);}
}
if(require.main===module)main().catch(e=>{console.error('Reset interrompido:',e.message);process.exitCode=1;});
module.exports={backupAndRestoreCheck,requireOffline};
