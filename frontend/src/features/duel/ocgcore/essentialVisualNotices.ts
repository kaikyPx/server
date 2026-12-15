import type { VisualEvent } from './visual';
export type EssentialVisualNotice={tone:'negated'|'neutral'|'gold'|'resolved';title:string;detail:string};
/** Only explicit events; never display PV notices or infer effects from balances. */
export function essentialVisualNotices(events:VisualEvent[],ownSeat:number):EssentialVisualNotice[]{
 const out:EssentialVisualNotice[]=[];
 const links=new Map<number,number>();
 const who=(seat:number)=>seat===ownSeat?'Você':'Adversário';
 const add=(n:EssentialVisualNotice)=>{if(!out.some(x=>x.title===n.title&&x.detail===n.detail))out.push(n);};
 for(const e of events){
  if(e.kind==='attackDisabled')add({tone:'negated',title:'ATAQUE NEGADO',detail:'Ataque interrompido'});
  else if(e.kind==='chain'){
   if(e.status==='activating')links.delete(e.index);
   if(!['solving','solved','negated','disabled'].includes(e.status))continue;
   const old=links.get(e.index);
   if(old!==undefined&&out[old]?.tone==='negated'&&(e.status==='solved'||e.status==='solving'))continue;
   const n:EssentialVisualNotice={tone:e.status==='negated'||e.status==='disabled'?'negated':e.status==='solved'?'resolved':'gold',title:e.status==='negated'?'ATIVAÇÃO NEGADA':e.status==='disabled'?'EFEITO NEGADO':e.status==='solved'?'ELO RESOLVIDO':'RESOLVENDO ELO',detail:`Elo ${e.index}`};
   if(old!==undefined)out[old]=n;else{links.set(e.index,out.length);out.push(n);}
  }else if(e.kind==='chainEnd'){links.clear();}
  else if(e.kind==='shuffle')add({tone:'neutral',title:({deck:'DECK EMBARALHADO',hand:'MÃO EMBARALHADA',extra:'EXTRA DECK EMBARALHADO',graveDeck:'TROCA DECK / CEMITÉRIO'})[e.pile],detail:who(e.player)});
  else if(e.kind==='shuffleSet')add({tone:'neutral',title:'CARTAS BAIXADAS EMBARALHADAS',detail:'Campo reorganizado'});
  else if(e.kind==='reverseDeck')add({tone:'gold',title:e.reversed?'DECKS INVERTIDOS':'DECKS RESTAURADOS',detail:'Ambos os duelistas'});
  else if(e.kind==='control')add({tone:'gold',title:'CONTROLE ALTERADO',detail:who(e.to.controller)});
  else if(e.kind==='release')add({tone:'gold',title:'TRIBUTO REALIZADO',detail:who(e.controller)});
  else if(e.kind==='fieldDeparture'&&e.action==='destroy')add({tone:'negated',title:e.cause==='effect'?'DESTRUÍDA POR EFEITO':e.cause==='battle'?'DESTRUÍDA EM BATALHA':'CARTA DESTRUÍDA',detail:who(e.card.controller)});
  else if(e.kind==='missedEffect'&&e.player===ownSeat)add({tone:'neutral',title:'EFEITO PERDEU O TIMING',detail:'O momento de ativação passou'});
 }
 return out.slice(-8);
}
