'use strict';
const {displayedTrophy}=require('./tournament-trophy-url-016155');
const medals={1:'gold',2:'silver',3:'bronze'}, placements={gold:1,silver:2,bronze:3};
async function listClanTrophies(db,clanId){
 const [historic]=await db.execute(`SELECT ct.tournament_id,ct.tournament_title,ct.winner_user_id,ct.trophy_type,COALESCE(t.finished_at,ct.created_at) AS created_at,pr.trophy_image_url,u.username AS winner_username
 FROM clan_trophies ct JOIN tournaments t ON t.id=ct.tournament_id AND t.status='completed' JOIN users u ON u.id=ct.winner_user_id
 LEFT JOIN tournament_prizes pr ON pr.tournament_id=ct.tournament_id AND pr.placement=CASE ct.trophy_type WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 ELSE 3 END WHERE ct.clan_id=?`,[clanId]);
 const [podiums]=await db.execute(`SELECT t.id AS tournament_id,t.title AS tournament_title,tp.user_id AS winner_user_id,CASE tp.status WHEN 'champion' THEN 1 WHEN 'runner_up' THEN 2 ELSE 3 END AS placement,t.finished_at AS created_at,pr.trophy_image_url,u.username AS winner_username
 FROM clan_members cm JOIN tournament_participants tp ON tp.user_id=cm.user_id JOIN tournaments t ON t.id=tp.tournament_id AND t.status='completed' JOIN users u ON u.id=tp.user_id
 LEFT JOIN tournament_prizes pr ON pr.tournament_id=t.id AND pr.placement=CASE tp.status WHEN 'champion' THEN 1 WHEN 'runner_up' THEN 2 ELSE 3 END WHERE cm.clan_id=? AND tp.status IN ('champion','runner_up','third_place')`,[clanId]);
 const [seasons]=await db.execute(`SELECT a.season_id,s.title AS season_title,a.user_id AS winner_user_id,a.placement,a.trophy_title,a.trophy_image_url,a.awarded_at AS created_at,u.username AS winner_username
 FROM clan_members cm JOIN competitive_season_awards a ON a.user_id=cm.user_id JOIN competitive_seasons s ON s.id=a.season_id AND s.status='finished' JOIN users u ON u.id=a.user_id WHERE cm.clan_id=?`,[clanId]);
 const items=new Map();
 for(const [rows,source] of [[historic,'clan'],[podiums,'member']])for(const t of rows){
  const placement=source==='clan'?placements[t.trophy_type]:Number(t.placement);if(!medals[placement])continue;
  const id=`tournament:${t.tournament_id}:${placement}:${t.winner_user_id}`;if(items.has(id))continue;
  items.set(id,{id,source,kind:'tournament',tournamentId:Number(t.tournament_id),tournamentTitle:t.tournament_title,winnerUserId:Number(t.winner_user_id),winnerUsername:t.winner_username,placement,type:medals[placement],trophyImage:displayedTrophy(placement,t.trophy_image_url),createdAt:t.created_at});
 }
 for(const t of seasons){const id=`season:${t.season_id}:${t.winner_user_id}`,url=t.trophy_image_url;
  const safe=typeof url==='string'&&/^\/(?:assets\/trophies\/[a-zA-Z0-9_-]+\.(?:svg|png|webp)|uploads\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp))$/.test(url)&&!url.includes('..');
  items.set(id,{id,source:'member',kind:'season',seasonId:Number(t.season_id),tournamentTitle:t.season_title,trophyTitle:t.trophy_title,winnerUserId:Number(t.winner_user_id),winnerUsername:t.winner_username,placement:Number(t.placement),type:'season',trophyImage:safe?url:null,createdAt:t.created_at});
 }
 return [...items.values()].sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0)||a.placement-b.placement||a.id.localeCompare(b.id));
}
module.exports={listClanTrophies};
