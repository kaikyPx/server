import type { VisualState } from './visual';
// Browser-side contract: only projected server snapshots, never native buffers.
export type Seat = 0 | 1;
export type Card = { code:number; sequence?:number; position?:number; faceUp?:boolean; attack?:number; defense?:number; level?:number; rank?:number; link?:number; materialCount?:number; counters?:{type:number;count:number}[] };
export type Player = {seat:Seat;lp:number;counts:{deck:number;hand:number;grave:number;banished:number;extra:number;extraFaceUp:number};zones:Record<'hand'|'monsters'|'spells'|'grave'|'banished'|'extra',(Card|null)[]>};
export type Option = {code:number;controller?:Seat;location?:number;sequence?:number;description?:string;label?:string;release?:number;parameter?:number;available?:number;direct?:boolean;card?:{controller:Seat;location:number;sequence?:number}|null};
export type Prompt = {kind:string;player:Seat;[key:string]:unknown};
export type DuelClock={seat:Seat;kind:'turn'|'response';remainingMs:number;turnRemainingMs:number};
export type View = {id:string;revision:number;seat:Seat;status:'waiting'|'finished'|'aborted';turn:number;turnPlayer:Seat|null;phase:number|null;clock?:DuelClock;waitingFor:Seat|null;prompt:Prompt|null;field:{chainCount:number;players:Player[]}|null;outcome:{winner:Seat|2;reason:number}|null;visual?:VisualState};
export type Action = {kind:string;[key:string]:unknown};
export type Zone = {controller:Seat;location:4|8;sequence:number};
export const commandLabels:Record<string,string>={summon:'Invocar normal',specialSummon:'Invocar especial',reposition:'Mudar posição / Flip',setMonster:'Baixar monstro',setSpellTrap:'Baixar magia/armadilha',activate:'Ativar efeito',attack:'Atacar',battle:'Fase de batalha',main2:'Fase principal 2',end:'Encerrar turno'};
export const phaseNames:Record<number,string>={1:'Compra',2:'Preparação',4:'Principal 1',8:'Início da batalha',16:'Batalha',32:'Dano',64:'Cálculo de dano',128:'Fase de batalha',256:'Principal 2',512:'Final'};
export function options(p:Prompt,key:string):Option[]{return Array.isArray(p[key])?p[key] as Option[]:[];}
export function commandChoices(p:Prompt){const lists=p.kind==='idle'?['summon','specialSummon','reposition','setMonster','setSpellTrap','activate']:p.kind==='battlePrompt'?['activate','attack']:[];const flags=p.kind==='idle'?['battle','end']:p.kind==='battlePrompt'?['main2','end']:[];return [...lists.flatMap(command=>options(p,command).map((option,index)=>({option,action:{kind:p.kind,command,index},label:commandLabels[command]!}))),...flags.filter(command=>p[command]===true).map(command=>({option:null,action:{kind:p.kind,command},label:commandLabels[command]!}))];}
export function availableZones(p:Prompt):Zone[]{if(p.kind!=='place'&&p.kind!=='selectDisabledField')return [];const mask=Number(p.mask)>>>0;const out:Zone[]=[];for(const controller of [0,1] as const)for(const location of [4,8] as const)for(let sequence=0;sequence<(location===4?7:8);sequence++){const bit=(1<<((controller===p.player?0:16)+(location===4?0:8)+sequence))>>>0;if(!(mask&bit))out.push({controller,location,sequence});}return out;}
export function zoneKey(z:Zone){return `${z.controller}:${z.location}:${z.sequence}`;}
export function canAct(v:View|null,connected:boolean,pending:boolean){return !!(v&&connected&&!pending&&v.status==='waiting'&&v.waitingFor===v.seat&&v.prompt?.player===v.seat);}
export function acceptView(previous:View|null,next:View){return previous?.id===next.id&&next.revision<previous.revision?previous:next;}
export function visibleCodes(v:View|null):number[]{if(!v)return [];const result=new Set<number>();const add=(code:unknown)=>{if(typeof code==='number'&&Number.isSafeInteger(code)&&code>0)result.add(code);};for(const player of v.field?.players??[])for(const cards of Object.values(player.zones))for(const c of cards)add(c?.code);const p=v.prompt;if(p&&p.player===v.seat){add(p.code);for(const key of ['summon','specialSummon','reposition','setMonster','setSpellTrap','activate','attack','options','cards','mandatory','selected','selectable'])for(const c of options(p,key))add(c?.code);}return [...result].sort((a,b)=>a-b);}
export function selectionAllowed(p:Prompt,indices:number[]){const list=options(p,'cards');if(new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=list.length))return false;const min=Number(p.min),max=Number(p.max);if(p.kind==='selectSum'&&p.mode==='atLeast')return true;const total=p.kind==='selectTribute'?indices.reduce((n,i)=>n+(list[i]?.release??0),0):indices.length;return total>=min&&indices.length<=max;}

// Match physical slots, not card names: identical copies must retain their own indices.
export type TileRef={controller:Seat;location:2|4|8;sequence:number};
export type CardRef={controller:Seat;location:number;sequence:number};
export function tileKey(ref:TileRef){return `${ref.controller}:${ref.location}:${ref.sequence}`;}
export function tileChoices(p:Prompt|null,ref:CardRef):{option:Option|null;action:Action;label:string}[]{
  if(!p)return [];
  const matches=(o:Option)=>{const r=o.card??o;return r.controller===ref.controller&&r.location===ref.location&&r.sequence===ref.sequence;};
  if(p.kind==='idle'||p.kind==='battlePrompt')return commandChoices(p).filter(c=>c.option&&matches(c.option));
  if(p.kind==='chainPrompt')return options(p,'options').flatMap((option,index)=>matches(option)?[{option,action:{kind:p.kind,index},label:'Ativar efeito'}]:[]);
  if(p.kind==='selectCard'&&Number(p.min)===1&&Number(p.max)===1)return options(p,'cards').flatMap((option,index)=>matches(option)?[{option,action:{kind:p.kind,indices:[index]},label:'Selecionar carta'}]:[]);
  if(p.kind==='selectUnselect'){
    const selectable=options(p,'selectable');
    return [...selectable.flatMap((option,index)=>matches(option)?[{option,action:{kind:p.kind,index},label:'Selecionar'}]:[]),...options(p,'selected').flatMap((option,index)=>matches(option)?[{option,action:{kind:p.kind,index:selectable.length+index},label:'Remover da seleção'}]:[])];
  }
  if((p.kind==='place'||p.kind==='selectDisabledField')&&Number(p.count)===1&&ref.location!==2){
    const z=availableZones(p).find(z=>zoneKey(z)===`${ref.controller}:${ref.location}:${ref.sequence}`);
    return z?[{option:null,action:{kind:p.kind,zones:[z]},label:'Confirmar zona'}]:[];
  }
  return [];
}
export function cardArtPath(code:number|undefined):string|null{return typeof code==='number'&&Number.isSafeInteger(code)&&code>0&&code<=0xffffffff?`/card-images/${code}.jpg`:null;}
export function cardPose(card:Card|null,location:number){return {back:!card?.code||([4,8,32].includes(location)&&!!((card.position??0)&10)),defense:location===4&&!!((card?.position??0)&12)};}
// Each shared extra zone has two logical references, mirrored across the board.
export function extraZonePair(seat:Seat,index:0|1):[TileRef,TileRef]{return [{controller:seat,location:4,sequence:5+index},{controller:seat===0?1:0,location:4,sequence:6-index}];}

// Never infer eligible targets from visible cards: only the private prompt is authoritative.
export function fieldDecision(p:Prompt|null,rendered:CardRef[]):boolean {
  if(!p)return false;
  if(p.kind==='place'&&Number(p.count)===1){const zones=availableZones(p);return zones.length>0&&zones.every(z=>rendered.some(r=>r.controller===z.controller&&r.location===z.location&&r.sequence===z.sequence));}
  if(p.kind==='selectCard'&&p.purpose==='attackTarget'&&Number(p.min)===1&&Number(p.max)===1){const cards=options(p,'cards');return cards.length>0&&cards.every(o=>{const r=o.card??o;return r.location===4&&rendered.some(t=>t.controller===r.controller&&t.location===r.location&&t.sequence===r.sequence);});}
  // A single card on the field (effect target, destruction, etc.) is picked straight on the board.
  if(p.kind==='selectCard'&&Number(p.min)===1&&Number(p.max)===1)return allOnBoard(options(p,'cards'),rendered);
  return false;
}
const isRendered=(r:{controller?:Seat;location?:number;sequence?:number},rendered:CardRef[])=>rendered.some(t=>t.controller===r.controller&&t.location===r.location&&t.sequence===r.sequence);
function allOnBoard(list:Option[],rendered:CardRef[]){return list.length>0&&list.every(o=>isRendered(o.card??o,rendered));}
/** Multi-card choices (tributes, several targets) that can be toggled on the board, with a confirm button. */
export function boardPick(p:Prompt|null,rendered:CardRef[]):boolean{
  if(!p||(p.kind!=='selectCard'&&p.kind!=='selectTribute'))return false;
  if(p.kind==='selectCard'&&Number(p.min)===1&&Number(p.max)===1)return false;
  return allOnBoard(options(p,'cards'),rendered);
}
/** Index of the prompt option that sits in this board slot, or -1. */
export function pickIndexAt(p:Prompt|null,ref:CardRef):number{
  if(!p)return -1;
  return options(p,'cards').findIndex(o=>{const r=o.card??o;return r.controller===ref.controller&&r.location===ref.location&&r.sequence===ref.sequence;});
}
/** Progress of a board pick: tributes count their release value, other choices count cards. */
export function pickProgress(p:Prompt,picked:number[]){
  const list=options(p,'cards');const min=Number(p.min),max=Number(p.max);
  const done=p.kind==='selectTribute'?picked.reduce((n,i)=>n+(list[i]?.release??1),0):picked.length;
  return {done,min,max,ready:selectionAllowed(p,picked)};
}
export function handPlayable(p:Prompt|null,ref:CardRef){return tileChoices(p,ref).some(c=>['summon','specialSummon','activate','setMonster','setSpellTrap'].includes(String(c.action.command)));}
export function choiceArt(code:number|undefined,names:Record<number,{imageUrl:string|null}>):string {
  return typeof code==='number'&&Number.isSafeInteger(code)&&code>0&&code<=0xffffffff?names[code]?.imageUrl||`/api/deck-share-art/${code}`:'/assets/cards/metaduel-card-back.svg';
}
export function shouldShowOpponentWait(isMyTurn:boolean,active:boolean,hasPrompt:boolean,waitingId:number|null|undefined,viewerId:number){return active&&isMyTurn&&!hasPrompt&&waitingId!=null&&Number(waitingId)!==Number(viewerId);}

// Local token artwork is a terminal fallback; a failed fallback never loops.
export function applyArtFallback(img:{src:string},fallback?:string){
  if(fallback&&!img.src.endsWith(fallback))img.src=fallback;
}
