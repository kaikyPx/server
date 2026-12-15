'use strict';
// Offline profile selection with independent OCGCore games. No live users,
// database, credentials, or private opponent state. Native shuffling is random.
// Training tunes a small evaluation profile, NOT a neural network or MCTS.
const {readIndex,playable}=require('../engine/ocgcore/catalog');
const {createGame,viewFor,applyAction,closeGame}=require('../src/game/ocgcore.engine');
const {makeDeck,choose,remember,DEFAULT_PROFILE}=require('../src/game/casual-ai');
const index=readIndex();
const names=new Set(['Gemini Elf','Mechanicalchaser','La Jinn the Mystical Genie of the Lamp','Summoned Skull','Sangan','Witch of the Black Forest','Mystic Tomato','Man-Eater Bug','Magician of Faith','Penguin Soldier','Wall of Illusion','Goblin Attack Force',"Harpie's Brother",'Dark Hole','Heavy Storm','Mystical Space Typhoon','Monster Reborn','Swords of Revealing Light','Axe of Despair','Fissure','Mirror Force','Trap Hole','Magic Cylinder','Call of the Haunted','Dust Tornado','Waboku','Jinzo','Kycoo the Ghost Destroyer','Injection Fairy Lily','Spear Dragon','Spirit Reaper','United We Stand','Mage Power','Torrential Tribute','Bottomless Trap Hole','Ring of Destruction','Seven Tools of the Bandit','Magic Jammer','Solemn Judgment','Nobleman of Crossout','Book of Moon','Giant Rat','Shining Angel','Mother Grizzly','Flying Kamakiri #1']);
const deck=makeDeck([...index.values()].filter(c=>names.has(c.name)).map(c=>({id:c.id,name:c.name})),index,playable);
const profiles={standard:{depth:3,attack:1,removal:1,develop:1,pass:2.5},pressure:{depth:3,attack:1.3,removal:1.2,develop:1.15,pass:1.5},control:{depth:3,attack:1,removal:.8,develop:1.1,pass:3.5},greedy:{depth:0,attack:1,removal:1,develop:1,pass:2.5}};
let serial=10000;
function duel(a,b,flip){const one=flip?b:a,two=flip?a:b;const g=createGame({duelId:++serial,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck.cards,deck2:deck.cards});const memory={};try{for(let i=0;i<1800&&g.status==='active';i++){const id=g.waitingPlayerId,v=viewFor(g,id);if(memory[id]?.turn===v.turn)v.aiContext=memory[id];const r=choose(v,index,id===1?one:two);if(!r||!applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response:r}).ok||g.winCondition==='ENGINE_ABORT')return 'failure';memory[id]=remember(v,r,memory[id]);}if(g.status!=='finished')return 'unfinished';if(g.winnerId==null)return 'draw';return g.winnerId===(flip?2:1)?'win':'loss';}finally{closeGame(g);}}
function compare(a,b,n){const out={win:0,loss:0,draw:0,failure:0,unfinished:0};for(let i=0;i<n;i++)out[duel(a,b,!!(i%2))]++;return out;}
const training={};for(const name of ['standard','pressure','control']){training[name]=compare(profiles[name],profiles.greedy,12);console.log('training',name,JSON.stringify(training[name]));}
const selected=Object.keys(training).sort((a,b)=>((training[b].win+.5*training[b].draw)-5*(training[b].failure+training[b].unfinished))-((training[a].win+.5*training[a].draw)-5*(training[a].failure+training[a].unfinished)))[0];
const holdout=compare(profiles[selected],profiles.greedy,24);
console.log('REPORT',JSON.stringify({selected,profile:profiles[selected],training,holdout,deckCards:deck.cards.length,method:'same legal deck, seat alternating, independent native shuffle; comparator uses same heuristics without lookahead',limitations:'small sample, single deck family, no human opponents'}));
