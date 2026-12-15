'use strict';
const SETTING='nickname_change_diamonds';
const DEFAULT_PRICE=100;
function validatePrice(value){
 const n=Number(value);
 if(!Number.isSafeInteger(n)||n<1||n>100000)return null;
 return n;
}
async function getRenamePrice(db, lock=false){
 const [rows]=await db.execute(`SELECT int_value FROM game_system_settings WHERE setting_key=?${lock?' FOR UPDATE':''}`,[SETTING]);
 return validatePrice(rows[0]?.int_value)||DEFAULT_PRICE;
}
async function setRenamePrice(db,price){
 const cost=validatePrice(price);
 if(cost===null)throw Object.assign(new Error('Use um preço de 1 a 100.000 Diamantes.'),{status:400});
 await db.execute('INSERT INTO game_system_settings(setting_key,int_value) VALUES (?,?) ON DUPLICATE KEY UPDATE int_value=VALUES(int_value)',[SETTING,cost]);
 return cost;
}
module.exports={SETTING,DEFAULT_PRICE,validatePrice,getRenamePrice,setRenamePrice};
