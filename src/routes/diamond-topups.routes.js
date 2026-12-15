'use strict';
const express=require('express');
const { requireAuth }=require('../middleware/auth');
const { DIAMOND_PACKAGES }=require('../game/diamond-tiers');
const payments=require('../services/mercadopago-diamonds.service');
const commerce=require('../services/shop-commerce-controls.service');
const router=express.Router();
router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});

// Webhook é público porque é enviado pelo Mercado Pago; requer assinatura
// HMAC, reconsulta autenticada e validação de valor/conta antes do crédito.
router.post('/webhook',async(req,res,next)=>{
  try {
    if(!payments.configured()) return res.sendStatus(503);
    const notificationType=String(req.body?.type||req.query.type||req.query.topic||'');
    if (notificationType && notificationType!=='payment') return res.sendStatus(200);
    const id=req.query['data.id'];
    if (Array.isArray(id) || !payments.validateSignature({id,signature:req.get('x-signature'),requestId:req.get('x-request-id')})) return res.sendStatus(401);
    const payloadId=req.body?.data?.id;
    if (payloadId!=null && String(payloadId)!==String(id)) return res.sendStatus(400);
    const result=await payments.queryPaymentAndSettle(id);
    if (result.status==='mismatch' || result.status==='duplicate_other_payment') console.warn('[DIAMANTES] Notificação com pagamento divergente. Revisar no Mercado Pago.');
    if (result.status==='review_required') console.warn('[DIAMANTES] Pagamento estornado/contestado; revisão de saldo necessária.');
    return res.status(200).json({ok:true});
  } catch(error) {next(error);}
});
router.use(requireAuth);
router.get('/packages',async(_req,res,next)=>{
  try{const shopEnabled=await commerce.isDiamondShopEnabled();res.json({packages:shopEnabled?DIAMOND_PACKAGES:[],shopEnabled,checkoutAvailable:shopEnabled&&payments.configured()});}
  catch(error){next(error);}
});
router.post('/checkout',async(req,res,next)=>{
  try {
    if (req.headers.origin && req.headers.origin!==payments.publicBaseUrl()) return res.status(403).json({error:'Origem não permitida.'});
    if(!await commerce.isDiamondShopEnabled())return res.status(409).json({error:'A recarga de Diamantes está desabilitada pelo administrador.'});
    const diamonds=req.body?.diamonds;
    if (!Number.isSafeInteger(diamonds)) return res.status(400).json({error:'Selecione um pacote válido.'});
    const order=await payments.createCheckout(req.user.id,diamonds);
    return res.status(201).json(order);
  }catch(error){next(error);}
});
router.post('/pix',async(req,res,next)=>{
  try{
    if(req.headers.origin && req.headers.origin!==payments.publicBaseUrl())return res.status(403).json({error:'Origem não permitida.'});
    if(!await commerce.isDiamondShopEnabled())return res.status(409).json({error:'Recargas desabilitadas.'});
    if(!Number.isSafeInteger(req.body?.diamonds))return res.status(400).json({error:'Selecione um pacote válido.'});
    return res.status(201).json(await payments.createPix(Number(req.user.id),req.body.diamonds,req.body?.cpf));
  }catch(error){next(error);}
});
router.post('/pix/:orderId/details',async(req,res,next)=>{
  try{
    if(req.headers.origin && req.headers.origin!==payments.publicBaseUrl())return res.status(403).json({error:'Origem não permitida.'});
    // Não aceita payment_id do navegador; a consulta é limitada ao dono e ao
    // ID de pagamento vinculado ao pedido no banco.
    return res.json(await payments.pixForUser(Number(req.user.id),Number(req.params.orderId)));
  }catch(error){next(error);}
});
router.post('/sync',async(req,res,next)=>{
  try {
    if (req.headers.origin && req.headers.origin!==payments.publicBaseUrl()) return res.status(403).json({error:'Origem não permitida.'});
    return res.json({ok:true,...await payments.reconcileUserOrders(Number(req.user.id))}); }
  catch(error){next(error);}
});
router.get('/orders',async(req,res,next)=>{
  try {res.json({orders:await payments.ordersForUser(req.user.id)});}catch(error){next(error);}
});
module.exports=router;
