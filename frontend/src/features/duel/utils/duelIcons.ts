/**
 * Ícones do duelo (public/assets/icons). Versões de 128 px: aparecem entre 18 e 64 px na tela e
 * continuam nítidos em telas de alta densidade. As de 256 px ficam só onde o ícone é grande
 * (Jokenpô e busca de partida).
 */
const ACTIONS = '/assets/icons/duel-actions';
const ARENA = '/assets/icons/duel-arena';
const COMPETITIVE = '/assets/icons/competitive';

export const DUEL_ACTION_ICONS = {
  attack: `${ACTIONS}/atacar.webp`,
  activateFieldEffect: `${ACTIONS}/ativar-efeito-campo.webp`,
  activateHandMonsterEffect: `${ACTIONS}/ativar-efeito-monstro-mao.webp`,
  activateSpellTrap: `${ACTIONS}/ativar-magia-armadilha.webp`,
  activateHandSpell: `${ACTIONS}/ativar-magia-mao.webp`,
  setSpellTrap: `${ACTIONS}/baixar-magia-armadilha.webp`,
  flipSummon: `${ACTIONS}/flip-summon.webp`,
  summonAttack: `${ACTIONS}/invocacao-ataque.webp`,
  summonDefense: `${ACTIONS}/invocacao-defesa.webp`,
  specialSummon: `${ACTIONS}/invocacao-especial.webp`,
  fusionSummon: `${ACTIONS}/invocacao-fusao.webp`,
  ritualSummon: `${ACTIONS}/invocacao-ritual.webp`,
  changePosition: `${ACTIONS}/mudar-posicao.webp`,
} as const;

export const DUEL_ARENA_ICONS = {
  searching: `${ARENA}/256/buscando-partida.webp`,
  graveyard: `${ARENA}/cemiterio.webp`,
  dice: `${ARENA}/dado.webp`,
  deck: `${ARENA}/deck.webp`,
  visualEffects: `${ARENA}/efeitos-visuais.webp`,
  extraDeck: `${ARENA}/extra-deck.webp`,
  phase: `${ARENA}/indicador-fase.webp`,
  cardInfo: `${ARENA}/info-carta.webp`,
  coin: `${ARENA}/moeda.webp`,
  musicOn: `${ARENA}/musica-ligada.webp`,
  musicOff: `${ARENA}/musica-muda.webp`,
  clock: `${ARENA}/relogio.webp`,
  soundOn: `${ARENA}/som-ligado.webp`,
  soundOff: `${ARENA}/som-mudo.webp`,
  fullscreen: `${ARENA}/tela-cheia.webp`,
  banished: `${ARENA}/zona-banidas.webp`,
  fieldZone: `${ARENA}/zona-magia-campo.webp`,
  rock: `${ARENA}/256/pedra.webp`,
  paper: `${ARENA}/256/papel.webp`,
  scissors: `${ARENA}/256/tesoura.webp`,
} as const;

export const COMPETITIVE_ICONS = {
  calendar: `${COMPETITIVE}/calendario.webp`,
  checkIn: `${COMPETITIVE}/check-in.webp`,
  history: `${COMPETITIVE}/historico.webp`,
  rules: `${COMPETITIVE}/regulamento.webp`,
  streak: `${COMPETITIVE}/sequencia.webp`,
} as const;

export type DuelActionIcon = keyof typeof DUEL_ACTION_ICONS;
