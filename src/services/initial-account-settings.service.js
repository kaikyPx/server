'use strict';
// Existing migration 064 defines game_system_settings. A single statement writes
// all three values; a single read observes one committed configuration.
const DEFAULTS=Object.freeze({coins:15000,diamonds:0,chips:0});
const KEYS=Object.freeze({coins:'initial_account_coins',diamonds:'initial_account_diamonds',chips:'initial_account_chips'});
const MAX=1000000000;
const fields=Object.keys(KEYS);
function valid(n){return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=MAX;}
function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==fields.length||fields.some(k=>!Object.hasOwn(input,k)||!valid(input[k])))throw Object.assign(Error('Informe Ouro, Diamantes e Chips como inteiros entre 0 e 1.000.000.000.'),{status:400});
 return Object.fromEntries(fields.map(k=>[k,input[k]]));
}
async function read(db){
 const [rows]=await db.execute('SELECT setting_key,int_value FROM game_system_settings WHERE setting_key IN (?,?,?)',fields.map(k=>KEYS[k]));
 if(!Array.isArray(rows))throw Error('Configuração inicial indisponível.');
 const result={...DEFAULTS};
 for(const row of rows){const field=fields.find(k=>KEYS[k]===row.setting_key);if(!field)continue;
  if(!valid(row.int_value))throw Error('Configuração inicial inválida no banco: '+field);
  result[field]=row.int_value;
 }
 return result;
}
async function save(db,input){
 const values=validate(input);
 await db.execute('INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,?),(?,?),(?,?) ON DUPLICATE KEY UPDATE int_value=VALUES(int_value)',fields.flatMap(k=>[KEYS[k],values[k]]));
 return values;
}
module.exports={DEFAULTS,KEYS,MAX,validate,read,save};
