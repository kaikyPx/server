'use strict';

// Conteúdo editorial da página inicial. Só listar aqui mudanças já entregues;
// itens futuros são sinalizados como planejamento e nunca recebem datas presumidas.
const HOME_NEWS = Object.freeze([
  Object.freeze({ id: 'pharaohs-servant-reveal-01553', version: '0.15.53', category: 'Regras de duelo', tag: 'PSV · REVELAÇÃO E DEFESA', icon: '✦', featured: true,
    title: 'Pharaoh’s Servant: revelação de mãos e defesa aberta',
    description: 'The Eye of Truth e Respect Play revelam mãos somente aos duelistas permitidos. Light of Intervention muda as regras de Colocação e de efeitos que viram monstros para baixo, inclusive Spear Cretin.',
    date: '2026-11-01' }),
  Object.freeze({ id: 'pharaohs-servant-umi-01552', version: '0.15.52', category: 'Regras de duelo', tag: 'PSV · FAMÍLIA UMI', icon: '✦', featured: true,
    title: 'Pharaoh’s Servant: Fisherman e Deepsea Warrior protegidos por Umi',
    description: 'Com Umi ativo, ambos ignoram Magias e The Legendary Fisherman não pode ser selecionado para ataques; o combate direto e Skill Drain respeitam essas regras.',
    date: '2026-11-01' }),
  Object.freeze({ id: 'pharaohs-servant-equip-01551', version: '0.15.51', category: 'Regras de duelo', tag: 'PSV · NOVA FAMÍLIA', icon: '✦', featured: true,
    title: 'Pharaoh’s Servant: 7 Completed, Gearfried e Mirror Wall',
    description: 'Nova família validada: escolha de ATK ou DEF para equipamentos, destruição automática de equipamentos em Gearfried e redução de ATK por Mirror Wall com manutenção na Fase de Preparação.',
    date: '2026-11-01' }),
  Object.freeze({ id: 'pharaohs-servant-continuous-01550', version: '0.15.50', category: 'Regras de duelo', tag: 'PSV · NOVOS EFEITOS', icon: '✦', featured: true,
    title: 'Três novas cartas PSV com efeitos contínuos',
    description: 'Solemn Wishes, Burning Land e Minor Goblin Official foram adicionadas com regras de compra, efeitos na Fase de Preparação, validação de LP e interação com Jinzo. Outras cartas ainda aguardam testes antes de serem liberadas.' }),
  Object.freeze({ id: 'pharaohs-servant-01549', version: '0.15.49', category: 'Loja', tag: 'NOVA COLEÇÃO PSV', icon: '✦', featured: false,
    title: "Pharaoh’s Servant estreia com novas famílias de efeitos",
    description: 'O conjunto de 105 cartas foi catalogado, com booster próprio e mecânicas de Jinzo, Ceasefire, Gravity Bind, Limiter Removal e outras cartas validadas. Cartas ainda sem regras completas permanecem bloqueadas até a próxima implementação.' }),
  Object.freeze({ id: 'tournament-pack-2-01548', version: '0.15.48', category: 'Loja', tag: 'NOVA COLEÇÃO TP2', icon: '♛', featured: false,
    title: 'Tournament Pack: 2nd Season chega à Arena',
    description: '30 cartas históricas, 3 por booster e compra por Chips de Torneio. Inclui Morphing Jar, Dragon Seeker, duas novas Invocações-Ritual e uma nova Fusão. Mecânicas testadas antes da liberação.' }),
  Object.freeze({ id: 'booster-art-01547', version: '0.15.47', category: 'Loja', tag: 'ARTES DOS BOOSTERS', icon: '✦', featured: false, title: 'Quatro boosters com capas ilustradas na Loja e nos resgates', description: 'Legend of Blue Eyes, Metal Raiders, Spell Ruler e Tournament Pack agora usam capas próprias na Loja, nos detalhes, na abertura e nas recompensas. A vitrine ganhou artes maiores e destaque para cartas reais dos packs.' }),
  Object.freeze({ id: 'daily-reward-experience-01546', version: '0.15.46', category: 'Economia', tag: 'RECOMPENSAS DE LOGIN', icon: '✦', featured: false, title: '30 dias de prêmios com revelação animada de boosters', description: 'O calendário agora mostra cada prêmio ilustrado. Dias com booster entregam somente o pacote; nos demais há 3.000 Ouro, e nos marcos especiais também Diamantes. O resgate revela os prêmios e permite abrir o booster animado.' }),
  Object.freeze({
    id: 'dual-currency-market', version: '0.15.10', category: 'Economia',
    tag: 'MERCADO', icon: '◆', featured: false,
    title: 'Ouro e Diamantes chegam ao Mercado',
    description: 'A loja aceita Ouro ou Diamantes. Pacotes de Diamantes são confirmados pela equipe e o calendário de login concede bônus em dias especiais.'
  }),
  Object.freeze({
    id: 'ranking-fixed-points', version: '0.15.08', category: 'Ranking',
    tag: 'NOVA CLASSIFICAÇÃO', icon: '♛', featured: false,
    title: 'A escadaria dos campeões ganhou regras fixas.',
    description: 'A página competitiva foi redesenhada com Hall dos Imortais, patentes e progresso. Cada vitória ranqueada concede +30 pontos e cada derrota desconta 20, sem variação pelo rating do oponente.'
  }),
  Object.freeze({
    id: 'collection-archive', version: '0.15.06', category: 'Coleção',
    tag: 'NOVA EXPERIÊNCIA', icon: '▤', featured: false,
    title: 'Seu acervo ganhou um novo santuário.',
    description: 'A Coleção agora apresenta cartas completas em uma galeria responsiva. Abra o dossiê de cada carta para consultar atributos, raridade, descrição e cópias que você possui.'
  }),
  Object.freeze({
    id: 'homepage-newsroom', version: '0.15.07', category: 'Portal do jogo',
    tag: 'CENTRAL DO JOGO', icon: '𓂀', featured: false,
    title: 'As novidades do MetaDuel reunidas em um só lugar.',
    description: 'A página inicial agora concentra atualizações entregues, boosters ativos, resumo da banlist aplicada aos decks e próximos conteúdos em avaliação.'
  }),
  Object.freeze({
    id: 'mobile-arena-hud', version: '0.15.05', category: 'Arena',
    tag: 'QUALIDADE DE VIDA', icon: '⚔', featured: false,
    title: 'Leitura mais limpa na arena mobile.',
    description: 'O visor textual das fases foi compactado para preservar o nome e os pontos de vida do adversário, sem deslocar os controles de fase.'
  }),
  Object.freeze({
    id: 'private-duel-prompts', version: '0.15.03', category: 'Regras de duelo',
    tag: 'FLUXO DE RESPOSTAS', icon: '◉', featured: false,
    title: 'Todas as escolhas privadas respeitam a visão do campo.',
    description: 'Enquanto o adversário escolhe custos, alvos, cartas ou respostas, o outro jogador vê apenas o aviso compacto de espera e continua acompanhando a arena.'
  }),
  Object.freeze({
    id: 'private-activation-costs', version: '0.15.02', category: 'Interface de duelo',
    tag: 'JANELAS DE ATIVAÇÃO', icon: '✦', featured: false,
    title: 'Seleção de custos com privacidade preservada.',
    description: 'A escolha de custos continua disponível para quem está ativando a carta, sem revelar as opções privadas ao oponente.'
  }),
  Object.freeze({
    id: 'quick-spell-and-wait', version: '0.15.01', category: 'Regras de duelo',
    tag: 'ATUALIZAÇÃO DE REGRAS', icon: '✧', featured: false,
    title: 'Mais possibilidades de resposta durante a batalha.',
    description: 'Magias Rápidas e Armadilhas colocadas anteriormente podem ser ativadas na Fase de Batalha quando as condições de jogo são atendidas.'
  })
]);

const HOME_ROADMAP = Object.freeze([
  Object.freeze({
    id: 'themed-boosters', icon: '▧', category: 'COLEÇÕES', status: 'Em planejamento',
    title: 'Novos boosters temáticos',
    description: 'Novas seleções de cartas, identidades visuais próprias e pools de raridade para ampliar as opções de coleção.'
  }),
  Object.freeze({
    id: 'classic-card-pool', icon: '▤', category: 'CATÁLOGO', status: 'Em planejamento',
    title: 'Expansão do catálogo clássico',
    description: 'Ampliação gradual do acervo jogável, com validação de cartas, interações e efeitos antes da liberação.'
  }),
  Object.freeze({
    id: 'competitive-cycles', icon: '♛', category: 'COMPETITIVO', status: 'Em estudo',
    title: 'Novos ciclos e eventos',
    description: 'Evolução de torneios, formatos competitivos e recompensas para movimentar a arena.'
  }),
  Object.freeze({
    id: 'format-balance', icon: '𓂀', category: 'BALANCEAMENTO', status: 'Revisão contínua',
    title: 'Revisões de formato e banlist',
    description: 'A lista de cópias e a legalidade dos decks continuam sendo acompanhadas conforme o formato ativo do MetaDuel.'
  })
]);

module.exports = { HOME_NEWS, HOME_ROADMAP };
