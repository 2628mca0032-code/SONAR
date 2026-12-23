'use strict';

// KIET project timetable. Map centres are approximate boarding areas.
// The segments connect stops and are not turn-by-turn driving instructions.
const Transit = ((board) => {
  const campus = [28.75244,77.49902];
  const pins = {
    'ghaziabad':[28.6643,77.4235], 'guldhar':[28.69956,77.44582],
    'morta':[28.7154,77.4611], 'duhai':[28.72734,77.47179],
    'hanuman mandir':[28.7421,77.4874], 'kiet':campus, 'kiet campus':campus,
    'college campus':campus,'kiet group of institutions':campus,
    'purkazi':[29.6751,77.824], 'purqazi':[29.6751,77.824],
    'muzaffarnagar':[29.4704,77.7033], 'khatauli':[29.2787,77.7318],
    'daurala':[29.1139,77.7032], 'meerut cantt':[29.0095,77.6964],
    'partapur':[28.9263,77.6616], 'bhainsali':[28.9844,77.6996],
    'shadabdi nagar':[28.9402,77.6724], 'dasna':[28.681,77.5218],
    'shastri nagar':[28.6718,77.4728], 'govindpuram':[28.6846,77.486],
    'modinagar':[28.835,77.577], 'muradnagar':[28.773,77.504],
    'raj nagar extension':[28.706,77.415], 'meerut':[28.984,77.7],
    'vaishali':[28.65,77.34], 'loni':[28.75,77.29], 'noida':[28.57,77.32],
    'hapur':[28.73,77.776], 'mohan nagar':[28.678,77.384]
  };
  const palette=['#08795a','#7655b3','#bb5717','#3274b1','#a34772','#876900'];
  const records=[
    ['R1','South Line',
      ['Ghaziabad','Guldhar','Morta','Duhai','Hanuman Mandir','KIET'],[450,458,467,476,484,492]],
    ['R2','North Line',
      ['Purkazi','Muzaffarnagar','Khatauli','Daurala','Meerut Cantt','KIET'],[440,449,458,466,474,482]],
    ['R3','East Line',
      ['Partapur','Bhainsali','Shadabdi Nagar','Duhai','KIET'],[444,452,460,468,480]],
    ['R4','West Line',
      ['Dasna','Shastri Nagar','Govindpuram','Morta','Duhai','KIET'],[435,444,452,461,469,482]]
  ];
  const isPoint = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite)
     && Math.abs(p[0])<=90 && Math.abs(p[1])<=180;
  const pin = s => isPoint([s.latitude,s.longitude]) ? [s.latitude,s.longitude] :
    pins[String(s.name).trim().toLowerCase()] || null;
  function distance(a,b) {
    const r=Math.PI/180;
    const h=Math.sin((a[0]-b[0])*r/2)**2+
      Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin((a[1]-b[1])*r/2)**2;
    return 12742*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  const network=records.map(([id,name,names,times],i)=>({
    id,name,color:palette[i],
    stops:names.map((name,k)=>({name,at:times[k],ll:pin({name})})),
    buses:[{busNumber:'BUS-0'+(i+1),plate:'',driver:'',capacity:null,occupancy:null,
      routeId:id,status:'Active'}]
  }));
  // Match the four legacy seed routes to their original UI schedules.
  // New routes may use an explicit startMinutes and arrival offsets.
  function fromAPI(routes,buses) {
    buses=buses.filter(b=>b.routeId&&b.status!=='Available');
    const all=routes.filter(r=>r.active!==false);
    for(const bus of buses) {
      if(!routes.some(r=>r.routeId===bus.routeId)&&!all.some(r=>r.routeId===bus.routeId)) {
        all.push({routeId:bus.routeId,name:'Bus '+bus.busNumber,stops:[]});
      }
    }
    return all.map((r,i)=>{
      const tpl=network.find(t=>t.id===r.routeId);
      const list=[...(r.stops||[])].sort((a,b)=>a.sequence-b.sequence);
      const legacy = tpl && list.length===tpl.stops.length &&
        list.every((s,j)=>s.name.trim().toLowerCase()===tpl.stops[j].name.toLowerCase()
          && (s.etaMinutes==null || s.etaMinutes===8*j)) && r.startMinutes==null;
      const start=r.startMinutes??tpl?.stops[0].at;
      const stops=list.map((s,j)=>({name:s.name||'Unnamed stop',ll:pin(s),
        at:legacy?tpl.stops[j].at:Number.isFinite(start)&&Number.isFinite(s.etaMinutes)?start+s.etaMinutes:null}));
      const color=tpl?.color||(/^#[a-f\d]{6}$/i.test(r.color)?r.color:palette[i%palette.length]);
      const assigned=buses.filter(b=>b.routeId===r.routeId).sort((a,b)=>board.priority(a)-board.priority(b));
      return {id:r.routeId,name:r.name,color,stops,buses:assigned,unassigned:!assigned.length};
    });
  }
  const currentIST=()=>((Date.now()/60000+330)%1440);
  const pad=n=>String(n).padStart(2,'0');
  const time=m=>{
    if(!Number.isFinite(m))return '—';
    const minutes=((Math.floor(m)%1440)+1440)%1440;
    return pad(Math.floor(minutes/60))+':'+pad(minutes%60);
  };
  const eta=m=>m<=0.25?'Due now':Math.ceil(m)+' min';
  function interpolate(a,b,f) {
    return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
  }
  // A GPS projection is only useful close to a timed route.
  function project(stops,point,clock) {
    let best=null;
    for(let i=1;i<stops.length;i++) {
      const a=stops[i-1], b=stops[i];
      if(!a.ll||!b.ll||!Number.isFinite(a.at)||!(b.at>a.at))continue;
      const dx=(b.ll[1]-a.ll[1])*0.877, dy=b.ll[0]-a.ll[0];
      const f=Math.max(0,Math.min(1,((point[1]-a.ll[1])*0.877*dx+(point[0]-a.ll[0])*dy)/(dx*dx+dy*dy||1)));
      const km=distance(point,interpolate(a.ll,b.ll,f));
      const at=a.at+f*(b.at-a.at);
      const score=km+Math.min(1,Math.abs(clock-at)/100);
      if(km<2&&(!best||score<best.score))best={score,at};
    }
    return best?.at;
  }
  function snapshot(route,bus,now,gpsMap) {
    const stops=route.stops, last=stops.at(-1);
    const fix=bus && (gpsMap.get(String(bus._id))||gpsMap.get(bus.busNumber));
    const age=fix?(Date.now()-Date.parse(fix.lastUpdated))/1000:Infinity;
    const off=!!route.unassigned||bus?.status==='Out of Service';
    const gps=!off&&(!fix?.routeId||fix.routeId===route.id)&&age>=-10&&age<=90&&isPoint([fix?.latitude,fix?.longitude]);
    const ll=gps?[fix.latitude,fix.longitude]:null;
    const at=gps?project(route.roadStops||stops,ll,now):null;
    const reported=bus?.status==='Delayed'&&Number.isInteger(bus.delayMinutes)?bus.delayMinutes:0;
    const shift=Number.isFinite(at)?now-at-Math.max(0,age)/60:reported;
    let next=stops.findIndex(s=>Number.isFinite(s.at)&&s.at+shift>=now-0.1);
    const held=off||!Number.isFinite(last?.at)||(gps&&!Number.isFinite(at));
    if(held)next=-1;
    const ended=next===-1&&!held;
    const status=off?(route.unassigned?'No bus assigned':'Out of service'):gps?'Live GPS':ended?'Schedule ended':
      bus?.status==='Delayed'?'Delayed':'Scheduled';
    const campusETA=held?'—':ended?'Ended':eta(last.at+shift-now);
    return {bus,now,age,gps,off,ll,shift,next,held,ended,status,campusETA,
      reported,estimate:Number.isFinite(at)||!!reported,stale:!gps&&Number.isFinite(age)&&age>90};
  }
  return {network,fromAPI,isPoint,currentIST,distance,time,eta,snapshot,campus};
})(typeof module!=='undefined'?require('./service.js'):ServiceBoard);
if(typeof module!=='undefined')module.exports=Transit;
