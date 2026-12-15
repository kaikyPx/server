export const GAME_ICONS = {
  home: '/assets/game-icons/inicio.webp',
  inicio: '/assets/game-icons/inicio.webp',
  decks: '/assets/game-icons/decks.webp',
  inventario: '/assets/game-icons/inventario.webp',
  loja: '/assets/game-icons/loja.webp',
  diamantes: '/assets/game-icons/diamantes.webp',
  duelo: '/assets/game-icons/duelo.webp',
  ranking: '/assets/game-icons/ranking.webp',
  torneios: '/assets/game-icons/torneios.webp',
  clans: '/assets/game-icons/clas.webp',
  clas: '/assets/game-icons/clas.webp',
  chat: '/assets/game-icons/chat.webp',
  missoes: '/assets/game-icons/missoes.webp',
  pantheon: '/assets/game-icons/pantheon.svg',
  passe: '/assets/game-icons/passe.svg',
  recompensas: '/assets/game-icons/recompensas.svg',
  perfil: '/assets/game-icons/perfil.webp',
  ouro: '/assets/game-icons/ouro.webp',
  chips: '/assets/game-icons/chips.webp',
} as const;

export type GameIconKey = keyof typeof GAME_ICONS;
