'use strict';

// Whitelist explícita das cartas com efeitos que já possuem implementação e teste
// comportamental na suíte. Cartas com condições ainda não suportadas (como Flip Summon)
// permanecem fora do pool; Monstros Normais clássicos usam uma trilha separada.
// Polimerização entra pela regra dedicada de Invocação-Fusão, que também possui teste.
const CURATED_CARD_IDS = Object.freeze([
  31829185, 69832741, // LON 01691 — Dark Necrofear / Spirit Elimination
  44072894, 7165085, // LON 01690: Supply e Bait Doll
  94212438, 31893528, 67287533, 94772232, 30170981, // LON 01689 — Destiny Board e letras I N A L
  57953380, 14644902, // LON 01688: Card of Safe Return e Summoner of Illusions
  33550694, 95286165, // LON 01687: Fusion Gate e De-Fusion
  69954399, 7565547, // LON 01686: Ekibyo Drakmord e Collected Power
  21598948, 21888494, // LON 01685: Fairy Box, Chosen One
  32015116, // LON 01684: Blind Destruction, destruicao por dado na Preparacao
  21770260, // LON 01674: Jam Breeding Machine; Normais pela trilha classica, Fusao por procedimento dedicado
  8687195, 21558682, 31709826, // LON 01673: Dreamsprite, Jam Defender, Revival Jam
  70344351, 93599951, // LON 01672: Riryoku Field e Dark Spirit of the Silent
  29549364, 86099788, 71466592, // LON 01671: Mask of Restrict, The Last Warrior e Maryokutai
  45894482, 41855169, // LON 01670: Gilasaurus e Jowgen the Spiritualist
  6733059, 22419772, // LON 01669: Skull Lair e Fairy Guardian
  40133511, 88240808, // LON 01668: banimento controlado do Cemiterio
  38480590, 28358902, 84080938, 19827717, // LON 0.16.67: familia destruída em batalha
  71283180, // LON Tornado Bird: FLIP devolve exatamente duas Magias/Armadilhas
  6343408,  // LON Miracle Dig: devolve tres monstros banidos ao Cemiterio
  40916023, // LON Aqua Spirit: banir WATER e Preparação rival
  12800777, // LON Garuda the Wind Spirit: banir WIND e Fase Final rival
  13522325, // LON Spirit of Flames — banir FOGO da própria pilha
  76305638, // LON The Rock Spirit — banir TERRA da própria pilha
  77527210, // LON Soul of Purity and Light — banir 2 LUZ da própria pilha
  69122763, // LON 0.16.62 Deal of Phantom
  5616412, // LON 0.16.62 Destruction Punch
  68400115, // LON 0.16.62 The Emperor's Holiday
  90147755, // LON v0.16.60: Lady Assailant of Flames
  27132350, // LON v0.16.60: Fire Sorcerer
  12953226, // LON v0.16.60: Nuvia the Wicked
  88472456, // LON v0.16.60: Zombyra the Dark
  20765952, // LON v0.16.60: Mask of Dispel
  21297224, // LON Hysteric Fairy: Tribute 2, gain 1000 LP
  91869203, // LON Amazoness Archer: Tribute 2, deal 1200 damage
  33950246, // LON Royal Command: suppress Flip effects
  18605135, // LON Tornado Wall: Umi battle damage prevention
  15866454, // LON Spiritualism: unnegatable return of opposing S/T

  65475294, // LON: The Unfriendly Amazon — Tributo obrigatório na Preparação
  10352095, // LON: Scroll of Bewitchment — mudança de Atributo por Equipamento
  82432018, // LON: Mask of Brutality — +1000 ATK/-1000 DEF, manutenção de PV
  56948373, // LON: Mask of the Accursed — impede ataque e causa dano
  32437102, // LON: Dragonic Attack — Guerreiro vira Dragão (+500 ATK/DEF)
  5494820,  // LON: Cyclon Laser — Gradius +300 ATK e dano perfurante
  33737664, // LON: Graverobber's Retribution — dano por monstros rivais banidos
  85802526, // LON: Cure Mermaid — +800 PV na Preparação
  53530069, // LON: Spirit of the Breeze — +1000 PV em Ataque
  90925163, // LON: Dancing Fairy — +1000 PV em Defesa
  57579381, // LON: Darklord Marie — +200 PV do Cemitério
  64752646, // LON: Fire Princess — 500 de dano por evento de recuperação
  55226821, // LON: Lightning Blade — Guerreiro +800 ATK, ÁGUA -500 ATK
  19230407, // LON: Offerings to the Doomed — destruição e pular Compra
  83746708, // LON: Mage Power — bônus dinâmico baseado nas Magias/Armadilhas
  56747793, // LON: United We Stand — bônus dinâmico por monstros virados para cima
  83968380, // LON: Jar of Greed — compra 1
  94163677, // LON: Infinite Cards — sem limite de mão
  30606547, // LON: The Dark Door — 1 monstro atacante por Battle Phase
  95220856, // LON: Vengeful Bog Spirit — não ataca no turno de Invocação
  57882509, // LON: Mask of Weakness — atacante perde 700 ATK até o fim do turno
  10000010, // The Winged Dragon of Ra — Deus Egípcio validado, exclusivo da loja
  10000000, // Obelisk the Tormentor — Deus Egípcio aprovado, exclusivo da loja
  10000020, // Slifer the Sky Dragon — Deus Egípcio aprovado, exclusivo da loja
  32268901, // Salamandra — DDS-006 (equipar monstro FOGO, +700 ATK)
  41356845, // Acid Trap Hole — DDS-005 (vira monstro em Defesa; verifica DEF e dispara efeitos de Virar)
  55608151, // Gryphon Wing — SDP-050 (nega Harpie’s Feather Duster e destrói as S/T rivais)
  93920745, // Penguin Soldier — SDJ-022 (até 2 monstros de volta à mão/Extra)
  73915051, // Scapegoat — SDJ-041 (4 Fichas de Ovelha, restrição de Invocação)
  81843628, // Needle Worm — TP3-001 (efeito de Virar validado)
  42364257, // Anti Raigeki — TP3-002 (negação de Raigeki em corrente validada)
  9074847,  // Major Riot — PSV-029
  81210420, // Magical Hats — PSV-033
  59560625, // Shift — PSV-067, redireciona alvo de ataque ou de efeito
  43711255, // Prohibition — PSV-039, declara um nome e impede novos usos
  27911549, // Parasite Paracide PSV-003
  63519819, // Thousand-Eyes Restrict PSV-084 (fusion/effect)
  61705417, // Graverobber — PSV-008 (Magia emprestada do Cemitério rival)
  79106360, // Morphing Jar #2 — PSV-040 (retorno ao Deck e escavação)
  4266839, // Kiseitai PSV-046
  74923978, // Forced Requisition PSV-025
  48539234, // Appropriate — PSV-024, compras fora da Draw Phase
  37580756, // Michizure — PSV-051, monstro enviado do campo ao Cemitério
  296499, // The Regulation of Tribe — PSV-027, limite de ataques + manutencao com Tributo
  51345461, // Sword Hunter — PSV-077, equipamentos de monstros destruídos em batalha
  74701381, // DNA Surgery — PSV-026
  90502999, // Ground Collapse — PSV-070
  22959079, // Dimensionhole — PSV-069
  73079365, // Gust — PSV-017
  473469, // Driving Snow — PSV-018
  49251811, // Mystic Probe PSV-021
  75646520, // Metal Detector PSV-022
  52675689, // Invitation to a Dark Sleep — PSV-082
  56387350, // Vampire Baby / Red-Moon Baby — PSV-090
  36868108, // Armored Glass — PSV-019, temporariamente nega Equipamentos
  12253117, // World Suppression — PSV-020, temporariamente nega Magia de Campo
  21237481, // Type Zero Magic Crusher PSV 0.15.69
  59344077, // Magic Drain PSV 0.15.69
  37313786, // Gamble — PSV 0.15.65, escolha aleatória e turno pulado
  88733579, // Drill Bug — PSV 0.15.65, Parasite Paracide no topo do Deck
  2130625, // Numinous Healer — PSV 0.15.64
  63689843, // Attack and Receive — PSV 0.15.64
  49587034, // Lightforce Sword — PSV 0.15.64
  1248895, // Chain Destruction — PSV 0.15.64
  60682203, // Cold Wave — PSV 0.15.64
  97687912, // Fairy Meteor Crush — PSV 0.15.62 (Equip de perfuração)
  78658564, // Goblin Attack Force — PSV 0.15.62 (Defesa ao fim da Battle Phase)
  96965364, // Insect Imitation — PSV 0.15.62
  43434803, // The Shallow Grave — PSV 0.15.62
  36280194, // Backup Soldier — PSV (recovery from graveyard)
  93108433, // Monster Recovery — PSV (hand/deck recycle)
  // PSV 0.15.59 — controle de monstros colocados e Atributos.
  58621589, // Shadow of Eyes
  60866277, // Earthshaker
  // PSV 0.15.58 — Traps de Fase Final e remoção de cartas colocadas.
  54109233, // Infinite Dismissal
  17449108, // Nobleman of Extermination
  // PSV 0.15.58 — Invocações Especiais validadas (IDs globais, sem duplicação).
  6104968, // Bubonic Vermin
  66362965, // The Fiend Megacyber
  // PSV 0.15.55 — bloqueio de ataques, ataques especiais e recuperação na batalha.
  85742772, // Gravity Bind
  23615409, // Insect Barrier
  21015833, // Hayabusa Knight
  79870141, // Mad Sword Beast
  96355986, // Enchanted Javelin
  34694160, // The Eye of Truth — revelação e recuperação de LP na Preparação
  8951260,  // Respect Play — revelação da mão do jogador do turno
  62867251, // Light of Intervention — impede colocar monstros virados para baixo
  3643300,  // The Legendary Fisherman — imunidade a Magias com Umi e proteção de ataques
  24128274, // Deepsea Warrior — imunidade a Magias com Umi
  86198326, // 7 Completed — PSV (equipamento de Máquina: ATK ou DEF)
  423705,   // Gearfried the Iron Knight — PSV (destrói equipamentos)
  22359980, // Mirror Wall — PSV (reduz ATK de atacantes e exige manutenção)
  35346968, // Solemn Wishes — PSV (compra de cartas)
  24294108, // Burning Land — PSV (destrói Campo e manutenção)
  1918087,  // Minor Goblin Official — PSV (limite de LP e manutenção)
  71044499, // Nobleman of Crossout — PSV
  70828912, // Premature Burial — PSV
  23171610, // Limiter Removal — PSV
  77585513, // Jinzo — PSV
  78193831, // Buster Blader — PSV
  36468556, // Ceasefire — PSV
  98299011, // Gift of The Mystical Elf — PSV
  71625222, // Time Wizard — time_wizard
  28002611, // Barrel Dragon — barrel_dragon
  95727991, // Catapult Turtle — catapult_turtle
  25109950, // The Little Swordsman of Aile — passcode correto (antigo 42431843 é Ancient Brain)
  52097679, // Shield & Sword — shield_and_sword
  28933734, // Mask of Darkness — mask_of_darkness
  46918794, // Tremendous Fire — tremendous_fire
  55144522, // Pot of Greed — pot_of_greed
  33396948, // Exodia the Forbidden One — Exodia win condition (the other limbs are matched by name)
  12580477, // Raigeki — raigeki
  53129443, // Dark Hole — dark_hole
  43487744, // White Hole — protege os monstros do controlador contra a resolução de Dark Hole (TP1-005)
  83764718, // Monster Reborn — monster_reborn
  5318639,  // Mystical Space Typhoon — mystical_space_typhoon
  97077563, // Call of the Haunted — call_of_the_haunted
  44095762, // Mirror Force — mirror_force
  56120475, // Sakuretsu Armor — sakuretsu_armor
  62279055, // Magic Cylinder — magic_cylinder
  14315573, // Negate Attack — negate_attack
  74131780, // Exiled Force — exiled_force
  18144506, // Harpie's Feather Duster — harpies_feather_duster
  19613556, // Heavy Storm — heavy_storm
  25880422, // Block Attack — block_attack
  56830749, // Share the Pain — share_the_pain
  5758500,  // Soul Release — passcode 05758500; banishes up to 5 cards from either Graveyard
  41142615, // The Cheerful Coffin — the_cheerful_coffin
  88279736, // Robbin' Goblin — robbin_goblin
  98495314, // Sword of Deep-Seated — sword_of_deep_seated
  66788016, // Fissure — fissure
  97169186, // Smashing Ground — smashing_ground
  70368879, // Upstart Goblin — upstart_goblin
  14087893, // Book of Moon — book_of_moon
  42703248, // Giant Trunade — giant_trunade
  90928333, // Dark Factory of Mass Production — dark_factory_mass_production
  60082869, // Dust Tornado — dust_tornado
  83555666, // Ring of Destruction — ring_of_destruction
  79571449, // Graceful Charity — graceful_charity
  79759861, // Tribute to the Doomed — tribute_to_the_doomed
  41420027, // Solemn Judgment — solemn_judgment
  3027001,  // Fake Trap — substitui a própria destruição para proteger Armadilhas
  77414722, // Magic Jammer — descarta 1 carta para negar Magia
  3819470,  // Seven Tools of the Bandit — paga 1000 LP para negar Armadilha
  98069388, // Horn of Heaven — Tributa 1 monstro para negar Invocação
  90219263, // Elegant Egotist — Invoca Harpie Lady Sisters com Harpie Lady face-up
  82732705, // Skill Drain — skill_drain
  53582587, // Torrential Tribute — torrential_tribute
  72892473, // Card Destruction — card_destruction
  26202165, // Sangan — sangan
  4206964,  // Trap Hole — responde a Invocação Normal e por Virar
  78010363, // Witch of the Black Forest — witch_of_the_black_forest
  24094653, // Polymerization — regra dedicada de Invocação-Fusão validada
  72302403, // Swords of Revealing Light — revela e impede ataques por três turnos
  37120512, // Sword of Dark Destruction — +400 ATK / -200 DEF para DARK
  59197169,  // Yami — bônus para Demônio/Mago e penalidade para Fada
  12607053,  // Waboku — previne dano e destruição em batalha neste turno,
  64631466,  // Relinquished — efeito de absorção validado e Invocação-Ritual dedicada
  45986603,  // Snatch Steal — assume controle de monstro rival e devolve ao sair do campo
  18807108,  // Spellbinding Circle — bloqueia ataque/mudança de posição do monstro equipado
  80168720,  // Darkness Approaches — descarta 2 cartas para virar monstro face-down em Defesa
  19159413,  // De-Spell — destrói Magia ou revela carta colocada
  84257639,  // Dian Keto the Cure Master — recupera 1000 LP
  68005187,  // Soul Exchange — obriga usar o monstro rival escolhido como Tributo
  4031928,   // Change of Heart — assume controle até a Fase Final
  32344688,  // The Stern Mystic — efeito de Virar com revelação temporária
  37457534,  // Castle Walls — +500 DEF
  77622396,  // Reverse Trap — inverte modificadores de ATK/DEF
  80604091,  // Ultimate Offering — Invocações adicionais por 500 LP
  85602018,  // Last Will — Invocação-Especial do Deck até 1500 ATK
  98427577,  // Reinforcements — +500 ATK
  98374133,  // Invigoration — +400 ATK / -200 DEF para TERRA
  39897277,  // Elf's Light — +400 ATK / -200 DEF para LUZ
  2370081,   // Steel Shell — +400 ATK / -200 DEF para ÁGUA (passcode 02370081)
  18937875,  // Burning Spear — +400 ATK / -200 DEF para FOGO
  55321970,  // Gust Fan — +400 ATK / -200 DEF para VENTO
  20871001,  // Blue Medicine — recupera 400 LP (TP1-008)
  56260110,  // Raimei — causa 300 de dano ao oponente (TP1-009)
  53493204,  // Goddess with the Third Eye — substituto de material de Fusão TP1
  99426834,  // Beastking of the Swamps — substituto de material de Fusão TP1
  50259460,  // Versago the Destroyer — substituto de material de Fusão TP1
  76775123,  // Patrol Robo — revelação privada de carta colocada na Fase de Preparação TP1
  42883273,  // Wodan the Resident of the Forest — +100 ATK por monstro Planta face-up TP1
  30451366,  // Mystical Sheep #1 — substituto de Fusão TP2
  33508719,  // Morphing Jar — efeito de Virar TP2
  28563545,  // Dragon Seeker — gatilho de Invocação TP2
  26725158,  // Exile of the Wicked — destrói Demônios TP2
  16970158,  // Call of the Grave — nega Monster Reborn TP2
  47852924,  // Soul of the Pure — recupera 800 LP TP2
  33413638,  // Cockroach Knight — retorna ao topo do Deck quando enviado ao Cemitério TP1
  19523799,  // Ookazi — 800 de dano
  81820689,  // The Inexperienced Spy — revelação privada da mão rival
  17092736,  // Ancient Telescope — revelação privada do topo do Deck rival
  24068492,  // Just Desserts — 500 de dano por monstro rival
  43973174,  // The Flute of Summoning Dragon — Invocação-Especial de Dragões
  17985575,  // Lord of D. — proteção de alvo para Dragões
  54098121,  // Mysterious Puppeteer — recuperação por Invocação Normal/por Virar
  6285791,   // The Wicked Worm Beast — retorna à mão na Fase Final
  25955164,  // Sanga of the Thunder — zera o ATK do atacante durante o cálculo de dano
  62340868,  // Kazejin — zera o ATK do atacante durante o cálculo de dano
  98434877,  // Suijin — zera o ATK do atacante durante o cálculo de dano
  40240595,  // Cocoon of Evolution — equipa Petit Moth e altera seus ATK/DEF originais
  87756343,  // Larvae Moth — evolução de Petit Moth após o 2º turno próprio
  14141448,  // Great Moth — evolução de Petit Moth após o 4º turno próprio
  5901497,   // Queen's Double — passcode 05901497; ataque direto
  21417692,  // Dark Elf — paga 1000 LP para atacar
  55875323,  // Electric Lizard — restringe o ataque no turno seguinte
  40640057,  // Kuriboh — previne dano de batalha ao ser descartado da mão
  31786629,  // Thunder Dragon — busca até 2 cópias no Deck
  94773007, // Jirai Gumo — chamada de moeda ao declarar ataque
  70138455, // Blast Juggler — tributa-se na Fase de Preparação para destruir 2 monstros pequenos
  62121,    // Castle of Dark Illusions — efeito de Virar e bônus crescente de Zumbis (passcode 00062121)
  29155212, // Pumpking the King of Ghosts — bônus enquanto Castle of Dark Illusions permanece face-up
  13599884, // Steel Scorpion — destruição atrasada de não-Máquinas que o atacam
  7019529,  // Insect Soldiers of the Sky — +1000 ATK apenas ao atacar um monstro VENTO
  93900406, // Mushroom Man #2 — perda de LP na SP e troca opcional de controle na própria EP
  34124316, // Cyber Jar — destrói monstros e processa as cinco cartas do topo de cada Deck
  81863068, // Hiro's Shadow Scout — compra e revelação de três cartas do oponente
  37243151, // Weather Report — destrói Swords of Revealing Light e concede Batalha extra
  13532663, // Invader of the Throne — troca de controle fora da Fase de Batalha
  58551308, // Spear Cretin — gatilho de Cemitério após ser virado para cima
  15259703, // Toon World — Magia Contínua; destrói todos os Toons quando destruída
  65458948, // Toon Mermaid — procedimento Toon, Invocação-Especial da mão
  91842653, // Toon Summoned Skull — procedimento Toon com 1 Tributo
  38369349, // Manga Ryu-Ran — procedimento Toon com 2 Tributos
  23995346, // Blue-Eyes Toon Dragon — procedimento Toon com 2 Tributos
  17375316, // Confiscation — inspeção privada e descarte de 1 carta da mão rival por 1000 LP
  44763025, // Delinquent Duo — 1 descarte aleatório e 1 descarte escolhido pelo oponente por 1000 LP
  42829885, // The Forceful Sentry — inspeção privada e retorno de 1 carta da mão rival ao Deck
  79323590, // Chain Energy — taxa global de 500 LP por ações tributadas
  43641473, // Tailor of the Fickle — transfere um Card de Equipamento para novo alvo correto
  17653779, // Fairy's Hand Mirror — redireciona Magia adversária que escolhe exatamente 1 monstro
  95051344, // Eternal Rest — destrói monstros equipados com Cards de Equipamento
  16762937, // Gravekeeper's Servant — exige envio do topo do Deck para declarar ataque
  82003859, // Toll — cobra 500 LP por declaração de ataque
  44656491, // Messenger of Peace — bloqueia ataques de monstros com 1500+ ATK e exige manutenção
  61528025, // Banisher of the Light — substitui envio ao Cemitério por banimento
  97017120, // Giant Rat — recrutador de batalha TERRA até 1500 ATK
  60806437, // UFO Turtle — recrutador de batalha FOGO até 1500 ATK
  57839750, // Mother Grizzly — recrutador de batalha ÁGUA até 1500 ATK
  84834865, // Flying Kamakiri #1 — recrutador de batalha VENTO até 1500 ATK
  45778932, // Rising Air Current — Magia de Campo VENTO +500 ATK / -400 DEF
  19406822, // Kotodama — destrói monstros face-up que compartilham nome
  95956346, // Shining Angel — recrutador de batalha LUZ até 1500 ATK
  83011277, // Mystic Tomato — recrutador de batalha TREVAS até 1500 ATK
  95178994, // Giant Germ — causa 500 de dano e recruta cópias após batalha
  22567609, // Nimble Momonga — recupera 1000 LP e recruta cópias face-down
  23401839, // Senju of the Thousand Hands — busca Monstro de Ritual ao ser Invocado Normal/por Virar
  57617178, // Sonic Bird — busca Magia de Ritual ao ser Invocado Normal/por Virar
  95174353, // Ameba — causa 2000 de dano quando seu controle muda para o oponente
  95744531, // Griggle — recupera 3000 LP quando seu controle muda para o oponente
  11324436, // Electric Snake — compra 2 quando descartado por efeito rival
  32539892, // Minar — causa 1000 de dano quando descartado por efeito rival
  36039163, // Penguin Knight — recicla o Cemitério quando enviado do Deck por efeito rival
  21340051, // Boar Soldier — somente Invocação por Virar; restrição de Invocação Normal/Especial e penalidade de ATK
  59784896, // Dark Zebra — muda automaticamente para Defesa na Fase de Preparação quando é a única carta controlada
  96890582, // Flash Assailant — perde 400 ATK/DEF por carta na mão do controlador
  23289281, // Karate Man — dobra o ATK original e se destrói na Fase Final
  40619825, // Axe of Despair — +1000 ATK e efeito opcional de retorno ao topo do Deck
  38552107, // Horn of Light — +800 DEF e retorno opcional ao custo de 500 LP
  99597615, // Malevolent Nuzzler — +700 ATK e retorno opcional ao custo de 500 LP
  64389297  // Magical Labyrinth — equipa Labyrinth Wall e habilita Wall Shadow
]);

// Cartas cuja Invocação usa procedimentos dedicados e testados do motor, em vez de uma Invocação genérica.
// Inclui Fusões/Rituais aprovados e Gate Guardian, cujo procedimento de tributo é obrigatório.
const CURATED_FUSION_MONSTER_IDS = Object.freeze([
  21175632, // LON 0.16.92: St. Joan — The Forgiving Maiden + Darklord Marie
  5600127, // LON 01674: Humanoid Worm Drake — Worm Drake + Humanoid Slime
  86099788, // LON 01671: The Last Warrior from Another Planet (Zombyra + Maryokutai)
  17881964, // Darkfire Dragon (TP3-016) — Firegrass + Petit Dragon
  54541900, // Karbonala Warrior (TP3-015) — M-Warrior #1 + M-Warrior #2
  63519819, // Thousand-Eyes Restrict (PSV-084) — Relinquished + Thousand-Eyes Idol
  41462083, // Thousand Dragon — Time Wizard + Baby Dragon
  54752875, // Twin-Headed Thunder Dragon — 2 Thunder Dragon
  11901678, // Black Skull Dragon — Summoned Skull + Red-Eyes Black Dragon
  45231177, // Flame Swordsman — Flame Manipulator + Masaki the Legendary Swordsman
  95144193, // Kwagar Hercules (TP1-003) — Kuwagata α + Hercules Beetle
  25655502, // Bickuribox — Crass Clown + Dream Clown
  89112729, // Cyber Saurus — Blast Juggler + Two-Headed King Rex
  28593363, // Deepsea Shark — Bottom Dweller + Tongyo
  15237615, // Empress Judge — Queen's Double + Hibikime
  51828629, // Giltia the D. Knight — Guardian of the Labyrinth + Protector of the Throne
  9653271,  // Kaminari Attack — Ocubeam + Mega Thunderball (passcode 09653271)
  19066538, // Roaring Ocean Snake — Mystic Lamp + Hyosube
  94905343, // Rabid Horseman — Battle Ox + Mystic Horseman
  99551425, // Labyrinth Tank — Giga-Tech Wolf + Cannon Soldier
  56907389, // Musician King — Witch of the Black Forest + Lady of Faith
  74703140, // Punished Eagle — Blue-Winged Crown + Niwatori
  56413937, // Warrior of Tradition — Sonic Maid + Beautiful Headhuntress (TP2)
  2504891   // Skull Knight — passcode oficial 02504891; Tainted Wisdom + Ancient Brain
]);
const CURATED_RITUAL_MONSTER_IDS = Object.freeze([
  49064413, // LON 01684: The Masked Beast — Ritual Nível 8
  91782219, // Crab Turtle — Monstro de Ritual sem efeito
  4849037,  // Performance of Sword — passcode 04849037 (ID numérico sem zero inicial)
  3627449,  // Skull Guardian (TP2, passcode 03627449)
  99721536, // Dokurorider (TP2)
  30243636  // Hungry Burger — Monstro de Ritual sem efeito (Nível 6)
]);
const CURATED_RITUAL_SPELL_IDS = Object.freeze([
  94377247, // LON 01684: Curse of the Masked Beast — Ritual vinculado ao passcode
  76806714, // Turtle Oath — invoca Crab Turtle
  43417563, // Commencement Dance — passcode válido que invoca Performance of Sword
  80811661, // Hamburger Recipe — invoca Hungry Burger
  43694075, // Novox's Prayer (TP2)
  31066283, // Revival of Dokurorider (TP2)
  41426869  // Black Illusion Ritual — invoca Relinquished
]);
const CURATED_PROCEDURE_MONSTER_IDS = Object.freeze([
  25833572, // Gate Guardian — tributa Sanga, Kazejin e Suijin próprios com a face para cima
  12206212, // Harpie Lady Sisters — só pode ser Invocada por Elegant Egotist
  63162310 // Wall Shadow — somente por Magical Labyrinth
]);
const CURATED_SUMMON_CARD_IDS = Object.freeze([
  ...CURATED_FUSION_MONSTER_IDS,
  ...CURATED_RITUAL_MONSTER_IDS,
  ...CURATED_RITUAL_SPELL_IDS,
  ...CURATED_PROCEDURE_MONSTER_IDS
]);

module.exports = {
  CURATED_CARD_IDS,
  CURATED_FUSION_MONSTER_IDS,
  CURATED_RITUAL_MONSTER_IDS,
  CURATED_RITUAL_SPELL_IDS,
  CURATED_PROCEDURE_MONSTER_IDS,
  CURATED_SUMMON_CARD_IDS
};
