'use strict';
// A configuração usa a tabela persistente existente (preservada no reset do Beta).
const KEY='public_registration_enabled';
const CLOSED='Novos cadastros estão temporariamente suspensos para a preparação do lançamento do MetaDuel. Contas existentes podem entrar normalmente.';
function unavailable(){return Object.assign(Error('Cadastro temporariamente indisponível. Tente novamente mais tarde.'),{status:503});}
async function read(db,{lock=false}={}){
 const [rows]=await db.execute('SELECT int_value FROM game_system_settings WHERE setting_key=?'+(lock?' FOR UPDATE':''),[KEY]);
 if(!Array.isArray(rows)||rows.length>1)throw unavailable();
 if(rows.length===0){if(lock)throw unavailable();return {enabled:true};}
 const value=rows[0].int_value;
 if(value!==0&&value!==1)throw unavailable();
 return {enabled:value===1};
}
async function save(db,input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||typeof input.enabled!=='boolean')throw Object.assign(Error('Informe enabled como booleano.'),{status:400});
 await db.execute('INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,?) ON DUPLICATE KEY UPDATE int_value=VALUES(int_value)',[KEY,input.enabled?1:0]);
 return {enabled:input.enabled};
}
// Executar dentro da mesma transação que cria o jogador. O upsert inicializa
// a chave sem reabrir cadastros; o lock serializa a criação com o toggle.
async function assertOpen(connection){
 await connection.execute('INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,1) ON DUPLICATE KEY UPDATE setting_key=setting_key',[KEY]);
 if(!(await read(connection,{lock:true})).enabled)throw Object.assign(Error(CLOSED),{status:403});
}
module.exports={KEY,CLOSED,read,save,assertOpen};
