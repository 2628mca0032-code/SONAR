// Optional bootstrap for a fresh MongoDB database. Never overwrite route changes.
require('dotenv').config();
const mongoose=require('mongoose');
const Route=require('./models/Route');
const {network}=require('../../js/routes.js');
(async()=>{
  try{
    if(!process.env.MONGODB_URI)throw Error('Set MONGODB_URI in server/.env.');
    await mongoose.connect(process.env.MONGODB_URI);
    for(const r of network){
      const route={routeId:r.id,name:r.name,color:r.color,active:true,startMinutes:r.stops[0].at,
        stops:r.stops.map((s,i)=>({name:s.name,sequence:i+1,latitude:s.ll[0],longitude:s.ll[1],
          etaMinutes:s.at-r.stops[0].at}))};
      await Route.updateOne({routeId:r.id},{$setOnInsert:route},{upsert:true});
    }
    console.log('Missing KIET project routes added. Verify each stop before service and assign your fleet in Admin.');
  }catch(e){console.error(e.message);process.exitCode=1;}
  finally{await mongoose.disconnect();}
})();
