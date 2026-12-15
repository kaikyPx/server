'use strict';
// Upload exclusivamente administrativo e arte opcional do pódio de cada torneio.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {pool} = require('../config/database');
const {validatePoster,MAX_POSTER_BYTES} = require('./site-poster-upload.service');
const {broadcastTournamentUpdate} = require('./tournament.service');
const STORAGE_DIR=path.join(__dirname,'../../public/uploads/tournament-trophies');
const {TROPHY_PATTERN,validTrophyUrl,displayedTrophy} = require('./tournament-trophy-url-016155');
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
async function storeTournamentTrophy(bytes,mime){
  const ext=validatePoster(bytes,mime); // assinatura real, MIME e tamanho máximo.
  await fs.mkdir(STORAGE_DIR,{recursive:true});
  const filename=crypto.randomBytes(16).toString('hex')+'.'+ext;
  await fs.writeFile(path.join(STORAGE_DIR,filename),bytes,{flag:'wx',mode:0o644});
  return '/uploads/tournament-trophies/'+filename;
}
async function updateTrophies(tournamentId,images,actorId,db=pool){
  const id=Number(tournamentId);
  if(!Number.isSafeInteger(id)||id<=0)throw fail('Torneio inválido.');
  if(!Number.isSafeInteger(Number(actorId))||Number(actorId)<=0)throw fail('Administrador inválido.',403);
  if(!Array.isArray(images)||images.length!==3||images.some((v,i)=>!v||Number(v.placement)!==i+1||!validTrophyUrl(v.imageUrl)))
    throw fail('Envie as três colocações em ordem e URLs de imagens válidas. Use null para restaurar o padrão.');
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    const [tour]=await conn.execute('SELECT id FROM tournaments WHERE id=? FOR UPDATE',[id]);
    if(!tour.length)throw fail('Torneio não encontrado.',404);
    const [prizes]=await conn.execute('SELECT placement FROM tournament_prizes WHERE tournament_id=? ORDER BY placement FOR UPDATE',[id]);
    if(prizes.length!==3||prizes.some((prize,index)=>Number(prize.placement)!==index+1))throw fail('As três premiações do torneio não foram encontradas.',409);
    for(const image of images){
      await conn.execute('UPDATE tournament_prizes SET trophy_image_url=? WHERE tournament_id=? AND placement=?',
        [image.imageUrl||null,id,Number(image.placement)]);
    }
    await conn.execute('INSERT INTO tournament_admin_actions(tournament_id,actor_id,action_type,details_json) VALUES (?,?,?,?)',
      [id,Number(actorId),'trophy_images',JSON.stringify({images:images.map(v=>({placement:v.placement,imageUrl:v.imageUrl||null}))})]);
    await conn.commit();
    broadcastTournamentUpdate(id);
    return {ok:true,id,images:images.map(v=>({placement:v.placement,trophyImage:displayedTrophy(v.placement,v.imageUrl),custom:Boolean(v.imageUrl)}))};
  }catch(error){await conn.rollback();throw error;}finally{conn.release();}
}
module.exports={MAX_POSTER_BYTES,TROPHY_PATTERN,validTrophyUrl,displayedTrophy,storeTournamentTrophy,updateTrophies};
