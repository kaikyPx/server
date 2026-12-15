'use strict';
// The policy uses only the bot's authorized view. No session, deck order or hidden opponent IDs.
const norm=s=>String(s||'').toLowerCase();
const stat=(c,k='atk')=>Math.max(0,Number(c?.[k])||0);
const name=c=>norm(c?.name);
const visible=c=>c&&!c.hidden&&!c.faceDown;
const flip=/man-eater bug|old vindictive magician|magician of faith|penguin soldier|hane-hane|morphing jar|cyber jar|fiber jar/;
const float=/sangan|witch of the black forest|mystic tomato|giant rat|shining angel|mother grizzly|flying kamakiri|ufo turtle|masked dragon/;
const premium=/pot of greed|graceful charity|raigeki|dark hole|monster reborn|change of heart|snatch steal|mirror force|harpie.s feather duster|heavy storm/;
const continuousThreat=/gravity bind|level limit|swords of revealing light|imperial order|royal decree|messenger of peace|snatch steal|call of the haunted|premature burial|united we stand|mage power|axe of despair/;
const attackThreat=/mirror force|magic cylinder|waboku|sakuretsu armor|ring of destruction|negate attack/;
function threat(c){if(!visible(c))return 5;return 3+Math.max(stat(c),stat(c,'def')*.7)/450+(/jinzo|breaker the magical warrior|injection fairy lily|kycoo|spirit reaper|reflect bounder/.test(name(c))?3:0);}
function sacrifice(c){return Math.max(1,threat({...c,hidden:false,faceDown:false})-(/sangan|witch of the black forest/.test(name(c))?5:0)-(flip.test(name(c))&&!c.faceDown?3:0));}
function handValue(c,own,enemy){const n=name(c);if(premium.test(n))return 14;if(/exodia|the forbidden one/.test(n))return 18;if(float.test(n)||flip.test(n))return 9;if(c?.level>=5)return 4+Math.min(4,own.length*2);if(c?.level>0||/monster/i.test(c?.type||''))return 4+stat(c)/400;return 7;}
function backrowRisk(enemyST,opp,profile){if((profile.depth??4)<2)return 0;const sets=enemyST.filter(c=>!visible(c)).length;if(!sets)return 0;const used=(opp.graveyard||[]).filter(c=>visible(c)&&attackThreat.test(name(c))).length;return Math.min(.46,sets*.12)*Math.max(.55,1-used*.14);}
function attackRisk(a,t,ctx){const {enemyST,opp,profile,own,me}=ctx;const risk=backrowRisk(enemyST,opp,profile);if(own.some(c=>visible(c)&&name(c)==='jinzo'))return 0;const atk=stat(a);const pressure=own.filter(c=>visible(c)&&c.position==='attack').length;let penalty=risk*(2+atk/500+Math.max(0,pressure-1)*1.25);if(!t&&atk>=opp.lifePoints)penalty*=.2;if(me.lifePoints<=atk)penalty+=risk*2;return penalty;}
function summonAdjustment(c,ctx){const {own,enemy,enemyST,me,opp,profile,tribute,setting}=ctx;if((profile.depth??4)<2)return 0;let s=0;const n=name(c),atk=stat(c),def=stat(c,'def');const attackers=own.filter(x=>visible(x)&&x.position==='attack');const strongest=Math.max(0,...enemy.map(t=>visible(t)?stat(t,t.position==='defense'?'def':'atk'):1800));const damage=attackers.reduce((a,x)=>a+stat(x),0);
 if(setting){if(flip.test(n))s+=3;if(/magician of faith/.test(n)&&!(me.graveyard||[]).some(x=>/spell/i.test(x.type||'')))s-=3;if(!own.length&&strongest>atk&&def>=strongest)s+=3;if(own.length>=2)s-=3;if(tribute)s-=5;}
 else {if(flip.test(n)&&atk<1500)s-=8;if(float.test(n)&&enemy.length)s+=2;if(!enemy.length&&damage>=opp.lifePoints&&own.length)s-=10;if(own.length>=2&&atk<=strongest&&enemy.length)s-=4;if(tribute&&own.length<=tribute&&atk<=strongest&&!/jinzo/.test(n))s-=8;if(/jinzo/.test(n))s+=enemyST.length*2;}
 // Hold redundant threats when already ahead; avoid feeding known mass removal.
 if(own.length>=2&&own.length>enemy.length&&damage>=3000&&opp.handCount!==0)s-=3+(own.length-2)*2;
 if(!setting&&me.lifePoints<=1800&&!own.length)s+=2;
 return s;}
function timingDelay(view,context={},rng=Math.random){const p=view?.ocgPrompt;if(!p)return 100;let base=240,spread=220;
 if(p.kind==='idle'||p.kind==='battlePrompt'){base=430;spread=480;}
 else if(p.kind==='chainPrompt'){base=p.forced?180:260;spread=p.forced?160:370;}
 else if(['selectCard','selectTribute','selectSum','selectUnselect','option','effectYesNo'].includes(p.kind)){base=300;spread=400;}
 else if(['place','selectPosition'].includes(p.kind)){base=120;spread=130;}
 if(context?.turn===view.turn&&context.steps>18){base*=.65;spread*=.65;}
 const desired=Math.round(base+spread*Math.max(0,Math.min(1,Number(rng())||0)));
 const remaining=view.duelClock?.remainingMs;return Number.isFinite(remaining)?Math.max(0,Math.min(desired,remaining-3000)):desired;}
module.exports={norm,stat,visible,flip,float,premium,continuousThreat,threat,sacrifice,handValue,backrowRisk,attackRisk,summonAdjustment,timingDelay};
