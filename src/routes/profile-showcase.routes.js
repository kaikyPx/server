'use strict';
const express=require('express');
const {pool}=require('../config/database');
const {requireAuth}=require('../middleware/auth');
const router=express.Router();
router.use(requireAuth);
const validIds=ids=>Array.isArray(ids) && ids.length<=8 && ids.every(x=>Number.isSafeInteger(x)&&x>0) && new Set(ids).size===ids.length;
router.get('/',async(req,res,next)=>{
 try{
  const [rows]=await pool.execute('SELECT slot,card_id AS cardId FROM profile_featured_cards WHERE user_id=? ORDER BY slot ASC',[req.user.id]);
  res.setHeader('Cache-Control','no-store');
  res.json({cardIds:rows.map(x=>Number(x.cardId))});
 }catch(e){next(e)}
});
router.put('/',async(req,res,next)=>{
 const ids=req.body?.cardIds;
 if(!validIds(ids))return res.status(400).json({error:'Escolha de zero a oito cartas diferentes e válidas.'});
 let cn;
 try{
  cn=await pool.getConnection();await cn.beginTransaction();
  const [user]=await cn.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[req.user.id]);
  if(!user.length){await cn.rollback();return res.status(404).json({error:'Conta não encontrada.'})}
  if(ids.length){
   const [owned]=await cn.execute(`SELECT DISTINCT uc.card_id AS cardId FROM user_cards uc JOIN cards c ON c.id=uc.card_id AND c.is_in_game=TRUE WHERE uc.user_id=? AND uc.quantity>0 AND uc.card_id IN (${ids.map(()=>'?').join(',')})`,[req.user.id,...ids]);
   if(owned.length!==ids.length){await cn.rollback();return res.status(403).json({error:'A vitrine só pode conter cartas da sua coleção atual.'})}
  }
  await cn.execute('DELETE FROM profile_featured_cards WHERE user_id=?',[req.user.id]);
  for(let i=0;i<ids.length;i++)await cn.execute('INSERT INTO profile_featured_cards(user_id,slot,card_id) VALUES (?,?,?)',[req.user.id,i+1,ids[i]]);
  await cn.commit();res.setHeader('Cache-Control','no-store');res.json({ok:true,cardIds:ids});
 }catch(e){if(cn)try{await cn.rollback()}catch(_){}next(e)}finally{if(cn)cn.release()}
});
module.exports=router;
