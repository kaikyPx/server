import type {PantheonClass,PantheonPlayer} from './types';
export function classRange(classes:PantheonClass[],c:PantheonClass){
 if(c.key==='king')return '300+ pontos · líder exclusivo';
 if(c.key==='beginner')return 'Até 19 pontos';
 if(c.key==='pharaoh')return '260+ pontos · exceto o Rei';
 return `${c.min} – ${(classes.find(x=>x.min>c.min)?.min||300)-1} pontos`;
}
export function winRate(p?:PantheonPlayer|null){
 const wins=p?.wins||0,total=wins+(p?.losses||0);
 return total?`${(100*wins/total).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})}%`:'—';
}
export function personalProgress(classes:PantheonClass[],me?:PantheonPlayer|null){
 const points=Math.max(0,me?.points||0);
 if(me?.class_key==='king')return {label:'Você ocupa o trono',detail:'Rei dos Jogos',value:1,max:1};
 const next=classes.find(c=>c.min>points&&c.key!=='beginner');
 if(!next||next.key==='king')return {label:'Requisito do trono · 300 pts',detail:points>=300?'Dispute a liderança':`Faltam ${300-points} pts`,value:Math.max(0,Math.min(300,points)),max:300};
 return {label:`Próxima meta: ${next.name}`,detail:`Faltam ${next.min-points} pts`,value:Math.max(0,Math.min(next.min,points)),max:next.min};
}
export function rankingPage(players:PantheonPlayer[],search:string,filter:string,requestedPage:number,pageSize=12){
 const term=search.trim().toLocaleLowerCase('pt-BR');
 const matches=players.filter(p=>(!filter||p.class_key===filter)&&(!term||p.username.toLocaleLowerCase('pt-BR').includes(term)));
 const pages=Math.max(1,Math.ceil(matches.length/pageSize)),page=Math.min(pages,Math.max(1,requestedPage)),start=(page-1)*pageSize;
 return {rows:matches.slice(start,start+pageSize),total:matches.length,pages,page,start};
}
