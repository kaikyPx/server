'use strict';

// Capas dos cabeçalhos do portal. Não afeta a arena de duelo em andamento.
const { pool } = require('../config/database');
const { POSTER_IMAGE_PATTERN } = require('./site-content.service');
const PAGES = Object.freeze(['inicio', 'duelo', 'torneios', 'cartas', 'ranking', 'missoes', 'clans', 'chat', 'colecao', 'loja', 'decks', 'perfil']);
const POSITIONS = Object.freeze(['center', 'left', 'right']);
const DEFAULTS = Object.freeze({
  duelo: Object.freeze({pageKey:'duelo', eyebrow:'PORTÕES DA ARENA · META DUEL', title:'ARENA DE DUELOS', description:'Duelo ranqueado ou casual. Entre na arena, conquiste sua patente e retome partidas em andamento quando precisar.', imageUrl:'/assets/section-heroes/arena-duelos.webp', imagePosition:'center', published:true}),
  torneios: Object.freeze({pageKey:'torneios', eyebrow:'ARENA / CIRCUITO COMPETITIVO', title:'Central de torneios', description:'Acompanhe torneios em andamento, abra a chave detalhada e organize eventos com premiação exclusiva.', imageUrl:'/assets/section-heroes/central-torneios.webp', imagePosition:'center', published:true}),
  inicio: Object.freeze({pageKey:'inicio', eyebrow:'O PRÓXIMO DUELO COMEÇA AQUI', title:'Seu legado começa na arena.', description:'Construa um deck lendário, enfrente duelistas reais e conquiste o topo da arena. Sua próxima grande jogada começa agora.', imageUrl:'', imagePosition:'center', published:false}),
  cartas: Object.freeze({pageKey:'cartas', eyebrow:'GAME CATALOG / CARD ARCHIVE', title:'Explorar cartas', description:'Explore apenas as cartas habilitadas no pool atual do MetaDuel.', imageUrl:'', imagePosition:'center', published:false}),
  ranking: Object.freeze({pageKey:'ranking', eyebrow:'METADUEL / TABELA DE CLASSIFICAÇÃO', title:'Ranking de temporada', description:'Acompanhe a escadaria competitiva, compare desempenho e veja sua posição entre os duelistas da arena.', imageUrl:'', imagePosition:'center', published:false}),
  missoes: Object.freeze({pageKey:'missoes', eyebrow:'✦ DESAFIOS DO SANTUÁRIO', title:'Missões & Recompensas', description:'Conclua objetivos nos duelos e na arena. Resgate prêmios em Ouro, Diamantes, Chips, cosméticos e cartas.', imageUrl:'', imagePosition:'center', published:false}),
  clans: Object.freeze({pageKey:'clans', eyebrow:'METADUEL / GUILD HALL', title:'Central de clãs', description:'Construa sua aliança, dispute pontos ranqueados e conquiste troféus nos torneios.', imageUrl:'', imagePosition:'center', published:false}),
  chat: Object.freeze({pageKey:'chat', eyebrow:'COMUNIDADE / META DUEL', title:'Chat dos duelistas', description:'Converse com todos os jogadores ou apenas com seu clã.', imageUrl:'', imagePosition:'center', published:false}),
  colecao: Object.freeze({pageKey:'colecao', eyebrow:'COLLECTION / INVENTORY', title:'Minha coleção', description:'Somente cartas desta coleção podem ser usadas nos seus decks. Cópias e variantes de raridade ficam salvas na sua conta.', imageUrl:'', imagePosition:'center', published:false}),
  loja: Object.freeze({pageKey:'loja', eyebrow:'METADUEL / TEMPLO DO MERCADO', title:'Mercado de Cartas', description:'Monte sua coleção, descubra boosters e prepare seu próximo deck. Compras confirmadas com segurança pelo servidor.', imageUrl:'', imagePosition:'center', published:false}),
  decks: Object.freeze({pageKey:'decks', eyebrow:'META DUEL / DECK LAB', title:'Meus decks', description:'Escolha um deck para editar ou crie um novo baralho para a arena.', imageUrl:'', imagePosition:'center', published:false}),
  perfil: Object.freeze({pageKey:'perfil', eyebrow:'DUELIST IDENTITY / ARENA PROFILE', title:'Meu perfil', description:'Personalize sua identidade na arena e acompanhe sua jornada competitiva.', imageUrl:'', imagePosition:'center', published:false})
});
let ready=false, pending=null;
function invalid(message){return Object.assign(new Error(message),{status:400});}
function validatePage(page){if(!PAGES.includes(page))throw invalid('Seção não permitida.');return page;}
async function ensureSectionHeroes(){
  if(ready)return;
  if(!pending)pending=pool.execute(`CREATE TABLE IF NOT EXISTS site_section_heroes (
    page_key VARCHAR(24) NOT NULL PRIMARY KEY,
    eyebrow VARCHAR(90) NOT NULL DEFAULT '',
    title VARCHAR(120) NOT NULL DEFAULT '',
    description VARCHAR(350) NOT NULL DEFAULT '',
    image_url VARCHAR(320) NOT NULL DEFAULT '',
    image_position VARCHAR(12) NOT NULL DEFAULT 'center',
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).then(()=>{ready=true;}).finally(()=>{pending=null;});
  return pending;
}
function parseText(payload,field,max){
  const value=payload[field]==null?'':payload[field];
  if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw invalid(`Campo ${field} inválido (máximo ${max} caracteres).`);
  return value.trim();
}
function normalizeHero(page,payload){
  validatePage(page);
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw invalid('Dados do banner inválidos.');
  const eyebrow=parseText(payload,'eyebrow',90), title=parseText(payload,'title',120), description=parseText(payload,'description',350), imageUrl=parseText(payload,'imageUrl',320);
  const imagePosition=parseText(payload,'imagePosition',12)||'center';
  if(imageUrl&&!POSTER_IMAGE_PATTERN.test(imageUrl)&&imageUrl!==DEFAULTS[page].imageUrl)throw invalid('Envie a imagem pelo gerenciador do Pegasus.');
  if(!POSITIONS.includes(imagePosition))throw invalid('Posicionamento da imagem inválido.');
  if(typeof payload.published!=='boolean')throw invalid('Informe se o banner está publicado.');
  if(payload.published&&!imageUrl)throw invalid('Envie uma imagem antes de publicar.');
  return {pageKey:page,eyebrow,title,description,imageUrl,imagePosition,published:payload.published};
}
function fromRow(row){return {pageKey:row.page_key,eyebrow:row.eyebrow,title:row.title,description:row.description,imageUrl:row.image_url,imagePosition:row.image_position,published:Boolean(row.is_published)};}
async function listSectionHeroes(publishedOnly=false){
  await ensureSectionHeroes();
  const [rows]=await pool.execute(`SELECT page_key,eyebrow,title,description,image_url,image_position,is_published FROM site_section_heroes ${publishedOnly?'WHERE is_published=1':''} ORDER BY page_key`);
  return rows.filter(row=>PAGES.includes(row.page_key)).map(fromRow);
}
async function saveSectionHero(page,payload){
  const value=normalizeHero(page,payload);
  await ensureSectionHeroes();
  await pool.execute(`INSERT INTO site_section_heroes (page_key,eyebrow,title,description,image_url,image_position,is_published)
    VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE eyebrow=VALUES(eyebrow),title=VALUES(title),description=VALUES(description),
    image_url=VALUES(image_url),image_position=VALUES(image_position),is_published=VALUES(is_published)`,
  [value.pageKey,value.eyebrow,value.title,value.description,value.imageUrl,value.imagePosition,Number(value.published)]);
  return value;
}
async function resetSectionHero(page){validatePage(page);await ensureSectionHeroes();const [result]=await pool.execute('DELETE FROM site_section_heroes WHERE page_key=?',[page]);return result.affectedRows>0;}
module.exports={PAGES,DEFAULTS,POSITIONS,normalizeHero,ensureSectionHeroes,listSectionHeroes,saveSectionHero,resetSectionHero};
