'use strict';
// Public notices are derived from the current fleet, never from old log entries.
const ServiceBoard=(()=>{
  const spare=b=>b.status==='Available'&&!b.routeId;
  const runs=b=>!!b.routeId&&['Active','Delayed'].includes(b.status);
  function priority(b){
    return !runs(b)?3:b.replacementFor?0:b.status==='Delayed'?2:1;
  }
  function vehicleLabel(b){
    return b.status==='Out of Service'?'Unavailable':b.status==='Delayed'?
      (b.delayMinutes?'+'+b.delayMinutes+' min':'Delayed'):b.status==='Available'?'Free':
      b.replacementFor?'Replacement':'On time';
  }
  function notices(route){
    if(route.unassigned)return [{kind:'incident',title:'No bus assigned',body:'Please wait for a bus assignment before travelling.'}];
    return route.buses.flatMap(bus=>{
      const delay=bus.delayMinutes?'Expected delay of '+bus.delayMinutes+' min.':'';
      let kind,title,body;
      if(bus.status==='Out of Service'){
        kind='incident';title=bus.busNumber+' is unavailable';
        body='No replacement confirmed yet. Check here for updates.';
      }else if(bus.replacementFor){
        kind='replacement';title='Replacement bus '+bus.busNumber+' is on the way';
        body='Board '+bus.busNumber+(bus.plate?' ('+bus.plate+')':'')+' instead of '+bus.replacementFor+'. '+delay;
      }else if(bus.status==='Delayed'){
        kind='delay';title=bus.busNumber+' is delayed'+(bus.delayMinutes?' by '+bus.delayMinutes+' min':'');
        body=bus.delayMinutes?'Allow extra time for pickup.':'A revised pickup time is pending.';
      }else return [];
      return [{kind,title,body:[body.trim(),bus.serviceNote].filter(Boolean).join(' ')}];
    });
  }
  return {priority,notices,vehicleLabel,spare,runs};
})();
if(typeof module!=='undefined')module.exports=ServiceBoard;
