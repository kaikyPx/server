'use strict';
const DURATION_DAYS=30;
const PRIZE_BRACKETS=Object.freeze([
 ['1',1,1],['2',2,2],['3',3,3],['4',4,4],['5',5,5],
 ['6-10',6,10],['11-20',11,20],['21-50',21,50],['51-100',51,100],['101-150',101,150],['151-200',151,200]
].map(([code,from,to])=>Object.freeze({code,from,to})));
const THEMES=Object.freeze({
 arcane:{label:'Arcano',color:'#9e74f1'},dragons:{label:'Dragões',color:'#db773a'},
 shadow:{label:'Sombras',color:'#9254c5'},light:{label:'Luz',color:'#ebc967'},
 royal:{label:'Realeza',color:'#e8a74c'},storm:{label:'Tempestade',color:'#48b9d7'}
});
function resetForRating(_rating){return 0;}
function bracketForPosition(position){return PRIZE_BRACKETS.find(bracket=>Number(position)>=bracket.from&&Number(position)<=bracket.to)||null;}
function defaultPrizes(theme='arcane') {
 const amounts=[[10000,100],[7000,70],[5000,50],[3500,35],[2500,25],[2000,20],[1500,15],[1000,10],[700,7],[500,5],[300,3]];
 return PRIZE_BRACKETS.map((bracket,i)=>({...bracket,gold:amounts[i][0],diamonds:amounts[i][1],
 trophyTitle:`Troféu de temporada — ${bracket.code}º lugar`,trophyImageUrl:`/assets/trophies/season-${THEMES[theme]?theme:'arcane'}.svg`}));
}
function httpError(message,status=400){const e=new Error(message);e.status=status;return e;}
function validateSeasonInput(payload){
 const title=String(payload?.title||'').trim(),description=String(payload?.description||'').trim();
 const theme=String(payload?.theme||'arcane');
 if(title.length<3||title.length>100)throw httpError('O título deve ter entre 3 e 100 caracteres.');
 if(description.length>255)throw httpError('Descrição longa demais.');
 if(!Object.hasOwn(THEMES,theme))throw httpError('Tema inválido.');
 const values=payload?.prizes;
 if(!Array.isArray(values)||values.length!==PRIZE_BRACKETS.length)throw httpError('Configure todas as 11 faixas de premiação.');
 const seen=new Set();const prizes=values.map(row=>{
  const code=String(row?.code||'');const bracket=PRIZE_BRACKETS.find(item=>item.code===code);
  if(!bracket||seen.has(code))throw httpError('Faixa de premiação inválida ou repetida.');seen.add(code);
  const gold=Number(row.gold),diamonds=Number(row.diamonds);
  if(!Number.isSafeInteger(gold)||gold<0||gold>10_000_000||!Number.isSafeInteger(diamonds)||diamonds<0||diamonds>100_000)
   throw httpError('Valores de Ouro/Diamantes inválidos ou fora dos limites.');
  const trophyTitle=String(row.trophyTitle||'').trim();
  const trophyImageUrl=String(row.trophyImageUrl||`/assets/trophies/season-${theme}.svg`).trim();
  if(!trophyTitle||trophyTitle.length>120)throw httpError('Cada faixa precisa de um nome de troféu (até 120 caracteres).');
  if(trophyImageUrl.length>500||!/^\/(?:assets\/trophies\/[a-zA-Z0-9_-]+\.(?:svg|png|webp)|uploads\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp))$/.test(trophyImageUrl)||trophyImageUrl.includes('..'))
   throw httpError('Imagem de troféu inválida. Use /assets/trophies/ ou uma imagem enviada em /uploads/.');
  return {...bracket,gold,diamonds,trophyTitle,trophyImageUrl};
 });
 return {title,description,theme,prizes:PRIZE_BRACKETS.map(b=>prizes.find(p=>p.code===b.code))};
}
module.exports={DURATION_DAYS,THEMES,PRIZE_BRACKETS,resetForRating,bracketForPosition,defaultPrizes,validateSeasonInput,httpError};
