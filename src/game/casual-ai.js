'use strict';
// Experimental local strategy: public information, tactical scoring and bounded
// probabilistic battle planning. OCGCore is the only rules authority.
const tactics=require('./classic-tactics');
const {encodeResponse}=require('../../engine/ocgcore/dist/responses');
const {getCardBanlistInfo,validateDeckCardLimits}=require('./banlist');
const {validateDeck}=require('../../engine/ocgcore/dist/deck-validation');
const PROFILES=Object.freeze({easy:Object.freeze({depth:1,attack:.8,removal:.75,develop:1,pass:5,risk:1.3}),normal:Object.freeze({depth:2,attack:1,removal:.9,develop:1,pass:3.5,risk:1}),hard:Object.freeze({depth:3,attack:1,removal:1,develop:1,pass:2.5,risk:.85}),master:Object.freeze({depth:4,attack:1,removal:1,develop:1,pass:2.5,risk:.7})});
const DEFAULT_PROFILE=PROFILES.master;
const profileFor=difficulty=>PROFILES[difficulty]||DEFAULT_PROFILE;
const WAIT_MS=20000, VIRTUAL_ID_BASE=2**52;
const enabled=()=>process.env.METADUEL_CASUAL_AI==='1';
const maxMatches=()=>Math.max(1,Math.min(4,Math.floor(Number(process.env.METADUEL_AI_MAX_MATCHES)||2)));
function eligibleWait(e,now,waitMs=WAIT_MS){return e?.ranked===false&&!e.tournamentId&&!e.tournamentMatchId&&Number.isFinite(e.queuedAt)&&now-e.queuedAt>=waitMs;}
const preferred=['Sangan','Witch of the Black Forest','Mystic Tomato','Shining Angel','Giant Rat','Mother Grizzly','Flying Kamakiri #1','Masked Dragon','Man-Eater Bug','Old Vindictive Magician','Magician of Faith','D.D. Warrior Lady','Penguin Soldier','Wall of Illusion','Goblin Attack Force','Gemini Elf','Mechanicalchaser','La Jinn the Mystical Genie of the Lamp','Summoned Skull','Jinzo','Breaker the Magical Warrior','Kycoo the Ghost Destroyer','Spirit Reaper','Injection Fairy Lily','Spear Dragon','Dark Elf','Opticlops','Harpie\'s Brother','Skilled Dark Magician','Axe of Despair','United We Stand','Mage Power','Mystical Space Typhoon','Heavy Storm','Dark Hole','Raigeki','Monster Reborn','Change of Heart','Snatch Steal','Premature Burial','Fissure','Smashing Ground','Nobleman of Crossout','Swords of Revealing Light','Pot of Greed','Graceful Charity','Book of Moon','Rush Recklessly','Tribute to The Doomed','Mirror Force','Torrential Tribute','Trap Hole','Bottomless Trap Hole','Magic Cylinder','Sakuretsu Armor','Call of the Haunted','Dust Tornado','Waboku','Ring of Destruction','Seven Tools of the Bandit','Magic Jammer','Solemn Judgment'];
const rank=new Map(preferred.map((n,i)=>[n.toLowerCase(),i]));
const isMonster=c=>!!(c?.type&1), isTrap=c=>!!(c?.type&4);
function makeDeck(rows,index,playable){
 const candidates=rows.map(r=>({r,c:index.get(Number(r.id))})).filter(({c})=>c&&playable(c)&&!(c.type&(0x40|0x80|0x2000|0x800000|0x4000000|0x4000)));
 // Curated control/beatdown pool plus efficient vanilla fallback; exclude cards
 // requiring unsupported archetypes rather than randomly filling with rituals.
 const useful=candidates.filter(({c})=>rank.has(c.name.toLowerCase())||(c.type===17&&(c.level&255)<=4&&c.atk>=1500));
 const score=({c})=>rank.has(c.name.toLowerCase())?1000-rank.get(c.name.toLowerCase())*3+(isMonster(c)?Math.min(c.atk,2500)/50:0):c.atk/10;
 useful.sort((a,b)=>score(b)-score(a)||a.c.id-b.c.id);
 const cards=[],totals=new Map(),names=new Map(),aliases=new Map();
 function add(x){const {c,r}=x,id=Number(c.id),alias=c.alias||id; if((aliases.get(alias)||0)>=3)return false;
  const n=(totals.get(id)||0)+1;if(n>Math.min(3,getCardBanlistInfo(id,c.name).maxCopies))return false;
  const next=new Map(totals).set(id,n), nextNames=new Map(names).set(id,c.name);
  if(!validateDeckCardLimits(next,nextNames).ok)return false;
  totals.set(id,n);names.set(id,c.name);aliases.set(alias,(aliases.get(alias)||0)+1);
  cards.push({id,name:r.name||c.name,type:r.card_type|| (isMonster(c)?'Monster':isTrap(c)?'Trap Card':'Spell Card'),frameType:r.frame_type,description:r.description||c.description,atk:r.atk??c.atk,def:r.def??c.def,level:r.level_value??(c.level&255),imageUrl:r.image_url,attribute:r.attribute_value,race:r.race});return true;}
 function fill(list,count){let added=0;for(let pass=0;pass<3&&added<count;pass++)for(const x of list){if(added>=count)break;if(add(x))added++;}return added;}
 fill(useful.filter(x=>isMonster(x.c)),20);fill(useful.filter(x=>!isMonster(x.c)&&!isTrap(x.c)),12);fill(useful.filter(x=>isTrap(x.c)),8);
 if(cards.length<40)fill(useful,40-cards.length);
 if(cards.length!==40)throw Error('Catálogo/banlist sem cartas suficientes para o deck IA.');
 validateDeck({userId:VIRTUAL_ID_BASE,main:cards.map(c=>c.id),extra:[]},id=>index.get(id));
 return {cards,extra:[],name:'Controle clássico — IA'};
}
function configuredDeck(bot,rows,index,playable){
 if(!bot.main.length)return {...makeDeck(rows,index,playable),name:bot.deckName};
 const allowed=new Map(rows.map(r=>[Number(r.id),r]));const totals=new Map(),names=new Map();
 const map=id=>{const r=allowed.get(id),c=index.get(id);if(!r||!playable(c))throw Error(`Carta ${id} indisponível no catálogo clássico.`);totals.set(id,(totals.get(id)||0)+1);names.set(id,c.name);return {id,name:r.name||c.name,type:r.card_type,frameType:r.frame_type,description:r.description||c.description,atk:r.atk??c.atk,def:r.def??c.def,level:r.level_value??(c.level&255),imageUrl:r.image_url,attribute:r.attribute_value,race:r.race};};
 const cards=bot.main.map(map),extra=bot.extra.map(map);if(!validateDeckCardLimits(totals,names).ok)throw Error('Deck viola a banlist.');
 try{validateDeck({userId:VIRTUAL_ID_BASE,main:bot.main,extra:bot.extra},id=>index.get(id));}catch{throw Error('Deck inválido: confira as zonas e o limite de cópias.');}return {cards,extra,name:bot.deckName};
}
const pow=(c,k='atk')=>Math.max(0,Number(c?.[k])||0);
const monsters=p=>(p?.field?.monsters||[]).filter(Boolean);
const spells=p=>(p?.field?.spells||[]).filter(Boolean).concat(p?.field?.fieldSpell?[p.field.fieldSpell]:[]);
const norm=s=>String(s||'').toLowerCase();
// Exact families for effects which can consume our own board. Unknown optional
// effects are held rather than activated blindly; forced native choices stay legal.
const backrowRemoval=/^(mystical space typhoon|dust tornado|nobleman of extermination|breaker the magical warrior|mobius the frost monarch|swarm of locusts|de-spell|remove trap|spell shattering arrow|twister)$/;
const monsterRemoval=/^(man-eater bug|old vindictive magician|hane-hane|penguin soldier|nobleman of crossout|exiled force|barrel dragon|tribute to the doomed|offerings to the doomed|swarm of scarabs|dark core|compulsory evacuation device|sakuretsu armor|nightmare wheel)$/;
const mixedRemoval=/^(raigeki break|snipe hunter|destruction jammer)$/;
const ownLoss=c=>tactics.sacrifice(c)+(c?.faceDown&&tactics.flip.test(norm(c.name))?4:0);
function backrowValue(c){const n=norm(c.name);return tactics.visible(c)&&tactics.continuousThreat.test(n)?9:tactics.premium.test(n)?8:5;}
function enemyBackrowValue(c){return tactics.visible(c)?(tactics.continuousThreat.test(norm(c.name))?10:3):6;}
function worthSetting(n,r,ctx,view,p){
 const {own,enemy,ownST,enemyST,me}=ctx;
 // Hold ordinary spells, duplicate answers and unnecessary backrow. Save space
 // for a later draw and never lay cards before combat if main phase 2 is available.
 if(p.battle&&view.phase==='MAIN1'&&own.some(c=>!c.faceDown&&c.position==='attack'))return -12;
 if(!(r.type&4)&&!(r.type&0x10000))return -20;
 const jinzo=[...own,...enemy].some(c=>tactics.visible(c)&&norm(c.name)==='jinzo');
 if(jinzo&&(r.type&4))return -12;
 if(ownST.some(c=>norm(c.name)===n))return -10;
 // A normal spell, field spell or equip is kept in hand until it has a purpose.
 if(!(r.type&4)&&!/mystical space typhoon|book of moon|rush recklessly|offerings to the doomed|scapegoat|enemy controller/.test(n))return -10;
 const pressure=enemy.filter(c=>c.position==='attack'&&!c.faceDown).reduce((v,c)=>v+pow(c),0);
 const limit=pressure>=me.lifePoints||(!own.length&&enemy.length>=2)?3:2;
 if(ownST.length>=limit)return -10;
 if(/mystical space typhoon|dust tornado/.test(n)&&!enemyST.length&&ownST.length)return -5;
 // If mass backrow removal is in hand and profitable now, resolve it first.
 if((me.hand||[]).some(c=>norm(c.name)==='heavy storm')&&enemyST.length>=2&&enemyST.length>ownST.length)return -8;
 const priority=/mirror force|sakuretsu armor|magic cylinder|waboku|trap hole|bottomless trap hole|torrential tribute/.test(n)?3:/magic jammer|seven tools|solemn judgment|dust tornado|mystical space typhoon/.test(n)?1:0;
 return 5+priority-ownST.length*2;
}
// Public-state lookahead: model battle consequences under sampled hidden DEF.
// No real opponent identity, hidden cards, RNG seed or native session passed in.
function battleOutcomes(a,t,lp){const atk=pow(a);if(!t)return [{value:atk/400+(atk>=lp?1000:0),damage:atk,removed:false}];const defense=t.position==='defense';const concealed=t.hidden||t.faceDown||!t.id;const defs=concealed?[900,1400,1800,2000,2400]:[pow(t,defense?'def':'atk')];return defs.map(d=>{const delta=atk-d,damage=defense?0:Math.max(0,delta),loss=Math.max(0,-delta);const removed=delta>0||(!defense&&delta===0);const value=(removed?5+(concealed?2:pow(t)/500):0)-(!defense&&delta<=0?5+atk/500:0)+(damage-loss)/400+(damage>=lp?1000:0);return {value,damage,removed,loss};});}
function battleValue(a,t,lp,ownLP=Infinity,risk=1){const out=battleOutcomes(a,t,lp);return out.reduce((sum,o)=>sum+o.value-(o.loss>=ownLP?1000:0)-(o.loss||0)/800*risk,0)/out.length;}
function battlePlan(attackers,targets,lp,depth=3,ownLP=Infinity,risk=1){let budget=1800;const memo=new Map();function visit(as,ts,life,ownLife,d){if(!as.length||d<=0||life<=0||ownLife<=0||--budget<=0)return 0;const key=JSON.stringify([as.map(c=>[pow(c),c.id]),ts.map(c=>[c.hidden||c.faceDown?0:c.id,c.hidden||c.faceDown?0:pow(c),c.hidden||c.faceDown?0:pow(c,'def'),c.position]),life,ownLife,d]);if(memo.has(key))return memo.get(key);let best=0;for(let i=0;i<as.length&&budget>0;i++){const a=as[i],rest=as.filter((_,j)=>i!==j);for(const t of ts.length?ts:[null]){const outcomes=battleOutcomes(a,t,life);const value=outcomes.reduce((sum,o)=>sum+o.value-(o.loss>=ownLife?1000:0)-(o.loss||0)/800*risk+(o.damage>=life||o.loss>=ownLife?0:.85*visit(rest,o.removed?ts.filter(x=>x!==t):ts,life-o.damage,ownLife-(o.loss||0),d-1)),0)/outcomes.length;best=Math.max(best,value);}}memo.set(key,best);return best;}return visit(attackers,targets,lp,ownLP,depth);}
const signature=(o)=>{const ref=o?.card||o||{};return `${o?.code||0}:${ref.controller}:${ref.location}:${ref.sequence}`;};
 function publicBoardKey(view,me,opp){const own=monsters(me),enemy=monsters(opp),ownST=spells(me),enemyST=spells(opp);return JSON.stringify([view.turn,view.phase,me.lifePoints,opp.lifePoints,me.hand?.map(c=>c.id),me.deckCount,opp.handCount,opp.deckCount,own.map(c=>[c.id,c.position,c.faceDown,c.atk,c.def]),enemy.map(c=>[c.hidden||c.faceDown?0:c.id,c.position,c.hidden||c.faceDown?0:c.atk,c.hidden||c.faceDown?0:c.def]),ownST.map(c=>[c.id,c.faceDown]),enemyST.map(c=>[c.hidden?0:c.id,c.faceDown]),me.graveyard?.length,opp.graveyard?.length]);}

function choose(view,index,profile=DEFAULT_PROFILE){
 const p=view.ocgPrompt, me=view.players[view.viewerId],opp=view.players[view.playerOrder.find(x=>x!==view.viewerId)];if(!p||!me||!opp||view.ocgWaitingPlayerId!==view.viewerId)return null;
 const own=monsters(me),enemy=monsters(opp),ownST=spells(me),enemyST=spells(opp),raw=code=>index.get(Number(code))||{};
 const seat=view.playerOrder.indexOf(view.viewerId),opSeat=1-seat;
 const lookup=(o={})=>{const ref=o.card||o,owner=ref.controller===seat?me:opp;const found=ref.location===4?owner.field?.monsters?.[ref.sequence]:ref.location===8?(ref.sequence===5?owner.field?.fieldSpell:owner.field?.spells?.[ref.sequence]):ref.location===2&&ref.controller===seat?me.hand?.[ref.sequence]:ref.location===16?owner.graveyard?.find(c=>c.index===ref.sequence):ref.location===32?owner.banished?.find(c=>c.index===ref.sequence):null;if(found){if(ref.controller!==seat&&(found.hidden||found.faceDown))return {id:0,hidden:true,faceDown:true,position:found.position,index:found.index};return found;}if(ref.controller!==seat&&[1,2,4,8,64].includes(ref.location))return {id:0,hidden:true,faceDown:true};return {id:o.code,atk:raw(o.code).atk,def:raw(o.code).def,level:raw(o.code).level&255,name:raw(o.code).name,position:'attack'};};
 const cardName=o=>{const c=lookup(o||{});return c.hidden?'':norm(raw(o?.code).name||c.name);};
 const strength=o=>{const c=lookup(o),r=raw(o.code);if(c.hidden)return 5;return 3+Math.max(pow(c),pow(c,'def')*.65)/450+(r.type&0x20?1.5:0)+(rank.has(norm(r.name))?2:0);};
 const chains=view.ocgVisual?.chains||[],last=chains.at(-1),resolving=chains.findLast(c=>c.status==='solving');
 // The chain currently resolving takes priority over an old bot activation.
 // Before a new link is created, use the bot's own pending activation memory.
 const source=norm(raw(resolving?.code).name||raw(view.aiContext?.effectCode).name||raw(last?.code).name||''),chainSource=norm(raw(last?.code).name||'');
 const currentAttack=view.ocgVisual?.attack;const attacking=currentAttack?.attacker;const planned=view.aiContext?.attacker;const attackCard=attacking?lookup(attacking):planned?lookup(planned):null;
 const strongest=enemy.reduce((v,c)=>Math.max(v,c.hidden||c.faceDown?1800:pow(c,c.position==='defense'?'def':'atk')),0);const bestOwn=Math.max(0,...own.filter(c=>!c.faceDown&&c.position==='attack').map(c=>pow(c)));const canonical=c=>c&&!c.hidden?{...c,name:raw(c.id).name||c.name}:c;const tributeCost=own.map(c=>tactics.sacrifice(canonical(c))).sort((a,b)=>a-b);
 const ctx={own:own.map(canonical),enemy:enemy.map(c=>tactics.visible(c)?canonical(c):{hidden:true,faceDown:true,position:c.position}),ownST:ownST.map(canonical),enemyST:enemyST.map(c=>tactics.visible(c)?canonical(c):{hidden:true,faceDown:true}),me,opp:{...opp,graveyard:(opp.graveyard||[]).map(canonical)},profile};
 const boardKey=publicBoardKey(view,me,opp);
 const candidates=[];const add=(score,response)=>{if(Number.isFinite(score)){if(response.command==='activate'||(p.kind==='chainPrompt'&&response.index!=null&&!p.forced)){const option=(p.kind==='chainPrompt'?p.options:p.activate)?.[response.index];const key=`${boardKey}:${signature(option)}`;const repeats=(view.aiContext?.recent||[]).filter(x=>x===key).length;if(repeats>=2)score-=50;} if(response.command==='attack')score*=profile.attack??1;if(['summon','specialSummon','setMonster','setSpellTrap'].includes(response.command))score*=profile.develop??1;candidates.push({score,response});}};
 const effectScore=o=>{const n=cardName(o),ref=o.card||o,r=raw(o.code);const isOppTurn=view.activePlayerId!==view.viewerId;
  if(/pot of greed|graceful charity|upstart goblin|jar of greed|reckless greed/.test(n))return 14;
  if(/raigeki/.test(n)){const best=Math.max(0,...own.filter(c=>c.position==='attack'&&!c.faceDown).map(c=>pow(c)));const threatened=enemy.filter(t=>t.hidden||pow(t,t.position==='defense'?'def':'atk')>=best).length;const lethal=own.reduce((sum,c)=>sum+(c.position==='attack'?pow(c):0),0)>=opp.lifePoints;return enemy.length?(lethal&&!isOppTurn?100:(enemy.length*3+threatened*7-7)*(profile.removal??1)):-20;}
  if(/dark hole/.test(n)){if(!enemy.length)return -100;const enemyValue=ctx.enemy.reduce((sum,c)=>sum+tactics.threat(c),0),ownValue=ctx.own.reduce((sum,c)=>sum+ownLoss(c),0);const followup=(p.summon||[]).some(x=>{const c=lookup(x);return (c.level||4)<=4&&pow(c)>=1500;});const net=enemyValue-ownValue-4;return net>0?(net+(followup?3:0)+(strongest>bestOwn?2:0))*(profile.removal??1):-30;}
  if(n==='heavy storm'){
   if(!enemyST.length)return -100;
   const ownCost=ctx.ownST.filter(c=>!(ref.location===8&&c.index===ref.sequence)).reduce((v,c)=>v+backrowValue(c),0);
   const enemyGain=ctx.enemyST.reduce((v,c)=>v+enemyBackrowValue(c),0);
   const net=enemyGain-ownCost-4;return net>0?net*(profile.removal??1):-40;
  }
  if(n==='giant trunade'){const blocking=ctx.enemyST.some(c=>tactics.visible(c)&&tactics.continuousThreat.test(norm(c.name)));return enemyST.length&&blocking&&bestOwn>0&&!isOppTurn?8:-12;}
  if(n==='nobleman of crossout')return enemy.some(c=>c.faceDown||c.hidden)?(strongest>=bestOwn?12:7):-100;
  if(n==='nobleman of extermination')return enemyST.some(c=>c.faceDown||c.hidden)?(bestOwn>0?10:6):-100;
  if(n==='breaker the magical warrior'){
   // Its counter-placement trigger is beneficial; the counter-spending effect is not.
   const desc=String(o.description??'');const place=desc===String(BigInt(o.code||0)<<20n)&&/place 1 spell counter/i.test(r.str1||'');
   if(place)return 13;
   return enemyST.length?(ctx.enemyST.some(c=>tactics.visible(c)&&tactics.continuousThreat.test(norm(c.name)))?15:6):-100;
  }
  if(n==='mobius the frost monarch'||n==='swarm of locusts'||n==='de-spell'||n==='remove trap'||n==='spell shattering arrow'||n==='twister')return enemyST.length?(ctx.enemyST.some(c=>tactics.visible(c)&&tactics.continuousThreat.test(norm(c.name)))?12:6):-100;
  if(n==='exiled force')return enemy.length&&(strongest>bestOwn||enemy.length===1&&own.length>1)?10:-100;
  if(n==='barrel dragon'||n==='swarm of scarabs'||n==='old vindictive magician'||n==='hane-hane')return enemy.length?10:-100;
  if(n==='offerings to the doomed'||n==='dark core'||n==='compulsory evacuation device'||n==='nightmare wheel'||n==='sakuretsu armor'){
   const targets=n==='offerings to the doomed'||n==='dark core'?enemy.filter(t=>!t.hidden&&!t.faceDown):enemy;
   if(!targets.length)return -100;
   if(n==='sakuretsu armor')return attacking?.controller===opSeat?12:-100;
   return strongest>=bestOwn||!own.length?9:-6;
  }
  if(n==='raigeki break'||n==='snipe hunter')return (me.hand||[]).length>(ref.location===2?1:0)&&(enemy.length||enemyST.length)?(strongest>bestOwn||ctx.enemyST.some(c=>tactics.visible(c)&&tactics.continuousThreat.test(norm(c.name)))?11:3):-100;
  if(n==='hammer shot'){const all=[...own.filter(c=>!c.faceDown&&c.position==='attack').map(c=>({c,own:true})),...enemy.filter(c=>!c.hidden&&!c.faceDown&&c.position==='attack').map(c=>({c,own:false}))];const highest=Math.max(0,...all.map(x=>pow(x.c)));return all.some(x=>!x.own&&pow(x.c)===highest)?9:-100;}
  if(n==='lightning vortex')return enemy.filter(c=>!c.hidden&&!c.faceDown).length>=2&&(me.hand||[]).length>(ref.location===2?1:0)?14:-20;
  if(/harpie.s feather duster/.test(n))return enemyST.length?6+enemyST.length*5:-15;
  if(/mystical space typhoon|dust tornado/.test(n)){
   if(!enemyST.length)return -15;const targeted=(view.ocgVisual?.targets||[]).some(t=>t.controller===seat&&t.location===8&&t.sequence===ref.sequence&&ref.location===8);
   const continuous=enemyST.some(c=>tactics.visible(c)&&tactics.continuousThreat.test(norm(raw(c.id).name||c.name)));
   if(targeted&&last?.controller===opSeat&&(continuous||enemyST.some(c=>c.faceDown||c.hidden)))return 16;
   if(continuous)return 15;
   // Destroying a normal spell/trap already on the chain does not negate it.
   const sets=enemyST.filter(c=>c.faceDown||c.hidden).length;if(!sets)return -6;
   if(isOppTurn)return view.phase==='END'?7:-3;
   return sets&&bestOwn>0&&view.phase==='MAIN1'?7:2;
  }
  if(/mirror force/.test(n)){if(attacking?.controller!==opSeat)return -15;const target=currentAttack?.target?lookup(currentAttack.target):null;const damage=target?(target.position==='defense'?0:Math.max(0,pow(attackCard)-pow(target))):pow(attackCard);const count=enemy.filter(c=>c.position==='attack').length;if(damage>=me.lifePoints)return 1000;if(count===1&&target&&pow(attackCard)<pow(target,target.position==='defense'?'def':'atk'))return -8;return 8+count*6;}
  if(/magic cylinder|waboku|negate attack/.test(n)){if(attacking?.controller!==opSeat)return -15;if(/magic cylinder/.test(n)&&pow(attackCard)>=opp.lifePoints)return 1000;const target=currentAttack?.target?lookup(currentAttack.target):null;const battleLoss=target?Math.max(0,pow(attackCard)-pow(target,target.position==='defense'?'def':'atk')):pow(attackCard);const loss=target?.position==='defense'?0:battleLoss;const savesMonster=!!target&&battleLoss>0;return loss>=me.lifePoints?1000:loss/250+(savesMonster?5:0)+(target?0:2)+(/magic cylinder/.test(n)?pow(attackCard)/350:0);}
  if(/torrential tribute/.test(n)){if(!enemy.length)return -100;return ctx.enemy.reduce((sum,c)=>sum+tactics.threat(c),0)-ctx.own.reduce((sum,c)=>sum+ownLoss(c),0)-4;}
  if(/^(trap hole|bottomless trap hole)$/.test(n)){const summon=[...(view.ocgVisual?.events||[])].reverse().find(e=>e.kind==='summon'&&e.card?.controller===opSeat);const monster=summon?.card?lookup(summon.card):null;const atk=monster?pow(monster):strongest;return isOppTurn?(atk>=bestOwn||atk>=1900||own.length===0?12:2):6;}
  if(/monster reborn|premature burial|call of the haunted/.test(n)){const grave=[...(me.graveyard||[]),...(/monster reborn/.test(n)?opp.graveyard||[]:[])].filter(c=>!c.hidden&&isMonster(raw(c.id)));const best=Math.max(0,...grave.map(c=>pow(c)||pow(raw(c.id))));if(own.length>=5||!grave.length||(/premature burial/.test(n)&&me.lifePoints<=800))return -15;if(!enemy.length&&best+own.filter(c=>!c.faceDown&&c.position==='attack').reduce((a,c)=>a+pow(c),0)>=opp.lifePoints&&!isOppTurn)return 35;return best>=strongest?12:own.length===0?8:best>=1600?6:1;}
  if(/change of heart|snatch steal/.test(n))return enemy.length&&own.length<5?12:-20;
  if(/swords of revealing light/.test(n))return own.length===0||strongest>Math.max(0,...own.map(c=>pow(c)))?12:-4;
  if(/fissure|smashing ground|tribute to the doomed|man-eater bug/.test(n)){if(!enemy.length||(/fissure|smashing ground/.test(n)&&!enemy.some(c=>!c.hidden&&!c.faceDown)))return -100;if(n==='tribute to the doomed'&&(me.hand||[]).length<=(ref.location===2?1:0))return -100;const faceup=enemy.filter(t=>!t.hidden&&!t.faceDown);const target=/fissure/.test(n)?faceup.sort((a,b)=>pow(a)-pow(b))[0]:/smashing ground/.test(n)?faceup.sort((a,b)=>pow(b,'def')-pow(a,'def'))[0]:null;const danger=target?pow(target,target.position==='defense'?'def':'atk'):strongest;const lethal=enemy.length===1&&own.filter(c=>!c.faceDown&&c.position==='attack').reduce((a,c)=>a+pow(c),0)>=opp.lifePoints;return (lethal&&!isOppTurn?70:danger>=bestOwn||enemy.length>own.length?10:/man-eater bug/.test(n)?7:1)*(profile.removal??1);}
  if(/^(seven tools of the bandit|magic jammer|solemn judgment|magic drain)$/.test(n)){if(!last||(last.controller??last.source?.controller)===seat)return -12;const dangerous=/raigeki|dark hole|mirror force|heavy storm|harpie.s feather duster|monster reborn|change of heart|snatch steal|ring of destruction/.test(chainSource);if(!dangerous)return -5;const affected=/heavy storm|harpie.s feather duster/.test(chainSource)?ownST.length:/mirror force|raigeki|dark hole/.test(chainSource)?own.length:2;return affected>=2&&me.lifePoints>2200?18:affected&&me.lifePoints>3000?7:-8;}
  if(/^(axe of despair|united we stand|mage power)$/.test(n))return own.some(c=>!c.faceDown)?7:-20;
  if(n==='scapegoat')return own.length<=1&&isOppTurn&&(view.phase==='END'||attacking?.controller===opSeat)?9:-12;
  if(n==='night assailant'&&ref.location===16)return (me.graveyard||[]).some(c=>c.id!==o.code&&raw(c.id).type&0x200000)?10:-10;
  if(n==='night assailant')return enemy.length?10:-100;
  if(n==='twin-headed behemoth')return 10;
  if(/ring of destruction/.test(n)){const targets=enemy.filter(c=>!c.hidden&&!c.faceDown&&pow(c)<me.lifePoints);return targets.some(c=>pow(c)>=opp.lifePoints)?1000:targets.length&&strongest>bestOwn?11:-8;}
  if(n==='time wizard')return enemy.length>own.length+1&&me.lifePoints>Math.max(2000,own.reduce((sum,c)=>sum+(pow(c)||0),0)/2)?5:-20;
  if(/cannon soldier|catapult turtle/.test(n))return opp.lifePoints<=500&&own.length?100:-12;
  if(/book of moon|rush recklessly/.test(n)){if(!attacking||!attackCard)return -4;const target=currentAttack?.target?lookup(currentAttack.target):null;if(attacking.controller===opSeat){if(/book of moon/.test(n))return !target||pow(attackCard)>pow(target,target.position==='defense'?'def':'atk')?11:-5;if(!target)return -7;const delta=pow(attackCard)-pow(target,target.position==='defense'?'def':'atk');return target.position==='attack'&&delta>=0&&delta<700?12:-7;}if(!target)return /rush recklessly/.test(n)&&pow(attackCard)+700>=opp.lifePoints?100:-5;return /rush recklessly/.test(n)&&pow(attackCard)<=pow(target,target.position==='defense'?'def':'atk')&&pow(attackCard)+700>pow(target,target.position==='defense'?'def':'atk')?13:-5;}
  if(/magician of faith/.test(n))return (me.graveyard||[]).some(c=>raw(c.id).type&2)?12:-10;if(/penguin soldier/.test(n))return enemy.length?10:-5;if(/sangan|witch of the black forest|mystic tomato|giant rat|shining angel|mother grizzly|flying kamakiri/.test(n))return 10;
  // Unknown effects: prioritize mandatory ones and safe trigger effects, not
  // speculative optional ignition effects with unknown costs.
  return -15;
 };
 const selectScore=o=>{const ref=o.card||o,ownCard=ref.controller===seat, c=lookup(o);if(p.purpose==='attackTarget'){const a=attackCard||own[0],v=battleValue(a,c,opp.lifePoints,me.lifePoints,profile.risk);const remaining=view.aiContext?.turn===view.turn?view.aiContext?.remainingAttackers:null;const rest=own.filter(x=>x!==a&&x.position==='attack'&&!x.faceDown&&x.index!==a?.index&&(!remaining||remaining.some(r=>r.sequence===x.index&&r.code===x.id)));return v+.25*battleOutcomes(a,c,opp.lifePoints).reduce((sum,x)=>sum+(x.damage>=opp.lifePoints?0:battlePlan(rest,x.removed?enemy.filter(t=>t!==c&&(t.index==null||t.index!==ref.sequence)):enemy,opp.lifePoints-x.damage,Math.min(2,(profile.depth??3)-1),me.lifePoints-(x.loss||0),profile.risk)),0)/battleOutcomes(a,c,opp.lifePoints).length;}
  if(p.kind==='selectTribute')return ownCard?-tactics.sacrifice(canonical(c)):strength(o);
  if(ref.location===1||ref.location===16||ref.location===64){const n=cardName(o),r=raw(o.code);if(/monster reborn|premature burial|call of the haunted/.test(source))return isMonster(r)?pow(c)/250+Math.max(0,pow(c)-strongest)/250+(/jinzo/.test(n)?enemyST.length*2:0)+(pow(c)>=opp.lifePoints&&!enemy.length?40:0):0;if(/magician of faith/.test(source))return /pot of greed|graceful charity/.test(n)?20:/raigeki|dark hole/.test(n)?(enemy.length?18:8):/monster reborn/.test(n)?16:strength(o);return strength(o)+(ref.location===1&&ownCard?3:0)+(isMonster(r)&&pow(c)>strongest?3:0);}
  if(ref.location===2&&ownCard){const r=raw(o.code);if(source==='dust tornado')return worthSetting(norm(r.name||c.name),r,ctx,view,{battle:false});return -tactics.handValue({...c,level:c.level??(r.level&255),name:raw(o.code).name||c.name},own,enemy)+(me.hand||[]).filter(x=>x.id===c.id).length-1;} // discard/cost
  if(ref.location===4||ref.location===8){
   if(backrowRemoval.test(source)||monsterRemoval.test(source)||mixedRemoval.test(source)){
    // Destruction/banishment/bounce: never fill optional slots with own cards.
    // Mandatory self-targets still select the least costly legal card.
    if(ownCard)return -40-(ref.location===8?backrowValue(canonical(c)):ownLoss(canonical(c)));
    if(ref.location===8)return enemyBackrowValue(tactics.visible(c)?canonical(c):{hidden:true,faceDown:true})+3;
    return strength(o)+7;
   }
   if(/rush recklessly/.test(source)&&attacking){const intended=attacking.controller===seat?attacking:currentAttack?.target;return ownCard&&intended?.controller===seat&&ref.sequence===intended.sequence?100:-20;}if(/equip|axe of despair|united we stand|mage power|rush recklessly/.test(source))return ownCard?strength(o)+(c.position==='attack'?3:0):-20;if(/ring of destruction/.test(source))return ownCard||pow(c)>=me.lifePoints?-100:pow(c)>=opp.lifePoints?1000:strength(o)+7;if(/book of moon/.test(source)){if(attacking?.controller===opSeat&&!ownCard&&ref.sequence===attacking.sequence)return 100;return !ownCard&&c.position==='attack'?strength(o)+7:-strength(o);}if(/mystical space typhoon|dust tornado/.test(source))return ownCard?-20:tactics.visible(c)&&tactics.continuousThreat.test(norm(raw(c.id).name||c.name))?22:c.hidden||c.faceDown?8:-5;return ownCard?-(ref.location===8?backrowValue(canonical(c)):ownLoss(canonical(c))):strength(o)+7;}
  return strength(o);};
 switch(p.kind){
 case 'idle':{
  const list=(cmd,score)=>p[cmd].forEach((o,i)=>add(score(o),{kind:p.kind,command:cmd,index:i}));
  list('summon',o=>{const c=lookup(o),level=Number(c.level)||4,tribute=level>=7?2:level>=5?1:0;return 5+pow(c)/350+Math.max(0,pow(c)-strongest)/300-(tribute?tributeCost.slice(0,tribute).reduce((a,b)=>a+b,0)+2:0)+(pow(c)<strongest&&own.length===0?-5:0)+(tribute&&pow(c)<=bestOwn?-8:0)+tactics.summonAdjustment(canonical(c),{...ctx,tribute,setting:false});});
  list('specialSummon',o=>9+pow(lookup(o))/450);list('setMonster',o=>{const c=lookup(o);const tribute=(Number(c.level)||4)>=7?2:(Number(c.level)||4)>=5?1:0;return 4+pow(c,'def')/400+(own.length===0&&strongest>pow(c)?5:0)-(tribute?tributeCost.slice(0,tribute).reduce((a,b)=>a+b,0)+3:0)+(/man-eater bug|magician of faith|penguin soldier/.test(cardName(o))?6:0)+tactics.summonAdjustment(canonical(c),{...ctx,tribute,setting:true});});
  list('reposition',o=>{const c=lookup(o);const n=cardName(o);const flipUseful=/man-eater bug|penguin soldier|old vindictive magician|hane-hane|night assailant|swarm of scarabs/.test(n)?enemy.length>0:/swarm of locusts/.test(n)?enemyST.length>0:/magician of faith/.test(n)?(me.graveyard||[]).some(x=>raw(x.id).type&2):false;return c.faceDown?(flipUseful?12:(tactics.flip.test(n)||raw(c.id).type&0x200000)?-15:pow(c)>=strongest?6:-10):c.position==='defense'&&pow(c)>strongest?5:c.position==='attack'&&pow(c)<strongest&&pow(c,'def')>pow(c)?4:-15;});
  list('setSpellTrap',o=>worthSetting(cardName(o),raw(o.code),ctx,view,p));
  list('activate',effectScore);if(p.battle)add(1+battlePlan(own.filter(c=>c.position==='attack'&&!c.faceDown),enemy,opp.lifePoints,Math.min(2,profile.depth??3),me.lifePoints,profile.risk)*.2,{kind:p.kind,command:'battle'});if(p.end)add(0,{kind:p.kind,command:'end'});break;}
 case 'battlePrompt':p.attack.forEach((o,i)=>{const a=lookup(o),rest=p.attack.filter((_,j)=>j!==i).map(lookup);let val=o.direct?battleValue(a,null,opp.lifePoints,me.lifePoints,profile.risk)+.85*battlePlan(rest,enemy,Math.max(0,opp.lifePoints-pow(a)),(profile.depth??3)-1,me.lifePoints,profile.risk):-100;for(const t of enemy){const outcomes=battleOutcomes(a,t,opp.lifePoints);const v=battleValue(a,t,opp.lifePoints,me.lifePoints,profile.risk)+.65*outcomes.reduce((sum,x)=>sum+(x.damage>=opp.lifePoints||x.loss>=me.lifePoints?0:battlePlan(rest,x.removed?enemy.filter(c=>c!==t):enemy,opp.lifePoints-x.damage,Math.max(0,(profile.depth??3)-1),me.lifePoints-(x.loss||0),profile.risk)),0)/outcomes.length;const immediate=battleValue(a,t,opp.lifePoints,me.lifePoints,profile.risk);val=Math.max(val,immediate<0?v+immediate*2:v);}add(val-tactics.attackRisk(a,o.direct?null:enemy[0],ctx),{kind:p.kind,command:'attack',index:i});});p.activate.forEach((o,i)=>add(effectScore(o),{kind:p.kind,command:'activate',index:i}));if(p.main2)add(.2,{kind:p.kind,command:'main2'});if(p.end)add(0,{kind:p.kind,command:'end'});break;
 case 'chainPrompt':p.options.forEach((o,i)=>add(effectScore(o),{kind:p.kind,index:i}));if(!p.forced)add(profile.pass??2.5,{kind:p.kind,index:null});break;
 case 'yesNo':case 'effectYesNo':{let yes;
  if(p.purpose==='directAttack'||String(p.description)==='31')yes=true;
  else if(String(p.description)==='30'){const a=attackCard;yes=!!a&&Math.max(...(enemy.length?enemy:[null]).map(t=>battleValue(a,t,opp.lifePoints,me.lifePoints,profile.risk)))>0;}
  else if(p.kind==='effectYesNo')yes=effectScore({code:p.code,card:p.card,description:p.description})>0;
  else if(String(p.description)==='90')yes=false; // optional tribute, never invent a need to pay
  else if(/set 1 card|baixar 1 carta/i.test(p.question||'')&&source==='dust tornado')yes=(me.hand||[]).some(c=>worthSetting(norm(raw(c.id).name||c.name),raw(c.id),ctx,view,{battle:false})>0);
  else if(/return monster cards to hand|devolver.*monstros/i.test(p.question||'')&&source==='penguin soldier')yes=enemy.length>0;
  else yes=true; // other native yes/no prompts can control resolution, not activation
  if(/pay|pagar/i.test(p.question||'')&&me.lifePoints<1500)yes=false;add(1,{kind:p.kind,yes});break;}
 case 'selectPosition':for(const pos of [1,2,4,8])if(p.positions&pos){const r=raw(p.code);add(pos===1?(r.atk||0)/400+(r.atk>=strongest?4:0):pos===4?(r.def||0)/400+(r.atk<strongest?3:0):1,{kind:p.kind,position:pos});}break;
 case 'place':case 'selectDisabledField':{const zones=[];for(const controller of [p.player,1-p.player])for(const location of [4,8])for(const sequence of [2,1,3,0,4,5,6,7]){if(location===4&&sequence>6)continue;const bit=(1<<((controller===p.player?0:16)+(location===4?0:8)+sequence))>>>0;if(!((p.mask>>>0)&bit)&&zones.length<p.count)zones.push({controller,location,sequence});}add(0,{kind:p.kind,zones});break;}
 case 'selectCard':case 'selectTribute':case 'selectSum':{
  const order=p.cards.map((o,i)=>({i,s:selectScore(o)})).sort((a,b)=>b.s-a.s);const max=p.kind==='selectSum'&&p.mode!=='exact'?Math.min(p.cards.length,20):Math.min(p.max,p.cards.length);const min=p.kind==='selectSum'&&p.mode!=='exact'?0:Math.max(0,p.kind==='selectTribute'?0:p.min);let checked=0;
  const valid=indices=>{try{encodeResponse(p,{kind:p.kind,indices});return true;}catch{return false;}};
  // Enumerate ranked subsets, bounded; try greedy prefixes first for large searches.
  for(let n=min;n<=max;n++){const ids=order.slice(0,n).map(x=>x.i);if(valid(ids))add(order.slice(0,n).reduce((s,x)=>s+x.s,0)-n*.1,{kind:p.kind,indices:ids});}
  if(!candidates.length){function walk(start,ids,s){if(++checked>4096)return;if(ids.length>=min&&valid(ids))add(s-ids.length*.1,{kind:p.kind,indices:[...ids]});if(ids.length>=max)return;for(let j=start;j<order.length&&checked<4096;j++)walk(j+1,[...ids,order[j].i],s+order[j].s);}walk(0,[],0);}
  if(p.cancelable)add(-100,{kind:p.kind,indices:null});break;}
 case 'selectUnselect':p.selectable.forEach((o,i)=>add(selectScore(o),{kind:p.kind,index:i}));if(p.finishable)add(100,{kind:p.kind,index:null});else if(p.cancelable)add(-100,{kind:p.kind,index:null});break;
 case 'selectCounter':{let remain=p.count;const amounts=p.cards.map(c=>{const n=Math.min(remain,c.available);remain-=n;return n;});add(0,{kind:p.kind,amounts});break;}
 case 'announceMask':{let mask=0n,remain=p.count;for(let b=0;b<64&&remain;b++)if(BigInt(p.mask)&(1n<<BigInt(b))){mask|=1n<<BigInt(b);remain--;}add(0,{kind:p.kind,mask:String(mask)});break;}
 case 'announceCard':for(const c of p.choices||[]){const known=(opp.graveyard||[]).filter(x=>x.id===c.code).length+enemy.filter(x=>x.id===c.code).length;add(known*5+(rank.has(norm(c.name))?1:0),{kind:p.kind,code:c.code});}break;
 case 'announceNumber':case 'option':{
  const drain=source==='magic drain'&&p.kind==='option'&&p.options.every(x=>['1213','1214'].includes(String(x)));
  if(drain){const ourSpell=chains.findLast(c=>c.controller===seat&&raw(c.code).type&2);const active=raw(ourSpell?.code);const discard=(me.hand||[]).filter(c=>raw(c.id).type&2).map(c=>tactics.handValue(canonical(c),own,enemy));const value=active.id?tactics.handValue(active,own,enemy):0;const worth=discard.length>0&&value>=Math.min(...discard)+3;
   p.options.forEach((v,i)=>add(String(v)===(worth?'1213':'1214')?10:0,{kind:p.kind,index:i}));
  }else p.options.forEach((_,i)=>add(-i,{kind:p.kind,index:i}));break;}

 case 'sortCards':add(0,{kind:p.kind,indices:p.cards.map((o,i)=>({i,s:strength(o)})).sort((a,b)=>b.s-a.s).map(x=>x.i)});break;
 }
 candidates.sort((a,b)=>b.score-a.score);for(const c of candidates){try{encodeResponse(p,c.response,code=>p.choices?.some(x=>x.code===code));return c.response;}catch{}}
 return null;
}
// Keep only the bot's last authorized selection, never a hidden opponent card.
function remember(view,response,old){const p=view.ocgPrompt;let m=old?.turn===view.turn?{...old}:{turn:view.turn};if(!response||!p)return m;
 m.steps=(m.steps||0)+1;
 if(p.kind==='idle'||p.kind==='battlePrompt'){m={turn:view.turn,recent:m.recent||[],steps:m.steps};if(response.command==='attack'){m.attacker=p.attack[response.index];m.remainingAttackers=p.attack.filter((_,i)=>i!==response.index).map(o=>({code:o.code,sequence:(o.card||o).sequence}));}if(response.command==='activate')m.effectCode=p.activate[response.index]?.code;}
 if(p.kind==='chainPrompt'){if(response.index!=null)m.effectCode=p.options[response.index]?.code;else delete m.effectCode;}
 if(p.kind==='effectYesNo'&&response.yes)m.effectCode=p.code;
 if(response.command==='activate'||(p.kind==='chainPrompt'&&response.index!=null&&!p.forced)){const me=view.players?.[view.viewerId],opp=view.players?.[view.playerOrder?.find(x=>x!==view.viewerId)];if(me&&opp){const option=(p.kind==='chainPrompt'?p.options:p.activate)?.[response.index];m.recent=[...(m.recent||[]),`${publicBoardKey(view,me,opp)}:${signature(option)}`].slice(-12);}}
 return m;}
module.exports={WAIT_MS,VIRTUAL_ID_BASE,enabled,maxMatches,eligibleWait,makeDeck,choose,battleValue,battlePlan,remember,DEFAULT_PROFILE,profileFor,configuredDeck,PROFILES};
