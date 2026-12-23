const router=require('express').Router();
const mongoose=require('mongoose');
const Bus=require('../models/Bus');
const Route=require('../models/Route');
const Event=require('../models/ServiceEvent');
const {protect,adminOnly}=require('../middleware/auth');
const {plan,publicFleet}=require('../../../dispatch.cjs');
router.get('/service',async(_req,res,next)=>{
  try{res.set('Cache-Control','no-store').json({buses:publicFleet(await Bus.find({routeId:{$ne:''}}).sort({busNumber:1}).lean())});}
  catch(e){next(e);}
});
router.get('/',protect,async(req,res,next)=>{
  try{
    const query=Bus.find().sort({busNumber:1});
    if(req.user.role!=='admin')query.where('routeId').ne('').select('-latitude -longitude -lastUpdated');
    res.set('Cache-Control','no-store').json({buses:await query.lean()});
  }catch(e){next(e);}
});
router.get('/history',protect,adminOnly,async(_req,res,next)=>{
  try{res.set('Cache-Control','no-store').json({events:await Event.find().sort({at:-1,_id:-1}).limit(100).select('-operator').lean()});}
  catch(e){next(e);}
});
async function mutate(req,res,next){
  try{
    const cmd={verb:req.method,id:req.params.id,body:req.body||{},newId:new mongoose.Types.ObjectId()};
    const change=await mongoose.connection.transaction(async session=>{
      const buses=await Bus.find().session(session).lean();
      const routes=await Route.find().select('routeId active').session(session).lean();
      const result=plan({buses,routes},cmd);
      // Both vehicles and the alert must commit together or not at all.
      for(const record of result.changed){
        const {_id,__v,createdAt,updatedAt,...values}=record;
        if(_id===cmd.newId)await Bus.create([record],{session});
        else await Bus.updateOne({_id},{$set:values},{session,runValidators:true});
      }
      if(result.removed)await Bus.deleteOne({_id:result.removed},{session});
      await Event.insertMany(result.events.map(e=>({...e,operator:req.user._id})).reverse(),{session,ordered:true});
      return result;
    });
    res.status(req.method==='POST'?201:200).json({bus:change.changed[0],events:change.events});
  }catch(e){
    if([400,404,409].includes(e.status))return res.status(e.status).json({message:e.message});
    if(e.code===20)return res.status(503).json({message:'Fleet updates require MongoDB Atlas or a replica set.'});
    next(e);
  }
}
router.post('/',protect,adminOnly,mutate);
router.patch('/:id',protect,adminOnly,mutate);
router.delete('/:id',protect,adminOnly,mutate);
module.exports=router;
