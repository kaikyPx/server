'use strict';

// Registro explícito de efeitos implementados. Nunca execute o texto da descrição de uma carta.
// IDs são os IDs numéricos da API YGOPRODeck; nomes também cobrem traduções comuns.
function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

// A API de cartas costuma manter atributo/raça em inglês, mas alguns catálogos
// importados armazenam os rótulos localizados. Canonicalizamos antes de validar
// efeitos que dependem desses campos (Magias de Campo e Equipamentos).
const RACE_ALIASES = Object.freeze({
  fiend: ['fiend', 'demon', 'demons', 'demonio', 'demonios', 'demônio', 'demônios'],
  spellcaster: ['spellcaster', 'spell casters', 'spell caster', 'mago', 'magos', 'maga', 'magas'],
  fairy: ['fairy', 'fairies', 'fada', 'fadas', 'anjo', 'anjos'],
  beast: ['beast', 'beasts', 'besta', 'bestas'],
  insect: ['insect', 'insects', 'inseto', 'insetos'],
  plant: ['plant', 'plants', 'planta', 'plantas'],
  dragon: ['dragon', 'dragons', 'dragao', 'dragoes'],
  thunder: ['thunder', 'trovão', 'trovões', 'trovao', 'trovoes'],
  'winged beast': ['winged beast', 'winged beasts', 'besta alada', 'bestas aladas'],
  warrior: ['warrior', 'warriors', 'guerreiro', 'guerreiros'],
  'beast warrior': ['beast warrior', 'beast-warrior', 'besta guerreira', 'besta-guerreira', 'bestas guerreiras'],
  aqua: ['aqua', 'aquatic', 'aquatico', 'aquatica', 'aquaticos', 'aquaticas'],
  fish: ['fish', 'peixe', 'peixes'],
  'sea serpent': ['sea serpent', 'serpente marinha', 'serpentes marinhas'],
  dinosaur: ['dinosaur', 'dinossauro', 'dinossauros'],
  zombie: ['zombie', 'zombies', 'zumbi', 'zumbis', 'morto vivo', 'mortos vivos'],
  rock: ['rock', 'rocks', 'rocha', 'rochas', 'pedra', 'pedras'],
  machine: ['machine', 'machines', 'maquina', 'maquinas'],
  warrior: ['warrior', 'warriors', 'guerreiro', 'guerreiros']
});
const ATTRIBUTE_ALIASES = Object.freeze({
  dark: ['dark', 'darkness', 'trevas', 'treva', 'escuridao', 'obscuridade', 'tenebres', 'finsternis', 'ténèbres'],
  light: ['light', 'luz', 'luminosidade', 'lumiere', 'licht'],
  earth: ['earth', 'terra', 'tierra', 'erde'],
  water: ['water', 'agua', 'water'],
  fire: ['fire', 'fogo', 'fuego', 'feuer'],
  wind: ['wind', 'vento', 'viento', 'wind'],
  divine: ['divine', 'divino', 'divina', 'divinidad']
});
function aliasMap(groups, transform = normalize) {
  const map = new Map();
  for (const [canonical, aliases] of Object.entries(groups)) {
    map.set(transform(canonical), canonical);
    for (const alias of aliases) map.set(transform(alias), canonical);
  }
  return map;
}
const raceAliasMap = aliasMap(RACE_ALIASES, value => normalize(value).replace(/-/g, ' '));
const attributeAliasMap = aliasMap(ATTRIBUTE_ALIASES);
function normalizeRace(value) {
  const key = normalize(value).replace(/-/g, ' ');
  return raceAliasMap.get(key) || key;
}
function normalizeAttribute(value) {
  const key = normalize(value);
  return attributeAliasMap.get(key) || key;
}

const definitions = [
  // LON 0.16.91: banimento substitutivo e possessao pelo Equipamento de Necrofear.
  {key:'dark_necrofear',ids:['31829185'],names:['dark necrofear','necrofear das trevas'],kind:'monster',speed:1,timing:'none',target:'none',triggerOnly:true,
    description:'Nao pode ser Invocado Normalmente. Bana 3 Demonios do seu Cemiterio para Invocar da mao. Se destruido por carta do oponente enquanto monstro sob seu controle, equipe-se a um monstro rival na Fase Final e controle-o.'},
  {key:'spirit_elimination',ids:['69832741'],names:['spirit elimination','eliminacao espiritual'],kind:'spell',speed:1,timing:'main',target:'none',
    description:'Ate o fim deste turno, bana monstros que voce controla no lugar de monstros de Cemiterios para pagar os custos ou resolver efeitos de banimento.'},
  // LON 0.16.90: FLIP de materiais de Fusão, e revelação/ativação forçada de Armadilhas.
  {key:'supply',ids:['44072894'],names:['supply','suprimento'],kind:'monster',speed:1,timing:'flip',target:'none',triggerOnly:true,
    description:'VIRE: devolva para sua mão 2 materiais que foram enviados ao Cemitério por uma Invocação-Fusão.'},
  {key:'bait_doll',ids:['07165085'],names:['bait doll','boneca isca','boneco isca'],kind:'spell',speed:1,timing:'main',target:'setSpellTrap',
    description:'Revele 1 Magia/Armadilha baixada; se for Armadilha, force sua ativação; destrua caso o momento seja ilegal. Embaralhe esta Magia no Deck.'},
  // LON 01689: condição de vitória FINAL. Spirit Message nunca é ativável manualmente.
  {key:'destiny_board',ids:['94212438'],names:['destiny board','tabua do destino','tábua do destino'],
    kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'A cada Fase Final adversária, coloque I, N, A e L, nessa ordem, da mão ou Deck. Com as quatro mensagens no campo, vença o Duelo.'},
  {key:'spirit_message_i',ids:['31893528'],names:['spirit message i','mensagem do espirito i'],kind:'spell',speed:1,timing:'none',target:'none',continuous:true,triggerOnly:true,
    description:'Só pode ser colocado no campo pelo efeito de Destiny Board.'},
  {key:'spirit_message_n',ids:['67287533'],names:['spirit message n','mensagem do espirito n'],kind:'spell',speed:1,timing:'none',target:'none',continuous:true,triggerOnly:true,
    description:'Só pode ser colocado no campo pelo efeito de Destiny Board.'},
  {key:'spirit_message_a',ids:['94772232'],names:['spirit message a','mensagem do espirito a'],kind:'spell',speed:1,timing:'none',target:'none',continuous:true,triggerOnly:true,
    description:'Só pode ser colocado no campo pelo efeito de Destiny Board.'},
  {key:'spirit_message_l',ids:['30170981'],names:['spirit message l','mensagem do espirito l'],kind:'spell',speed:1,timing:'none',target:'none',continuous:true,triggerOnly:true,
    description:'Só pode ser colocado no campo pelo efeito de Destiny Board.'},
  // LON 0.16.87 — Fusão: Portal de Fusão e Desfusão (carta de Velocidade 2).
  // LON 0.16.88 — Invocacao-Especial, Fusão temporária e compra ao reviver.
  {key:'card_of_safe_return',ids:['57953380'],names:['card of safe return','cartas do retorno seguro','carta do retorno seguro'],
    kind:'spell',speed:1,timing:'main',target:'none',continuous:true,
    description:'Quando monstros sao Invocados por Invocacao-Especial do seu proprio Cemiterio, fora da Etapa de Dano, pode comprar 1 carta por evento.'},
  {key:'summoner_of_illusions',ids:['14644902'],names:['summoner of illusions','invocador de ilusoes','invocador de ilusões'],
    kind:'monster',speed:1,timing:'flip',target:'none',triggerOnly:true,
    description:'VIRE: ofereca 1 outro monstro como Tributo, Invoque 1 Monstro de Fusao do Extra Deck e destrua-o ao fim deste turno.'},
  {key:'fusion_gate',ids:['33550694'],names:['fusion gate','portal de fusao','portal de fusão'],kind:'spell',speed:1,timing:'main',target:'none',continuous:true,
    description:'Campo: o duelista ativo pode Invocar por Fusao do Extra Deck banindo os materiais mencionados, da mao ou campo.'},
  {key:'de_fusion',ids:['95286165'],names:['de-fusion','de fusion','desfusao','desfusão'],kind:'spell',speed:2,quick:true,timing:'any',target:'fusionMonster',
    description:'Devolva 1 Monstro de Fusao ao Extra Deck; se todos os materiais usados na Invocacao-Fusao estiverem em seu Cemiterio, pode Invocar todos.'},
  // LON 01685: familia de sorte/selecoes com resultado privado pelo servidor.
  {key:'fairy_box',ids:['21598948'],names:['fairy box','caixa fada'],kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'Quando o adversario ataca, declare Cara/Coroa; a moeda pode tornar o ATK do atacante 0 ate o fim da Batalha. Pague 500 PV na Preparacao ou destrua a carta.'},
  {key:'chosen_one',ids:['21888494'],names:['chosen one','o escolhido'],kind:'spell',speed:1,timing:'main',target:'none',
    description:'Escolha 1 Monstro e 2 outras cartas nao-Monstro da mao. Uma das 3 e sorteada: se o Monstro for sorteado, Invoque-o e envie as outras ao Cemiterio; senao, envie todas.'},
  // LON 01684: armadilha continua — dado na Preparacao do controlador.
  {key:'blind_destruction',ids:['32015116'],names:['blind destruction','destruicao cega','destruição cega'],
    kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'Uma vez na Fase de Preparacao propria, lance 1 dado. Destrua monstros face-up de Nivel igual ao resultado (6: Nivel 6 ou mais) em ambos os campos.'},
  // LON 01669 — efeitos de Cemitério: banimento com Nível igual e Magias enviadas pelo oponente.
  // LON 01674: criacao de Fichas de Limo na Preparacao e trava de Invocacao.
  {key:'jam_breeding_machine',ids:['21770260'],names:['jam breeding machine','maquina de reproducao de geleia','máquina de reprodução de geleia'],kind:'spell',speed:1,timing:'main',target:'none',continuous:true,
    description:'Uma vez por Fase de Preparacao propria, Invoca 1 Ficha de Limo em Ataque; o controlador so pode Invocar Fichas de Limo, mas ainda pode Baixar monstros.'},
  // LON 01673: redirecionamento de ataques e retorno diferido do Cemiterio.
  {key:'dreamsprite',ids:['08687195'],names:['dreamsprite','duende do sonho'],kind:'monster',speed:1,timing:'battleRedirect',target:'none',triggerOnly:true,
    description:'Quando atacada, redireciona obrigatoriamente o ataque para outro monstro de seu controlador, entao calcula dano.'},
  {key:'jam_defender',ids:['21558682'],names:['jam defender','defensor da geleia'],kind:'trap',speed:2,quick:true,timing:'attack',target:'lonRevivalJam',continuous:true,
    description:'Quando um monstro rival atacar um de seus monstros, escolha um Revival Jam que controla para mudar o alvo do ataque.'},
  {key:'revival_jam',ids:['31709826'],names:['revival jam','geleia renascida'],kind:'monster',speed:1,timing:'battleDestroyed',target:'none',triggerOnly:true,
    description:'Destruido em batalha e enviado ao Cemiterio: pode pagar 1000 PV para Invocar esta carta em Defesa na sua proxima Preparacao.'},
  // LON 01672: Armadilhas de resposta, alvos de Magia e troca obrigatoria de atacante.
  {key:'riryoku_field',ids:['70344351'],names:['riryoku field','campo riryoku'],kind:'trap',speed:3,timing:'negate',target:'context',
    description:'Quando uma Magia escolher exatamente 1 monstro no campo como alvo: negue a ativacao e destrua a Magia.'},
  {key:'dark_spirit_of_the_silent',ids:['93599951'],names:['dark spirit of the silent','espirito negro do silencio'],kind:'trap',speed:2,timing:'attack',target:'lonOtherAttacker',
    description:'Quando monstro adversario declarar ataque: negue aquele ataque e escolha outro monstro face-up adversario para atacar em seu lugar.'},
  {key:'maryokutai',ids:['71466592'],names:['maryokutai'],kind:'monster',speed:2,quick:true,timing:'negate',target:'context',cost:'tributeSelf',
    description:'No turno adversario, quando uma Magia for ativada: ofereca Maryokutai como Tributo para negar a ativacao e destruir a Magia.'},
  {key:'mask_of_restrict',ids:['29549364'],names:['mask of restrict','mascara da restricao','máscara da restrição'],kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'Enquanto esta Armadilha Continua estiver ativa, nenhum jogador pode oferecer cards como Tributo.'},
  {key:'the_last_warrior_from_another_planet',ids:['86099788'],names:['the last warrior from another planet','o ultimo guerreiro de outro planeta','o último guerreiro de outro planeta'],kind:'monster',speed:1,timing:'specialSummon',target:'none',continuous:true,triggerOnly:true,
    description:'Quando Invocado por Invocacao-Especial, destroi todos os outros monstros do controlador; enquanto face-up, nenhum jogador pode Invocar monstros.'},
  {key:'gilasaurus',ids:['45894482'],names:['gilasaurus','gilassauro'],kind:'monster',speed:1,timing:'specialSummon',target:'none',triggerOnly:true,
    description:'Pode ser Invocado por Invocacao-Especial da mao. Se Invocado assim, o adversario pode Invocar 1 monstro do proprio Cemiterio por Invocacao-Especial.'},
  {key:'jowgen_the_spiritualist',ids:['41855169'],names:['jowgen the spiritualist','jowgen o espiritualista'],kind:'monster',speed:1,timing:'main',target:'none',continuous:true,
    description:'Descarta aleatoriamente 1 carta da mao como custo para destruir todos os monstros Invocados por Invocacao-Especial. Face-up, impede Invocacoes-Especiais de ambos.'},
  {key:'skull_lair',ids:['06733059'],names:['skull lair','covil de caveiras'],kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'Ative a Armadilha Contínua. Depois, você pode banir do seu Cemitério uma quantidade de monstros exatamente igual ao Nível de um monstro face-up para destruí-lo; o custo é pago na ativação do efeito.'},
  {key:'fairy_guardian',ids:['22419772'],names:['fairy guardian','fada guardia'],kind:'monster',speed:1,timing:'main',target:'lonOpponentSentSpell',cost:'tributeSelf',
    description:'Ofereça esta carta face-up como Tributo para colocar no fundo do seu Deck 1 Magia enviada ao seu Cemitério por um efeito do oponente neste turno.'},
  // LON 01668: banimento de monstros do Cemiterio e bloqueio global rival.
  {key:'bazoo_the_soul_eater',ids:['40133511'],names:['bazoo the soul-eater','bazoo o comedor de almas'],kind:'monster',speed:1,timing:'main',target:'none',
   description:'Uma vez por turno, bana de 1 a 3 monstros do seu Cemiterio. Bazoo ganha 300 ATK por monstro ate o fim do turno seguinte do adversario.'},
  {key:'kycoo_the_ghost_destroyer',ids:['88240808'],names:['kycoo the ghost destroyer','kycoo o destruidor de fantasmas'],kind:'monster',speed:1,timing:'battleDamage',target:'none',triggerOnly:true,continuous:true,
   description:'Ao causar dano de batalha, pode banir ate 2 monstros do Cemiterio rival. O adversario nao pode banir cartas de nenhum Cemiterio enquanto este monstro estiver face-up.'},
  // LON 0.16.67: familia de monstros destruidos em batalha neste turno.
  { key:'lady_panther', ids:['38480590'], names:['lady panther'], kind:'monster', speed:1, timing:'main', target:'ownBattleDestroyedMonster', cost:'tributeSelf',
    description:'Ofereça esta carta face-up como Tributo e devolva ao topo do Deck 1 monstro seu destruído em batalha neste turno.' },
  { key:'crimson_sentry', ids:['28358902'], names:['crimson sentry'], kind:'monster', speed:1, timing:'main', target:'ownBattleDestroyedMonster', cost:'tributeSelf',
    description:'Ofereça esta carta face-up como Tributo e devolva ao fundo do Deck 1 monstro seu destruído em batalha neste turno.' },
  { key:'the_forgiving_maiden', ids:['84080938'], names:['the forgiving maiden'], kind:'monster', speed:1, timing:'main', target:'ownBattleDestroyedMonster', cost:'tributeSelf',
    description:'Ofereça esta carta face-up como Tributo e recupere para a mão 1 monstro seu destruído em batalha neste turno.' },
  { key:'return_of_the_doomed', ids:['19827717'], names:['return of the doomed'], kind:'spell', speed:1, timing:'main', target:'ownBattleDestroyedMonster',
    description:'Descarte um Monstro da mão; na Fase Final, devolva à mão o monstro seu escolhido, destruído e enviado ao Cemitério em batalha neste turno, se permanecer lá.' },
  // LON v0.16.65 — Virar: retorno de duas Magias/Armadilhas; Magia: retorno de banidos.
  { key:'tornado_bird', ids:['71283180'], names:['tornado bird'], kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: devolva exatamente 2 Magias/Armadilhas do campo para as maos dos respectivos donos. Com menos de duas, nao ativa.' },
  { key:'miracle_dig', ids:['06343408'], names:['miracle dig','escavacao milagrosa'], kind:'spell', speed:1, timing:'main', target:'ownBanishedMonstersTriple',
    description:'Se pelo menos 5 dos seus monstros estiverem banidos, escolha exatamente 3 deles e devolva-os ao Cemiterio de seus donos.' },
  // LON 0.16.64: espíritos de fase adversária. A seleção opcional é atendida no servidor.
  { key:'aqua_spirit', ids:['40916023'], names:['aqua spirit'], kind:'monster', speed:1, timing:'opponentStandby', target:'opponentMonster', triggerOnly:true,
    description:'Da mão, bane 1 monstro ÁGUA do próprio Cemitério para Invocar. Uma vez por turno, na Preparação adversária, pode mudar a posição de 1 monstro adversário face-up e impedir outras mudanças de posição desse alvo durante o turno.' },
  { key:'garuda_the_wind_spirit', ids:['12800777'], names:['garuda the wind spirit','garuda o espirito do vento'], kind:'monster', speed:1, timing:'opponentEnd', target:'opponentMonster', triggerOnly:true,
    description:'Da mão, bane 1 monstro VENTO do próprio Cemitério para Invocar. Uma vez por turno, na Fase Final adversária, pode mudar a posição de 1 monstro adversário face-up.' },
  // LON 0.16.63: espíritos de Atributo, com custos de banimento dedicados.
  { key:'spirit_of_flames', ids:['13522325'], names:['spirit of flames'], kind:'monster', speed:1, timing:'specialSummon', target:'none', triggerOnly:true, continuous:true,
    description:'Não pode ser Invocado Normalmente nem Baixado. Invocação-Especial da mão banindo 1 monstro(s) FIRE do Cemitério. Ganha 300 ATK durante sua própria Battle Phase.' },
  { key:'the_rock_spirit', ids:['76305638'], names:['the rock spirit'], kind:'monster', speed:1, timing:'specialSummon', target:'none', triggerOnly:true, continuous:true,
    description:'Não pode ser Invocado Normalmente nem Baixado. Invocação-Especial da mão banindo 1 monstro(s) EARTH do Cemitério. Ganha 300 ATK durante a Battle Phase do oponente.' },
  { key:'soul_of_purity_and_light', ids:['77527210'], names:['soul of purity and light'], kind:'monster', speed:1, timing:'specialSummon', target:'none', triggerOnly:true, continuous:true,
    description:'Não pode ser Invocado Normalmente nem Baixado. Invocação-Especial da mão banindo 2 monstro(s) LIGHT do Cemitério. Enquanto estiver com a face para cima, monstros do oponente perdem 300 ATK durante a Battle Phase dele.' },
  // LON 0.16.66: manutenção obrigatória e Equipamento com declaração de Atributo.
  { key:'the_unfriendly_amazon', ids:['65475294'], names:['the unfriendly amazon','a amazona hostil'], kind:'monster', speed:1, timing:'standby', target:'none', continuous:true, triggerOnly:true,
    description:'Em cada Preparação própria, oferecer outro monstro seu como Tributo; caso contrário, destruir esta carta.' },
  { key:'scroll_of_bewitchment', ids:['10352095'], names:['scroll of bewitchment','pergaminho do feitico'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'Ao ativar, declarar um Atributo; o monstro equipado se torna desse Atributo enquanto o efeito estiver válido.' },
  // LON 0.16.62: reacao a batalha e supressao de Equipamentos.
  { key:'deal_of_phantom', ids:['69122763'], names:['deal of phantom'], kind:'trap', speed:2, timing:'any', target:'monster',
    description:'Selecione 1 monstro face-up. Ele ganha 100 ATK por monstro no Cemitério do controlador desta Armadilha, até o fim do turno.' },
  { key:'destruction_punch', ids:['5616412'], names:['destruction punch'], kind:'trap', speed:2, timing:'attack', target:'context',
    description:'Se um monstro rival atacar seu monstro em Defesa com DEF maior que o ATK dele, destrua o atacante ao fim da Etapa de Dano, com cálculo de dano normal.' },
  { key:'the_emperors_holiday', ids:['68400115'], names:["the emperor's holiday",'the emperors holiday'], kind:'trap', speed:2, timing:'any', target:'none', continuous:true,
    description:'Enquanto esta Armadilha permanecer ativa, nega efeitos de todos os Equipamentos no campo.' },
  // LON v0.16.60: efeitos de Virar, efeitos de combate/Invocação e Magia Contínua vinculada.
  { key:'lady_assailant_of_flames', ids:['90147755'], names:['lady assailant of flames'], kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: bana as 3 cartas do topo do próprio Deck para causar 800 de dano ao oponente.' },
  { key:'fire_sorcerer', ids:['27132350'], names:['fire sorcerer'], kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: bana duas cartas aleatórias da própria mão e cause 800 de dano ao oponente.' },
  { key:'nuvia_the_wicked', ids:['12953226'], names:['nuvia the wicked'], kind:'monster', speed:1, timing:'continuous', target:'none', continuous:true, triggerOnly:true,
    description:'Se Invocado Normalmente face-up, é destruído. Perde 200 ATK para cada monstro controlado pelo oponente.' },
  { key:'zombyra_the_dark', ids:['88472456'], names:['zombyra the dark'], kind:'monster', speed:1, timing:'continuous', target:'none', continuous:true, triggerOnly:true,
    description:'Não pode atacar diretamente; ao destruir um monstro em batalha, perde permanentemente 200 ATK enquanto estiver no campo.' },
  { key:'mask_of_dispel', ids:['20765952'], names:['mask of dispel'], kind:'spell', speed:1, timing:'main', target:'faceUpSpell', continuous:true,
    description:'Selecione uma Magia face-up; o controlador dela sofre 500 de dano em cada Preparação de quem controla Mask of Dispel. Esta carta é destruída se o alvo deixar o campo.' },
  // LON 0.16.59 — Tributos, Armadilhas Contínuas e retorno de S/T.
  { key:'hysteric_fairy', ids:['21297224'], names:['hysteric fairy','fada histerica'], kind:'monster', speed:1, timing:'main', target:'none',
    description:'Ofereça 2 monstros seus como Tributo para recuperar 1000 PV; não possui limite de uma ativação por turno.' },
  { key:'amazoness_archer', ids:['91869203'], names:['amazoness archer','amazon archer','arqueira amazoness'], kind:'monster', speed:1, timing:'main', target:'none',
    description:'Ofereça 2 monstros seus como Tributo para causar 1200 de dano ao adversário.' },
  { key:'royal_command', ids:['33950246'], names:['royal command','comando real'], kind:'trap', speed:2, timing:'any', target:'none', continuous:true,
    description:'Efeitos de monstros Virar não podem ser ativados e seus efeitos ficam negados enquanto esta Armadilha estiver ativa.' },
  { key:'tornado_wall', ids:['18605135'], names:['tornado wall','barreira tornado'], kind:'trap', speed:2, timing:'any', target:'none', continuous:true,
    description:'Ative apenas com Umi no campo. Enquanto Umi estiver ativo, seu controlador não recebe dano de batalha; sem Umi, destrua esta carta.' },
  { key:'spiritualism', ids:['15866454'], names:['spiritualism','espiritualismo'], kind:'spell', speed:1, timing:'main', target:'opponentSpellTrap',
    description:'Devolva 1 Magia/Armadilha rival à mão do dono. Ativação e efeito não podem ser negados.' },

  // LON 0.16.86 — Equipamentos temporizados e redistribuição de Equipamentos.
  { key:'ekibyo_drakmord', ids:['69954399'], names:['ekibyo drakmord'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'O monstro equipado não pode atacar. Ao final do segundo turno posterior do controlador do monstro, destrua-o e devolva esta Magia à mão do dono.' },
  { key:'collected_power', ids:['07565547'], names:['collected power','poder acumulado'], kind:'trap', speed:2, timing:'any', target:'monster',
    description:'Selecione 1 monstro face-up e transfira todos os Equipamentos no campo a ele; destrua Equipamentos que não possam equipá-lo.' },
  // LON 0.16.58 — Equipamentos e Armadilhas contínuas (famílias validadas).
  { key:'mask_of_brutality', ids:['82432018'], names:['mask of brutality','mascara da brutalidade'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'Monstro equipado +1000 ATK/-1000 DEF. Durante sua Preparação, pague 1000 PV ou destrua a Magia.' },
  { key:'mask_of_the_accursed', ids:['56948373'], names:['mask of the accursed','mascara dos amaldicoados'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'Monstro equipado não pode atacar. Em cada Preparação do controlador da Magia, cause 500 de dano ao controlador do monstro.' },
  { key:'dragonic_attack', ids:['32437102'], names:['dragonic attack','ataque draconico'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, race:'warrior', continuous:true,
    description:'Equipe a Guerreiro; passa a ser Dragão e ganha 500 ATK/DEF.' },
  { key:'cyclon_laser', ids:['05494820'], names:['cyclon laser','laser cyclon'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, race:'machine', continuous:true,
    description:'Equipe somente a Gradius; concede +300 ATK e dano perfurante em Defesa.' },
  { key:'graverobbers_retribution', ids:['33737664'], names:["graverobber's retribution",'graverobbers retribution'], kind:'trap', speed:2, timing:'any', target:'none', continuous:true,
    description:'Em cada Preparação do controlador, cause 100 de dano por monstro do adversário banido.' },
  // LON 0.16.54 — família de recuperação de PV e gatilho reativo.
  { key:'cure_mermaid', ids:['85802526'], names:['cure mermaid','sereia curandeira'], kind:'monster', speed:1, timing:'standby', target:'none', continuous:true, triggerOnly:true,
    description:'Durante cada Fase de Preparação do controlador, se estiver com a face para cima, ganha 800 PV.' },
  { key:'spirit_of_the_breeze', ids:['53530069'], names:['spirit of the breeze'], kind:'monster', speed:1, timing:'standby', target:'none', continuous:true, triggerOnly:true,
    description:'Durante a Preparação do controlador, se estiver face-up em Ataque, ganha 1000 PV.' },
  { key:'dancing_fairy', ids:['90925163'], names:['dancing fairy','fada dancarina'], kind:'monster', speed:1, timing:'standby', target:'none', continuous:true, triggerOnly:true,
    description:'Durante a Preparação do controlador, se estiver face-up em Defesa, ganha 1000 PV.' },
  { key:'darklord_marie', ids:['57579381'], names:['darklord marie','marie the fallen one','senhora obscura maria'], kind:'monster', speed:1, timing:'standby', target:'none', triggerOnly:true,
    description:'Uma vez na Preparação do controlador, se estiver no Cemitério, ganha 200 PV.' },
  { key:'fire_princess', ids:['64752646'], names:['fire princess','princesa de fogo'], kind:'monster', speed:1, timing:'continuous', target:'none', continuous:true, triggerOnly:true,
    description:'Cada evento de recuperação de PV do controlador causa 500 de dano ao oponente, enquanto estiver face-up.' },
  // LON 0.16.54 — Equipamento de Guerreiro com debuff global e Magia Rápida.
  { key:'lightning_blade', ids:['55226821'], names:['lightning blade','lamina relampago'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, race:'warrior', continuous:true,
    description:'Equipe a um Guerreiro; ele ganha 800 ATK e todos os monstros ÁGUA perdem 500 ATK enquanto a Magia estiver ativa.' },
  { key:'offerings_to_the_doomed', ids:['19230407'], names:['offerings to the doomed','oferenda dos condenados'], kind:'spell', speed:2, quick:true, timing:'main', target:'monster',
    description:'Escolha um monstro face-up; destrua-o e pule sua próxima Fase de Compra.' },
  // LON: Magias de Equipamento com bônus dinâmicos conforme o campo do controlador da Magia.
  { key:'mage_power', ids:['83746708'], names:['mage power','poder de mago'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'O monstro equipado ganha 500 ATK/DEF por Magia/Armadilha que você controla, incluindo esta carta.' },
  { key:'united_we_stand', ids:['56747793'], names:['united we stand','unidos venceremos'], kind:'spell', speed:1, timing:'main', target:'monster', equip:true, continuous:true,
    description:'O monstro equipado ganha 800 ATK/DEF por monstro com a face para cima que você controla.' },
  // LON v0.16.53: efeitos agrupados por compra, contínuos e modificadores de combate.
  { key:'jar_of_greed', ids:['83968380'], names:['jar of greed','jarro da ganancia'],
    kind:'trap', speed:2, timing:'any', target:'none', description:'Compre 1 carta.' },
  { key:'infinite_cards', ids:['94163677'], names:['infinite cards','cartas infinitas'],
    kind:'spell', speed:1, timing:'main', target:'none', continuous:true,
    description:'Os jogadores não têm limite de cartas na mão enquanto esta carta permanecer no campo.' },
  { key:'the_dark_door', ids:['30606547'], names:['the dark door','a porta escura'],
    kind:'spell', speed:1, timing:'main', target:'none', continuous:true,
    description:'Cada jogador só pode atacar com 1 monstro durante sua Fase de Batalha.' },
  { key:'vengeful_bog_spirit', ids:['95220856'], names:['vengeful bog spirit','espirito vingativo do pantano'],
    kind:'spell', speed:1, timing:'main', target:'none', continuous:true,
    description:'Monstros não podem atacar no turno em que foram Invocados.' },
  { key:'mask_of_weakness', ids:['57882509'], names:['mask of weakness','mascara da fraqueza'],
    kind:'trap', speed:2, timing:'attack', target:'context',
    description:'Quando um monstro do oponente atacar, aquele monstro perde 700 ATK até o final do turno.' },
  // 0.16.50 — O Dragão Alado de Rá: Invocação de 3 Tributos, pagamento opcional de PV e destruição com alvo.
  { key:'the_winged_dragon_of_ra', ids:['10000010'], names:['the winged dragon of ra','o dragao alado de ra'],
    kind:'monster', speed:1, timing:'main', target:'anyMonster', cost:'pay1000',
    description:'Não pode ser Invocado por Invocação-Especial. Requer 3 Tributos para Invocação-Normal (não pode ser Baixado). Sua Invocação-Normal não pode ser negada nem respondida. Quando Invocado Normalmente, você pode pagar PV até restarem 100 e ganhar ATK/DEF iguais ao total pago. Você pode pagar 1000 PV e escolher 1 monstro no campo para destruí-lo.' },
  // 0.16.49 — Obelisco: 3 Tributos, proteção contra alvos e custo de 2 monstros.
  { key:'obelisk_the_tormentor', ids:['10000000'], names:['obelisk the tormentor','obelisco, o atormentador'],
    kind:'monster', speed:1, timing:'main', target:'none',
    description:'Requer 3 Tributos para Invocação Normal e não pode ser Baixado. A Invocação Normal não pode ser negada nem respondida. Nenhum jogador pode escolher este monstro como alvo de efeitos. Quando Invocado por Invocação-Especial, vai ao Cemitério na Fase Final. Você pode oferecer 2 monstros como Tributo para destruir todos os monstros adversários; Obelisco não pode atacar no turno em que ativa esse efeito.' },
  // 0.16.47 — Deus Egípcio: contínuo, gatilho na Invocação rival e efeito da Fase Final.
  { key:'slifer_the_sky_dragon', ids:['10000020'], names:['slifer the sky dragon','slifer, o dragao celeste'],
    kind:'monster', speed:1, timing:'continuous', target:'none', continuous:true, triggerOnly:true,
    perHandCardBonus:1000, description:'Requer 3 Tributos para Invocar Normalmente (não pode ser Baixado). Sua Invocação Normal não pode ser negada e não permite ativar cartas ou efeitos em resposta. Ganha 1000 ATK/DEF por carta na sua mão. Ao Invocar monstros em Ataque no campo rival, esses monstros perdem 2000 ATK; se o ATK virar 0 como resultado, são destruídos. Se foi Invocado por Invocação-Especial, é enviado ao Cemitério na Fase Final.' },
  // Dark Duel Stories (DDS): cartas exclusivas da loja avulsa.
  { key: 'salamandra', ids: ['32268901'], names: ['salamandra'], kind: 'spell', speed: 1, timing: 'main',
    target: 'monster', attribute: 'FIRE', equip: true, continuous: true,
    description: 'Equipe somente a um monstro FOGO; ele ganha 700 ATK.' },
  { key: 'acid_trap_hole', ids: ['41356845'], names: ['acid trap hole', 'buraco armadilha acido', 'buraco armadilha ácido'],
    kind: 'trap', speed: 2, timing: 'any', target: 'faceDownDefenseMonster',
    description: 'Escolha 1 monstro em Defesa com a face para baixo; vire-o, destrua se DEF ≤ 2000 ou devolva-o com a face para baixo se DEF > 2000.' },
  // Starter Deck Joey — duas cartas cuja lógica não existia no motor.
  { key:'penguin_soldier', ids:['93920745'], names:['penguin soldier','soldado pinguim'],
    kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: você pode escolher até 2 monstros no campo e devolvê-los à mão de seus donos.' },
  { key:'scapegoat', ids:['73915051'], names:['scapegoat','bode expiatorio'],
    kind:'spell', speed:2, quick:true, timing:'any', target:'none',
    description:'Invoque 4 Fichas de Ovelha (Besta/TERRA/Nível 1/0/0) em Defesa; não podem ser tributadas para Invocação-Tributo. Não pode Invocar outros monstros neste turno (Colocar Normalmente é permitido).' },
  // PSV v0.15.78 — devolução coletiva e camuflagem temporária na batalha.
  { key:'major_riot', ids:['9074847'], names:['major riot','grande motim'], kind:'trap', speed:2, timing:'any', target:'none',
    description:'Após monstro seu voltar à mão por efeito adversário, devolva os monstros dos campos à mão e cada jogador Invoca em Defesa face-down tantos monstros quantos retornaram à própria mão.' },
  { key:'magical_hats', ids:['81210420'], names:['magical hats','chapeus magicos','chapéus mágicos'], kind:'trap', speed:2, timing:'any', target:'ownMonster',
    description:'Na Battle Phase adversária, coloque 2 Magias/Armadilhas de seu Deck como monstros 0/0 face-down em Defesa e embaralhe com um monstro seu; destrua os falsos no fim da fase.' },
  // PSV 0.15.76: Flip que contamina Deck rival; Fusão com absorção e restrição global.
  { key:'prohibition', ids:['43711255'], names:['prohibition','proibicao','proibição'], kind:'spell', speed:1, timing:'main', target:'none', continuous:true,
    description:'Declare 1 nome de carta; cartas com esse nome não podem ser usadas, exceto as que já estavam no campo.' },
  { key:'shift', ids:['59560625'], names:['shift','mudanca de alvo'], kind:'trap', speed:2, timing:'any', target:'psvShiftTarget',
    description:'Quando o oponente mira exatamente 1 monstro seu com um ataque ou Magia/Armadilha, escolha outro alvo legal seu para redirecionar.' },
  { key:'parasite_paracide', ids:['27911549'], names:['parasite paracide','parasita paracide'], kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: embaralhe esta carta face-up no Deck rival; ao ser comprada dali, Invoque em Defesa, cause 1000 de dano a quem comprou e torne os monstros controlados por ele Insetos.' },
  { key:'thousand_eyes_restrict', ids:['63519819'], names:['thousand-eyes restrict','thousand eyes restrict','restricao dos mil olhos'], kind:'monster', speed:1, timing:'main', target:'opponentMonster',
    description:'Outros monstros não atacam nem mudam de posição. Uma vez por turno equipe 1 monstro rival; copie ATK/DEF e destrua o equipado no lugar desta carta em batalha.' },
  { key:'graverobber', ids:['61705417'], names:['graverobber','ladrao de tumulos'], kind:'trap', speed:2, timing:'any', target:'opponentGraveyardSpell',
    description:'Selecione 1 Magia do Cemitério adversário; pode ativá-la como se estivesse em sua mão neste turno, sofrendo 2000 de dano ao ativá-la.' },
  // PSV v0.15.75: reciclagem simultânea do campo e escavação dos dois Decks.
  { key:'morphing_jar_2', ids:['79106360'], names:['morphing jar #2','jarro da metamorfose #2'], kind:'monster', speed:1, timing:'flip', target:'none', triggerOnly:true,
    description:'VIRE: devolva monstros do campo aos respectivos Decks. Escave a quantidade devolvida a cada Deck Principal, Invoque os monstros de Nível até 4 virados para baixo em Defesa, envie os restantes ao Cemitério.' },
  // PSV 0.15.74: resposta ao descarte e parasita que se torna Equipamento após ataque.
  { key:'forced_requisition', ids:['74923978'], names:['forced requisition','requisicao forcada'], kind:'trap', speed:2,
    timing:'handDiscard', target:'none', continuous:true,
    description:'Ative após descartar da mão. Em descartes posteriores do controlador, o adversário descarta a mesma quantidade.' },
  { key:'kiseitai', ids:['4266839'], names:['kiseitai'], kind:'monster', speed:1,
    timing:'battleDefend', target:'none', triggerOnly:true,
    description:'Se atacado virado para baixo em Defesa, vira Equipamento do atacante sem cálculo de dano; nas Preparações do atacante seu dono recupera metade do ATK atual.' },
  // PSV v0.15.73 — gatilhos legítimos de compra e envio de monstros ao Cemitério.
  { key:'appropriate', ids:['48539234'], names:['appropriate','apropriacao'], kind:'trap', speed:2,
    timing:'outsideDraw', target:'none', continuous:true,
    description:'Ative quando o adversário comprar fora da Draw Phase; nas próximas compras dele fora da Draw Phase, compre 2 cartas por cópia ativa.' },
  { key:'michizure', ids:['37580756'], names:['michizure'], kind:'trap', speed:2,
    timing:'monsterToGrave', target:'anyMonster',
    description:'Quando um monstro for enviado do campo ao seu Cemitério, escolha e destrua 1 monstro no campo.' },
  // PSV v0.15.73 — efeitos dependentes de Tipo e equipamentos de monstros derrotados.
  { key:'the_regulation_of_tribe', ids:['296499'], names:['the regulation of tribe','a regulacao da tribo','instrucoes da tribo'], kind:'trap', speed:2, timing:'any', target:'none', continuous:true,
    description:'Declare 1 Tipo de monstro. Monstros desse Tipo não podem atacar. Na sua Standby, tribute 1 monstro ou destrua esta carta.' },
  { key:'sword_hunter', ids:['51345461'], names:['sword hunter','cacador das espadas'], kind:'monster', speed:1, timing:'battleEnd', target:'none', triggerOnly:true,
    description:'No fim da Batalha, equipe os monstros que destruiu em batalha e enviou ao Cemitério; cada um concede 200 ATK.' },
  // PSV 0.15.71: selection-dependent continuous field mechanics and temporary banishment.
  {key:'dna_surgery',ids:['74701381'],names:['dna surgery','cirurgia ao dna'],kind:'trap',speed:2,timing:'any',target:'none',continuous:true,
    description:'Declare um Tipo de monstro: todos os monstros face-up se tornam desse Tipo enquanto esta Armadilha estiver ativa.'},
  {key:'ground_collapse',ids:['90502999'],names:['ground collapse','afundamento do solo'],kind:'spell',speed:1,timing:'main',target:'none',continuous:true,
    description:'Selecione 2 zonas de monstros vazias; nenhuma pode ser utilizada enquanto esta Magia permanecer ativa.'},
  {key:'dimensionhole',ids:['22959079'],names:['dimensionhole','buraco dimensional'],kind:'spell',speed:1,timing:'main',target:'ownMonster',
    description:'Bana temporariamente um monstro próprio até sua próxima Preparação e mantenha a zona dele inutilizável.'},
  // PSV 0.15.71: Armadilhas reativas à destruição por efeito adversário.
  { key:'gust', ids:['73079365'], names:['gust', 'temporal'], kind:'trap', speed:2, timing:'destruction', target:'spellTrap',
    description:'Se uma Magia sua for destruída e enviada do campo ao Cemitério por efeito do adversário: destrua 1 Magia/Armadilha no campo.' },
  { key:'driving_snow', ids:['473469'], names:['driving snow', 'queda de neve'], kind:'trap', speed:2, timing:'destruction', target:'spellTrap',
    description:'Se uma Armadilha sua for destruída e enviada do campo ao Cemitério por efeito do adversário: destrua 1 Magia/Armadilha no campo.' },
  // PSV 0.15.69: armadilhas de resposta a Magias/Armadilhas Contínuas.
  { key:'mystic_probe', ids:['49251811'], names:['mystic probe'], kind:'trap', speed:2, timing:'negate', target:'none',
    description:'Responda à ativação de uma Magia Contínua e negue os efeitos de todas as Magias Contínuas durante este turno.' },
  { key:'metal_detector', ids:['75646520'], names:['metal detector'], kind:'trap', speed:2, timing:'negate', target:'none',
    description:'Responda à ativação de uma Armadilha Contínua e negue os efeitos de todas as Armadilhas Contínuas durante este turno.' },
  // PSV v0.15.69: controle de ataque por Invocação Normal/Virar e reviver vítima de batalha.
  { key:'invitation_to_a_dark_sleep', ids:['52675689'], names:['invitation to a dark sleep','convite para um pesadelo'],
    kind:'monster', speed:1, timing:'summonTrigger', target:'opponentMonster', triggerOnly:true,
    description:'Se Invocado Normalmente ou por Virar: escolha 1 monstro adversário. Enquanto este permanecer face-up, o alvo não pode atacar.' },
  { key:'vampire_baby', ids:['56387350'], names:['vampire baby','red moon baby','bebe vampiro'],
    kind:'monster', speed:1, timing:'battleEnd', target:'none', triggerOnly:true,
    description:'Ao fim da Batalha, se destruiu um monstro por batalha e o enviou ao Cemitério, pode Invocá-lo do Cemitério para seu campo.' },
  // PSV v0.15.69: resposta à ativação de Equipamento e Magia de Campo.
  { key:'armored_glass', ids:['36868108'], names:['armored glass','armadura de vidro'], kind:'trap', speed:2, timing:'negate', target:'none',
    description:'Quando um Equipamento é ativado, nega os efeitos de todos os Equipamentos no campo até o fim do turno.' },
  { key:'world_suppression', ids:['12253117'], names:['world suppression','supressao do mundo'], kind:'trap', speed:2, timing:'negate', target:'none',
    description:'Quando uma Magia de Campo é ativada, nega seus efeitos até o fim do turno.' },
  // PSV 0.15.66: descarte de Magias e contra-armadilha com escolha adversária.
  { key: 'type_zero_magic_crusher', ids: ['21237481'], names: ['type zero magic crusher', 'aplastador magico tipo cero', 'esmagador magico tipo zero'],
    kind: 'trap', speed: 2, quick: true, timing: 'any', target: 'none', continuous: true,
    description: 'Após ativada, descarte 1 Magia da mão como custo para causar 500 pontos de dano ao adversário.' },
  { key: 'magic_drain', ids: ['59344077'], names: ['magic drain', 'escoadouro magico', 'drenagem magica'],
    kind: 'trap', speed: 3, timing: 'negate', target: 'context',
    description: 'Quando o oponente ativa uma Magia: ele pode descartar 1 Magia da mão; caso contrário, negue e destrua a ativação.' },
  // PSV v0.15.65 — aposta de moeda e manipulação opcional do topo do Deck.
  { key: 'gamble', ids: ['37313786'], names: ['gamble', 'apostar'], kind: 'trap', speed: 2, timing: 'any', target: 'none',
    description: 'Com 6+ cartas na mão adversária e até 2 na sua, escolha cara/coroa. Acerte e compre até 5; erre e pule seu próximo turno.' },
  { key: 'drill_bug', ids: ['88733579'], names: ['drill bug'], kind: 'monster', speed: 1, timing: 'battleDamage', target: 'none', triggerOnly: true,
    description: 'Quando causar dano de batalha, pode buscar Parasite Paracide e colocá-lo no topo do seu Deck após embaralhar.' },
  // PSV v0.15.64 — Armadilhas de reação a dano efetivo, nunca a custos de LP.
  { key: 'numinous_healer', ids: ['2130625'], names: ['numinous healer', 'curador harmonioso'], kind: 'trap', speed: 2, timing: 'damage', target: 'none', description: 'Após receber dano, ganhe 1000 LP, mais 500 por Numinous Healer no seu Cemitério.' },
  { key: 'attack_and_receive', ids: ['63689843'], names: ['attack and receive', 'atacar e receber'], kind: 'trap', speed: 2, timing: 'damage', target: 'none', description: 'Após receber dano, cause 700 ao adversário, mais 300 por Attack and Receive no seu Cemitério.' },
  // PSV v0.15.64 — Cartas de supressão, destruição por nome e banimento temporário.
  { key: 'lightforce_sword', ids: ['49587034'], names: ['lightforce sword', 'espada forca da luz'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Bana com a face para baixo 1 carta aleatória da mão adversária; devolva na 4ª Preparação dele.' },
  { key: 'chain_destruction', ids: ['1248895'], names: ['chain destruction'], kind: 'trap', speed: 2, timing: 'summon', target: 'none', description: 'Quando monstro de ATK até 2000 é Invocado, destrua suas cópias na mão e no Deck do controlador (não o próprio Invocado).' },
  { key: 'cold_wave', ids: ['60682203'], names: ['cold wave', 'onda fria'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Somente no começo da Fase Principal 1; até seu próximo turno nenhum duelista pode ativar ou baixar Magias ou Armadilhas.' },
  // Pharaoh's Servant — validated effect families, no automatic enablement by set membership.
  { key: 'jinzo', ids: ['77585513'], names: ['jinzo'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', continuous: true, triggerOnly: true, description: 'Enquanto estiver face-up, impede ativação de Armadilhas e nega efeitos de Armadilhas no campo.' },
  { key: 'buster_blader', ids: ['78193831'], names: ['buster blader'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', continuous: true, triggerOnly: true, description: 'Ganha 500 ATK para cada Dragão que o adversário controla ou tem no Cemitério.' },
  { key: 'ceasefire', ids: ['36468556'], names: ['ceasefire'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Revela monstros colocados em Defesa sem ativar seus efeitos de Virar e causa 500 de dano por Monstro de Efeito no campo.' },
  { key: 'gravity_bind', ids: ['85742772'], names: ['gravity bind'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Enquanto esta Armadilha estiver ativa, monstros de Nível 4 ou superior não podem declarar ataque.' },
  { key: 'insect_barrier', ids: ['23615409'], names: ['insect barrier'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Enquanto esta Magia estiver ativa, Insetos controlados pelo oponente não podem atacar.' },
  { key: 'solomons_lawbook', ids: [], names: ["solomon's lawbook", 'solomons lawbook'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Pule sua próxima Fase de Preparação.' },
  { key: 'inspection', ids: [], names: ['inspection'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Na Fase de Preparação adversária, opcionalmente pague 500 LP para inspecionar uma carta aleatória da mão dele.' },
  { key: 'gift_of_the_mystical_elf', ids: ['98299011'], names: ['gift of the mystical elf'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Ganhe 300 LP para cada monstro no campo.' },
  { key: 'rain_of_mercy', ids: [], names: ['rain of mercy'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Os dois jogadores ganham 1000 LP.' },
  { key: 'enchanted_javelin', ids: ['96355986'], names: ['enchanted javelin'], kind: 'trap', speed: 2, timing: 'attack', target: 'none', description: 'Quando um monstro adversário declara ataque, ganhe LP iguais ao ATK do atacante.' },
  { key: 'hayabusa_knight', ids: ['21015833'], names: ['hayabusa knight'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', continuous: true, triggerOnly: true, description: 'Pode atacar duas vezes em cada Fase de Batalha.' },
  { key: 'goblin_attack_force', ids: ['78658564'], names: ['goblin attack force'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', continuous: true, triggerOnly: true, description: 'Após atacar, muda para Defesa e não pode mudar de posição até o fim do próximo turno de seu controlador.' },
  { key: 'mad_sword_beast', ids: ['79870141'], names: ['mad sword beast'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', continuous: true, triggerOnly: true, description: 'Causa dano de batalha perfurante quando ataca um monstro em Defesa.' },
  // PSV v0.15.62 — família de Invocações-Especiais do Deck e Cemitério.
  { key: 'insect_imitation', ids: ['96965364'], names: ['insect imitation', 'imitar inseto'], kind: 'spell', speed: 1, timing: 'main', target: 'ownMonster',
    description: 'Ofereça 1 monstro como Tributo; Invoque um Inseto do Deck com 1 Nível acima do Tributo.' },
  { key: 'the_shallow_grave', ids: ['43434803'], names: ['the shallow grave', 'o tumulo pouco profundo'], kind: 'spell', speed: 1, timing: 'main', target: 'none',
    description: 'Cada jogador escolhe e Invoca 1 monstro do próprio Cemitério em Defesa face-down (ou face-up com Light of Intervention).' },
  // PSV v0.15.60 — recuperação do Cemitério e reciclagem de mão/Deck.
  { key: 'backup_soldier', ids: ['36280194'], names: ['backup soldier', 'soldado de reforco'], kind: 'trap', speed: 2, timing: 'any', target: 'none',
    description: 'Com 5 ou mais monstros no seu Cemitério, escolha até 3 monstros sem efeito de até 1500 ATK no Cemitério e adicione-os à mão.' },
  { key: 'monster_recovery', ids: ['93108433'], names: ['monster recovery', 'recuperacao de monstro'], kind: 'spell', speed: 2, quick: true, timing: 'main', target: 'ownMonster',
    description: 'Embaralhe um monstro seu e toda sua mão no Deck; compre o número de cartas que retornaram da mão.' },
  // PSV v0.15.59 — Armadilhas de controle do campo e escolha de Atributos.
  { key: 'shadow_of_eyes', ids: ['58621589'], names: ['shadow of eyes', 'sombra dos olhos'], kind: 'trap', speed: 2, timing: 'setMonster', target: 'none',
    description: 'Quando o adversário colocar um monstro, vire esse monstro com a face para cima em Ataque sem ativar efeitos de Virar.' },
  { key: 'earthshaker', ids: ['60866277'], names: ['earthshaker', 'agitador de terra'], kind: 'trap', speed: 2, timing: 'any', target: 'none',
    description: 'Escolha dois Atributos diferentes; o adversário seleciona um deles e todos os monstros face-up desse Atributo são destruídos.' },
  // PSV v0.15.58 — efeitos de destruição e banimento na Fase Final / campo.
  { key: 'infinite_dismissal', ids: ['54109233'], names: ['infinite dismissal'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true,
    description: 'Na Fase Final, destrói monstros de Nível 3 ou menos Invocados Normalmente ou por Virar neste turno.' },
  { key: 'nobleman_of_extermination', ids: ['17449108'], names: ['nobleman of extermination', 'o nobre da exterminacao'], kind: 'spell', speed: 1, timing: 'main', target: 'setSpellTrap',
    description: 'Destrói e bane 1 Magia/Armadilha colocada; se era Armadilha, bane do Deck de cada jogador todas as cópias com esse nome.' },
  // PSV v0.15.58 — Invocações Especiais: busca por Virar e auto-Invocação condicional.
  { key: 'bubonic_vermin', ids: ['6104968'], names: ['bubonic vermin'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true,
    description: 'VIRE: opcionalmente Invoque 1 Bubonic Vermin de seu Deck em Defesa com a face para baixo; depois embaralhe o Deck.' },
  { key: 'the_fiend_megacyber', ids: ['66362965'], names: ['the fiend megacyber'], kind: 'monster', speed: 1, timing: 'specialSummon', target: 'none', triggerOnly: true,
    description: 'Pode ser Invocado por Invocação-Especial da mão quando o oponente controla pelo menos dois monstros a mais que você.' },
  // PSV v0.15.55 — Efeitos de Virar: mudança de posição e inspeção privada.
  { key: 'bite_shoes', ids: [], names: ['bite shoes'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true,
    description: 'VIRE: mude a posição de batalha de 1 monstro com a face para cima, mantendo-o virado para cima.' },
  { key: 'bombardment_beetle', ids: [], names: ['bombardment beetle'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true,
    description: 'VIRE: inspecione 1 monstro adversário colocado em Defesa; se for Monstro de Efeito, destrua-o sem ativar seu Efeito de Virar.' },
  { key: 'four_starred_ladybug_of_doom', ids: [], names: ['4-starred ladybug of doom', 'four-starred ladybug of doom'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'VIRE: destrói todos os monstros de Nível 4 com a face para cima controlados pelo oponente.' },
  // PSV v0.15.53 — Armadilhas Contínuas: revelação de mãos e posição de monstros.
  { key: 'the_eye_of_truth', ids: ['34694160'], names: ['the eye of truth'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Revela constantemente a mão do oponente; na Preparação dele, se ele tiver uma Magia na mão, ganha 1000 LP.' },
  { key: 'respect_play', ids: ['8951260'], names: ['respect play'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Enquanto estiver ativa, durante o turno de cada jogador esse duelista revela sua própria mão ao oponente.' },
  { key: 'light_of_intervention', ids: ['62867251'], names: ['light of intervention'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Impede colocar ou virar monstros para baixo; monstros colocados em Defesa são Invocados Normalmente com a face para cima em Defesa.' },
  // PSV v0.15.52 — monstros imunes a Magias sob Umi e proteção de combate.
  { key: 'the_legendary_fisherman', ids: ['3643300'], names: ['the legendary fisherman'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto Umi estiver face-up no campo, não é afetado por efeitos de Magias e não pode ser escolhido como alvo de ataques; isso não impede ataques diretos.' },
  { key: 'deepsea_warrior', ids: ['24128274'], names: ['deepsea warrior'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto Umi estiver face-up no campo, não é afetado pelos efeitos de Magias.' },
  // PSV v0.15.52 — escolha de atributo do equipamento, autodestruição e combate contínuo.
  { key: 'seven_completed', ids: ['86198326'], names: ['7 completed', '7 completados'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Machine', equip: true, continuous: true, description: 'Equipe apenas a uma Máquina face-up; escolha +700 ATK ou +700 DEF na ativação.' },
  { key: 'gearfried_the_iron_knight', ids: ['423705'], names: ['gearfried the iron knight', 'gearfried, o cavaleiro de ferro'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Quando um Card de Equipamento é equipado a este monstro com a face para cima, destrua esse Equipamento.' },
  { key: 'mirror_wall', ids: ['22359980'], names: ['mirror wall', 'parede espelhada'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Reduz à metade o ATK de monstros adversários que atacam enquanto esta carta está ativa; durante sua Fase de Preparação, pague 2000 LP ou destrua esta carta.' },
  // PSV v0.15.50 — família de Armadilhas/Magias contínuas de compra e manutenção.
  { key: 'solemn_wishes', ids: ['35346968'], names: ['solemn wishes'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'A cada evento de compra de uma ou mais cartas, o controlador ganha 500 LP.' },
  { key: 'burning_land', ids: ['24294108'], names: ['burning land'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Na ativação, destrói as Magias de Campo. Em cada Fase de Preparação, causa 500 de dano ao jogador do turno.' },
  { key: 'minor_goblin_official', ids: ['1918087'], names: ['minor goblin official'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Ative apenas quando seu oponente tiver 3000 LP ou menos; cause 500 de dano durante cada Fase de Preparação dele.' },
  // PSV: compras suprimidas, dano pelo Cemitério e força temporária de Máquinas.
  { key: 'time_seal', ids: [], names: ['time seal'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'O oponente pula sua próxima Fase de Compra.' },
  { key: 'skull_invitation', ids: [], names: ['skull invitation'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Sempre que uma carta é enviada ao Cemitério, o dono dela recebe 300 de dano de efeito.' },
  { key: 'limiter_removal', ids: ['23171610'], names: ['limiter removal'], kind: 'spell', quick: true, speed: 2, timing: 'any', target: 'none', description: 'Dobre o ATK atual de todas as Máquinas que você controla, até a Fase Final. Destrua esses monstros na Fase Final.' },
  { key: 'fairy_meteor_crush', ids: ['97687912'], names: ['fairy meteor crush'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe um monstro; se atacar um monstro em Defesa, inflige dano perfurante à diferença entre ATK e DEF.' },
  { key: 'premature_burial', ids: ['70828912'], names: ['premature burial'], kind: 'spell', speed: 1, timing: 'main', target: 'graveyardMonster', cost: 'pay800', continuous: true, description: 'Pague 800 LP; Invoque por Invocação-Especial em Ataque 1 monstro do seu Cemitério e equipe-o. Se esta Magia for destruída, destrua também o monstro.' },
  { key: 'nobleman_of_crossout', ids: ['71044499'], names: ['nobleman of crossout'], kind: 'spell', speed: 1, timing: 'main', target: 'anyMonster', description: 'Bana 1 monstro colocado com a face para baixo. Se for monstro de Virar, bana as cópias do mesmo nome dos Decks de ambos os jogadores.' },
  // TP3: duas novas mecânicas (as demais cartas reutilizam efeitos/fusões já validados).
  { key: 'needle_worm', ids: ['81843628'], names: ['needle worm', 'verme agulha'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'VIRE: envie as 5 cartas do topo do Deck do oponente ao Cemitério.' },
  { key: 'anti_raigeki', ids: ['42364257'], names: ['anti raigeki'], kind: 'trap', speed: 2, timing: 'negate', target: 'context', description: 'Quando o oponente ativar Raigeki: negue o efeito e destrua todos os monstros que ele controla.' },
  // TP2: novos efeitos; Monstros Normais/Fusão/Ritual seguem os procedimentos já validados.
  { key: 'morphing_jar', ids: ['33508719'], names: ['morphing jar'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'VIRE: ambos descartam todas as cartas da mão, depois cada jogador compra 5 cartas.' },
  { key: 'dragon_seeker', ids: ['28563545'], names: ['dragon seeker'], kind: 'monster', speed: 1, timing: 'summonTrigger', target: 'none', triggerOnly: true, description: 'Se for Invocado Normalmente ou por Virar: destrua 1 Dragão com a face para cima no campo.' },
  { key: 'mystical_sheep_1', ids: ['30451366'], names: ['mystical sheep #1', 'mystical sheep 1'], kind: 'monster', speed: 1, timing: 'fusionMaterial', target: 'none', triggerOnly: true, fusionMaterialSubstitute: true, description: 'Substitui 1 material nomeado de Fusão; os demais devem ser os materiais corretos.' },
  { key: 'exile_of_the_wicked', ids: ['26725158'], names: ['exile of the wicked'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói todos os monstros Demônio no campo.' },
  { key: 'call_of_the_grave', ids: ['16970158'], names: ['call of the grave'], kind: 'trap', speed: 2, timing: 'negate', target: 'context', description: 'Quando o oponente ativa Monster Reborn: negue o efeito dessa ativação.' },
  { key: 'soul_of_the_pure', ids: ['47852924'], names: ['soul of the pure'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Ganhe 800 LP.' },
  { key: 'pot_of_greed', ids: ['55144522'], names: ['pot of greed', 'pote da ganancia'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Compre 2 cartas.' },
  { key: 'raigeki', ids: ['12580477'], names: ['raigeki'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói todos os monstros do oponente.' },
  { key: 'dark_hole', ids: ['53129443'], names: ['dark hole', 'buraco negro'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói todos os monstros no campo.' },
  { key: 'white_hole', ids: ['43487744'], names: ['white hole', 'buraco branco'], kind: 'trap', speed: 2, timing: 'negate', target: 'context', description: 'Quando o oponente ativa Dark Hole, seus monstros não são destruídos por essa resolução de Dark Hole.' },
  { key: 'monster_reborn', ids: ['83764718'], names: ['monster reborn', 'monstro renascido'], kind: 'spell', speed: 1, timing: 'main', target: 'graveyardMonster', description: 'Invoque por Invocação-Especial 1 monstro de qualquer Cemitério.' },
  { key: 'reinforcement_of_the_army', ids: ['32807846'], names: ['reinforcement of the army', 'reforco do exercito'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Adicione do Deck à mão o primeiro monstro Guerreiro de Nível 4 ou menos encontrado.' },
  { key: 'mystical_space_typhoon', ids: ['5318639'], names: ['mystical space typhoon', 'tufao espacial mistico', 'mst'], kind: 'spell', speed: 2, quick: true, timing: 'any', target: 'spellTrap', description: 'Destrói 1 Magia/Armadilha no campo.' },
  { key: 'call_of_the_haunted', ids: ['97077563'], names: ['call of the haunted', 'chamado dos assombrados'], kind: 'trap', speed: 2, timing: 'any', target: 'graveyardMonster', continuous: true, description: 'Invoque por Invocação-Especial 1 monstro do seu Cemitério.' },
  { key: 'mirror_force', ids: ['44095762'], names: ['mirror force', 'forca espelho'], kind: 'trap', speed: 2, timing: 'attack', target: 'context', description: 'Quando um monstro do oponente declarar um ataque, destrua os monstros dele em Posição de Ataque.' },
  { key: 'sakuretsu_armor', ids: ['56120475'], names: ['sakuretsu armor', 'armadura sakuretsu'], kind: 'trap', speed: 2, timing: 'attack', target: 'context', description: 'Quando um monstro do oponente declarar um ataque, destrua o monstro atacante.' },
  { key: 'magic_cylinder', ids: ['62279055'], names: ['magic cylinder', 'cilindro magico'], kind: 'trap', speed: 2, timing: 'attack', target: 'context', description: 'Negue o ataque e cause dano ao atacante igual ao seu ATK.' },
  { key: 'negate_attack', ids: ['14315573'], names: ['negate attack', 'negar ataque'], kind: 'trap', speed: 2, timing: 'attack', target: 'context', description: 'Negue o ataque e encerre a Fase de Batalha.' },
  { key: 'dimensional_prison', ids: ['70342110'], names: ['dimensional prison', 'prisao dimensional'], kind: 'trap', speed: 2, timing: 'attack', target: 'context', description: 'Quando um monstro do oponente declarar um ataque, bana o atacante.' },
  { key: 'trap_hole', ids: ['4206964'], names: ['trap hole', 'buraco armadilha'], kind: 'trap', speed: 2, timing: 'summon', target: 'context', description: 'Neste projeto, responde à Invocação-Normal do oponente em posição de Ataque com a face para cima, destruindo o monstro se tiver pelo menos 1000 ATK.' },
  { key: 'exiled_force', ids: ['74131780'], names: ['exiled force', 'forca exilada'], kind: 'monster', speed: 1, timing: 'main', target: 'anyMonster', cost: 'tributeSelf', description: 'Envie esta carta do campo ao Cemitério como custo para destruir 1 monstro no campo.' },
  { key: 'gryphon_wing', ids: ['55608151'], names: ['gryphon wing', 'asa do grifo'], kind: 'trap', speed: 2, timing: 'negate', target: 'context',
    description: 'Quando o oponente ativa Harpie’s Feather Duster: negue seu efeito e destrua todas as Magias e Armadilhas que o oponente controla.' },
  { key: 'harpies_feather_duster', ids: ['18144506'], names: ["harpie's feather duster", 'harpies feather duster', 'vassoura de penas da harpia'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói todas as Magias/Armadilhas do oponente.' },
  { key: 'heavy_storm', ids: ['19613556'], names: ['heavy storm', 'tempestade pesada'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói todas as Magias/Armadilhas no campo.' },
  { key: 'fissure', ids: ['66788016'], names: ['fissure', 'fissura'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói o monstro com menor ATK controlado pelo oponente.' },
  { key: 'smashing_ground', ids: ['97169186'], names: ['smashing ground', 'terremoto devastador'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrói o monstro do oponente com a maior DEF.' },
  { key: 'upstart_goblin', ids: ['70368879'], names: ['upstart goblin', 'duende ganancioso'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Compre 1 carta; seu oponente ganha 1000 LP.' },
  { key: 'solemn_judgment', ids: ['41420027'], names: ['solemn judgment', 'julgamento solene'], kind: 'trap', speed: 3, timing: 'negate', target: 'context', cost: 'halfLP', description: 'Pague metade dos LP para negar uma Invocação ou ativação e destruir a carta.' },
  { key: 'fake_trap', ids: ['03027001'], names: ['fake trap', 'armadilha falsa'], kind: 'trap', speed: 2, timing: 'negate', target: 'context', description: 'Quando um efeito do oponente destruiria Armadilhas suas, esta carta se destrói no lugar e protege as demais Armadilhas afetadas.' },
  { key: 'dark_bribe', ids: ['77538567'], names: ['dark bribe', 'suborno sombrio'], kind: 'trap', speed: 3, timing: 'negate', target: 'context', description: 'Negue a ativação de uma Magia/Armadilha; o oponente compra 1 carta.' },
  { key: 'magic_jammer', ids: ['77414722'], names: ['magic jammer', 'bloqueador de magia', 'bloqueador mágico'], kind: 'trap', speed: 3, timing: 'negate', target: 'context', cost: 'discard', description: 'Quando uma Magia for ativada: descarte 1 carta; negue a ativação e destrua a Magia.' },
  { key: 'seven_tools_of_the_bandit', ids: ['03819470'], names: ['seven tools of the bandit', 'sete ferramentas do bandido'], kind: 'trap', speed: 3, timing: 'negate', target: 'context', cost: 'pay1000', description: 'Quando uma Armadilha for ativada: pague 1000 LP; negue a ativação e destrua a Armadilha.' },
  { key: 'horn_of_heaven', ids: ['98069388'], names: ['horn of heaven', 'corneta celestial'], kind: 'trap', speed: 3, timing: 'negate', target: 'context', cost: 'tributeOwnMonster', description: 'Quando um ou mais monstros seriam Invocados: ofereça 1 monstro como Tributo; negue a Invocação e destrua os monstros invocados.' },
  { key: 'elegant_egotist', ids: ['90219263'], names: ['elegant egotist', 'egotista elegante'], kind: 'spell', speed: 1, timing: 'main', target: 'harpieSummon', description: 'Se você controlar Harpie Lady com a face para cima, Invoque por Invocação-Especial 1 Harpie Lady Sisters da mão ou do Deck.' },
  { key: 'skill_drain', ids: ['82732705'], names: ['skill drain', 'drenar habilidade'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, cost: 'pay1000', description: 'Enquanto estiver com a face para cima, nega os efeitos de monstros com a face para cima no campo.' },
  { key: 'book_of_moon', ids: ['14087893'], names: ['book of moon', 'livro da lua'], kind: 'spell', speed: 2, quick: true, timing: 'any', target: 'monster', description: 'Muda 1 monstro com a face para cima para a posição de Defesa com a face para baixo.' },
  { key: 'giant_trunade', ids: ['42703248'], names: ['giant trunade', 'grande trunada'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Devolva todas as Magias/Armadilhas no campo para as mãos.' },
  { key: 'dark_factory_mass_production', ids: ['90928333'], names: ['dark factory of mass production', 'fabrica sombria de producao em massa'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Adicione 2 Monstros Normais do seu Cemitério à mão.' },
  { key: 'dust_tornado', ids: ['60082869'], names: ['dust tornado', 'tornado de poeira'], kind: 'trap', speed: 2, timing: 'any', target: 'opponentSpellTrap', description: 'Destrua 1 Magia/Armadilha que seu oponente controla; depois, você pode Baixar 1 Magia/Armadilha da sua mão.' },
  { key: 'torrential_tribute', ids: ['53582587'], names: ['torrential tribute', 'tributo torrencial'], kind: 'trap', speed: 2, timing: 'summon', target: 'context', description: 'Quando um monstro for Invocado: destrua todos os monstros no campo.' },
  { key: 'ring_of_destruction', ids: ['83555666'], names: ['ring of destruction', 'anel da destruicao'], kind: 'trap', speed: 2, timing: 'any', target: 'opponentMonster', description: 'Durante o turno do oponente, escolha 1 monstro com a face para cima que ele controla e cujo ATK seja menor ou igual aos LP dele; destrua-o e cause dano igual ao ATK original.' },
  { key: 'card_destruction', ids: ['72892473'], names: ['card destruction', 'destruicao de cartas', 'destruição de cartas'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cada jogador descarta a mão e compra a mesma quantidade de cartas.' },
  { key: 'graceful_charity', ids: ['79571449'], names: ['graceful charity', 'caridade graciosa'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Compre 3 cartas e depois descarte 2 cartas.' },
  { key: 'tribute_to_the_doomed', ids: ['79759861'], names: ['tribute to the doomed', 'tributo aos condenados'], kind: 'spell', speed: 1, timing: 'main', target: 'anyMonster', description: 'Descarte 1 carta e destrua 1 monstro no campo.' },
  { key: 'change_of_heart', ids: ['4031928'], names: ['change of heart', 'troca de coracoes', 'troca de corações'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentMonster', description: 'Assuma o controle de 1 monstro do oponente até a Fase Final.' },
  { key: 'soul_exchange', ids: ['68005187'], names: ['soul exchange', 'troca de almas'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentMonster', description: 'Use 1 monstro do oponente como tributo para uma Invocação Normal neste turno; você não pode conduzir a Fase de Batalha.' },
  { key: 'de_spell', ids: ['19159413'], names: ['de spell', 'desencantar', 'removedor de magia', 'remover magia'], kind: 'spell', speed: 1, timing: 'main', target: 'deSpellTarget', description: 'Escolha 1 Magia com a face para cima ou 1 Magia/Armadilha colocada; destrua-a se for Magia. Se estiver colocada, revele-a.' },
  { key: 'dian_keto_cure_master', ids: ['84257639'], names: ['dian keto the cure master', 'dian keto mestre da cura', 'dian keto o mestre da cura', 'dian keto, o mestre da cura'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Aumente seus Pontos de Vida em 1000 pontos.' },
  { key: 'last_will', ids: ['85602018'], names: ['last will', 'ultimo desejo', 'ultima vontade', 'última vontade'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Se um monstro que você controlava foi enviado ao seu Cemitério neste turno, Invoque por Invocação-Especial do Deck 1 monstro com 1500 ATK ou menos uma vez neste turno.' },
  { key: 'sword_of_dark_destruction', ids: ['37120512'], names: ['sword of dark destruction', 'espada sombria da destruicao', 'espada da destruicao sombria'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'DARK', equip: true, continuous: true, description: 'Equipe a um monstro DARK; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'castle_walls', ids: ['37457534'], names: ['castle walls', 'muralhas do castelo'], kind: 'trap', speed: 2, timing: 'any', target: 'monster', description: 'Aumente a DEF de 1 monstro com a face para cima em 500 até o final do turno.' },
  { key: 'reinforcements_trap', ids: ['98427577'], names: ['reinforcements', 'reforcos', 'reforços'], kind: 'trap', speed: 2, timing: 'any', target: 'monster', description: 'Aumente o ATK de 1 monstro com a face para cima em 500 até o final do turno.' },
  { key: 'reverse_trap', ids: ['77622396'], names: ['reverse trap', 'armadilha reversa'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Inverta todos os aumentos e reduções de ATK/DEF de monstros com a face para cima até o final do turno.' },
  { key: 'waboku', ids: ['12607053'], names: ['waboku'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Você não recebe dano de batalha e seus monstros não podem ser destruídos em batalha neste turno.' },
  { key: 'ultimate_offering', ids: ['80604091'], names: ['ultimate offering', 'oferenda derradeira', 'oferta suprema', 'oferta suprema de tributos'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Durante sua Fase Principal ou a Fase de Batalha do oponente, pague 500 PV; imediatamente após este efeito resolver, Invoque por Invocação-Normal/Baixe 1 monstro.' },
  { key: 'wall_of_illusion', ids: [], names: ['wall of illusion', 'muralha da ilusao'], kind: 'monster', speed: 1, timing: 'attack', target: 'none', triggerOnly: true, description: 'Quando este monstro é atacado, devolva o monstro atacante à mão ao final da etapa de dano, se ele ainda estiver no campo.' },
  { key: 'the_stern_mystic', ids: ['32344688'], names: ['the stern mystic', 'stern mystic', 'o mistico austero', 'o místico austero'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: revele todas as cartas com a face para baixo no campo sem ativar Efeitos de Virar e depois restaure suas posições.' },
  { key: 'sangan', ids: ['26202165'], names: ['sangan'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Se esta carta for enviada do campo ao Cemitério, adicione do Deck à mão 1 monstro com 1500 ATK ou menos.' },
  { key: 'witch_of_the_black_forest', ids: ['78010363'], names: ['witch of the black forest', 'bruxa da floresta negra'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Se esta carta for enviada do campo ao Cemitério, adicione do Deck à mão 1 monstro com 1500 DEF ou menos.' },
  { key: 'final_flame', ids: [], names: ['final flame'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cause 600 pontos de dano ao oponente.' },
  { key: 'tremendous_fire', ids: ['46918794'], names: ['tremendous fire', 'fogo tremendo'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cause 1000 pontos de dano a cada duelista.' },
  { key: 'time_wizard', ids: ['71625222'], names: ['time wizard', 'mago do tempo'], kind: 'monster', speed: 1, timing: 'main', target: 'none', description: 'Jogue uma moeda: cara destrói todos os monstros do oponente sem causar dano; coroa destrói seus monstros e causa a você dano igual à metade do ATK total deles.' },
  { key: 'barrel_dragon', ids: ['28002611'], names: ['barrel dragon', 'dragao barril', 'dragão barril'], kind: 'monster', speed: 1, timing: 'main', target: 'opponentMonster', description: 'Uma vez por turno, escolha 1 monstro do oponente; jogue uma moeda três vezes e destrua-o se pelo menos duas derem cara.' },
  { key: 'catapult_turtle', ids: ['95727991'], names: ['catapult turtle', 'tartaruga catapulta'], kind: 'monster', speed: 1, timing: 'main', target: 'ownMonster', description: 'Uma vez por turno, ofereça 1 monstro seu como Tributo; cause ao oponente dano igual à metade do ATK que ele tinha no campo.' },
  { key: 'shield_and_sword', ids: ['52097679'], names: ['shield & sword', 'shield and sword', 'escudo e espada', 'escudo & espada'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Até o fim do turno, troque o ATK original com a DEF original de todos os monstros com a face para cima que estiverem no campo quando a Magia resolver.' },
  { key: 'mask_of_darkness', ids: ['28933734'], names: ['mask of darkness', 'mascara das trevas', 'máscara das trevas'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: escolha 1 Armadilha no seu Cemitério e adicione-a à mão.' },
  { key: 'goblins_secret_remedy', ids: [], names: ["goblin's secret remedy", 'goblins secret remedy'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Ganhe 1000 pontos de vida.' },
  { key: 'gravedigger_ghoul', ids: [], names: ['gravedigger ghoul'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Bana até 2 monstros do Cemitério do oponente.' },
  { key: 'stop_defense', ids: [], names: ['stop defense'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentDefenseMonster', description: 'Mude 1 monstro em Defesa do oponente para Ataque com a face para cima.' },
  { key: 'two_pronged_attack', ids: [], names: ['two-pronged attack', 'two pronged attack'], kind: 'trap', speed: 2, timing: 'any', target: 'twoProngedAttack', description: 'Escolha e destrua 2 monstros que você controla e 1 monstro que seu oponente controla.' },
  { key: 'swords_of_revealing_light', ids: ['72302403'], names: ['swords of revealing light', 'espadas da luz reveladora'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Vire para cima os monstros com a face para baixo do oponente e impeça que ele ataque por três turnos.' },
  { key: 'dragon_capture_jar', ids: [], names: ['dragon capture jar'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Mude todos os Dragões com a face para cima para Defesa; eles não podem mudar de posição enquanto esta Armadilha estiver ativa.' },
  { key: 'forest', ids: [], names: ['forest'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Besta, Inseto e Planta ganham 200 ATK/DEF.' },
  { key: 'mountain', ids: [], names: ['mountain'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Dragão, Trovão e Besta Alada ganham 200 ATK/DEF.' },
  { key: 'sogen', ids: [], names: ['sogen'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Guerreiro e Besta-Guerreira ganham 200 ATK/DEF.' },
  { key: 'umi', ids: [], names: ['umi'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Aqua, Peixe, Serpente Marinha e Trovão ganham 200 ATK/DEF.' },
  { key: 'wasteland', ids: [], names: ['wasteland'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Dinossauro, Zumbi e Rocha ganham 200 ATK/DEF.' },
  { key: 'yami', ids: ['59197169'], names: ['yami'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros Demônio e Mago ganham 200 ATK/DEF; monstros Fada perdem 200 ATK/DEF.' },
  { key: 'beast_fangs', ids: [], names: ['beast fangs'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Beast', equip: true, continuous: true, description: 'Equipe a um monstro Besta; ele ganha 300 ATK/DEF.' },
  { key: 'book_of_secret_arts', ids: [], names: ['book of secret arts'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Spellcaster', equip: true, continuous: true, description: 'Equipe a um monstro Mago; ele ganha 300 ATK/DEF.' },
  { key: 'dark_energy', ids: [], names: ['dark energy'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Fiend', equip: true, continuous: true, description: 'Equipe a um monstro Demônio; ele ganha 300 ATK/DEF.' },
  { key: 'dragon_treasure', ids: [], names: ['dragon treasure'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Dragon', equip: true, continuous: true, description: 'Equipe a um monstro Dragão; ele ganha 300 ATK/DEF.' },
  { key: 'electro_whip', ids: [], names: ['electro-whip', 'electro whip'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Thunder', equip: true, continuous: true, description: 'Equipe a um monstro Trovão; ele ganha 300 ATK/DEF.' },
  { key: 'follow_wind', ids: [], names: ['follow wind'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Winged Beast', equip: true, continuous: true, description: 'Equipe a um monstro Besta Alada; ele ganha 300 ATK/DEF.' },
  { key: 'laser_cannon_armor', ids: [], names: ['laser cannon armor'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Insect', equip: true, continuous: true, description: 'Equipe a um monstro Inseto; ele ganha 300 ATK/DEF.' },
  { key: 'legendary_sword', ids: [], names: ['legendary sword'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Warrior', equip: true, continuous: true, description: 'Equipe a um monstro Guerreiro; ele ganha 300 ATK/DEF.' },
  { key: 'machine_conversion_factory', ids: [], names: ['machine conversion factory'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Machine', equip: true, continuous: true, description: 'Equipe a um monstro Máquina; ele ganha 300 ATK/DEF.' },
  { key: 'mystical_moon', ids: [], names: ['mystical moon'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Beast-Warrior', equip: true, continuous: true, description: 'Equipe a um monstro Besta-Guerreira; ele ganha 300 ATK/DEF.' },
  { key: 'power_of_kaishin', ids: [], names: ['power of kaishin'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Aqua', equip: true, continuous: true, description: 'Equipe a um monstro Aqua; ele ganha 300 ATK/DEF.' },
  { key: 'raise_body_heat', ids: [], names: ['raise body heat'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Dinosaur', equip: true, continuous: true, description: 'Equipe a um monstro Dinossauro; ele ganha 300 ATK/DEF.' },
  { key: 'silver_bow_and_arrow', ids: [], names: ['silver bow and arrow'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Fairy', equip: true, continuous: true, description: 'Equipe a um monstro Fada; ele ganha 300 ATK/DEF.' },
  { key: 'vile_germs', ids: [], names: ['vile germs'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Plant', equip: true, continuous: true, description: 'Equipe a um monstro Planta; ele ganha 300 ATK/DEF.' },
  { key: 'violet_crystal', ids: [], names: ['violet crystal'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', race: 'Zombie', equip: true, continuous: true, description: 'Equipe a um monstro Zumbi; ele ganha 300 ATK/DEF.' },
  { key: 'hinotama', ids: [], names: ['hinotama'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cause 500 pontos de dano ao oponente.' },
  { key: 'blue_medicine', ids: ['20871001'], names: ['blue medicine', 'medicina azul'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Ganhe 400 Pontos de Vida.' },
  { key: 'raimei', ids: ['56260110'], names: ['raimei'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Reduza os Pontos de Vida do oponente em 300.' },
  { key: 'red_medicine', ids: [], names: ['red medicine'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Ganhe 500 pontos de vida.' },
  { key: 'invigoration', ids: ['98374133'], names: ['invigoration'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'EARTH', equip: true, continuous: true, description: 'Equipe a um monstro TERRA; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'elfs_light', ids: ['39897277'], names: ["elf's light", 'elfs light'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'LIGHT', equip: true, continuous: true, description: 'Equipe a um monstro LUZ; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'steel_shell', ids: ['2370081'], names: ['steel shell'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'WATER', equip: true, continuous: true, description: 'Equipe a um monstro ÁGUA; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'burning_spear', ids: ['18937875'], names: ['burning spear'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'FIRE', equip: true, continuous: true, description: 'Equipe a um monstro FOGO; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'gust_fan', ids: ['55321970'], names: ['gust fan'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', attribute: 'WIND', equip: true, continuous: true, description: 'Equipe a um monstro VENTO; ele ganha 400 ATK e perde 200 DEF.' },
  { key: 'goddess_with_the_third_eye', ids: ['53493204'], names: ['goddess with the third eye'], kind: 'monster', speed: 1, timing: 'fusionMaterial', target: 'none', triggerOnly: true, fusionMaterialSubstitute: true, description: 'Pode substituir exatamente 1 material de Fusão mencionado pelo nome; todos os demais materiais precisam corresponder à receita.' },
  { key: 'beastking_of_the_swamps', ids: ['99426834'], names: ['beastking of the swamps'], kind: 'monster', speed: 1, timing: 'fusionMaterial', target: 'none', triggerOnly: true, fusionMaterialSubstitute: true, description: 'Pode substituir exatamente 1 material de Fusão mencionado pelo nome; todos os demais materiais precisam corresponder à receita.' },
  { key: 'versago_the_destroyer', ids: ['50259460'], names: ['versago the destroyer'], kind: 'monster', speed: 1, timing: 'fusionMaterial', target: 'none', triggerOnly: true, fusionMaterialSubstitute: true, description: 'Pode substituir exatamente 1 material de Fusão mencionado pelo nome; todos os demais materiais precisam corresponder à receita.' },
  // TP1 — efeitos automáticos/passivos de monstros.
  { key: 'patrol_robo', ids: ['76775123'], names: ['patrol robo', 'robopatrulha'], kind: 'monster', speed: 1, timing: 'standby', target: 'patrolRoboTarget', description: 'Durante sua Fase de Preparação, enquanto permanecer com a face para cima, você pode olhar em particular 1 carta colocada pelo oponente.' },
  { key: 'wodan_the_resident_of_the_forest', ids: ['42883273'], names: ['wodan the resident of the forest', 'wodan the resident', 'wodan residente da floresta', 'wodan, o habitante da floresta'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, perFaceUpPlantBonus: 100, description: 'Ganha 100 ATK para cada monstro Planta com a face para cima em qualquer campo.' },
  { key: 'cockroach_knight', ids: ['33413638'], names: ['cockroach knight'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Quando esta carta é enviada ao Cemitério, retorna ao topo do Deck de seu dono.' },
  { key: 'ookazi', ids: ['19523799'], names: ['ookazi'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cause 800 pontos de dano ao oponente.' },
  { key: 'the_inexperienced_spy', ids: ['81820689'], names: ['the inexperienced spy'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Olhe 1 carta aleatória da mão do oponente.' },
  { key: 'ancient_telescope', ids: ['17092736'], names: ['ancient telescope'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Veja as 5 cartas do topo do Deck do oponente, sem mudar sua ordem.' },
  { key: 'just_desserts', ids: ['24068492'], names: ['just desserts'], kind: 'trap', speed: 2, timing: 'any', target: 'none', description: 'Cause 500 pontos de dano ao oponente para cada monstro que ele controla.' },
  { key: 'the_flute_of_summoning_dragon', ids: ['43973174'], names: ['the flute of summoning dragon'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Se Lord of D. estiver no campo, Invoque por Invocação-Especial até 2 Dragões da sua mão.' },
  { key: 'lord_of_d', ids: ['17985575'], names: ['lord of d'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto estiver com a face para cima, protege monstros Dragão de efeitos que os escolham como alvo.' },
  { key: 'mysterious_puppeteer', ids: ['54098121'], names: ['mysterious puppeteer'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Se outro monstro for Invocado por Invocação-Normal ou por Virar, ganhe 500 PV.' },
  { key: 'the_wicked_worm_beast', ids: ['6285791'], names: ['the wicked worm beast'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Durante a Fase Final, devolva este monstro com a face para cima à mão do dono.' },
  { key: 'remove_trap', ids: [], names: ['remove trap'], kind: 'spell', speed: 1, timing: 'main', target: 'faceUpTrap', description: 'Destrua 1 Armadilha com a face para cima no campo.' },
  { key: 'sparks', ids: [], names: ['sparks'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cause 200 pontos de dano ao oponente.' },
  { key: 'man_eater_bug', ids: [], names: ['man-eater bug', 'man eater bug'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: destrua 1 monstro no campo.' },
  { key: 'armed_ninja', ids: [], names: ['armed ninja'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: destrua 1 Magia/Armadilha no campo.' },
  { key: 'hane_hane', ids: [], names: ['hane-hane', 'hane hane'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: devolva 1 monstro no campo à mão de seu dono.' },
  { key: 'reaper_of_the_cards', ids: [], names: ['reaper of the cards', 'trap master'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: destrua 1 Armadilha no campo.' },
  { key: 'exodia_piece', ids: ['33396948'], names: ['exodia the forbidden one', 'left arm of the forbidden one', 'left leg of the forbidden one', 'right arm of the forbidden one', 'right leg of the forbidden one'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Você vence se tiver as cinco partes de Exodia na mão.' },
  // Metal Raiders: efeitos agrupados por famílias para que uma implementação seja reutilizada com segurança.
  { key: 'magician_of_faith', ids: [], names: ['magician of faith'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: recupere 1 Magia do seu Cemitério para a mão.' },
  { key: 'princess_of_tsurugi', ids: [], names: ['princess of tsurugi'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: cause 500 de dano ao oponente para cada Magia/Armadilha que ele controla.' },
  { key: 'immortal_of_thunder', ids: [], names: ['the immortal of thunder', 'immortal of thunder'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: ganhe 3000 LP; se esta carta for enviada ao Cemitério depois de revelada, perca 5000 LP.' },
  { key: 'white_magical_hat', ids: [], names: ['white magical hat'], kind: 'monster', speed: 1, timing: 'battleDamage', target: 'none', triggerOnly: true, description: 'Quando causar dano de batalha ao oponente, ele descarta 1 carta aleatória da mão.' },
  { key: 'masked_sorcerer', ids: [], names: ['masked sorcerer'], kind: 'monster', speed: 1, timing: 'battleDamage', target: 'none', triggerOnly: true, description: 'Quando causar dano de batalha ao oponente, compre 1 carta.' },
  { key: 'the_bistro_butcher', ids: [], names: ['the bistro butcher'], kind: 'monster', speed: 1, timing: 'battleDamage', target: 'none', triggerOnly: true, description: 'Quando causar dano de batalha ao oponente, ele compra 2 cartas.' },
  { key: 'cannon_soldier', ids: [], names: ['cannon soldier'], kind: 'monster', speed: 1, timing: 'main', target: 'ownMonster', description: 'Tribute 1 monstro que você controla, exceto esta carta, para causar 500 de dano ao oponente.' },
  { key: 'block_attack', ids: ['25880422'], names: ['block attack'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentAttackMonster', description: 'Mude 1 monstro do oponente em Posição de Ataque para Defesa.' },
  { key: 'share_the_pain', ids: ['56830749'], names: ['share the pain'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Cada jogador oferece como Tributo 1 monstro que controla.' },
  { key: 'soul_release', ids: ['05758500'], names: ['soul release'], kind: 'spell', speed: 1, timing: 'main', target: 'graveyardCardMulti', description: 'Escolha até 5 cartas em qualquer Cemitério e baneie-as.' },
  { key: 'the_cheerful_coffin', ids: ['41142615'], names: ['the cheerful coffin'], kind: 'spell', speed: 1, timing: 'main', target: 'handMonsterMulti', description: 'Descarte até 3 monstros da sua mão para o Cemitério.' },
  { key: 'robbin_goblin', ids: ['88279736'], names: ["robbin' goblin", 'robbin goblin'], kind: 'trap', speed: 2, timing: 'any', target: 'none', continuous: true, description: 'Enquanto estiver ativa, quando seu monstro causar dano de batalha ao oponente, ele descarta 1 carta aleatória.' },
  { key: 'sword_of_deep_seated', ids: ['98495314'], names: ['sword of deep-seated'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro; ele ganha 500 ATK/DEF. Se esta carta for enviada do campo ao Cemitério, coloque-a no topo do Deck.' },
  { key: 'germ_infection', ids: [], names: ['germ infection'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a um monstro; o ATK de um monstro não-Máquina equipado diminui 300 durante cada Fase de Apoio de seu controlador.' },
  { key: 'paralyzing_potion', ids: [], names: ['paralyzing potion'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Um monstro não-Máquina equipado com esta carta não pode atacar.' },
  { key: 'ring_of_magnetism', ids: [], names: ['ring of magnetism'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, ownSideOnly: true, continuous: true, description: 'Equipe apenas a um monstro que você controla; ele perde 500 ATK/DEF e os monstros do oponente só podem atacá-lo.' },
  { key: 'stim_pack', ids: [], names: ['stim-pack', 'stim pack'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'O monstro equipado ganha 700 ATK; durante cada Fase de Apoio de quem controla esta Magia, perde 200 ATK.' },
  // Guardiões do cálculo de dano: efeito rápido que zera o ATK do atacante durante o cálculo, uma vez enquanto cada carta permanecer face-up.
  { key: 'sanga_of_the_thunder', ids: ['25955164'], names: ['sanga of the thunder', 'sanga do trovão', 'sanga do trovao'], kind: 'monster', speed: 2, quick: true, timing: 'attack', target: 'none', description: 'Uma vez enquanto estiver com a face para cima, quando for atacado durante o turno do oponente, pode tornar o ATK do atacante 0 apenas durante o cálculo de dano.' },
  { key: 'kazejin', ids: ['62340868'], names: ['kazejin'], kind: 'monster', speed: 2, quick: true, timing: 'attack', target: 'none', description: 'Uma vez enquanto estiver com a face para cima, quando for atacado durante o turno do oponente, pode tornar o ATK do atacante 0 apenas durante o cálculo de dano.' },
  { key: 'suijin', ids: ['98434877'], names: ['suijin'], kind: 'monster', speed: 2, quick: true, timing: 'attack', target: 'none', description: 'Uma vez enquanto estiver com a face para cima, quando for atacado durante o turno do oponente, pode tornar o ATK do atacante 0 apenas durante o cálculo de dano.' },
  { key: 'cocoon_of_evolution', ids: ['40240595'], names: ['cocoon of evolution', 'casulo da evolucao', 'casulo da evolução'], kind: 'monster', speed: 1, timing: 'main', target: 'ownMonster', equip: true, continuous: true, description: 'Ative da mão escolhendo um Petit Moth seu com a face para cima; equipe este monstro nele e mude os ATK/DEF originais dele para 0/2000.' },
  { key: 'larvae_moth', ids: ['87756343'], names: ['larvae moth', 'larva moth', 'mariposa larval'], kind: 'monster', speed: 1, timing: 'specialSummon', target: 'none', triggerOnly: true, description: 'Não pode ser Invocado Normalmente nem Baixado. Só pode ser Invocado por Invocação-Especial tributando o Petit Moth equipado com Cocoon of Evolution no 2º turno próprio após a equipagem.' },
  { key: 'great_moth', ids: ['14141448'], names: ['great moth', 'grande mariposa'], kind: 'monster', speed: 1, timing: 'specialSummon', target: 'none', triggerOnly: true, description: 'Não pode ser Invocado Normalmente nem Baixado. Só pode ser Invocado por Invocação-Especial tributando o Petit Moth equipado com Cocoon of Evolution no 4º turno próprio após a equipagem.' },
  { key: 'mystic_lamp', ids: [], names: ['mystic lamp'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'queens_double', ids: ['5901497'], names: ["queen's double", 'queens double', 'duplo da rainha'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'dark_elf', ids: ['21417692'], names: ['dark elf', 'elfa negra'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, attackLpCost: 1000, description: 'Para declarar um ataque com este monstro, pague 1000 LP.' },
  { key: 'electric_lizard', ids: ['55875323'], names: ['electric lizard', 'lagarto eletrico', 'lagarto elétrico'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Um monstro que não seja do Tipo Zumbi e atacar este monstro não poderá atacar no seu próximo turno.' },
  { key: 'kuriboh', ids: ['40640057'], names: ['kuriboh'], kind: 'monster', speed: 2, quick: true, timing: 'attack', target: 'none', triggerOnly: true, handActivated: true, description: 'Durante o cálculo de dano, se um monstro do oponente atacar, você pode descartar esta carta da mão; você não sofre dano de batalha nessa batalha.' },
  { key: 'thunder_dragon', ids: ['31786629'], names: ['thunder dragon', 'dragao do trovao', 'dragão do trovão'], kind: 'monster', speed: 1, timing: 'main', target: 'none', triggerOnly: true, handActivated: true, description: 'Descarte esta carta da mão; adicione até 2 cópias de Thunder Dragon do Deck à mão.' },
  { key: 'jirai_gumo', ids: ['94773007'], names: ['jirai gumo'], kind: 'monster', speed: 1, timing: 'attack', target: 'none', triggerOnly: true, description: 'Quando declarar um ataque com este monstro, escolha cara ou coroa antes do lançamento; se errar, perca metade dos seus LP atuais.' },
  { key: 'blast_juggler', ids: ['70138455'], names: ['blast juggler', 'malabarista explosivo'], kind: 'monster', speed: 1, timing: 'standby', target: 'blastJugglerTargets', cost: 'tributeSelf', description: 'Durante sua Fase de Preparação, ofereça este monstro com a face para cima como Tributo para destruir exatamente 2 monstros com a face para cima e ATK de 1000 ou menos.' },
  { key: 'castle_of_dark_illusions', ids: ['62121'], names: ['castle of dark illusions', 'castelo das ilusoes sombrias', 'castelo das ilusões sombrias'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: aumenta ATK/DEF dos Zumbis face-up em 200; enquanto permanecer face-up, aplica mais 200 durante até quatro Fases de Preparação próprias.' },
  { key: 'pumpking', ids: ['29155212'], names: ['pumpking the king of ghosts', 'pumpking, the king of ghosts', 'pumpking o rei dos fantasmas', 'pumpking, o rei dos fantasmas'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto Castle of Dark Illusions estiver face-up no campo, ganha 100 ATK/DEF e ganha mais 100 ATK/DEF durante até quatro Fases de Preparação próprias; os bônus de Pumpking reiniciam quando Castle deixa de estar face-up.' },
  { key: 'steel_scorpion', ids: ['13599884'], names: ['steel scorpion', 'escorpiao de aco', 'escorpião de aço'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Se um monstro que não seja Máquina atacar este monstro enquanto ele estiver face-up, marque esse atacante para ser destruído na Fase Final do segundo turno posterior do controlador do atacante.' },
  { key: 'insect_soldiers_of_the_sky', ids: ['7019529'], names: ['insect soldiers of the sky', 'soldados insetos do ceu', 'soldados insetos do céu'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, damageStepAtkBonusAttribute: 'WIND', damageStepAtkBonus: 1000, description: 'Quando ataca um monstro VENTO, ganha 1000 ATK apenas durante o cálculo de dano.' },
  { key: 'mushroom_man_2', ids: ['93900406'], names: ['mushroom man #2', 'mushroom man 2', 'homem cogumelo 2'], kind: 'monster', speed: 1, timing: 'end', target: 'none', cost: 'pay500Control', standbyLpLoss: 300, description: 'O controlador perde 300 LP durante cada uma de suas Fases de Preparação enquanto esta carta estiver face-up. Durante sua própria Fase Final, pode pagar 500 LP para transferir o controle desta carta ao oponente.' },
  { key: 'leghul', ids: [], names: ['leghul'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'ooguchi', ids: [], names: ['ooguchi'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'jinzo_7', ids: [], names: ['jinzo #7', 'jinzo no 7', 'jinzo number 7'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'rainbow_flower', ids: [], names: ['rainbow flower'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, directAttack: true, description: 'Este monstro pode atacar diretamente os Pontos de Vida do oponente.' },
  { key: 'hoshiningen', ids: [], names: ['hoshiningen'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'LIGHT', penaltyAttribute: 'DARK', boost: 500, penalty: 400, description: 'Monstros LUZ ganham 500 ATK/DEF; monstros TREVAS perdem 400 ATK/DEF.' },
  { key: 'star_boy', ids: [], names: ['star boy'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'WATER', penaltyAttribute: 'FIRE', boost: 500, penalty: 400, description: 'Monstros ÁGUA ganham 500 ATK/DEF; monstros FOGO perdem 400 ATK/DEF.' },
  { key: 'little_chimera', ids: [], names: ['little chimera'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'FIRE', penaltyAttribute: 'WATER', boost: 500, penalty: 400, description: 'Monstros FOGO ganham 500 ATK/DEF; monstros ÁGUA perdem 400 ATK/DEF.' },
  { key: 'milus_radiant', ids: [], names: ['milus radiant'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'EARTH', penaltyAttribute: 'WIND', boost: 500, penalty: 400, description: 'Monstros TERRA ganham 500 ATK/DEF; monstros VENTO perdem 400 ATK/DEF.' },
  { key: 'bladefly', ids: [], names: ['bladefly'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'WIND', penaltyAttribute: 'EARTH', boost: 500, penalty: 400, description: 'Monstros VENTO ganham 500 ATK/DEF; monstros TERRA perdem 400 ATK/DEF.' },
  { key: 'witchs_apprentice', ids: [], names: ["witch's apprentice", 'witchs apprentice'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, boostAttribute: 'DARK', penaltyAttribute: 'LIGHT', boost: 500, penalty: 400, description: 'Monstros TREVAS ganham 500 ATK/DEF; monstros LUZ perdem 400 ATK/DEF.' },
  { key: 'muka_muka', ids: [], names: ['muka muka'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, perHandCardBonus: 300, description: 'Ganha 300 ATK/DEF para cada carta na mão do seu controlador.' },
  { key: 'shadow_ghoul', ids: [], names: ['shadow ghoul'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, perGraveyardMonsterBonus: 100, description: 'Ganha 100 ATK para cada monstro no seu Cemitério.' },
  { key: 'lava_battleguard', ids: [], names: ['lava battleguard'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, partnerCardName: 'Swamp Battleguard', partnerAtkBonus: 500, description: 'Ganha 500 ATK enquanto você controlar Swamp Battleguard.' },
  { key: 'swamp_battleguard', ids: [], names: ['swamp battleguard'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, partnerCardName: 'Lava Battleguard', partnerAtkBonus: 500, description: 'Ganha 500 ATK enquanto você controlar Lava Battleguard.' },
  { key: 'crass_clown', ids: [], names: ['crass clown'], kind: 'monster', speed: 1, timing: 'positionChange', target: 'none', triggerOnly: true, description: 'Quando este monstro muda de Defesa para Ataque com a face para cima, devolva 1 monstro do oponente para a mão.' },
  { key: 'dream_clown', ids: [], names: ['dream clown'], kind: 'monster', speed: 1, timing: 'positionChange', target: 'none', triggerOnly: true, description: 'Quando este monstro muda de Ataque para Defesa com a face para cima, destrua 1 monstro do oponente.' },
  { key: 'tainted_wisdom', ids: [], names: ['tainted wisdom'], kind: 'monster', speed: 1, timing: 'positionChange', target: 'none', triggerOnly: true, description: 'Quando este monstro muda de Ataque para Defesa com a face para cima, embaralhe seu Deck.' },
  { key: 'the_little_swordsman_of_aile', ids: ['25109950'], names: ['the little swordsman of aile'], kind: 'monster', speed: 1, timing: 'main', target: 'ownMonster', description: 'Ofereça 1 outro monstro seu como Tributo; este monstro ganha 700 ATK até o fim do turno.' },
  { key: 'big_eye', ids: [], names: ['big eye'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Olhe as 5 cartas do topo do seu Deck e devolva-as em qualquer ordem.' },
  { key: 'yado_karu', ids: [], names: ['yado karu'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Devolva todas as cartas da sua mão ao Deck, embaralhe e compre a mesma quantidade.' },
  { key: 'dragon_piper', ids: [], names: ['dragon piper'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Destrua os Dragon Capture Jar virados para cima; se destruir algum, coloque todos os Dragões virados para cima em Ataque.' },
  { key: 'the_unhappy_maiden', ids: [], names: ['the unhappy maiden'], kind: 'monster', speed: 1, timing: 'battle', target: 'none', triggerOnly: true, description: 'Se for enviada ao Cemitério como resultado de batalha, encerre imediatamente a Fase de Batalha.' },
  // Spell Ruler: Magias de Campo por atributo (bônus e penalidade recalculados dinamicamente).
  { key: 'gaia_power', ids: [], names: ['gaia power'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros TERRA ganham 500 ATK e perdem 400 DEF.' },
  { key: 'luminous_spark', ids: [], names: ['luminous spark'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros LUZ ganham 500 ATK e perdem 400 DEF.' },
  { key: 'molten_destruction', ids: [], names: ['molten destruction'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros FOGO ganham 500 ATK e perdem 400 DEF.' },
  { key: 'rising_air_current', ids: ['45778932'], names: ['rising air current'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros VENTO ganham 500 ATK e perdem 400 DEF.' },
  { key: 'umiiruka', ids: [], names: ['umiiruka'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros ÁGUA ganham 500 ATK e perdem 400 DEF.' },
  { key: 'mystic_plasma_zone', ids: [], names: ['mystic plasma zone'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia de Campo: monstros TREVAS ganham 500 ATK e perdem 400 DEF.' },
  // Equipamentos universais de Spell Ruler.
  { key: 'axe_of_despair', ids: ['40619825'], names: ['axe of despair'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro com a face para cima; ele ganha 1000 ATK.' },
  { key: 'megamorph', ids: [], names: ['megamorph'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro: dobra seu ATK original enquanto seus LP forem menores que os do oponente; caso contrário, reduz seu ATK original pela metade.' },
  { key: 'black_pendant', ids: [], names: ['black pendant'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro com a face para cima; ele ganha 500 ATK.' },
  { key: 'horn_of_light', ids: ['38552107'], names: ['horn of light'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro com a face para cima; ele ganha 800 DEF.' },
  { key: 'horn_of_the_unicorn', ids: [], names: ['horn of the unicorn'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro com a face para cima; ele ganha 700 ATK/DEF.' },
  { key: 'malevolent_nuzzler', ids: ['99597615'], names: ['malevolent nuzzler'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe a 1 monstro com a face para cima; ele ganha 700 ATK.' },
  { key: 'rush_recklessly', ids: [], names: ['rush recklessly'], kind: 'spell', speed: 2, quick: true, timing: 'any', target: 'monster', description: 'Aumente o ATK de 1 monstro com a face para cima em 700 até o fim deste turno.' },
  { key: 'chorus_of_sanctuary', ids: [], names: ['chorus of sanctuary'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Aumente a DEF dos monstros que você controla em 500 até o fim deste turno.' },
  { key: 'maha_vailo', ids: [], names: ['maha vailo'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, perEquippedSpellBonus: 500, description: 'Ganha 500 ATK para cada Magia de Equipamento equipada a esta carta.' },
  // Spell Ruler — família de efeitos de Virar e gatilhos associados.
  { key: 'cyber_jar', ids: ['34124316'], names: ['cyber jar', 'jarro cibernetico', 'jarro cibernético'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: destrua todos os monstros; depois, cada duelista revela até 5 cartas do topo do Deck, Invoca por Invocação-Especial os monstros de Nível 4 ou menos e adiciona as demais cartas à mão.' },
  { key: 'hiros_shadow_scout', ids: ['81863068'], names: ["hiro's shadow scout", 'hiros shadow scout', 'escoteiro das sombras de hiro', 'escuteiro das sombras de hiro'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: o oponente compra 3 cartas; as Magias compradas são reveladas e enviadas ao Cemitério.' },
  { key: 'weather_report', ids: ['37243151'], names: ['weather report', 'relatorio do tempo', 'relatório do tempo'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: destrói todas as Espadas da Luz Reveladora face-up do oponente; se destruir alguma, concede uma Fase de Batalha adicional.' },
  { key: 'invader_of_the_throne', ids: ['13532663'], names: ['invader of the throne', 'invasor do trono'], kind: 'monster', speed: 1, timing: 'flip', target: 'none', triggerOnly: true, description: 'Efeito de Virar: troque o controle desta carta com 1 monstro do oponente; não pode ativar durante a Fase de Batalha.' },
  { key: 'spear_cretin', ids: ['58551308'], names: ['spear cretin', 'idiota da lanca', 'idiota da lança', 'cretino da lanca', 'cretino da lança'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, description: 'Depois de ser virado, quando for enviado ao Cemitério, cada duelista Invoca por Invocação-Especial 1 monstro do próprio Cemitério em Ataque com a face para cima ou Defesa com a face para baixo.' },
  // Spell Ruler — Ritual: Relinquished absorve 1 monstro rival como Equipamento.
  { key: 'relinquished', ids: ['64631466'], names: ['relinquished', 'renunciado'], kind: 'monster', speed: 1, timing: 'main', target: 'opponentMonster', description: 'Uma vez por turno: equipe 1 monstro controlado pelo oponente a esta carta (máx. 1). O ATK/DEF desta carta tornam-se iguais aos ATK/DEF originais do monstro equipado. Se esta carta seria destruída em batalha, destrua o monstro equipado em vez disso. Enquanto estiver equipada, o dano de batalha que você receber de uma batalha envolvendo esta carta será causado somente ao oponente. Sem equipamento, o dano de batalha funciona normalmente.' },
  // Spell Ruler — procedimento Toon clássico: Toon World é uma Magia Contínua, não uma Magia de Campo.
  { key: 'toon_world', ids: ['15259703'], names: ['toon world', 'mundo toon'], kind: 'spell', speed: 1, timing: 'main', target: 'none', cost: 'pay1000', continuous: true, description: 'Magia Contínua: pague 1000 LP para ativar. Se esta carta com a face para cima no campo for destruída, destrua todos os monstros Toon no campo.' },
  { key: 'toon_mermaid', ids: ['65458948'], names: ['toon mermaid', 'sereia toon'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, toonMonster: true, toonTributeCount: 0, attackLpCost: 500, cannotAttackSummonTurn: true, directAttack: true, description: 'Não pode ser Invocada Normalmente/Colocada. Primeiro deve ser Invocada por Invocação-Especial da mão enquanto você controla Toon World. Não pode atacar no turno em que for Invocada. Pague 500 LP para atacar. Se Toon World com a face para cima no campo for destruída, destrua esta carta. Pode atacar diretamente, a menos que o oponente controle um monstro Toon; nesse caso, deve atacar um monstro Toon.' },
  { key: 'toon_summoned_skull', ids: ['91842653'], names: ['toon summoned skull', 'caveira invocada toon'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, toonMonster: true, toonTributeCount: 1, attackLpCost: 500, cannotAttackSummonTurn: true, directAttack: true, description: 'Não pode ser Invocada Normalmente/Colocada. Primeiro deve ser Invocada por Invocação-Especial da mão ao oferecer 1 monstro como Tributo enquanto você controla Toon World. Não pode atacar no turno em que for Invocada. Pague 500 LP para atacar. Se Toon World com a face para cima no campo for destruída, destrua esta carta. Pode atacar diretamente, a menos que o oponente controle um monstro Toon; nesse caso, deve atacar um monstro Toon.' },
  { key: 'manga_ryu_ran', ids: ['38369349'], names: ['manga ryu ran'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, toonMonster: true, toonTributeCount: 2, attackLpCost: 500, cannotAttackSummonTurn: true, directAttack: true, description: 'Sempre é tratada como uma carta Toon. Não pode ser Invocada Normalmente/Colocada. Primeiro deve ser Invocada por Invocação-Especial da mão ao oferecer 2 monstros como Tributo enquanto você controla Toon World. Não pode atacar no turno em que for Invocada. Pague 500 LP para atacar. Se Toon World com a face para cima no campo for destruída, destrua esta carta. Pode atacar diretamente, a menos que o oponente controle um monstro Toon; nesse caso, deve atacar um monstro Toon.' },
  { key: 'blue_eyes_toon_dragon', ids: ['23995346'], names: ['blue eyes toon dragon', 'dragao branco de olhos azuis toon', 'dragão branco de olhos azuis toon'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, toonMonster: true, toonTributeCount: 2, attackLpCost: 500, cannotAttackSummonTurn: true, directAttack: true, description: 'Não pode ser Invocada Normalmente/Colocada. Primeiro deve ser Invocada por Invocação-Especial da mão ao oferecer 2 monstros como Tributo enquanto você controla Toon World. Não pode atacar no turno em que for Invocada. Pague 500 LP para atacar. Se Toon World com a face para cima no campo for destruída, destrua esta carta. Pode atacar diretamente, a menos que o oponente controle um monstro Toon; nesse caso, deve atacar um monstro Toon.' },
  // Spell Ruler — controle de monstros e manipulação de posição.
  { key: 'snatch_steal', ids: ['45986603'], names: ['snatch steal', 'roubo precipitado'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentMonster', equip: true, continuous: true, description: 'Magia de Equipamento: equipe apenas a um monstro com a face para cima controlado pelo oponente e assuma o controle dele. Durante cada Fase de Preparação do oponente, ele ganha 1000 LP.' },
  { key: 'spellbinding_circle', ids: ['18807108'], names: ['spellbinding circle', 'circulo da profecia', 'círculo da profecia'], kind: 'trap', speed: 2, timing: 'any', target: 'opponentMonster', continuous: true, description: 'Armadilha Contínua: escolha 1 monstro com a face para cima controlado pelo oponente; ele não pode atacar nem mudar sua posição de batalha. Quando ele for destruído, destrua esta carta.' },
  { key: 'darkness_approaches', ids: ['80168720'], names: ['darkness approaches', 'a escuridao se aproxima', 'a escuridão se aproxima'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', cost: 'discardTwoHand', description: 'Descarte 2 cartas da sua mão; escolha 1 monstro com a face para cima e mude-o para a Posição de Defesa com a face para baixo.' },
  // Spell Ruler — descarte, inspeção da mão e taxação de recursos.
  { key: 'confiscation', ids: ['17375316'], names: ['confiscation', 'confiscação'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentHandCard', cost: 'pay1000', description: 'Pague 1000 LP; olhe a mão do oponente, escolha 1 carta e descarte-a no Cemitério dele.' },
  { key: 'delinquent_duo', ids: ['44763025'], names: ['delinquent duo', 'duo delinquente'], kind: 'spell', speed: 1, timing: 'main', target: 'none', cost: 'pay1000', description: 'Pague 1000 LP; o oponente descarta 1 carta aleatória e, se ainda tiver cartas na mão, escolhe e descarta mais 1.' },
  { key: 'the_forceful_sentry', ids: ['42829885'], names: ['the forceful sentry', 'sentinela implacavel', 'sentinela implacável'], kind: 'spell', speed: 1, timing: 'main', target: 'opponentHandCard', description: 'Olhe a mão do oponente, escolha 1 carta e devolva-a ao Deck dele; depois, o Deck é embaralhado.' },
  { key: 'chain_energy', ids: ['79323590'], names: ['chain energy', 'energia em cadeia'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia Contínua: cada duelista paga 500 LP por cada carta que Invocar Normalmente, Invocar por Invocação-Especial, Baixar ou ativar a partir da própria mão.' },
  // Spell Ruler — manipulação de Equipamentos e redirecionamento de alvos.
  { key: 'tailor_of_the_fickle', ids: ['43641473'], names: ['tailor of the fickle', 'alfaiate inconstante'], kind: 'spell', speed: 2, quick: true, timing: 'any', target: 'tailorEquipCard', description: 'Magia Rápida: escolha 1 Card de Equipamento equipado a um monstro e transfira-o para outro alvo correto.' },
  { key: 'fairys_hand_mirror', ids: ['17653779'], names: ["fairy's hand mirror", 'espelho de mao da fada', 'espelho de mão da fada', 'espelho de mao do anjo', 'espelho de mão do anjo'], kind: 'trap', speed: 2, timing: 'any', target: 'fairyHandMirrorTarget', description: 'Quando o oponente ativa uma Magia que escolhe exatamente 1 monstro (e nenhum outro card) no campo como alvo: escolha outro alvo apropriado; aquela Magia passa a escolher o novo alvo.' },
  { key: 'eternal_rest', ids: ['95051344'], names: ['eternal rest', 'repouso eterno', 'descanso eterno'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Destrua todos os monstros equipados com Cards de Equipamento.' },
  // Spell Ruler — restrição de ataques, custo de declaração e substituição do Cemitério.
  { key: 'gravekeepers_servant', ids: ['16762937'], names: ["gravekeeper's servant", 'gravekeepers servant', 'servo do cemiterio', 'servo do cemitério'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia Contínua: para declarar um ataque contra o controlador desta carta, o adversário deve enviar 1 carta do topo do próprio Deck ao Cemitério.' },
  { key: 'toll', ids: ['82003859'], names: ['toll', 'pedagio', 'pedágio'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia Contínua: cada duelista paga 500 LP para declarar cada ataque.' },
  { key: 'messenger_of_peace', ids: ['44656491'], names: ['messenger of peace', 'mensageiro da paz'], kind: 'spell', speed: 1, timing: 'main', target: 'none', continuous: true, description: 'Magia Contínua: monstros com 1500 ATK ou mais não podem atacar. Na Fase de Preparação do controlador, pague 100 LP ou destrua esta carta.' },
  { key: 'banisher_of_the_light', ids: ['61528025'], names: ['banisher of the light', 'banidor da luz', 'banidora da luz'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto esta carta estiver com a face para cima no campo, qualquer carta que seria enviada ao Cemitério é banida em vez disso.' },
  // Spell Ruler — recrutadores de batalha: buscam do Deck um monstro do mesmo Atributo com até 1500 ATK.
  { key: 'giant_rat', ids: ['97017120'], names: ['giant rat', 'rato gigante'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'EARTH', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro TERRA com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'ufo_turtle', ids: ['60806437'], names: ['ufo turtle', 'tartaruga ufo'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'FIRE', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro FOGO com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'mother_grizzly', ids: ['57839750'], names: ['mother grizzly', 'mae urso', 'mãe urso'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'WATER', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro ÁGUA com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'flying_kamakiri_1', ids: ['84834865'], names: ['flying kamakiri #1', 'flying kamakiri 1'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'WIND', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro VENTO com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'shining_angel', ids: ['95956346'], names: ['shining angel', 'anjo brilhante'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'LIGHT', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro LUZ com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'mystic_tomato', ids: ['83011277'], names: ['mystic tomato', 'tomate mistico', 'tomate místico'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleRecruiterAttribute: 'DARK', description: 'Se destruído em batalha e enviado ao Cemitério: você pode Invocar por Invocação-Especial do Deck 1 monstro TREVAS com 1500 ATK ou menos, em Ataque com a face para cima.' },
  { key: 'giant_germ', ids: ['95178994'], names: ['giant germ', 'germe gigante'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleSwarm: 'giant_germ', description: 'Se destruído em batalha e enviado ao Cemitério: cause 500 de dano ao oponente; depois, você pode Invocar por Invocação-Especial qualquer número de Giant Germ do Deck em Ataque com a face para cima.' },
  { key: 'nimble_momonga', ids: ['22567609'], names: ['nimble momonga', 'momonga agil', 'momonga ágil'], kind: 'monster', speed: 1, timing: 'trigger', target: 'none', triggerOnly: true, battleSwarm: 'nimble_momonga', description: 'Se destruído em batalha e enviado ao Cemitério: ganhe 1000 LP; depois, você pode Invocar por Invocação-Especial qualquer número de Nimble Momonga do Deck em Defesa com a face para baixo.' },
  // Os dois buscadores de Ritual ativam quando são Invocados Normalmente ou por Virar.
  { key: 'senju_of_the_thousand_hands', ids: ['23401839'], names: ['senju of the thousand hands', 'senju das mil maos', 'senju das mil mãos'], kind: 'monster', speed: 1, timing: 'normalOrFlipSummon', target: 'none', triggerOnly: true, description: 'Quando Invocado Normalmente ou por Virar: você pode adicionar 1 Monstro de Ritual do Deck à mão.' },
  { key: 'sonic_bird', ids: ['57617178'], names: ['sonic bird', 'passaro sonico', 'pássaro sônico'], kind: 'monster', speed: 1, timing: 'normalOrFlipSummon', target: 'none', triggerOnly: true, description: 'Quando Invocado Normalmente ou por Virar: você pode adicionar 1 Magia de Ritual do Deck à mão.' },
  // Spell Ruler — modificadores de combate e posição.
  { key: 'boar_soldier', ids: ['21340051'], names: ['boar soldier', 'soldado javali'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, flipSummonOnly: true, destroyOnNormalSummon: true, opponentMonsterAtkPenalty: 1000, description: 'Só pode ser Invocado por Invocação por Virar. Se Invocado Normalmente em Ataque, é destruído. Enquanto o oponente controlar pelo menos 1 monstro, perde 1000 ATK.' },
  { key: 'dark_zebra', ids: ['59784896'], names: ['dark zebra', 'zebra das trevas'], kind: 'monster', speed: 1, timing: 'standby', target: 'none', triggerOnly: true, continuous: true, standbyDefenseWhenAlone: true, description: 'Se for a única carta que você controla durante sua Fase de Preparação, é colocada automaticamente em Defesa. Você não pode mudar sua posição neste turno.' },
  { key: 'flash_assailant', ids: ['96890582'], names: ['flash assailant', 'assaltante relampago', 'assaltante relâmpago'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, perHandCardPenalty: 400, description: 'Perde 400 ATK/DEF para cada carta na mão do seu controlador.' },
  { key: 'karate_man', ids: ['23289281'], names: ['karate man', 'homem karate', 'homem karatê'], kind: 'monster', speed: 1, timing: 'main', target: 'none', description: 'Uma vez por turno: dobre o ATK original desta carta até a Fase Final. Se ativar este efeito, destrua esta carta durante a Fase Final.' },
  // Spell Ruler — monstros reativos à mudança de controle e ao envio por efeitos rivais.
  { key: 'ameba', ids: ['95174353'], names: ['ameba', 'ameba'], kind: 'monster', speed: 1, timing: 'controlShift', target: 'none', triggerOnly: true, description: 'Quando o controle deste monstro face-up mudar para o oponente, cause 2000 de dano ao novo controlador. Só pode ser usado uma vez enquanto permanecer face-up.' },
  { key: 'griggle', ids: ['95744531'], names: ['griggle'], kind: 'monster', speed: 1, timing: 'controlShift', target: 'none', triggerOnly: true, description: 'Quando o controle deste monstro face-up mudar para o oponente, ganhe 3000 LP. Só pode ser usado uma vez enquanto permanecer face-up.' },
  { key: 'electric_snake', ids: ['11324436'], names: ['electric snake', 'cobra eletrica', 'cobra elétrica'], kind: 'monster', speed: 1, timing: 'graveyard', target: 'none', triggerOnly: true, description: 'Quando descartado da sua mão ao Cemitério por um efeito de carta controlada pelo oponente: compre 2 cartas.' },
  { key: 'minar', ids: ['32539892'], names: ['minar'], kind: 'monster', speed: 1, timing: 'graveyard', target: 'none', triggerOnly: true, description: 'Quando descartado diretamente da sua mão ao Cemitério por um efeito de carta controlada pelo oponente: cause 1000 de dano ao oponente.' },
  { key: 'penguin_knight', ids: ['36039163'], names: ['penguin knight', 'cavaleiro pinguim'], kind: 'monster', speed: 1, timing: 'graveyard', target: 'none', triggerOnly: true, description: 'Quando enviado diretamente do Deck ao Cemitério por um efeito de carta controlada pelo oponente: embaralhe seu Cemitério no Deck.' },
  // Spell Ruler — efeitos ainda não cobertos do set.
  { key: 'jigen_bakudan', ids: [], names: ['jigen bakudan'], kind: 'monster', speed: 1, timing: 'standby', target: 'none', description: 'Efeito de Virar: na sua próxima Fase de Preparação, pode oferecer este monstro como Tributo para destruir os demais monstros que você controla e causar ao oponente dano igual à metade da soma dos ATK originais destruídos.' },
  { key: 'curse_of_fiend', ids: [], names: ['curse of fiend', 'maldicao do demonio', 'maldição do demônio'], kind: 'spell', speed: 1, timing: 'standby', target: 'none', description: 'Só pode ser ativada durante a Fase de Preparação: muda as posições de batalha de todos os monstros com a face para cima; as posições não podem ser mudadas novamente durante este turno, exceto por efeitos de cartas.' },
  { key: 'painful_choice', ids: [], names: ['painful choice', 'escolha dolorosa'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Escolha 5 cartas do seu Deck e revele-as ao oponente; ele escolhe 1 para sua mão e as outras 4 são enviadas ao Cemitério.' },
  { key: 'final_destiny', ids: [], names: ['final destiny', 'destino final'], kind: 'spell', speed: 1, timing: 'main', target: 'none', description: 'Descarte 5 cartas da mão como custo; destrua todas as cartas no campo.' },
  { key: 'ceremonial_bell', ids: [], names: ['ceremonial bell', 'sino cerimonial'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto este monstro permanecer com a face para cima no campo, ambos os duelistas devem manter suas mãos reveladas.' },
  { key: 'kotodama', ids: ['19406822'], names: ['kotodama'], kind: 'monster', speed: 1, timing: 'continuous', target: 'none', triggerOnly: true, continuous: true, description: 'Enquanto estiver com a face para cima, se houver monstros com o mesmo nome com a face para cima no campo, destrua todos os monstros com aquele nome.' },
  { key: 'eatgaboon', ids: [], names: ['eatgaboon'], kind: 'trap', speed: 2, timing: 'summon', target: 'context', description: 'Quando o oponente Invocar Normalmente um monstro com 500 ATK ou menos, destrua esse monstro.' },
  { key: 'house_of_adhesive_tape', ids: [], names: ['house of adhesive tape'], kind: 'trap', speed: 2, timing: 'summon', target: 'context', description: 'Quando o oponente Invocar Normalmente um monstro com 500 DEF ou menos, destrua esse monstro.' },
  { key: 'snake_fang', ids: [], names: ['snake fang'], kind: 'trap', speed: 2, timing: 'any', target: 'monster', description: 'Selecione 1 monstro com a face para cima no campo; ele perde 500 DEF até o fim deste turno.' },
  { key: 'the_reliable_guardian', ids: [], names: ['the reliable guardian', 'guardiao confiavel', 'guardião confiável'], kind: 'spell', speed: 2, quick: true, timing: 'any', target: 'monster', description: 'Magia Rápida: selecione 1 monstro com a face para cima; ele ganha 700 DEF até o fim deste turno.' },
  { key: 'magical_labyrinth', ids: ['64389297'], names: ['magical labyrinth', 'labirinto magico', 'labirinto mágico'], kind: 'spell', speed: 1, timing: 'main', target: 'monster', equip: true, continuous: true, description: 'Equipe somente a Labyrinth Wall. Você pode oferecer o monstro equipado como Tributo; Invoque por Invocação-Especial 1 Wall Shadow do seu Deck.' }
];

const byId = new Map();
const byName = new Map();
for (const def of definitions) {
  for (const id of def.ids) byId.set(String(Number(id)), def);
  for (const name of def.names) byName.set(normalize(name), def);
}

function getEffectDefinition(card) {
  if (!card) return null;
  const id = String(Number(card.id));
  if (id !== 'NaN' && byId.has(id)) return byId.get(id);
  return byName.get(normalize(card.name)) || null;
}

function getEffectDefinitionByKey(key) { return definitions.find(def => def.key === key) || null; }

function effectCatalog() {
  return definitions.map(({ key, kind, speed, quick, timing, target, description, race, attribute, equip, continuous, triggerOnly, fusionMaterialSubstitute, perFaceUpPlantBonus, toonMonster, toonTributeCount, attackLpCost, cannotAttackSummonTurn, directAttack, flipSummonOnly, destroyOnNormalSummon, opponentMonsterAtkPenalty, perHandCardPenalty, standbyDefenseWhenAlone }) => ({ key, kind, speed, quick: Boolean(quick), timing, target, description, race, attribute, equip: Boolean(equip), continuous: Boolean(continuous), triggerOnly: Boolean(triggerOnly), fusionMaterialSubstitute: Boolean(fusionMaterialSubstitute), perFaceUpPlantBonus: Number(perFaceUpPlantBonus || 0), toonMonster: Boolean(toonMonster), toonTributeCount: Number(toonTributeCount || 0), attackLpCost: Number(attackLpCost || 0), cannotAttackSummonTurn: Boolean(cannotAttackSummonTurn), directAttack: Boolean(directAttack), flipSummonOnly: Boolean(flipSummonOnly), destroyOnNormalSummon: Boolean(destroyOnNormalSummon), opponentMonsterAtkPenalty: Number(opponentMonsterAtkPenalty || 0), perHandCardPenalty: Number(perHandCardPenalty || 0), standbyDefenseWhenAlone: Boolean(standbyDefenseWhenAlone) }));
}

// Catálogo para a interface do duelo: apenas metadados públicos usados para decidir quais
// botões exibir. O servidor continua validando toda ativação em applyAction.
function effectCatalogForClient() {
  return effectCatalog().map((entry, index) => ({
    ...entry,
    ids: definitions[index].ids.map(id => Number(id)).filter(Number.isSafeInteger),
    names: definitions[index].names.map(normalize)
  }));
}

module.exports = {
  getEffectDefinition, getEffectDefinitionByKey, effectCatalog, effectCatalogForClient, normalize, normalizeRace, normalizeAttribute,
  supportedEffectCardIds: [...new Set(definitions.flatMap(def => def.ids.map(id => Number(id)).filter(Number.isSafeInteger)))]
};
