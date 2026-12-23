// Loopback-only edition for a single campus workstation, using built-in Node modules.
// MongoDB mode uses server/src/server.js and the same HTTP contract.
const dispatch=require('./dispatch.cjs');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const {network}=require('./js/routes.js');
const uuid=()=>crypto.randomUUID();
function openStore(dir) {
  const target=path.join(dir,'records.json');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const existing=fs.existsSync(target);
  const data=existing?JSON.parse(fs.readFileSync(target,'utf8')):{
    users:[],sessions:[],
    routes:network.map(r=>({_id:uuid(),routeId:r.id,name:r.name,color:r.color,active:true,
      startMinutes:r.stops[0].at,stops:r.stops.map((s,i)=>({name:s.name,sequence:i+1,
        latitude:s.ll[0],longitude:s.ll[1],etaMinutes:s.at-r.stops[0].at}))})),
    buses:network.flatMap(r=>r.buses.map(b=>({...b,_id:uuid()})))
  };
  function save(){
    fs.writeFileSync(target+'.tmp',JSON.stringify(data),{mode:0o600});
    fs.renameSync(target+'.tmp',target);
  }
  if(!existing)save();
  return {data,save};
}
const publicUser=({salt,hash,...user})=>user;
const auditToken=t=>crypto.createHash('sha256').update(t).digest('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const clean=(s,max=120)=>String(s??'').trim().slice(0,max);
const fields=['name','email','roll','department','phone','routeId','stop'];
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!=null).map(k=>[k,clean(o[k])]));
const validCoords=(lat,lng)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180;
function createService(store){
  const {data:db,save}=store;
  let authCount=0,reset=0;
  function login(u){
    const token=crypto.randomBytes(32).toString('hex');
    db.sessions=db.sessions.filter(s=>s.expires>Date.now());
    db.sessions.push({id:u.id,digest:auditToken(token),expires:Date.now()+7*86400000});
    save();return {user:publicUser(u),token};
  }
  function validate(u){
    if(!u.name||u.name.length<3||!u.department||!u.roll||u.roll.length<3||!/^\d{10}$/.test((u.phone||'').replace(/\D/g,'')))fail(400,'Check your name, roll number, department and phone.');
    if(!db.routes.find(r=>r.routeId===u.routeId&&r.active!==false&&r.stops.some(s=>s.name===u.stop)))fail(400,'Choose a stop on the selected route.');
  }
  async function handle(req,p,b){
    const verb=req.method;
    const key=verb+' '+p;
    const token=(req.headers.authorization||'').replace(/^Bearer /,'');
    const session=db.sessions.find(s=>s.digest===auditToken(token)&&s.expires>Date.now());
    const self=session&&db.users.find(u=>u.id===session.id);
    if(key==='GET /health')return {status:'ok',database:'local',service:'SONAR API'};
    if(key==='GET /buses/service')return {buses:dispatch.publicFleet(db.buses)};
    if(key==='GET /routes')return {routes:db.routes};
    if(key==='POST /auth/register'||key==='POST /auth/login'){
      if(Date.now()>reset){reset=Date.now()+60000;authCount=0;}
      if(++authCount>30)fail(429,'Too many attempts. Try again in a minute.');
      const email=clean(b.email).toLowerCase(),pass=b.password;
      if(!/^\S+@\S+\.\S+$/.test(email)||typeof pass!=='string'||pass.length<6||pass.length>256)fail(400,'Check your email and password.');
      const match=()=>db.users.find(u=>u.email===email);
      if(p.endsWith('register')){
        const u={...pick(b,fields),email,id:uuid(),role:'student',createdAt:new Date().toISOString()};
        validate(u);
        u.salt=crypto.randomBytes(16).toString('hex');
        u.hash=(await scrypt(pass,u.salt,64)).toString('hex');
        if(match())fail(409,'That email is already registered.');
        db.users.push(u);return login(u);
      }
      const account=match();
      const result=await scrypt(pass,account?.salt||'unregistered',64);
      if(!account||!crypto.timingSafeEqual(result,Buffer.from(account.hash,'hex')))fail(401,'Incorrect email or password.');
      return login(account);
    }
    if(!self)fail(401,'Please sign in.');
    if(key==='POST /auth/logout'){db.sessions=db.sessions.filter(s=>s!==session);save();return {};}
    if(key==='GET /auth/me')return {user:publicUser(self)};
    if(key==='PATCH /auth/me'){
      const next={...self,...pick(b,['name','phone','department','routeId','stop'])};
      validate(next);Object.assign(self,next);save();return {user:publicUser(self)};
    }
    if(key==='DELETE /auth/me'){
      db.users=db.users.filter(u=>u.id!==self.id);db.sessions=db.sessions.filter(s=>s.id!==self.id);
      save();return {message:'Account deleted.'};
    }
    if(key==='GET /buses')return {buses:self.role==='admin'?db.buses:db.buses.filter(v=>v.routeId).map(({latitude,longitude,lastUpdated,...v})=>v)};
    if(key==='GET /buses/locations/latest')return {locations:db.buses.filter(v=>dispatch.operable(v)&&v.lastUpdated&&validCoords(v.latitude,v.longitude)).map(v=>({...v,busId:v._id}))};
    if(self.role!=='admin')fail(403,'Only a transport administrator can make this change.');
    if(key==='GET /buses/history')return {events:db.events||[]};
    const students=db.users.filter(u=>u.role==='student');
    if(key==='GET /admin/summary')return {buses:db.buses.length,routes:db.routes.length,students:students.length};
    if(key==='GET /admin/students')return {students:students.map(publicUser)};
    const [,kind,id,operation]=p.split('/');
    if(!['buses','routes'].includes(kind))fail(404,'Not found');
    const list=db[kind],vehicle=kind==='buses',name=vehicle?'bus':'route';
    if(vehicle&&!operation){
      const changes=dispatch.plan(db,{verb,id,body:b,newId:uuid()});
      const oldBuses=db.buses,oldEvents=db.events;
      const next=new Map(db.buses.map(v=>[v._id,v]));
      if(changes.removed)next.delete(changes.removed);
      for(const v of changes.changed)next.set(v._id,v);
      db.buses=Array.from(next.values());
      db.events=changes.events.concat(oldEvents||[]).slice(0,100);
      try{save();}catch(e){db.buses=oldBuses;db.events=oldEvents;throw e;}
      return {bus:changes.changed[0],events:changes.events};
    }
    if(!vehicle&&verb==='POST'&&!id){
      const routeId=clean(b.routeId,22);
      if(!/^[a-z0-9_-]+$/i.test(routeId))fail(400,'Use a route number such as R5.');
      if(!clean(b.name)||list.some(r=>r.routeId===routeId)||!Array.isArray(b.stops))fail(400,'Check your route details.');
      const item={routeId,_id:uuid(),name:clean(b.name),active:true,color:clean(b.color,7),
        stops:b.stops.map((s,i)=>({name:clean(s.name),sequence:i+1,etaMinutes:Number(s.etaMinutes)||0,
          ...(validCoords(s.latitude,s.longitude)?{latitude:s.latitude,longitude:s.longitude}:{})})),
        startMinutes:Number.isInteger(b.startMinutes)?b.startMinutes:undefined};
      list.push(item);save();return {route:item};
    }
    const record=list.find(v=>v._id===id);
    if(!record)fail(404,'Record not found.');
    if(verb==='DELETE'&&!operation){
      if(db.buses.some(v=>v.routeId===record.routeId)||students.some(v=>v.routeId===record.routeId))
        fail(409,'Move the buses and students to another route before deleting it.');
      db[kind]=list.filter(v=>v!==record);save();return {message:'Removed.'};}
    if(!vehicle&&verb==='PATCH'&&!operation){
      if(!clean(b.name)||!Number.isInteger(b.startMinutes)||b.startMinutes<0||b.startMinutes>1439||
         !Array.isArray(b.stops)||b.stops.length<2||b.stops.some((s,i)=>!clean(s.name)||!validCoords(s.latitude,s.longitude)||
           !Number.isInteger(s.etaMinutes)||s.etaMinutes+b.startMinutes>1439||(i?s.etaMinutes<=b.stops[i-1].etaMinutes:s.etaMinutes!==0)))
          fail(400,'Check the time and coordinates at each stop.');
      Object.assign(record,{name:clean(b.name),color:clean(b.color,7),startMinutes:b.startMinutes,
        stops:b.stops.map((s,i)=>({name:clean(s.name),sequence:i+1,latitude:s.latitude,longitude:s.longitude,etaMinutes:s.etaMinutes}))});
      save();return {route:record};
    }
    if(vehicle&&verb==='POST'&&operation==='location'){
      if(b.active===false){
        delete record.latitude;delete record.longitude;delete record.lastUpdated;
      }else{
        if(!dispatch.operable(record)||b.routeId&&b.routeId!==record.routeId)fail(409,'This bus is not running on that route.');
        if(!validCoords(b.latitude,b.longitude))fail(400,'Valid coordinates are required.');
        Object.assign(record,{latitude:b.latitude,longitude:b.longitude,lastUpdated:new Date().toISOString()});
      }
      save();return {bus:record};
    }
    fail(404,'Unknown operation.');
  }
  return handle;
}
function makeServer(store){
  const handle=createService(store);
  const types={'.html':'text/html','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.css':'text/css','.png':'image/png'};
  return http.createServer(async(req,res)=>{
    const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
    try {
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
      res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; connect-src 'self' https://router.project-osrm.org; object-src 'none'; base-uri 'self'");
      const url=req.url.split('?')[0];
      if(url.startsWith('/api/')){
        let raw='';
        if(!['GET','HEAD'].includes(req.method)&&!req.headers['content-type']?.includes('application/json'))fail(415,'JSON required.');
        req.setEncoding('utf8');
        for await(const chunk of req){raw+=chunk;if(raw.length>65536)fail(413,'Request too large.');}
        const body=raw?JSON.parse(raw):{};
        const out=await handle(req,url.slice(4),body);
        return send(200,out);
      }
      const file=url==='/'?'index.html':url.slice(1);
      const ext=path.extname(file);
      if(!/^(?:index\.html|mode\.js|portal\.css|admin\.html|admin\.js|admin\.css|style\.css|(?:js|assets)\/[a-z0-9_\-./]+)$/i.test(file)||file.includes('..')||!types[ext])fail(404,'Not found.');
      fs.readFile(path.join(__dirname,file),(error,data)=>{
        if(error)return send(404,{message:'Not found.'});
        res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':'no-cache'});res.end(data);
      });
    }catch(err){send(err.status||400,{message:err.status?err.message:'Could not complete this request.'});}
  });
}
if(require.main===module){
  const store=openStore(path.join(__dirname,'data'));
  const value=arg=>process.argv.includes(arg)?process.argv[process.argv.indexOf(arg)+1]:null;
  if(process.argv.includes('--promote')){
    const u=store.data.users.find(u=>u.email===clean(value('--promote')).toLowerCase());
    if(!u)throw Error('Register the transport operator account first.');
    u.role='admin';store.save();console.log('Administrator role assigned. Sign in again.');
  }else{
    const server=makeServer(store);
    server.listen(Number(value('--port')||4000),'127.0.0.1',()=>{
      const url='http://127.0.0.1:'+server.address().port;
      console.log('SONAR is running at '+url+'   Press Ctrl+C to stop.');
      if(process.argv.includes('--open')&&process.platform==='win32')require('node:child_process').spawn('explorer.exe',[url+(process.env.SONAR_ADMIN==='1'?'/index.html#/login':'')],{detached:true,stdio:'ignore'}).unref();
    });
  }
}
module.exports={openStore,createService,makeServer};
