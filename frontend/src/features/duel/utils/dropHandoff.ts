// Passagem de bastão entre o arrastar (carta pousada na zona) e a animação de chegada ao campo.
// Enquanto o servidor responde, a carta fica parada na zona; quando o estado chega, a animação
// de chegada parte dali (sem voltar à mão nem voar de novo).

export type DropBox = { x: number; y: number; w: number; h: number };
type Handoff = { box: DropBox; ghost: HTMLElement; timer: number | null; onExpire: () => void };

let pending: Handoff | null = null;

/** Prazo para o estado chegar; depois disso a carta pousada some e a da mão volta. */
const HOLD_MS = 1600;

/** Sem prazo (timed=false) enquanto o jogador escolhe a jogada no menu; armDrop() liga o prazo ao enviar. */
export function holdDrop(box: DropBox, ghost: HTMLElement, onExpire: () => void, timed = true) {
  releaseDrop(true);
  const timer = timed ? window.setTimeout(() => releaseDrop(true), HOLD_MS) : null;
  pending = { box, ghost, timer, onExpire };
}

/** Jogada enviada: a carta pousada passa a esperar o estado do duelo (com prazo). */
export function armDrop() {
  if (!pending || pending.timer !== null) return;
  pending.timer = window.setTimeout(() => releaseDrop(true), HOLD_MS);
}

export const hasDrop = () => pending !== null;

/** Usado pela animação de chegada: devolve onde a carta está pousada e retira o fantasma. */
export function takeDrop(): DropBox | null {
  const h = pending;
  if (!h) return null;
  pending = null;
  if (h.timer !== null) window.clearTimeout(h.timer);
  h.ghost.remove();
  h.onExpire();
  return h.box;
}

/** Desiste da carta pousada (prazo vencido ou novo arrasto). */
export function releaseDrop(fade: boolean) {
  const h = pending;
  if (!h) return;
  pending = null;
  if (h.timer !== null) window.clearTimeout(h.timer);
  h.onExpire();
  if (!fade) return h.ghost.remove();
  const anim = h.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
  anim.onfinish = () => h.ghost.remove();
}
