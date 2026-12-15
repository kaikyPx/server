// Jogadas da mão que ocupam uma zona: zona automática (clique) e zonas aceitas no arrastar e soltar.
import type { DuelCard } from '@/features/duel/types/duel.types';
import { isFieldSpell, isMonster, isSpell } from '@/features/duel/utils/duelRules';
import { availableZones, tileChoices, type Action, type CardRef, type Prompt, type Seat, type Zone } from './model';
import type { OcgChoice } from './ocgActions';

const HAND = 2;
type Location = 4 | 8;

/** Onde a carta arrastada pode cair (a jogada em si é escolhida no menu depois de soltar). */
export type HandPlay = {
  action: Action;
  location: Location;
  /** Magia de Campo: só a zona de campo (sequência 5). */
  field: boolean;
  /** Invocação com tributo: a zona pode estar ocupada agora (o tributo a libera). */
  tribute: boolean;
};

/** Zona (monstro 4 · magia/armadilha 8) que uma jogada escolhida da mão vai pedir ao motor. */
export function placeLocation(choice: OcgChoice, card: Partial<DuelCard> | null): Location | null {
  const command = String(choice.action.command ?? '');
  const from = (choice.option?.card ?? choice.option)?.location;
  if (from !== HAND || !card) return null;
  if (command === 'summon' || command === 'setMonster' || command === 'specialSummon') return 4;
  if (isFieldSpell(card)) return null;
  if (command === 'setSpellTrap') return 8;
  if (command === 'activate' && !isMonster(card)) return 8;
  return null;
}

/**
 * Jogada de referência para o arrastar: define o tipo de zona que aceita a carta (monstro · magia/armadilha ·
 * campo). Ao soltar, o menu mostra todas as opções da carta, como no clique.
 */
export function handPlay(prompt: Prompt | null, ref: CardRef, card: Partial<DuelCard> | null): HandPlay | null {
  if (!prompt || prompt.kind !== 'idle' || !card || ref.location !== HAND) return null;
  const choices = tileChoices(prompt, ref);
  const by = (command: string) => choices.find((c) => c.action.command === command);
  if (isMonster(card)) {
    const choice = by('summon') ?? by('specialSummon') ?? by('setMonster');
    if (!choice) return null;
    // Com tributo possível, a zona pode estar ocupada agora (o tributo a libera).
    const tribute = Number(card.level ?? 0) >= 5 && Boolean(by('summon') ?? by('setMonster'));
    return { action: choice.action, location: 4, field: false, tribute };
  }
  const choice = isSpell(card) ? (by('activate') ?? by('setSpellTrap')) : (by('setSpellTrap') ?? by('activate'));
  if (!choice) return null;
  return { action: choice.action, location: 8, field: isFieldSpell(card), tribute: false };
}

/** A zona do próprio campo aceita a carta arrastada? */
export function dropAllowed(play: HandPlay, ref: CardRef, ownSeat: Seat, occupied: (ref: CardRef) => boolean): boolean {
  if (ref.controller !== ownSeat || ref.location !== play.location) return false;
  if (play.field) return ref.sequence === 5;
  if (ref.sequence > 4) return false;
  return play.tribute || !occupied(ref);
}

/** Zona livre mais à esquerda (sequência menor) do próprio campo que o motor oferece. */
export function leftmostZone(prompt: Prompt, ownSeat: Seat, location: Location): Zone | null {
  const zones = availableZones(prompt)
    .filter((z) => z.controller === ownSeat && z.location === location && z.sequence < 5)
    .sort((a, b) => a.sequence - b.sequence);
  return zones[0] ?? null;
}
