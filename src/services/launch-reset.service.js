'use strict';
const initialAccounts=require('./initial-account-settings.service');
// Explicit inventory. Unknown tables/relationships are a hard blocker, never a delete wildcard.
const {createHash}=require('node:crypto');
const CLEAR=`admin_player_actions analytics_user_activity_daily battle_pass_mission_claims battle_pass_players battle_pass_reward_claims clan_activities clan_announcements clan_chat_messages clan_disband_audit clan_join_requests clan_members clan_mission_claims clan_trophies clan_vault_transactions clan_war_results clan_wars clans competitive_season_awards competitive_season_prizes competitive_season_rating_resets competitive_season_standings competitive_seasons deck_cards decks duel_events duels economy_audit_entries game_chat_announcements game_clan_invites game_cosmetic_equipment game_cosmetic_inventory game_deck_cosmetic_equipment game_global_chat_messages game_mission_claims game_nickname_change_log game_private_chat_messages pantheon_awards pantheon_results pantheon_rewards pantheon_seasons profile_featured_cards profile_identity ranked_bot_matches referral_attributions referral_codes referral_rewards reward_mail reward_mail_recipients shop_purchase_requests tournament_admin_actions tournament_banlists tournament_matches tournament_participants tournament_prize_receipts tournament_prizes tournaments user_cards user_daily_login_claims user_daily_login_progress user_economy_log user_password_change_audit user_password_reset_tokens user_reward_claims daily_news_views`.split(' ');
const KEEP=`admin_banlist_overrides battle_pass_control card_pack_cards card_packs card_rarity_overrides cards clan_mission_definitions competitive_score_floor_control competitive_season_score_sync_016143 diamond_donations diamond_payment_checks diamond_payment_orders game_cosmetic_catalog game_daily_login_reward_settings game_missions game_system_settings ocg_catalog_release pantheon_score_control shop_commerce_controls shop_featured_cards shop_official_pack_card_history shop_pack_editor_state shop_single_card_prices shop_single_card_sale_overrides shop_structure_bootstrap shop_structure_deck_cards shop_structure_decks site_content_items site_home_banners site_section_heroes starter_deck_template_cards starter_deck_templates tournament_category_banners daily_news_posts`.split(' ');
const SPECIAL={users:'preservar administradores; reiniciar recursos',user_auth_versions:'revogar sessões administrativas',user_legal_acceptances:'preservar aceites dos administradores',competitive_season_control:'desvincular temporada ativa',battle_passes:'despublicar e preservar configurações como rascunhos',secret_missions:'reiniciar vencedores, preservar definições'};
const ALL=new Set([...CLEAR,...KEEP,...Object.keys(SPECIAL)]);
// These must be present to rule out lost money, stale sessions and incomplete upgrades.
const REQUIRED=`users game_system_settings cards decks duels ranked_bot_matches tournaments tournament_matches diamond_payment_orders diamond_payment_checks diamond_donations economy_audit_entries user_economy_log user_auth_versions user_legal_acceptances user_reward_claims competitive_season_control competitive_seasons competitive_score_floor_control pantheon_seasons pantheon_score_control battle_passes secret_missions reward_mail reward_mail_recipients`.split(' ');
const FINANCE=['diamond_payment_orders','diamond_donations','diamond_payment_checks'];
const quote=s=>{if(!/^[a-zA-Z0-9_]+$/.test(s))throw Error('Identificador inválido.');return '`'+s+'`';};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function adminIds(env=process.env){const ids=String(env.ADMIN_USER_IDS||env.RARITY_ADMIN_USER_ID||'').split(',').map(x=>x.trim());if(!ids.length||ids.some(x=>!(/^[1-9]\d*$/.test(x)&&Number.isSafeInteger(Number(x)))))throw Error('Configure IDs administrativos válidos antes do reset.');return [...new Set(ids.map(Number))];}
const primaryAdmin=(id,env=process.env)=>{try{return Number(id)===adminIds(env)[0];}catch{return false;}};
async function rows(db,sql,args=[]){const [r]=await db.query(sql,args);return r;}
async function count(db,sql,args=[]){const [r]=await rows(db,sql,args);const n=Number(r.n);if(!Number.isSafeInteger(n)||n<0)throw Error('Contagem inválida.');return n;}
function orderDeletes(tables,foreignKeys){
 const remaining=new Set(tables),out=[];
 while(remaining.size){const ready=[...remaining].sort().filter(t=>!foreignKeys.some(f=>f.parent===t&&f.child!==t&&remaining.has(f.child)));
 if(!ready.length)throw Error('Ciclo de dependências não previsto.');
 for(const t of ready){out.push(t);remaining.delete(t);}}
 return out;
}
async function preview(db,env=process.env,options={}){
 const testFinance=options.testFinance===true;
 const clear=testFinance?[...CLEAR,...FINANCE]:CLEAR;
 const keep=testFinance?KEEP.filter(t=>!FINANCE.includes(t)):KEEP;
 const financeWarnings=[];
 const [{database}]=await rows(db,'SELECT DATABASE() AS `database`');if(!database)throw Error('Banco não selecionado.');quote(database);
 const ids=adminIds(env), blockers=[];
 const tables=await rows(db,`SELECT TABLE_NAME AS name, ENGINE AS engine,TABLE_TYPE AS kind FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME`);
 const names=new Set(tables.map(t=>t.name));
 for(const t of tables){if(!ALL.has(t.name))blockers.push('Tabela não classificada: '+t.name);if(t.kind!=='BASE TABLE'||t.engine!=='InnoDB')blockers.push('Objeto não transacional ou não suportado: '+t.name);}
 for(const t of REQUIRED)if(!names.has(t))blockers.push('Tabela obrigatória ausente: '+t);
 const fks=await rows(db,`SELECT DISTINCT TABLE_NAME AS child, REFERENCED_TABLE_NAME AS parent, TABLE_SCHEMA AS childDb, REFERENCED_TABLE_SCHEMA AS parentDb FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_NAME IS NOT NULL AND (TABLE_SCHEMA=DATABASE() OR REFERENCED_TABLE_SCHEMA=DATABASE()) ORDER BY childDb,child,parentDb,parent`);
 for(const f of fks){if(f.childDb!==database||f.parentDb!==database){blockers.push('Vínculo entre bancos: '+f.child+' → '+f.parent);continue;}
 if((keep.includes(f.child)||Object.hasOwn(SPECIAL,f.child))&&clear.includes(f.parent)&&!(f.child==='secret_missions'&&f.parent==='reward_mail'))blockers.push('Configuração referencia dados do Beta: '+f.child+' → '+f.parent);
 if(keep.includes(f.child)&&f.parent==='users'&&!FINANCE.includes(f.child))blockers.push('Configuração referencia conta: '+f.child);}
 const objects=await rows(db,`SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE()`);
 if(objects.length)blockers.push('Triggers precisam de auditoria manual.');
 const details=[];
 for(const t of tables){if(!ALL.has(t.name)||t.kind!=='BASE TABLE')continue;details.push({table:t.name,action:clear.includes(t.name)?(FINANCE.includes(t.name)?'limpar registros de teste (com backup)':'limpar'):keep.includes(t.name)?'preservar':SPECIAL[t.name],rows:await count(db,'SELECT COUNT(*) AS n FROM '+quote(t.name))});}
 const find=t=>details.find(r=>r.table===t)?.rows??0;
 const placeholders=ids.map(()=>'?').join(',');
 const administrators=names.has('users')?await rows(db,`SELECT id FROM users WHERE id IN (${placeholders}) ORDER BY id`,ids):[];
 if(administrators.length!==ids.length)blockers.push('Um ou mais administradores configurados não existem no banco.');
 for(const t of FINANCE)if(find(t))financeWarnings.push('Histórico financeiro em '+t+': '+find(t)+' registro(s). Exige tratamento financeiro separado.');
 if(names.has('economy_audit_entries')&&await count(db,'SELECT COUNT(*) AS n FROM economy_audit_entries WHERE amount_cents>0'))financeWarnings.push('Auditoria contém valores monetários reais.');
 if(names.has('user_economy_log')&&await count(db,"SELECT COUNT(*) AS n FROM user_economy_log WHERE action_type IN ('mercadopago_diamond_topup','diamond_donation')"))financeWarnings.push('Histórico econômico contém recargas/doações.');
 if(names.has('referral_rewards')&&await count(db,"SELECT COUNT(*) AS n FROM referral_rewards WHERE source_type='diamond_purchase'"))financeWarnings.push('Indicações vinculadas a pagamentos reais.');
 const paymentStatuses=names.has('diamond_payment_orders')?await rows(db,'SELECT status, COUNT(*) AS n FROM diamond_payment_orders GROUP BY status ORDER BY status'):[];
 const paymentSummary=paymentStatuses.map(r=>({status:String(r.status),rows:Number(r.n)}));
 const paymentReview=names.has('diamond_payment_orders')?await count(db,'SELECT COUNT(*) AS n FROM diamond_payment_orders WHERE review_required<>0'):0;
 if(!testFinance)blockers.push(...financeWarnings);
 const active=[];
 for(const [table,where] of [['duels',"status IN ('active','waiting')"],['ranked_bot_matches',"status='active'"],['tournament_matches',"status IN ('starting','active')"],['tournaments',"status='live'"]])if(names.has(table)){const n=await count(db,`SELECT COUNT(*) AS n FROM ${quote(table)} WHERE ${where}`);if(n)active.push({table,rows:n});}
 let order=[];try{order=orderDeletes(clear.filter(t=>names.has(t)),fks);}catch(e){blockers.push(e.message);}
 const initialBalances=names.has('game_system_settings')?await initialAccounts.read(db):{...initialAccounts.DEFAULTS};
 const report={database,testFinance,financeWarnings,paymentSummary,paymentReview,initialBalances,adminIds:ids,accountsToDelete:Math.max(0,find('users')-administrators.length),details,active,blockers,order,foreignKeys:fks};
 return {...report,fingerprint:digest(report)};
}
async function applyReset(db,expected,env=process.env,options={}){
 await db.beginTransaction();try{
 const p=await preview(db,env,options);if(p.fingerprint!==expected||p.blockers.length||p.active.length)throw Error('Plano alterado ou bloqueado. Refaça a simulação.');
 const ids=p.adminIds,marks=ids.map(()=>'?').join(',');
 // Clear references into tables scheduled for deletion before executing deletes.
 await db.query('UPDATE competitive_season_control SET active_season_id=NULL');
 await db.query("UPDATE secret_missions SET status=IF(status='awarded','active',status),winner_user_id=NULL,winning_log_id=NULL,mail_id=NULL,start_after_log_id=0,completed_at=IF(status='cancelled',completed_at,NULL)");
 await db.query('UPDATE battle_passes SET published=0,revision=revision+1 WHERE published=1');
 for(const t of p.order)await db.query('DELETE FROM '+quote(t));
 // Explicit cleanup of retained tables' non-admin rows (even on schemas without CASCADE).
 await db.query(`DELETE FROM user_auth_versions WHERE user_id NOT IN (${marks})`,ids);
 await db.query(`DELETE FROM user_legal_acceptances WHERE user_id NOT IN (${marks})`,ids);
 await db.query(`DELETE FROM users WHERE id NOT IN (${marks})`,ids);
 await db.query(`UPDATE users SET rating=0,coins=?,diamonds=?,tournament_chips=?,avatar_url=NULL WHERE id IN (${marks})`,[p.initialBalances.coins,p.initialBalances.diamonds,p.initialBalances.chips,...ids]);
 for(const id of ids){await db.query('INSERT INTO user_auth_versions(user_id,token_version) VALUES (?,1) ON DUPLICATE KEY UPDATE token_version=token_version+1',[id]);await db.query("INSERT INTO user_reward_claims(user_id,reward_key) VALUES (?,'starter_choice_pending_01642')",[id]);}
 // Verify expected state before COMMIT; do not reset auto-increment or disable FKs.
 for(const t of p.order){const n=await count(db,'SELECT COUNT(*) AS n FROM '+quote(t));if(n!==(t==='user_reward_claims'?ids.length:0))throw Error('Pós-validação falhou: '+t);}
 if(await count(db,'SELECT COUNT(*) AS n FROM users')!==ids.length)throw Error('Pós-validação de contas falhou.');
 if(await count(db,'SELECT COUNT(*) AS n FROM users WHERE rating<>0 OR coins<>? OR diamonds<>? OR tournament_chips<>?',[p.initialBalances.coins,p.initialBalances.diamonds,p.initialBalances.chips])!==0)throw Error('Pós-validação de saldos falhou.');
 for(const t of p.details.filter(r=>r.action==='preservar'))if(await count(db,'SELECT COUNT(*) AS n FROM '+quote(t.table))!==t.rows)throw Error('Configuração alterada inesperadamente: '+t.table);
 await db.commit();return {deletedAccounts:p.accountsToDelete,adminAccounts:ids.length};
 }catch(e){await db.rollback();throw e;}
}
module.exports={preview,applyReset,adminIds,primaryAdmin,orderDeletes,CLEAR,KEEP,SPECIAL,REQUIRED,quote,digest};
