const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const T=require('../js/routes');
const {openStore,createService}=require('../local.cjs');
const south=T.network[0],bus=south.buses[0];
const gps=(age=0,ll=south.stops[2].ll)=>new Map([[bus.busNumber,{
  latitude:ll[0],longitude:ll[1],lastUpdated:new Date(Date.now()-age*1000).toISOString()
}]]);
test('Four project origins and ordered, mapped schedules',()=>{
  assert.deepEqual(T.network.map(r=>r.stops[0].name),['Ghaziabad','Purkazi','Partapur','Dasna']);
  for(const {stops} of T.network){
    assert.equal(stops.at(-1).name,'KIET');
    stops.forEach((s,i)=>{assert(T.isPoint(s.ll));if(i)assert(s.at>stops[i-1].at);});
  }
  assert.equal(T.time(450),'07:30');
  assert.equal(T.time(492),'08:12');
  assert.equal(T.time(1445),'00:05');
  assert.equal(T.time(null),'—');
});
test('No marker or GPS estimate for signed-out users, before or after the trip',()=>{
  const early=T.snapshot(south,undefined,420,new Map());
  assert.equal(early.next,0);assert.equal(early.ll,null);assert.equal(early.status,'Scheduled');
  assert.equal(T.snapshot(south,undefined,460,new Map()).next,2);
  assert.equal(T.snapshot(south,undefined,500,new Map()).ended,true);
});
test('Fresh GPS updates an ETA while old, stopped, future and disabled feeds cannot show movement',()=>{
  const fresh=T.snapshot(south,bus,469,gps());
  assert.equal(fresh.estimate,true);assert.equal(fresh.next,2);assert(Math.abs(fresh.shift-2)<.01);
  assert.equal(T.snapshot(south,bus,469,gps(91)).stale,true);
  assert.equal(T.snapshot(south,bus,469,gps(-60)).gps,false);
  assert.equal(T.snapshot(south,{...bus,...gps().get(bus.busNumber)},469,new Map()).gps,false);
  assert.equal(T.snapshot(south,{...bus,status:'Out of Service'},469,gps()).gps,false);
  const away=T.snapshot(south,bus,469,gps(0,[26,73]));
  assert(away.gps);assert.equal(away.estimate,false);assert(away.held);
});
test('Legacy timetable, custom stops, no invented time on routes without a departure',()=>{
  const seed={routeId:'R1',name:south.name,stops:south.stops.map((s,i)=>({sequence:i+1,name:s.name,etaMinutes:i*8}))};
  const data=T.fromAPI([seed,{routeId:'R6',name:'New line',startMinutes:500,stops:[
    {name:'KIET',sequence:2,etaMinutes:30},{name:'Gate',latitude:28.55,longitude:77.34,sequence:1,etaMinutes:0}]},
    {routeId:'R7',name:'No times',stops:[{name:'Unknown place',sequence:1}]}],[bus]);
  assert.deepEqual(data[0].stops.map(s=>s.at),[450,458,467,476,484,492]);
  assert.equal(data[1].stops[1].at,530);assert.equal(data[1].stops[0].name,'Gate');
  assert.equal(data[2].stops[0].at,null);assert.equal(data[2].stops[0].ll,null);
  assert.equal(T.snapshot(data[2],undefined,550,new Map()).held,true);
});
test('Road coordinates use longitude first, cache the response and project timetable stops',async()=>{
  const route=structuredClone(south),line=route.stops.map(s=>s.ll);
  const cache=new Map();let requests=0;
  const sandbox={Transit:T,window:{SONAR_ROUTER:'https://router.example.invalid'},navigator:{onLine:true},
    localStorage:{getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)},setTimeout,clearTimeout,AbortController,
    fetch:async url=>{requests++;assert(url.includes('/driving/77.4235,28.6643;'));
      return {ok:true,json:async()=>({code:'Ok',routes:[{geometry:{coordinates:line.map(([y,x])=>[x,y])}}]})};}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/roads.js'),'utf8')+'\nthis.load=RoadGeometry.load;',sandbox);
  await sandbox.load(route);await sandbox.load(structuredClone(south));
  assert.equal(requests,1);assert.equal(route.road.length,6);
  assert.equal(route.roadStops.at(-1).at,492);
});
test('Student accounts persist, restrict GPS writes, and read an operator update until sharing stops',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sonar-student-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let db=openStore(dir),api=createService(db);
  const call=(method,p,body={},token='')=>api({method,headers:{authorization:'Bearer '+token}},p,body);
  const student={name:'Test Student',roll:'TS1',department:'BCA',email:'student@example.invalid',phone:'0000000000',
    routeId:'R1',stop:'Morta',password:'only-for-local-test',role:'admin'};
  const u=await call('POST','/auth/register',student);
  assert.equal(u.user.role,'student');assert(!('hash' in u.user));
  await assert.rejects(call('POST','/auth/register',student),{status:409});
  await assert.rejects(call('PATCH','/auth/me',{stop:'Purkazi'},u.token),{status:400});
  await call('PATCH','/auth/me',{routeId:'R2',stop:'Purkazi',role:'admin'},u.token);
  db=openStore(dir);api=createService(db);
  const restored=await call('POST','/auth/login',student);
  assert.equal(restored.user.stop,'Purkazi');assert.equal(restored.user.role,'student');
  const location='/buses/'+db.data.buses[0]._id+'/location',rear='/buses/locations/latest';
  const fix={latitude:28.7154,longitude:77.4611};
  await assert.rejects(call('GET',rear),{status:401});
  await assert.rejects(call('POST',location,fix,restored.token),{status:403});
  const op=await call('POST','/auth/register',{...student,email:'operator@example.invalid',roll:'TS2'});
  db.data.users[1].role='admin';
  await assert.rejects(call('POST',location,{...fix,latitude:100},op.token),{status:400});
  await call('POST',location,fix,op.token);
  const latest=await call('GET',rear,{},restored.token);
  assert.equal(latest.locations.length,1);assert.equal(latest.locations[0].longitude,fix.longitude);
  await call('POST',location,{active:false},op.token);
  assert.deepEqual((await call('GET',rear,{},restored.token)).locations,[]);
  await call('POST','/auth/logout',{},restored.token);
  await assert.rejects(call('GET','/auth/me',{},restored.token),{status:401});
});
test('Transport staff can revise departure, coordinates and stop times for the student timetable',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sonar-timetable-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const store=openStore(dir),handler=createService(store);
  const call=(method,path,body={},token='')=>handler({method,headers:{authorization:'Bearer '+token}},path,body);
  const user=await call('POST','/auth/register',{name:'Test Operator',roll:'ABC',department:'BCA',phone:'0000000000',
    email:'ops@example.invalid',routeId:'R1',stop:'Morta',password:'local-only-check'});
  const route=(await call('GET','/routes')).routes[0],url='/routes/'+route._id;
  const update={...structuredClone(route),startMinutes:455};
  update.stops[0].latitude=28.663;
  await assert.rejects(call('PATCH',url,update,user.token),{status:403});
  store.data.users[0].role='admin';
  await assert.rejects(call('PATCH',url,{...update,startMinutes:1680},user.token),{status:400});
  await call('PATCH',url,update,user.token);
  const r=T.fromAPI(openStore(dir).data.routes,[])[0];
  assert.equal(r.stops[0].ll[0],28.663);
  assert.equal(T.time(r.stops[0].at),'07:35');
  assert.equal(T.time(r.stops.at(-1).at),'08:17');
});
test('Demo approaches each stop, boards there, moves on and loops without GPS',()=>{
  const {journey}=require('../js/playback');
  for(const r of T.network){
    const sim=journey(r);
    for(let i=1;i<r.stops.length;i++){
      const approach=sim.start(i);
      assert.equal(sim.at(approach+2).target,i);
      assert(!sim.at(approach+2).stopped);
      assert.deepEqual(sim.at(approach+5).ll,r.stops[i].ll);
      assert.deepEqual(sim.at(approach+6.6).ll,r.stops[i].ll);
      if(i<r.stops.length-1)assert(!sim.at(approach+8).stopped);
    }
    assert.deepEqual(sim.at(7*(r.stops.length-1)+4.1).ll,r.stops[0].ll);
  }
});
