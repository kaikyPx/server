// Contract of the server's explicit public visual projection. No private card IDs.
import type { Seat, TileRef, View } from './model';
export type FieldRef={controller:Seat;location:4|8;sequence:number};
export type ChainMark={index:number;source:FieldRef|null;status:'activating'|'chained'|'solving'|'solved'|'negated'|'disabled'};
export type AttackMark={attacker:FieldRef;target:FieldRef|null;direct:boolean;defender:Seat};
export type FieldRelation={source:FieldRef;target:FieldRef;kind:'equip'|'target'};
export type VisualEvent=
 | {kind:'attackDisabled'}
 | {kind:'release';controller:Seat;card?:FieldRef}
 | {kind:'fieldDeparture';card:FieldRef;action:'destroy'|'release'|'other';destination:number;cause?:'battle'|'effect'|'other'}
 | {kind:'control';from:FieldRef;to:FieldRef}
 | {kind:'shuffle';pile:'deck'|'hand'|'extra'|'graveDeck';player:Seat}
 | {kind:'shuffleSet';slots:FieldRef[]}
 | {kind:'reverseDeck';reversed:boolean}
 | {kind:'missedEffect';player:Seat}
 | {kind:'chainEnd'}
 | {kind:'summon';method:'normal'|'special'|'flip';card:FieldRef|null}
 | {kind:'attack';attacker:FieldRef|null;target:FieldRef|null;direct:boolean;defender:Seat}
 | {kind:'target';cards:FieldRef[]}
 | {kind:'chain';index:number;status:ChainMark['status'];code?:number;controller?:Seat}
 | {kind:'random';action:'coin'|'dice';player:Seat;results:number[]}
 | {kind:'counter';action:'add'|'remove';card:FieldRef|null;counterType:number;count:number}
 | {kind:'declaration';action:'race'|'attribute'|'card'|'number'|'cardType';player:Seat;value:string}
 | {kind:'lp';action:'damage'|'recover'|'update'|'cost';player:Seat;amount:number};
export type VisualState={attack:AttackMark|null;targets:FieldRef[];graveTargets?:{controller:Seat;location:16;sequence:number}[];chains:ChainMark[];events:VisualEvent[];disabledMask?:number;relations?:FieldRelation[];deckReversed?:boolean;deckTopCodes?:[number|null,number|null]};
const same=(a:FieldRef|null|undefined,b:TileRef)=>!!a&&a.controller===b.controller&&a.location===b.location&&a.sequence===b.sequence;
export function markerClass(visual:VisualState|undefined,ref:TileRef):string{
 if(!visual)return '';
 return [same(visual.attack?.attacker,ref)?'md11-attacker':'',same(visual.attack?.target,ref)?'md11-attack-target':'',visual.targets.some(r=>same(r,ref))?'md11-effect-target':'',visual.chains.some(c=>same(c.source,ref)&&!['solved','disabled','negated'].includes(c.status))?'md11-chain-source':''].filter(Boolean).join(' ');
}
export function flashClass(events:VisualEvent[],ref:TileRef,seat:Seat):string{
 if(events.some(e=>e.kind==='attack'&&same(e.attacker,ref)))return ref.controller===seat?'md11-strike-up':'md11-strike-down';
 if(events.some(e=>e.kind==='summon'&&same(e.card,ref)))return 'md11-summon';
 if(events.some(e=>e.kind==='attack'&&same(e.target,ref)))return 'md11-hit';
 if(events.some(e=>e.kind==='target'&&e.cards.some(r=>same(r,ref))))return 'md11-target-pulse';
 return '';
}
// Resume, duplicate delivery and revision gaps never replay previous animations.
export function liveEvents(previous:View|null,next:View,resuming:boolean):VisualEvent[]{
 return !resuming&&previous?.id===next.id&&next.revision===previous.revision+1&&next.status!=='aborted'?next.visual?.events??[]:[];
}
export const chainLabels:Record<ChainMark['status'],string>={activating:'Ativando',chained:'Encadeado',solving:'Resolvendo',solved:'Resolvido',negated:'Ativação negada',disabled:'Efeito negado'};
export function eventLabel(e:VisualEvent,seat:Seat):string{
 switch(e.kind){
 case 'release':return 'Tributo realizado';
 case 'fieldDeparture':return e.action==='destroy'?'Carta destruída':e.action==='release'?'Tributo realizado':'Carta removida do campo';
 case 'control':return 'Controle alterado';
 case 'shuffle':return e.pile==='graveDeck'?'Deck e Cemitério trocados':'Embaralhamento';
 case 'shuffleSet':return 'Cartas baixadas embaralhadas';
 case 'reverseDeck':return e.reversed?'Decks invertidos':'Decks restaurados';
 case 'missedEffect':return 'Efeito perdeu o timing';
 case 'chainEnd':return 'Corrente encerrada';
 case 'summon':return `Invocação ${e.method==='normal'?'normal':e.method==='special'?'especial':'Flip'}`;
 case 'attackDisabled':return 'Ataque negado';
 case 'attack':return e.direct?'Ataque direto':'Ataque declarado';
 case 'target':return 'Alvo de efeito indicado';
 case 'chain':return `Elo ${e.index} · ${chainLabels[e.status]}`;
 case 'random':return `${e.player===seat?'Você':'Adversário'} · ${e.action==='coin'?'Moeda':'Dado'}: ${e.results.map(n=>e.action==='coin'?(n===1?'Cara':'Coroa'):String(n)).join(' · ')}`;
 case 'counter':return `${e.action==='add'?'+':'−'}${e.count} contador(es)`;
 case 'declaration':return 'Declaração confirmada';
 case 'lp':return `${e.player===seat?'Você':'Adversário'} · ${e.action==='recover'?'+':e.action==='damage'||e.action==='cost'?'−':'LP = '}${e.amount.toLocaleString('pt-BR')}${e.action==='cost'?' LP (custo)':' LP'}`;
 }
}
