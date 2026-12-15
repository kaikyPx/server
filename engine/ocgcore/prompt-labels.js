'use strict';
// IDs verified against the pinned core constants and official CardScripts.
// In modern protocol, aux.Stringid uses a 20-bit string index, not 4 bits.
const raceNames=['Guerreiro','Mago','Fada','Demônio','Zumbi','Máquina','Aqua','Piro','Rocha','Besta Alada','Planta','Inseto','Trovão','Dragão','Besta','Besta-Guerreira','Dinossauro','Peixe','Serpente Marinha','Réptil','Psíquico','Besta Divina','Deus Criador','Wyrm','Ciberso','Ilusão','Ciborgue','Cavaleiro Mágico','Dragão Superior','Psíquico Ômega','Guerreiro Celestial','Galáxia'];
const attributes=['TERRA','ÁGUA','FOGO','VENTO','LUZ','TREVAS','DIVINO'];
const systemLabels={30:'Deseja continuar o ataque e escolher um novo alvo?',31:'Ataque direto?',70:'Monstro',71:'Magia',72:'Armadilha',1056:'Fusão',1057:'Ritual',1063:'Sincro',1073:'Xyz',1074:'Pêndulo',573:'Adicionar à mão',1152:'Invocar por Invocação-Especial',1213:'Revelar uma carta',1214:'Não revelar uma carta'};
// Descrições do sistema confirmadas nos pontos de emissão do core e nos scripts Lua.
Object.assign(systemLabels,{"1":"Usar o procedimento normal (sem efeito adicional)","10":"Remover os contadores normalmente","11":"Pagar Pontos de Vida","12":"Remover materiais Xyz normalmente","32":"Realizar uma segunda Fase de Batalha?","60":"Cara","61":"Coroa","65":"Escolher o efeito da carta","80":"Ir para a Fase de Batalha","81":"Ir para a Fase Final","90":"Deseja oferecer tributos?","94":"Deseja aplicar o efeito opcional?","96":"Usar este efeito para evitar a destruição?","97":"Colocar esta carta na zona de Magias e Armadilhas em vez de enviá-la ao Cemitério?","210":"Adicionar mais uma carta à mão?","218":"Usar este efeito em vez de pagar Pontos de Vida?","219":"Usar este efeito em vez de remover materiais Xyz?","220":"Usar este efeito em vez de remover contadores?","221":"Deseja ativar o efeito desencadeado desta carta?","1160":"Ativar como Magia Pêndulo"});
// Traduções exatas de descrições da BabelCDB: só aplicadas se a fonte coincidir.
const cardLabels = {
 "75104488783872": [
  "Toss coin and call it",
  "Lançar a moeda e escolher cara ou coroa"
 ],
 "75104489832448": [
  "Toss coin and call it",
  "Lançar a moeda e escolher cara ou coroa"
 ],
 "22648138498048": [
  "Change ATK",
  "Alterar o ATK"
 ],
 "22648138498049": [
  "Pay 500 LP for the maintenance cost of \"Fairy Box\"?",
  "Pagar 500 PV para manter Fairy Box?"
 ],
 "38338693169152": [
  "Activate the effect of \"Second Coin Toss\"?",
  "Ativar o efeito de Second Coin Toss?"
 ],
 "85438454824960": [
  "Destroy",
  "Lançar 3 moedas para tentar destruir 1 monstro do oponente"
 ],
 "20084040925184": [
  "Do you want to change attack target?",
  "Deseja alterar o alvo do ataque?"
 ],
 "20084040925185": [
  "Select target",
  "Selecionar o alvo"
 ],
 "77732805345280": [
  "Destroy 1 monster on the field.",
  "Destruir 1 monstro no campo"
 ],
 "42614188408832": [
  "Reduce damage to 0",
  "Reduzir o dano a 0"
 ],
 "42614189457408": [
  "Reduce damage to 0",
  "Reduzir o dano a 0"
 ],
 "23446138388480": [
  "Pay 2000 LP to keep \"Mirror Wall\"?",
  "Pagar 2000 PV para manter Mirror Wall?"
 ],
 "64739787931648": [
  "Pay 700LP?",
  "Pagar 700 PV?"
 ],
 "46825724706816": [
  "Pay 100LP?",
  "Pagar 100 PV?"
 ],
 "68655821881344": [
  "Tribute 1 monster for the effect of \"The Unfriendly Amazon\"?",
  "Oferecer 1 monstro como tributo para manter esta carta?"
 ],
 "86436235706368": [
  "Pay 1000 LP?",
  "Pagar 1000 PV?"
 ],
 "98450543738880": [
  "Return 1 monster on your opponent's field to the owner's hand.",
  "Devolver 1 monstro do oponente à mão do dono"
 ],
 "13857173012480": [
  "Destroy 1 monster on your opponent's field.",
  "Destruir 1 monstro no campo do oponente"
 ],
 "27474961367040": [
  "Search",
  "Buscar uma carta"
 ],
 "81799794393088": [
  "Search card",
  "Buscar uma carta"
 ],
 "98483039109120": [
  "Return to hand",
  "Devolver à mão"
 ],
 "98483039109121": [
  "Return Monster Cards to hand?",
  "Devolver monstros à mão?"
 ],
 "43888325689344": [
  "Destroy all Special Summoned monsters on the field.",
  "Destruir todos os monstros Invocados por Invocação-Especial no campo"
 ],
 "48123852357632": [
  "Special Summon",
  "Invocação-Especial"
 ],
 "48123852357633": [
  "Would you like to Special Summon from graveyard?",
  "Deseja Invocar por Invocação-Especial do Cemitério?"
 ],
 "33330696290304": [
  "Search",
  "Buscar uma carta"
 ],
 "33375319490560": [
  "Take control",
  "Assumir o controle"
 ],
 "1892184752128": [
  "Select effect",
  "Escolher o efeito"
 ],
 "1892184752129": [
  "Discard 1 random card",
  "Descartar 1 carta aleatória da mão"
 ],
 "1892184752130": [
  "Select 1 monster on your field and destroy it",
  "Escolher e destruir 1 monstro no seu campo"
 ],
 "17010676203520": [
  "Destroy immediately",
  "Destruir imediatamente"
 ],
 "60768523386880": [
  "Draw card",
  "Comprar uma carta"
 ],
 "310901735424": [
  "Tribute 1 monster for the effect of \"The Regulation of Tribe\"?",
  "Oferecer 1 monstro como tributo para manter esta carta?"
 ],
 "23663853174785": [
  "Special Summon another \"Nimble Momonga\" from your Deck?",
  "Invocar por Invocação-Especial outro monstro \"Nimble Momonga\" do Deck?"
 ],
 "63001454444544": [
  "Set 1 Card?",
  "Baixar 1 carta?"
 ],
 "89760221626368": [
  "Do you want to activate the effect of \"Last Will\"?",
  "Deseja ativar o efeito de Last Will?"
 ],
 "90385495883776": [
  "Gain 700 ATK",
  "Ganhar 700 ATK"
 ],
 "90385495883777": [
  "Gain 700 DEF",
  "Ganhar 700 DEF"
 ],
 "99802408812545": [
  "Special Summon another \"Giant Germ\" from your Deck?",
  "Invocar por Invocação-Especial outro monstro \"Giant Germ\" do Deck?"
 ],
 "99914785751040": [
  "Special Summon all of the materials that were used for its Fusion Summon?",
  "Invocar por Invocação-Especial todos os materiais usados na Invocação-Fusão?"
 ]
};
// Two stale descriptions in the CDB were checked against the exact Lua script.
cardLabels[String(32807846n<<20n)]=['Search 1 Level 4 or Warrior monster','Adicionar 1 monstro Guerreiro de Nível 4 ou menor do Deck à mão'];
cardLabels[String(50412166n<<20n)]=['Reduce Battle Damage to monsters that include "Gravekeeper\'s" in their card name 0.','Impedir que seus monstros "Gravekeeper\'s" sejam destruídos em batalha até a Fase Final'];
const commonLabels = new Map(Object.entries({
 "Special Summon": "Invocar por Invocação-Especial",
 "Inflict damage": "Causar dano",
 "Destroy": "Destruir",
 "Return to hand": "Devolver à mão",
 "Return to deck": "Devolver ao Deck",
 "Gain LP": "Recuperar PV",
 "Gain attack": "Aumentar o ATK",
 "Activate 1 of these effects": "Ativar 1 destes efeitos",
 "Change battle position": "Alterar a posição de batalha",
 "Equip": "Equipar",
 "Flip into face-down Defense Position.": "Colocar em Posição de Defesa com a face para baixo",
 "Draw card": "Comprar uma carta",
 "Banish": "Banir",
 "Reduce ATK to 0": "Reduzir o ATK a 0",
 "Take control": "Assumir o controle",
 "Flip into face-down Defense Position": "Colocar em Posição de Defesa com a face para baixo",
 "Search": "Buscar uma carta",
 "Negate effect": "Negar o efeito",
 "Switch control": "Trocar o controle",
 "Destroy 1 Spell/Trap on the field": "Destruir 1 Magia/Armadilha no campo",
 "Send the top 2 cards of your opponent's Deck to the GY": "Enviar as 2 cartas do topo do Deck do oponente ao Cemitério",
 "Remove Spell Counter?": "Remover um Contador de Magia?",
 "Place counter": "Colocar um contador",
 "Place spell counter": "Colocar um Contador de Magia",
 "Gain ATK": "Aumentar o ATK",
 "Switch attack target": "Alterar o alvo do ataque",
 "Inflict 800 damage to your opponent.": "Causar 800 de dano ao oponente",
 "Draw": "Comprar carta",
 "Add to hand?": "Adicionar à mão?",
 "Destroy Trap Card": "Destruir uma Armadilha",
 "Cannot attack": "Não pode atacar",
 "Increase ATK and DEF": "Aumentar o ATK e a DEF",
 "Negate and destroy Spell Card": "Negar e destruir a Magia",
 "Coin toss": "Lançar moeda",
 "Add to hand": "Adicionar à mão",
 "Increase ATK": "Aumentar o ATK",
 "Special Summon this card to the opponent's field": "Invocar esta carta por Invocação-Especial no campo do oponente",
 "1000 damage": "Causar 1000 de dano",
 "Afected by \"Lava Golem\": cannot Normal Summon/Set this turn": "Sob efeito de \"Lava Golem\": não pode realizar Invocação-Normal/Baixar neste turno",
 "Destroy that Equip Card(s)": "Destruir a(s) Carta(s) de Equipamento",
 "Select the card whose turn count will move forward": "Escolher a carta cujo contador de turnos será adiantado",
 "Activate effect": "Ativar efeito",
 "Place 1 face-up monster to the top of the Deck": "Colocar 1 monstro com a face para cima no topo do Deck",
 "Return 1 monster to the Deck and 1 to the hand": "Devolver 1 monstro ao Deck e 1 à mão",
 "Inflict 500 damage": "Causar 500 de dano",
 "Draw 1 card": "Comprar 1 carta",
 "Make your opponent skip their next Battle Phase": "Fazer o oponente pular a próxima Fase de Batalha",
 "Affected by \"Great Long Nose\": will skip next Battle Phase": "Sob efeito de \"Great Long Nose\": pulará a próxima Fase de Batalha",
 "Self Destruct": "Destruir esta carta",
 "Make your opponent skip their next Draw Phase": "Fazer o oponente pular a próxima Fase de Compra",
 "Affected by \"Yata-Garasu\": will skip next Draw Phase": "Sob efeito de \"Yata-Garasu\": pulará a próxima Fase de Compra",
 "Equip this card": "Equipar esta carta",
 "LP Recovery": "Recuperar PV",
 "Special Summon 1 \"Bubonic Vermin\" from your Deck?": "Invocar por Invocação-Especial 1 \"Bubonic Vermin\" do seu Deck?",
 "Return to Graveyard": "Devolver ao Cemitério",
 "Activate the effect of \"Skull Lair\"?": "Ativar o efeito de \"Skull Lair\"?",
 "Please select the number of monsters to banish": "Escolha a quantidade de monstros para banir",
 "Destroy 1 monster": "Destruir 1 monstro",
 "Gain 1200 Life Points.": "Recuperar 1200 PV",
 "Destroy Spell Card": "Destruir uma Magia",
 "Increase your hand size limit to 7": "Aumentar o limite de cartas na mão para 7",
 "Affected by \"Hieroglyph Lithograph\": hand size limit has been changed to 7": "Sob efeito de \"Hieroglyph Lithograph\": limite de cartas na mão alterado para 7",
 "It becomes the End Phase of this turn": "Avançar para a Fase Final deste turno",
 "Affected by \"Sasuke Samurai #2\"": "Sob efeito de \"Sasuke Samurai #2\"",
 "Shuffle my Deck": "Embaralhar meu Deck",
 "Shuffle opponen't Deck": "Embaralhar o Deck do oponente",
 "Destroy all monsters your opponent controls": "Destruir todos os monstros que o oponente controla",
 "Change ATK": "Alterar o ATK",
 "Destroy 1 monster your opponent controls.": "Destruir 1 monstro que o oponente controla",
 "Return 1 Spell/Trap your opponent controls to the hand": "Devolver 1 Magia/Armadilha que o oponente controla à mão",
 "Roll dice": "Lançar dado",
 "Special Summon 1 Fairy-Type monster from your Graveyard whose Level is equal to the number rolled?": "Invocar por Invocação-Especial 1 monstro Fada do seu Cemitério com Nível igual ao resultado do dado?",
 "Reveal card in the Hand": "Revelar carta na mão",
 "Gain ATK and DEF": "Aumentar o ATK e a DEF",
 "Changes Deck order": "Alterar a ordem das cartas do Deck",
 "Destroy all Spells/Traps your opponent controls.": "Destruir todas as Magias/Armadilhas que o oponente controla",
 "Destroy 1 card": "Destruir 1 carta",
 "Activate the effect of \"Type Zero Magic Crusher\"?": "Ativar o efeito de \"Type Zero Magic Crusher\"?",
 "Change attack target": "Alterar o alvo do ataque",
 "Create token": "Criar Ficha",
 "Please select 1 Monster Card": "Escolha 1 Card de Monstro",
 "Please select 2 non-Monster Cards": "Escolha 2 cartas que não sejam Monstros",
 "Declare 1 card name": "Declarar o nome de 1 carta",
 "Double the ATK of all Machine monsters you control": "Dobrar o ATK de todos os monstros Máquina que você controla",
 "Affected by \"Limiter Removal\"": "Sob efeito de \"Limiter Removal\"",
 "Select 1 Ritual Monster Card from your Deck": "Escolher 1 Monstro de Ritual do seu Deck",
 "Select Field Spell card": "Escolher uma Magia de Campo",
 "Fusion Summon 1 Fusion Monster from your Extra Deck": "Invocar por Invocação-Fusão 1 Monstro de Fusão do seu Deck Adicional",
 "Select Trap card": "Escolher uma Armadilha",
 "Negate and destroy": "Negar e destruir",
 "Equip 1 Union monster to an appropriate monster": "Equipar 1 monstro União a um monstro apropriado",
 "Special Summon 1 equipped Union Monster Card": "Invocar por Invocação-Especial 1 Monstro União equipado",
 "Shuffle": "Embaralhar",
 "Shuffle deck": "Embaralhar o Deck",
 "Attack twice": "Atacar duas vezes",
 "Special Summon 3 \"Ojama Tokens\"": "Invocar por Invocação-Especial 3 \"Fichas Ojama\"",
 "Spell recovery": "Recuperar uma Magia",
 "Destroy all face-up monsters of the declared Type on the field.": "Destruir todos os monstros com a face para cima do Tipo declarado no campo",
 "Return to top Deck": "Devolver ao topo do Deck",
 "Fusion Summon": "Invocar por Invocação-Fusão",
 "Halve the ATK of a monster and increase the ATK of another": "Reduzir o ATK de um monstro à metade e aumentar o ATK de outro",
 "Select the monster to halve its ATK": "Escolher o monstro cujo ATK será reduzido à metade",
 "Select the monster to gain ATK": "Escolher o monstro que ganhará ATK",
 "Move 1 Spell Counter from this card to another face-up card that you can place a Spell Counter on.": "Mover 1 Contador de Magia desta carta para outra carta com a face para cima que possa receber um Contador de Magia",
 "Flip 1 monster face-down": "Virar 1 monstro com a face para baixo",
 "Places on the top of your Deck.": "Colocar no topo do seu Deck",
 "Please select Head or Tails": "Escolha cara ou coroa",
 "Head": "Cara",
 "Tails": "Coroa",
 "Affected by \"Gamble\"": "Sob efeito de \"Gamble\"",
 "Negate the activation and the effect of a Spell Card that targets 1 monster on the field and destroy the Spell Card": "Negar a ativação e o efeito de uma Magia que tem 1 monstro no campo como alvo e destruí-la",
 "Send 1 Spell Card from your hand to the Graveyard to negate the activation and the effect of a Spell Card and destroy it": "Enviar 1 Magia da sua mão ao Cemitério para negar a ativação e o efeito de uma Magia e destruí-la",
 "Gain LP equal to battle damage": "Recuperar PV iguais ao dano de batalha",
 "Inflict 1000 points of damage to your opponent for each of your Standby Phases": "Causar 1000 de dano ao oponente em cada uma das suas Fases de Apoio",
 "Declare card type": "Declarar o tipo de carta",
 "Use the effect of \"Ordeal of a Traveler\"?": "Usar o efeito de \"Ordeal of a Traveler\"?",
 "Destroy 1 Equip Card on the field": "Destruir 1 Carta de Equipamento no campo",
 "Equip 1 Equip Card on the field to this card": "Equipar 1 Carta de Equipamento no campo a esta carta",
 "Return to the top of the Deck.": "Devolver ao topo do Deck",
 "Return all monsters your opponent controls to their owner's hand": "Devolver todos os monstros que o oponente controla à mão dos donos",
 "Look at your top card next Draw Phase": "Olhar a carta do topo do seu Deck na próxima Fase de Compra",
 "Affected by \"Maharaghi\": will look at top card next Draw Phase": "Sob efeito de \"Maharaghi\": olhará a carta do topo do Deck na próxima Fase de Compra",
 "Return to top of deck": "Devolver ao topo do Deck",
 "Return to bottom of deck": "Devolver à base do Deck",
 "Select 1 Spell Card to send to the Graveyard": "Escolher 1 Magia para enviar ao Cemitério",
 "Discard": "Descartar",
 "Destroy 1 Spell or Trap Card your opponent controls.": "Destruir 1 Magia ou Armadilha que o oponente controla",
 "Loses ATK and DEF": "Reduzir o ATK e a DEF",
 "Pay Life Points": "Pagar PV",
 "Rearrange": "Reordenar",
 "Please select 1 Equip Spell Card": "Escolha 1 Magia de Equipamento",
 "Please select target to equip": "Escolha o alvo para equipar",
 "Add card": "Adicionar carta",
 "Increase your opponent's Life Points by 1000 points during each of their Standby Phases.": "Aumentar os PV do oponente em 1000 durante cada Fase de Apoio dele",
 "Discard 1 card randomly from your opponent's hand.": "Descartar 1 carta aleatória da mão do oponente",
 "Return 1 opponent's monster to the top of the Deck": "Devolver 1 monstro do oponente ao topo do Deck",
 "Send the top card of your opponent's Deck to the GY": "Enviar a carta do topo do Deck do oponente ao Cemitério",
 "End the Battle Phase": "Encerrar a Fase de Batalha",
 "Reveal 1 opponent's Set card": "Revelar 1 carta Baixada do oponente",
 "Card to send to Graveyard": "Carta para enviar ao Cemitério",
 "Monster card": "Monstro",
 "Spell card": "Magia",
 "Trap card": "Armadilha",
 "Please declare the type of card": "Declare o tipo de carta",
 "Gain 500 LP": "Recuperar 500 PV",
 "Destroy 1 face-up monster on your opponent's field ?": "Destruir 1 monstro com a face para cima no campo do oponente?",
 "Select 1 face-up monster with 800 or less DEF, and destroy it.": "Escolher e destruir 1 monstro com a face para cima com 800 ou menos de DEF",
 "Reveal 1 Set card": "Revelar 1 carta Baixada",
 "Select 1 Ritual Spell Card from your Deck": "Escolher 1 Magia de Ritual do seu Deck",
 "Select monster Level": "Escolher o Nível do monstro",
 "Discard 1 Spell Card?": "Descartar 1 Magia?",
 "Switch effect target": "Alterar o alvo do efeito",
 "Change to defense position": "Mudar para Posição de Defesa",
 "Reveal opponent's top deck": "Revelar a carta do topo do Deck do oponente",
 "Affected by \"Cold Wave\": cannot activate or Set any Spell/Trap Cards": "Sob efeito de \"Cold Wave\": não pode ativar nem Baixar Magias/Armadilhas",
 "Return 1 card on the field to the hand.": "Devolver 1 carta no campo à mão",
 "Look at the top card of your opponent's Deck": "Olhar a carta do topo do Deck do oponente",
 "Place it on the top of the Deck": "Colocá-la no topo do Deck",
 "Place it on the bottom of the Deck": "Colocá-la na base do Deck",
 "Select 1 Spell Card that remains face-up on your field": "Escolher 1 Magia que permanece com a face para cima no seu campo",
 "Add 1 card in your Graveyard (except this card) to your hand.": "Adicionar 1 carta do seu Cemitério (exceto esta) à mão",
 "Discard 1 card": "Descartar 1 carta",
 "Reflect damage": "Refletir o dano",
 "Inflict damage when you gain Life Points": "Causar dano ao recuperar PV",
 "Affected by \"Soul Exchange\"": "Sob efeito de \"Soul Exchange\"",
 "Continue Special Summoning?": "Continuar a Invocação-Especial?",
 "Select monsters on your field to banish": "Escolher monstros no seu campo para banir",
 "Affected by \"Spirit Elimination\"": "Sob efeito de \"Spirit Elimination\"",
 "Place 1 Spell Counter on it (max. 1)": "Colocar 1 Contador de Magia (máx. 1)",
 "Banish a card from your opponent's GY?": "Banir uma carta do Cemitério do oponente?",
 "Add 1 Equip Spell Card": "Adicionar 1 Magia de Equipamento",
 "Decrease ATK": "Reduzir o ATK",
 "Special Summon token": "Invocar Ficha por Invocação-Especial",
 "Affected by \"Scapegoat\": cannot Summon other monsters": "Sob efeito de \"Scapegoat\": não pode Invocar outros monstros",
 "Search 1 \"Dark Scorpion\" card": "Buscar 1 carta \"Dark Scorpion\"",
 "Add 1 \"Dark Scorpion\" card from your GY to your hand": "Adicionar 1 carta \"Dark Scorpion\" do Cemitério à mão",
 "Select 5 cards from your Deck": "Escolher 5 cartas do seu Deck",
 "Select 1 card to add to your opponent's hand": "Escolher 1 carta para adicionar à mão do oponente",
 "Reveal all Set Spell and Trap Cards": "Revelar todas as Magias e Armadilhas Baixadas",
 "Tribute Summon by Tributing 3 monsters": "Realizar Invocação-Tributo oferecendo 3 monstros",
 "Make your opponent discard their hand in their next Draw Phase": "Fazer o oponente descartar sua mão na próxima Fase de Compra dele",
 "Affected by \"Hino-Kagu-Tsuchi\": will discard hand next Draw Phase": "Sob efeito de \"Hino-Kagu-Tsuchi\": descartará a mão na próxima Fase de Compra",
 "Activate the effect of Helpoemer": "Ativar o efeito de Helpoemer",
 "Discards 1 random card": "Descartar 1 carta aleatória",
 "Do you want to activate the effect of \"Soul Demolition\"?": "Deseja ativar o efeito de \"Soul Demolition\"?",
 "Increase the ATK of all face-up monsters on your field by 200 points until the End Phase": "Aumentar em 200 o ATK de todos os monstros com a face para cima no seu campo até a Fase Final",
 "Increase the DEF of all face-up monsters on your field by 500 points until the End Phase": "Aumentar em 500 a DEF de todos os monstros com a face para cima no seu campo até a Fase Final",
 "Confirm": "Confirmar",
 "Draw cards": "Comprar cartas",
 "Discard 1 random card from your opponent's hand": "Descartar 1 carta aleatória da mão do oponente",
 "Add to Deck": "Adicionar ao Deck",
 "Activate effect?": "Ativar efeito?",
 "Normal Summon monster": "Invocar monstro por Invocação-Normal",
 "Set monster": "Baixar monstro",
 "Activate": "Ativar",
 "Re-roll the six-sided die?": "Lançar novamente o dado de seis faces?",
 "Lose LP": "Perder PV",
 "Attacks all monsters on your opponent's field once each": "Atacar todos os monstros no campo do oponente uma vez cada",
 "Select up to 2 monsters to banish": "Escolher até 2 monstros para banir",
 "Discards 1 random card.": "Descartar 1 carta aleatória",
 "Negate": "Negar",
 "Destroy and inflict damage": "Destruir e causar dano",
 "Destroy all other face-up monsters": "Destruir todos os outros monstros com a face para cima",
 "Destroy your opponent's monsters": "Destruir os monstros do oponente",
 "Select the monster(s) to not destroy": "Escolher o(s) monstro(s) que não serão destruídos",
 "Change the battle position": "Alterar a posição de batalha",
 "Select which Monster Type you will keep": "Escolher qual Tipo de Monstro manter",
 "Destroy 1 card your opponent controls": "Destruir 1 carta que o oponente controla",
 "Pay 500LP for Spirit's Invitation effect?": "Pagar 500 PV pelo efeito de Spirit's Invitation?",
 "Negate and destroy Trap Card": "Negar e destruir a Armadilha",
 "Activate the effect of \"The Dragon's Bead\"?": "Ativar o efeito de \"The Dragon's Bead\"?",
 "Negate the Summon": "Negar a Invocação",
 "Activate effect of \"Royal Oppression\"?": "Ativar o efeito de \"Royal Oppression\"?",
 "Place 1 \"Spirit Message\" card": "Colocar 1 carta \"Spirit Message\"",
 "Pandemonium's effect": "Efeito de Pandemonium",
 "Recover LP": "Recuperar PV",
 "Discard 1 card from your hand to the Graveyard?": "Descartar 1 carta da sua mão para o Cemitério?"
}));
function maskChoices(action,mask){const bits=BigInt(mask);return Array.from({length:action==='race'?64:32},(_,i)=>i).filter(i=>bits&(1n<<BigInt(i))).map(bit=>({bit,label:(action==='race'?(bit===62?'Yokai':raceNames[bit]):attributes[bit])||'Característica não identificada'}));}
function descriptionLabel(value,lookup){
 if(!/^\d{1,20}$/.test(String(value)))return null;
 const n=BigInt(value);if(n>0xffffffffffffffffn)return null;
 const code=n>>20n;const slot=Number(n&0xfffffn);
 if(code===0n)return systemLabels[slot]??null;
 if(code>0xffffffffn||slot>=16)return null;
 const text=lookup(Number(code))?.[`str${slot+1}`];
 if(typeof text!=='string'||!text.trim())return null;
 const original=text.trim();const translated=cardLabels[n.toString()];
 return translated&&translated[0]===original?translated[1]:(commonLabels.get(original)??original);
}
function alternate(i){let s='';for(let n=i+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return `Alternativa ${s} — descrição indisponível`;}
function decoratePrompt(prompt,lookup,visual){
 const p={...prompt};
 if(p.kind==='idle'){p.shuffle=false;}
 if(p.kind==='announceMask')p.maskChoices=maskChoices(p.action,p.mask);
 if(p.kind==='option'){
  p.optionLabels=p.options.map((v,i)=>descriptionLabel(v,lookup)||alternate(i));
  const signature=p.options.join(',');
  if(signature==='60,61')p.choiceTitle='Escolha cara ou coroa';
  if(signature==='80,81')p.choiceTitle='Escolha a próxima fase';
  if(signature==='70,71,72')p.choiceTitle='Declare o tipo de carta';
 }
 if(p.kind==='yesNo'||p.kind==='effectYesNo')p.question=descriptionLabel(p.description,lookup);
 // Magic Drain reuses the generic reveal/not-reveal IDs in its Lua script.
 // Only relabel the private prompt while this exact public chain link resolves.
 const resolving=visual?.chains?.find(c=>c.status==='solving');
 if(resolving?.code===59344077&&resolving.controller===1-p.player){
  if(p.kind==='option'&&(p.options.join(',')==='1213,1214'||p.options.join(',')==='1214')){
   p.purpose='magicDrainOption';
   p.optionLabels=p.options.map(v=>v==='1213'?'Descartar 1 Magia':'Não descartar — aceitar a negação');
  }
  if(p.kind==='selectCard'&&p.min===1&&p.max===1&&p.cards.length>0&&p.cards.every(c=>(c.card??c).controller===p.player&&(c.card??c).location===2)){
   p.purpose='magicDrainDiscard';
  }
 }
 // Call of the Earthbound uses reveal IDs for the choice of attack target.
 // Context and exact option sequence are required; other effects retain their meaning.
 if(p.kind==='option'&&resolving?.code===65743242&&resolving.controller===p.player&&['1213,1214','1213'].includes(p.options.join(','))){
  p.choiceTitle='Escolha o alvo do ataque';
  p.optionLabels=p.options.map(v=>v==='1213'?'Redirecionar para ataque direto':'Escolher outro monstro como alvo');
 }
 // These reveal options are genuine reveals; clarify the kind of card without
 // changing the available indices or exposing any hidden card.
 const revealType=({5037726:'Armadilha',22047978:'Monstro',41224658:'Monstro'})[resolving?.code];
 if(p.kind==='option'&&revealType&&resolving.controller===1-p.player&&['1213,1214','1214'].includes(p.options.join(','))){
  p.choiceTitle=`Revelar 1 ${revealType}?`;
  p.optionLabels=p.options.map(v=>v==='1213'?`Revelar 1 ${revealType} da mão`:'Não revelar — deixar o efeito resolver');
 }
 if(p.kind==='yesNo'&&p.description==='30')p.purpose='attackReplay';
 if(p.kind==='chainPrompt'||p.kind==='idle'||p.kind==='battlePrompt'){
  const key=p.kind==='chainPrompt'?'options':'activate';const list=p[key]||[];
  p[key]=list.map((o,i)=>({...o,label:descriptionLabel(o.description,lookup)|| (list.filter(x=>x.code===o.code&&x.controller===o.controller&&x.location===o.location&&x.sequence===o.sequence).length>1?alternate(i):'Ativar efeito')}));
 }
 return p;
}
module.exports={maskChoices,descriptionLabel,decoratePrompt};
