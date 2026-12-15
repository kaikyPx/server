'use strict';
const {fail}=require('../game/mission-rules');
// Only local, approved static trophy paths or sanitized PNG/SVG uploads.
function normalizeAward(raw){
 if(raw==null)return null;
 if(typeof raw!=='object'||Array.isArray(raw)||!['trophy','medal'].includes(raw.kind))throw fail(400,'Tipo de conquista inválido.');
 const title=typeof raw.title==='string'?raw.title.trim():'';
 const imageUrl=typeof raw.imageUrl==='string'?raw.imageUrl.trim():'';
 if(!title||title.length>100)throw fail(400,'Informe o nome da conquista (até 100 caracteres).');
 if(!/^\/assets\/trophies\/[a-zA-Z0-9_-]+\.(?:png|svg|webp|jpg)$/.test(imageUrl)&&!/^\/uploads\/pantheon\/[a-f0-9]{32}\.(?:png|svg)$/.test(imageUrl))throw fail(400,'Use um troféu do catálogo ou envie uma imagem PNG/SVG.');
 return {kind:raw.kind,title,imageUrl};
}
async function listClaimedAwards(pool,userId){
 if(!Number.isSafeInteger(userId)||userId<=0)throw fail(400,'Jogador inválido.');
 // Published passes are immutable. Their existing atomic claim receipt is the ownership record.
 // Select only award metadata, never premium ownership, balances, or the full pass config.
 const awardPath="CONCAT('$.levels[', r.level_number-1, '].', r.track, '.award')";
 const [rows]=await pool.execute(`SELECT r.pass_id,r.level_number,r.track,JSON_UNQUOTE(JSON_EXTRACT(p.config_json,'$.title')) AS pass_title,JSON_EXTRACT(p.config_json,${awardPath}) AS award
 FROM battle_pass_players bp JOIN battle_pass_reward_claims r ON r.pass_id=bp.pass_id AND r.user_id=bp.user_id
 JOIN battle_passes p ON p.id=r.pass_id AND p.published=1
 WHERE bp.user_id=? AND JSON_TYPE(JSON_EXTRACT(p.config_json,${awardPath}))='OBJECT'
 ORDER BY p.starts_epoch DESC,r.pass_id DESC,r.level_number DESC,r.track LIMIT 200`,[userId]);
 return rows.flatMap(row=>{try{const a=normalizeAward(typeof row.award==='string'?JSON.parse(row.award):row.award);if(!a)return [];return [{...a,id:`${row.pass_id}:${row.level_number}:${row.track}`,passTitle:row.pass_title,level:Number(row.level_number),track:row.track}];}catch{return [];}});
}
module.exports={normalizeAward,listClaimedAwards};
