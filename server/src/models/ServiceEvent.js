const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  type:String,routeId:String,busNumber:String,message:String,
  at:{type:Date,required:true,index:true},operator:{type:mongoose.Schema.Types.ObjectId,ref:'User'}
});
module.exports=mongoose.model('ServiceEvent',schema);
