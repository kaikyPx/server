'use strict';
const {pool}=require('../config/database');
const {displayedTrophy}=require('./tournament-trophy-url-016155');
const {normalizeAward}=require('./battle-pass-awards.service');
const FALLBACK='/assets/trophies/season-royal.svg';
const TITLES=Object.freeze([
 ['veteran','Duelista Veterano','100 duelos ranqueados PvP concluídos',s=>s.games>=100],
 ['victorious','Vitorioso','50 vitórias ranqueadas PvP',s=>s.wins>=50],
 ['master','Mestre da Arena','100 vitórias ranqueadas PvP',s=>s.wins>=100],
 ['champion','Campeão de Torneio','Conquistar o primeiro lugar em um torneio',s=>s.items.some(a=>a.source==='tournament'&&a.placement===1)],
 ['season','Lenda da Temporada','Conquistar um pódio de temporada',s=>s.items.some(a=>a.source==='season'&&a.placement<=3)],
 ['pantheon','Escolhido do Reino dos Duelistas','Resgatar uma honraria do Reino dos Duelistas',s=>s.items.some(a=>a.source==='pantheon')],
 ['pass','Guardião do Duel Pass','Resgatar uma medalha ou troféu do passe',s=>s.items.some(a=>a.source==='pass')],
 ['divine','Portador do Poder Divino','Resgatar uma honraria do nível 100 do passe',s=>s.items.some(a=>a.source==='pass'&&a.level===100)],
]);
function titlesFor(stats){return TITLES.map(([id,title,description,rule])=>({id,title,description,unlocked:!!rule(stats)}));}
function safeImage(url){return typeof url==='string'&&/^\/(?:assets|uploads)\/[\w/-]+\.(?:png|svg|webp|jpg|jpeg)$/i.test(url)?url:FALLBACK;}
function decode(value,fallback){try{return typeof value==='string'?JSON.parse(value):value??fallback;}catch{return fallback;}}
function error(status,message){return Object.assign(new Error(message),{status});}
function validateSelection(raw,items,titles){
 if(!raw||!Array.isArray(raw.featuredIds)||raw.featuredIds.length>3||raw.featuredIds.some(x=>typeof x!=='string'||x.length>100)||new Set(raw.featuredIds).size!==raw.featuredIds.length||!(raw.titleId===null||typeof raw.titleId==='string'&&raw.titleId.length<=64))throw error(400,'Escolha até três conquistas diferentes e um título válido.');
 const owned=new Set(items.map(a=>a.id));
 if(raw.featuredIds.some(x=>!owned.has(x))||raw.titleId!==null&&!titles.some(t=>t.id===raw.titleId&&t.unlocked))throw error(403,'Você só pode equipar conquistas e títulos desbloqueados.');
 return {featuredIds:[...raw.featuredIds],titleId:raw.titleId};
}
function selectedView(saved,items,titles){const byId=new Map(items.map(a=>[a.id,a]));const ids=decode(saved?.featured_keys,[]);const featured=Array.isArray(ids)?[...new Set(ids)].slice(0,3).map(x=>byId.get(x)).filter(Boolean):[];return {featured,title:titles.find(t=>t.id===saved?.title_key&&t.unlocked)||null};}
async function inventory(id,db=pool){
 const [tour,season,pantheon,pass,stats]=await Promise.all([
 db.execute(`SELECT t.id,t.title,t.finished_at,tp.status,p.trophy_image_url FROM tournament_participants tp JOIN tournaments t ON t.id=tp.tournament_id AND t.status='completed' LEFT JOIN tournament_prizes p ON p.tournament_id=t.id AND p.placement=CASE tp.status WHEN 'champion' THEN 1 WHEN 'runner_up' THEN 2 ELSE 3 END WHERE tp.user_id=? AND tp.status IN ('champion','runner_up','third_place') ORDER BY t.finished_at DESC,t.id DESC`,[id]),
 db.execute(`SELECT a.season_id,a.placement,a.trophy_title,a.trophy_image_url,s.title,a.awarded_at FROM competitive_season_awards a JOIN competitive_seasons s ON s.id=a.season_id WHERE a.user_id=? ORDER BY a.season_id DESC`,[id]),
 db.execute(`SELECT a.reward_id,r.title,r.image_url,s.title AS season_title FROM pantheon_awards a JOIN pantheon_rewards r ON r.id=a.reward_id JOIN pantheon_seasons s ON s.id=r.season_id JOIN reward_mail_recipients m ON m.mail_id=a.mail_id AND m.user_id=a.user_id WHERE a.user_id=? AND m.claimed_at IS NOT NULL AND r.image_url IS NOT NULL ORDER BY r.season_id DESC,r.id DESC`,[id]),
 db.execute(`SELECT r.pass_id,r.level_number,r.track,JSON_UNQUOTE(JSON_EXTRACT(p.config_json,'$.title')) AS pass_title,JSON_EXTRACT(p.config_json,CONCAT('$.levels[',r.level_number-1,'].',r.track,'.award')) AS award FROM battle_pass_reward_claims r JOIN battle_passes p ON p.id=r.pass_id AND p.published=1 WHERE r.user_id=? AND JSON_TYPE(JSON_EXTRACT(p.config_json,CONCAT('$.levels[',r.level_number-1,'].',r.track,'.award')))='OBJECT' ORDER BY r.pass_id DESC,r.level_number DESC,r.track`,[id]),
 db.execute(`SELECT COUNT(*) AS games,COALESCE(SUM(winner_id=?),0) AS wins FROM duels WHERE (player1_id=? OR player2_id=?) AND ranked=TRUE AND status='finished' AND result_applied=TRUE AND winner_id IS NOT NULL`,[id,id,id]),
 ]);
 const items=[];
 for(const r of tour[0]){const placement=r.status==='champion'?1:r.status==='runner_up'?2:3;items.push({id:`tournament:${r.id}:${placement}`,source:'tournament',kind:'trophy',title:r.title,detail:['','Campeão','Vice-campeão','3º lugar'][placement],imageUrl:displayedTrophy(placement,r.trophy_image_url),placement});}
 for(const r of season[0])items.push({id:`season:${r.season_id}:${r.placement}`,source:'season',kind:'trophy',title:r.trophy_title||r.title,detail:`${r.title} · ${r.placement}º lugar`,imageUrl:safeImage(r.trophy_image_url),placement:Number(r.placement)});
 for(const r of pantheon[0])items.push({id:`pantheon:${r.reward_id}`,source:'pantheon',kind:'honor',title:r.title,detail:r.season_title,imageUrl:safeImage(r.image_url)});
 for(const r of pass[0]){try{const a=normalizeAward(decode(r.award,null));if(a)items.push({...a,id:`pass:${r.pass_id}:${r.level_number}:${r.track}`,source:'pass',detail:`${r.pass_title} · Nível ${r.level_number} · ${r.track==='free'?'Gratuita':'Premium'}`,level:Number(r.level_number)});}catch{}}
 const titles=titlesFor({items,games:Number(stats[0][0]?.games||0),wins:Number(stats[0][0]?.wins||0)});
 return {items:[...new Map(items.map(a=>[a.id,a])).values()],titles};
}
async function read(id,{owner=false,db=pool}={}){
 const [[user]]=await db.execute('SELECT id FROM users WHERE id=?',[id]);if(!user)throw error(404,'Perfil não encontrado.');
 const [[saved]]=await db.execute('SELECT title_key,featured_keys FROM profile_identity WHERE user_id=?',[id]);
 if(!owner&&!saved)return {featured:[],title:null};
 const {items,titles}=await inventory(id,db);return {...selectedView(saved,items,titles),...(owner?{items,titles}:{})};
}
async function save(id,raw,db=pool){
 const {items,titles}=await inventory(id,db);const chosen=validateSelection(raw,items,titles);
 await db.execute('INSERT INTO profile_identity(user_id,title_key,featured_keys) VALUES(?,?,?) ON DUPLICATE KEY UPDATE title_key=VALUES(title_key),featured_keys=VALUES(featured_keys)',[id,chosen.titleId,JSON.stringify(chosen.featuredIds)]);
 return selectedView({title_key:chosen.titleId,featured_keys:chosen.featuredIds},items,titles);
}
module.exports={titlesFor,safeImage,validateSelection,selectedView,inventory,read,save};
