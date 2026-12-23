'use strict';
// Pure dispatch rules shared by the workstation and MongoDB services.
// A command returns the complete set of edits so a swap can commit atomically.
function reject(status,message){throw Object.assign(new Error(message),{status});}
function clean(value,max=120){
  if(typeof value!=='string')return '';
  const s=value.trim().replace(/\s+/g,' ');
  if(s.length>max)reject(400,'Please shorten the text to '+max+' characters.');
  return s;
}
const operable=b=>['Active','Delayed'].includes(b.status)&&!!b.routeId;
const spare=b=>b.status==='Available'&&!b.routeId;
const off='Out of Service';
const normalize=v=>String(v||'').replace(/\s/g,'').toUpperCase();
const blankLocation=b=>Object.assign(b,{latitude:null,longitude:null,lastUpdated:null});
function publicFleet(buses) {
  return buses.filter(b=>b.routeId&&b.status!=='Available').map(b=>({
    routeId:b.routeId,busNumber:b.busNumber,status:b.status,
    replacementFor:b.replacementFor||'',delayMinutes:b.delayMinutes||0,
    serviceNote:b.serviceNote||'',serviceAt:b.serviceAt||null
  }));
}
function plan({buses,routes},{verb,id,body={},newId,now=new Date().toISOString()}) {
  const changed=[],events=[];
  let removed=null;
  const byId=key=>buses.find(b=>String(b._id)===String(key));
  function routeFor(key){
    const route=routes.find(r=>r.active!==false&&r.routeId===key);
    if(!route)reject(400,'Choose an active route.');
    return route;
  }
  function event(type,b,message,routeId=b.routeId) {
    events.push({type,routeId:routeId||'',busNumber:b.busNumber,message,at:now});
  }
  function details(b,create){
    const plate=clean(body.plate??b.plate,32).toUpperCase();
    const capacity=Number(body.capacity??b.capacity??50);
    if(!plate&&(create||b.plate))reject(400,'Enter a registration number.');
    if(plate&&buses.some(v=>String(v._id)!==String(b._id)&&normalize(v.plate)===normalize(plate)))
      reject(409,'This registration is already in the fleet.');
    if(!Number.isInteger(capacity)||capacity<1||capacity>200||capacity<(b.occupancy||0))
      reject(400,'Check the bus capacity and occupied seats.');
    Object.assign(b,{plate,capacity,driver:clean(body.driver??b.driver,80)});
  }
  function save(b) {
    b.revision=(b.revision||0)+1;
    b.serviceAt=now;
    changed.push(b);
  }
  function reset(b){
    Object.assign(b,{serviceNote:'',delayMinutes:0,replacementFor:''});
  }
  function minutes(required=false){
    const n=Number(body.delayMinutes??0);
    if(!Number.isInteger(n)||n<(required?1:0)||n>720)reject(400,'Enter a delay of 1 to 720 minutes.');
    return n;
  }
  const note=clean(body.serviceNote,180);
  const pending=route=>buses.some(v=>v.routeId===route&&v.status===off);
  function ensureOpen(route) {
    routeFor(route);
    if(pending(route))reject(409,'Use Send replacement for the unavailable bus on this route.');
  }
  if(verb==='POST'&&!id){
    const busNumber=clean(body.busNumber,32).toUpperCase();
    if(!busNumber||!/[A-Z0-9]/.test(busNumber))reject(400,'Enter a bus number.');
    if(buses.some(b=>normalize(b.busNumber)===normalize(busNumber)))reject(409,'Bus number already exists.');
    const routeId=clean(body.routeId,22);
    if(routeId)ensureOpen(routeId);
    const b={_id:newId,busNumber,routeId,status:routeId?'Active':'Available',occupancy:0};
    reset(b);details(b,true);save(b);
    event('added',b,routeId?'Added to '+routeId+'.':'Added as a spare bus.');
  }else{
    const current=byId(id);
    if(!current)reject(404,'Bus not found.');
    if(body.revision!=null&&Number(body.revision)!==(current.revision||0))
      reject(409,'Another operator updated this bus. Reopen it to see the latest details.');
    const b={...current};
    const route=b.routeId;
    let action=body.action||({'Active':'restore','Delayed':'delay','Out of Service':'incident','Available':'release'})[body.status]||'edit';
    if(verb==='DELETE')action='remove';
    else if(verb!=='PATCH'||action==='remove')reject(400,'Unsupported fleet action.');
    if(action==='remove'){
      removed=String(id);
      event('removed',b,'Removed from the fleet.');
    }else if(action==='edit'){
      details(b,false);
      event('updated',b,'Vehicle details updated.');
    }else if(action==='assign'){
      if(!spare(b))reject(409,'Only free buses can be assigned.');
      b.routeId=clean(body.routeId,22);ensureOpen(b.routeId);
      b.status='Active';blankLocation(b);reset(b);
      event('assigned',b,'Assigned to '+b.routeId+'.');
    }else if(action==='release'){
      if(!operable(b))reject(409,'Only a running bus can return to the spare pool.');
      b.routeId='';b.status='Available';b.occupancy=0;blankLocation(b);reset(b);
      event('released',b,'Released from '+route+' and available for dispatch.',route);
    }else if(action==='delay'){
      if(!operable(b))reject(409,'Only a running bus can be delayed.');
      b.delayMinutes=minutes(true);b.status='Delayed';b.serviceNote=note;
      event('delay',b,'Delayed by '+b.delayMinutes+' min. '+note);
    }else if(action==='restore'){
      if(spare(b))reject(409,'Assign this bus to a route first.');
      b.status=route?'Active':'Available';
      reset(b);event('restored',b,route?'Service is on time.':'Repaired and ready for dispatch.');
    }else if(action==='incident'||action==='replace'){
      if(action==='incident'){
        if(!operable(b)&&!spare(b))reject(409,'This bus is already unavailable.');
        b.status=off;reset(b);b.serviceNote=note;blankLocation(b);b.occupancy=0;
        event('incident',b,'Bus unavailable. '+note);
      }else if(b.status!==off||!route)reject(409,'This bus is no longer waiting for a replacement.');
      if(action==='replace'||body.spareId){
        routeFor(route);
        const pick=byId(body.spareId);
        if(!pick||!spare(pick)||String(pick._id)===String(id))reject(409,'Select a free spare bus. It may have been assigned already.');
        const replacement={...pick};
        blankLocation(replacement);reset(replacement);
        replacement.routeId=route;replacement.delayMinutes=minutes();
        replacement.status=replacement.delayMinutes?'Delayed':'Active';
        replacement.replacementFor=b.busNumber;
        replacement.serviceNote=action==='replace'?note:clean(body.replacementNote,180);
        b.routeId='';
        save(replacement);
        event('replacement',replacement,'Dispatched to replace '+b.busNumber+'. '+(replacement.delayMinutes?'Expected delay '+replacement.delayMinutes+' min. ':'')+replacement.serviceNote);
      }
    }else reject(400,'Unknown dispatch action.');
    if(!removed)save(b);
  }
  return {changed,removed,events:events.reverse()};
}
module.exports={plan,publicFleet,operable,spare};
