'use strict';
// Route only published stops, never vehicle or passenger coordinates.
// Serialize requests and reuse results while navigating between screens.
const RoadGeometry=(()=>{
  const jobs=new Map();
  let lane=Promise.resolve(),nextRequest=0;
  const ordered=route=>route.stops.map(stop=>stop.ll);
  function decode(route,points){
    if(!Array.isArray(points)||points.length<2||!points.every(Transit.isPoint))return;
    const stops=route.stops;
    let last=0;
    const matches=[0];
    for(let j=1;j<stops.length-1;j++) {
      let d=Infinity,k=last;
      for(let i=last;i<points.length;i++){
        const km=Transit.distance(stops[j].ll,points[i]);
        if(km<d){d=km;k=i;}
        if(d<.03)break;
      }
      matches.push(k);last=k;
    }
    matches.push(points.length-1);
    route.legs=matches.slice(1).map((end,i)=>points.slice(matches[i],end+1));
    const samples=[];
    for(let j=1;j<stops.length;j++){
      const start=matches[j-1],end=matches[j],a=stops[j-1].at,b=stops[j].at;
      if(!Number.isFinite(a)||!Number.isFinite(b)||end<=start)continue;
      let length=0;
      const segment=[0];
      for(let i=start+1;i<=end;i++){
        length+=Transit.distance(points[i-1],points[i]);segment.push(length);
      }
      for(let i=start;i<=end;i++)samples.push({ll:points[i],at:a+(b-a)*segment[i-start]/(length||1)});
    }
    if(samples.length&&stops.every(s=>Number.isFinite(s.at)))route.roadStops=samples;
    route.road=points;
    return points;
  }
  async function load(route){
    if(route.road)return route.road;
    const points=ordered(route);
    if(points.length<2||!points.every(Transit.isPoint)||!window.SONAR_ROUTER)return;
    const coords=points.map(([lat,lng])=>lng+','+lat).join(';');
    const key='sonar:roads:v2:'+coords;
    try{
      const cached=JSON.parse(localStorage.getItem(key));
      if(cached&&Date.now()-cached.date<14*86400000&&decode(route,cached.line))return route.road;
    }catch{}
    if(navigator.onLine===false)return;
    if(!jobs.has(key)){
      const job=lane.then(async()=>{
        const wait=nextRequest-Date.now();
        if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
        nextRequest=Date.now()+1200;
        const signal=new AbortController(),timer=setTimeout(()=>signal.abort(),9500);
        try{
          const url=window.SONAR_ROUTER+'/route/v1/driving/'+coords+'?overview=full&geometries=geojson&steps=false';
          const res=await fetch(url,{signal:signal.signal});
          if(!res.ok)return;
          const data=await res.json();
          if(data.code!=='Ok'||data.waypoints?.some(w=>w.distance>1500))return;
          const line=data.routes[0].geometry.coordinates.map(([x,y])=>[y,x]);
          if(!line.every(Transit.isPoint))return;
          try{localStorage.setItem(key,JSON.stringify({date:Date.now(),line}));}catch{}
          return line;
        }catch{return;}finally{clearTimeout(timer);}
      });
      jobs.set(key,job);
      lane=job.then(()=>{},()=>{});
      job.then(line=>{if(!line)setTimeout(()=>jobs.delete(key),45000);});
    }
    return decode(route,await jobs.get(key));
  }
  return {load};
})();
