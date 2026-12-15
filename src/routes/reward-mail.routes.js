'use strict';
const router=require('express').Router();const {requireAuth}=require('../middleware/auth');const {isAllowedAdminWriteOrigin}=require('../middleware/admin-origin');const service=require('../services/reward-mail.service');
router.use(requireAuth);router.use((req,res,next)=>{res.set('Cache-Control','private, no-store');if(req.method!=='GET'&&!isAllowedAdminWriteOrigin(req))return res.status(403).json({error:'Origem não autorizada.'});next();});
const run=fn=>async(req,res,next)=>{try{res.json(await fn(req));}catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}};
router.get('/pending',run(req=>service.pending(req.user.id)));
router.get('/',run(req=>service.list(req.user.id,req.query.page,req.query.history==='1')));
router.post('/:id/claim',run(req=>service.claim(req.user.id,req.params.id)));
module.exports=router;
