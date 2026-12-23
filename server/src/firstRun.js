'use strict';
const {network}=require('../../js/routes.js');
const {problem}=require('./mongoSetup');
// Only initialize an empty SONAR installation. Existing campuses keep their routes and buses.
async function addInitialRoutes({User,Route,Bus}){
  if(await Route.exists({})||await Bus.exists({})||await User.exists({}))return false;
  const records=network.map(r=>({routeId:r.id,name:r.name,color:r.color,active:true,startMinutes:r.stops[0].at,
    stops:r.stops.map((s,i)=>({name:s.name,sequence:i+1,latitude:s.ll[0],longitude:s.ll[1],etaMinutes:s.at-r.stops[0].at}))}));
  await Route.bulkWrite(records.map(r=>({updateOne:{filter:{routeId:r.routeId},update:{$setOnInsert:r},upsert:true}})));
  return true;
}
async function firstAdmin(User,prompt,hash){
  if(await User.exists({role:'admin'}))return false;
  const {email,password}=await prompt();
  const address=email.trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(address)||address.length>120)throw problem('Use a valid administrator email and try ADMIN.bat again.');
  if(password.length<10||Buffer.byteLength(password,'utf8')>72)throw problem('Use a password of at least 10 characters and at most 72 UTF-8 bytes.');
  if(await User.exists({email:address}))throw problem('This email already has an account. Run ADMIN.bat with a new administrator email.');
  await User.create({name:'Transport Admin',email:address,role:'admin',passwordHash:await hash(password,12)});
  return true;
}
module.exports={addInitialRoutes,firstAdmin};
