import type { FieldRef, VisualEvent } from './visual';
/** No animation follows a hidden card identity; only affected public zones. */
export function movementTargets(events:VisualEvent[],ownSeat:number):string[]{
 const side=(seat:number)=>seat===ownSeat?'own':'opponent';
 const field=(r:FieldRef)=>r.location===8&&r.sequence===5?`#${side(r.controller)}-field-zone`:`#${side(r.controller)}-${r.location===4?'monsters':'spells'} .zone:nth-child(${r.sequence+1})`;
 const out=new Set<string>();
 for(const e of events){
  if(e.kind==='shuffle'){
   const s=side(e.player);
   if(e.pile==='hand')out.add(s==='own'?'#own-hand':'#opponent-hand-backs');
   else if(e.pile==='graveDeck'){out.add(`#${s}-deck-zone`);out.add(`#${s}-grave-zone`);}
   else out.add(`#${s}-${e.pile}-zone`);
  }else if(e.kind==='shuffleSet')e.slots.forEach(r=>out.add(field(r)));
  else if(e.kind==='reverseDeck'){out.add('#own-deck-zone');out.add('#opponent-deck-zone');}
  else if(e.kind==='control'){out.add(field(e.from));out.add(field(e.to));}
 }
 return [...out].slice(0,16);
}
export function pulseCoreMovements(board:HTMLElement|null,events:VisualEvent[],ownSeat:number){
 if(!board||typeof window==='undefined'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const selector of movementTargets(events,ownSeat)){
  const el=board.querySelector<HTMLElement>(selector);if(!el||typeof el.animate!=='function')continue;
  el.animate([{filter:'brightness(1)'},{filter:'brightness(1.45)',outline:'2px solid #e5b95d',outlineOffset:'-2px'},{filter:'brightness(1)'}],{duration:560,easing:'ease-out'});
  // Animate only the artwork/wrapper, never a clickable zone or a hidden identity.
  if(events.some(e=>e.kind==='shuffle'||e.kind==='shuffleSet'||e.kind==='reverseDeck')){const art=el.querySelector<HTMLElement>('.arena-zone-art, .zone-card-back, img');if(art&&typeof art.animate==='function')art.animate([{translate:'0 0'},{translate:'-3px 0'},{translate:'3px 0'},{translate:'-2px 0'},{translate:'0 0'}],{duration:460,easing:'ease-out'});}
 }
}
