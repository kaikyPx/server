'use strict';

// Pharaoh's Servant, first TCG printing PSV-000 through PSV-104 (105 card entries).
// A manifest is not an effect whitelist: the catalog enables only cards with tested
// procedures/effects or qualifying classic Normal Monsters.
const SET_NAME = "Pharaoh's Servant";
const SET_SLUG = 'pharaohs-servant';
const PSV_ROWS = `
Jinzo|secret rare
Steel Ogre Grotto #2|common
Three-Headed Geedo|common
Parasite Paracide|super rare
7 Completed|common
Lightforce Sword|rare
Chain Destruction|ultra rare
Time Seal|common
Graverobber|super rare
Gift of The Mystical Elf|common
The Eye of Truth|common
Dust Tornado|super rare
Call of the Haunted|ultra rare
Solomon's Lawbook|common
Earthshaker|common
Enchanted Javelin|common
Mirror Wall|super rare
Gust|common
Driving Snow|common
Armored Glass|common
World Suppression|common
Mystic Probe|common
Metal Detector|common
Numinous Healer|common
Appropriate|rare
Forced Requisition|rare
DNA Surgery|common
The Regulation of Tribe|common
Backup Soldier|super rare
Major Riot|common
Ceasefire|ultra rare
Light of Intervention|common
Respect Play|common
Magical Hats|super rare
Nobleman of Crossout|super rare
Nobleman of Extermination|rare
The Shallow Grave|rare
Premature Burial|ultra rare
Inspection|common
Prohibition|rare
Morphing Jar #2|rare
Flame Champion|common
Twin-Headed Fire Dragon|common
Darkfire Soldier #1|common
Mr. Volcano|common
Darkfire Soldier #2|common
Kiseitai|common
Cyber Falcon|common
Flying Kamakiri #2|common
Sky Scout|common
Buster Blader|ultra rare
Michizure|rare
Minor Goblin Official|common
Gamble|common
Attack and Receive|common
Solemn Wishes|common
Skull Invitation|rare
Bubonic Vermin|common
Dark Bat|common
Oni Tank T-34|common
Overdrive|common
Burning Land|common
Cold Wave|common
Fairy Meteor Crush|super rare
Limiter Removal|super rare
Rain of Mercy|common
Monster Recovery|rare
Shift|rare
Insect Imitation|common
Dimensionhole|rare
Ground Collapse|common
Magic Drain|rare
Infinite Dismissal|common
Gravity Bind|rare
Type Zero Magic Crusher|common
Shadow of Eyes|common
The Legendary Fisherman|ultra rare
Sword Hunter|common
Drill Bug|common
Deepsea Warrior|common
Bite Shoes|common
Spikebot|common
Invitation to a Dark Sleep|common
Thousand-Eyes Idol|common
Thousand-Eyes Restrict|ultra rare
Girochin Kuwagata|common
Hayabusa Knight|rare
Bombardment Beetle|common
4-Starred Ladybug of Doom|common
Gradius|common
Vampire Baby|rare
Mad Sword Beast|rare
Skull Mariner|common
The All-Seeing White Tiger|common
Goblin Attack Force|ultra rare
Island Turtle|common
Wingweaver|common
Science Soldier|common
Souls of the Forgotten|common
Dokuroyaiba|common
The Fiend Megacyber|ultra rare
Gearfried the Iron Knight|super rare
Insect Barrier|common
Beast of Talwar|ultra rare
Imperial Order|secret rare
`.trim().split('\n').map((line, index) => {
  const [name, rarity] = line.split('|');
  return Object.freeze({ name, rarity, number: index });
});
const CARD_NAMES = Object.freeze(PSV_ROWS.map(row => row.name));
// Nomes legados do banco usados para a mesma carta, nunca uma segunda impressão.
const LEGACY_NAMES = Object.freeze(["Harpie's Brother", 'Red-Moon Baby']);
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES = Object.freeze({
  'harpies brother': 'Sky Scout',
  'harpie s brother': 'Sky Scout',
  'red moon baby': 'Vampire Baby',
  'vampire baby': 'Vampire Baby',
  'gift of the mystical elf': 'Gift of The Mystical Elf',
  'four starred ladybug of doom': '4-Starred Ladybug of Doom',
  '4 starred ladybug of doom': '4-Starred Ladybug of Doom',
  'thousand eyes idol': 'Thousand-Eyes Idol',
  'thousand eyes restrict': 'Thousand-Eyes Restrict'
});
const BY_NAME = new Map(PSV_ROWS.map(row => [normalize(row.name), row]));
function findPsvCard(name) {
  const key = normalize(name);
  return BY_NAME.get(key) || BY_NAME.get(normalize(ALIASES[key])) || null;
}
const RARITY_WEIGHTS = Object.freeze({ common:875, rare:567, 'super rare':80, 'ultra rare':70, 'secret rare':35 });
// Reaproveita o MESMO card.id do catálogo global; nunca cria outro registro para
// a impressão PSV. A chave de associação com o booster é (pack_id, card_id).
// Os aliases cobrem nomes antigos/atualizados entre sets, sem multiplicar cartas.
function buildPsvCandidates(apiCards = [], enabledRows = []) {
  const enabledById = new Map();
  const enabledByManifestName = new Map();
  for (const card of enabledRows) {
    const id = Number(card.id ?? card.card_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    enabledById.set(id, card);
    const row = findPsvCard(card.name);
    if (!row) continue;
    const candidates = enabledByManifestName.get(row.name) || [];
    candidates.push(card);
    enabledByManifestName.set(row.name, candidates);
  }

  // O ID canônico retornado pela API tem prioridade, desde que esse ID já esteja
  // habilitado. Não reimporta nada; apenas escolhe o registro compartilhado.
  const canonicalIds = new Map();
  for (const card of apiCards) {
    const id = Number(card.id);
    const row = findPsvCard(card.name);
    if (!row || !enabledById.has(id) || canonicalIds.has(row.name)) continue;
    const existing = enabledById.get(id);
    if (findPsvCard(existing.name)?.name !== row.name) continue;
    canonicalIds.set(row.name, id);
  }
  const usedIds = new Set();
  const result = [];
  for (const row of PSV_ROWS) {
    // A versão colecionável de Imperial Order (PSV-104) entra nos sorteios,
    // porém a banlist impede qualquer cópia em decks ou duelos.
    // Somente o passcode canônico é aceito para não duplicar a carta.
    // Se já existirem duas impressões locais do mesmo nome, usa a canônica da
    // API. Na ausência dela, escolhe um ID determinístico, sem inserir registros.
    const choices = [...(enabledByManifestName.get(row.name) || [])].filter(card =>
      row.name !== 'Imperial Order' || Number(card.id ?? card.card_id) === 61740673).sort((a,b) =>
      Number(a.id ?? a.card_id) - Number(b.id ?? b.card_id));
    const preferred = canonicalIds.get(row.name);
    const card = (preferred !== undefined
      ? choices.find(card => Number(card.id ?? card.card_id) === preferred)
      : null) || choices.find(card => !usedIds.has(Number(card.id ?? card.card_id)));
    if (!card) continue;
    const id = Number(card.id ?? card.card_id);
    if (usedIds.has(id)) continue;
    usedIds.add(id);
    result.push({ id, name: row.name, rarity: row.rarity, weight: RARITY_WEIGHTS[row.rarity] });
  }
  return result;
}
module.exports = { SET_NAME, SET_SLUG, PSV_ROWS, CARD_NAMES, LEGACY_NAMES, RARITY_WEIGHTS, findPsvCard, buildPsvCandidates };
