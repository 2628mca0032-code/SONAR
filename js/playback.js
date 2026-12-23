'use strict';
// This preview uses elapsed seconds only. It never publishes a location or changes a schedule.
const Playback=((Transit)=>{
  const dwell=2.6,travel=4.4,interval=dwell+travel;
  function makeLeg(points){
    const lengths=[0];
    for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Transit.distance(points[i-1],points[i]));
    return fraction=>{
      const d=lengths.at(-1)*fraction;
      let i=1;
      while(i<lengths.length-1&&lengths[i]<d)i++;
      const f=(d-lengths[i-1])/(lengths[i]-lengths[i-1]||1);
      return points[i-1].map((v,j)=>v+(points[i][j]-v)*f);
    };
  }
  function journey(route){
    const stops=route.stops;
    if(stops.length<2||!stops.every(s=>Transit.isPoint(s.ll)))return null;
    let geometry,legs;
    function at(seconds){
      if(!legs||geometry!==route.legs){
        geometry=route.legs;
        legs=stops.slice(1).map((s,i)=>makeLeg([stops[i].ll,...(geometry?.[i]||[]),s.ll]));
      }
      const time=seconds%(interval*legs.length+dwell+1.4);
      const i=Math.floor(time/interval),step=time-i*interval;
      const stopped=step<dwell||i===legs.length;
      const target=stopped?i:i+1;
      const p=Math.max(0,(step-dwell)/travel);
      const ll=stopped?stops[i].ll:legs[i](p*p*(3-2*p));
      return {ll,target,stopped,remaining:index=>Math.ceil(index*interval-time)};
    }
    return {at,start:index=>index>0?index*interval-travel:0};
  }
  return {journey};
})(typeof module!=='undefined'?require('./routes.js'):Transit);
if(typeof module!=='undefined')module.exports=Playback;
