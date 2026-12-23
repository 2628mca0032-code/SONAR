'use strict';
function makeTracker(selected,lines,onLine,onStop){
  const host=$('#map');
  const map=L.map(host,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,
    minZoom:4,maxZoom:19,zoomSnap:.25,zoomAnimation:false,fadeAnimation:false});
  const attrib=L.control.attribution({prefix:'<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>'}).addTo(map);
  const overlay=L.layerGroup().addTo(map);
  const buses=new Map();
  let all=false,street=null,hasTiles=false,ready=false,me=null,destroyed=false,pending=0;
  let coords=[],labels=[],loadedRoad=false;
  const shown=()=>all?[...lines.filter(l=>l!==selected),selected]:[selected];
  const demo=Playback.journey(selected),control=$('#demo-mode');
  let demoMarker=null,frame=0,started=0,demoState=null;
  // Service notices control pickup information, not whether a mapped route can be previewed.
  let retainServiceStatus=false;
  function animate(){
    if(!demoMarker||destroyed)return;
    const prev=demoState;
    demoState=demo.at((performance.now()-started)/1000);
    demoMarker.setLatLng(demoState.ll);
    if(!prev||prev.target!==demoState.target||prev.stopped!==demoState.stopped){
      demoMarker.getElement()?.classList.toggle('boarding-now',demoState.stopped);
      const last=demoState.target===selected.stops.length-1;
      const label=demoState.stopped?(last?'Arrived at ':'Boarding at '):'Next · ';
      put($('#demo-caption'),label+selected.stops[demoState.target].name);
    }
    frame=requestAnimationFrame(animate);
  }
  function jumpTo(name){
    if(!demoMarker)return;
    const i=selected.stops.findIndex(s=>s.name===name);
    started=performance.now()-1000*demo.start(i);
    cancelAnimationFrame(frame);
    animate();
  }
  function endPreview(){
    cancelAnimationFrame(frame);
    demoMarker?.remove();demoMarker=null;demoState=null;
  }
  function preview(available){
    control.hidden=!available||!demo;
    const play=demoEnabled&&!control.hidden;
    control.setAttribute('aria-pressed',String(play));
    control.title=play?'Stop demo':'Play demo';
    put($('#demo-title'),play?'Demo':'Play demo');
    $('#demo-caption').hidden=!play;
    if(!play){endPreview();return;}
    if(demoMarker)return;
    demoMarker=L.marker(selected.stops[0].ll,{title:'Demo bus',interactive:false,keyboard:false,zIndexOffset:1100,
      icon:L.divIcon({className:'preview-bus',iconSize:[32,32],iconAnchor:[16,16],
        html:'<div class="bus-pin">'+icon('bus',19)+'<span>Demo</span></div>'})}).addTo(map);
    jumpTo($('#boarding')?.value);
  }
  function note(){
    const value=!hasTiles?'Route diagram':all?'Route overview':loadedRoad?'Road route':'Stop connections';
    const incomplete=!all&&!demo;
    put($('#map-mode'),incomplete?'Demo needs at least two stops and coordinates for every stop.':value+' · Approx. stops');
    if($('#retry-map'))$('#retry-map').hidden=hasTiles;
  }
  function streets(){
    if(street)street.remove();
    let count=0;
    const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,updateWhenIdle:true,
      attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    });
    street=tiles;
    tiles.on('tileload',()=>{count++;});
    tiles.on('load',()=>{
      if(destroyed||street!==tiles)return;
      hasTiles=count>0;count=0;note();
      host.classList.toggle('empty-map',!hasTiles);
    });
    tiles.addTo(map);
  }
  function fit(){
    const points=coords.concat([...buses.values()].map(b=>b.getLatLng()));
    const pad=host.clientWidth<550?35:86;
    if(!points.length)map.setView(Transit.campus,12);
    else map.fitBounds(points,{paddingTopLeft:[pad,65],paddingBottomRight:[pad+22,65],maxZoom:15,animate:false});
  }
  function draw(){
    const cycle=++pending, seen=new Set();
    coords=[];labels=[];
    overlay.clearLayers();
    host.classList.toggle('overview',all);
    loadedRoad=false;
    for(const r of shown()){
      const points=r.stops.map(s=>s.ll).filter(Boolean);
      coords.push(...points);
      if(points.length<2)continue;
      const width=selected===r?5.5:3.8;
      const under=L.polyline(points,{color:'#fff',weight:width+4,opacity:.93,interactive:false}).addTo(overlay);
      const line=L.polyline(points,{color:r.color,weight:width,dashArray:'6 7',opacity:.93}).addTo(overlay);
      line.on('click',()=>onLine(lines.indexOf(r))).bindTooltip(esc(r.name+' · From '+originOf(r)),{sticky:true});
      RoadGeometry.load(r).then(path=>{
        if(!path||destroyed||cycle!==pending)return;
        under.setLatLngs(path);line.setLatLngs(path).setStyle({dashArray:null});
        if(r===selected){loadedRoad=true;note();}
        if(!all){coords=points.concat(path);if(!map.getBounds().contains(L.latLngBounds(path)))fit();}
      });
    }
    for(const r of shown().reverse()){
      r.stops.forEach((s,k)=>{
        if(!s.ll||seen.has(s.ll.toString()))return;
        seen.add(s.ll.toString());
        const end=k===r.stops.length-1, first=k===0, main=selected===r;
        const badge=end&&s.name.toLowerCase().includes('kiet');
        const station=(end||first)?L.marker(s.ll,{title:s.name,
          icon:L.divIcon({className:'station',html:'<span style="--route:'+r.color+'">'+icon(end?'cap':'pin',18)+'</span>',iconSize:[32,32],iconAnchor:[16,16]})}):
          L.circleMarker(s.ll,{radius:main?5.5:4,weight:3,color:r.color,fillColor:'#fff',fillOpacity:1});
        station.addTo(overlay);
        const show=!all||badge||first;
        const dir=s.ll[1]>(r.stops[0].ll?.[1]||0)&&end?'left':(k%2&&!first?'left':'right');
        station.bindTooltip(esc(badge?'KIET Campus':s.name),{permanent:show,direction:dir,
          offset:[dir==='right'?13:-13,0],className:'stop-label'+(badge?' end':'')});
        if(show)labels.push({station,dir,ll:s.ll,big:end||first});
        station.on('click',()=>{if(!main)onLine(lines.indexOf(r));onStop(s.name,true);});
      });
    }
    note();
    const el=$('#show-all');
    if(el){el.setAttribute('aria-pressed',String(all));el.textContent=all?'One route':'All routes';}
  }
  // Offset symbols only. The underlying Leaflet point retains the GPS reading.
  function arrange(){
    if(destroyed)return;
    const size=map.getSize(),busy=[];
    const clashes=(x,y,w,h)=>busy.some(([l,t,r,b])=>x<r+3&&x+w>l-3&&y<b+3&&y+h>t-3);
    for(const marker of buses.values()){
      const p=map.latLngToContainerPoint(marker.getLatLng()),el=marker.getElement()?.firstElementChild;
      if(!el)continue;
      const w=36;
      const dx=[0,-42,42,-84,84].find(v=>!clashes(p.x+v-18,p.y-18,w,w))||0;
      el.style.setProperty('--dx',dx+'px');
      busy.push([p.x+dx-18,p.y-18,p.x+dx+18,p.y+41]);
    }
    // Keep station icons visible as well as the vehicle markers.
    for(const {ll,big} of labels) {
      const p=map.latLngToContainerPoint(ll),r=big?16:6;
      busy.push([p.x-r,p.y-r,p.x+r,p.y+r]);
    }
    for(const {station,dir,ll,big} of labels){
      const el=station.getTooltip()?.getElement();
      if(!el)continue;
      const p=map.latLngToContainerPoint(ll),w=el.offsetWidth,h=el.offsetHeight;
      const ox=dir==='right'?19:-19-w;
      const gap=big?23:14;
      const candidates=[gap,-gap-w,33,-33-w];
      if(dir==='left')candidates.unshift(-gap-w);
      const possible=[];
      for(const dist of [0,-26,26,-52,52]){
        for(const side of candidates){
          const x=side+p.x,y=p.y-h/2+dist;
          if(x<3||y<3||x+w>size.x-4||y+h>size.y-15||(x+w>size.x-55&&y<212)||clashes(x,y,w,h))continue;
          possible.push([x,y,side-ox,dist]);
        }
      }
      if(!possible.length){el.style.visibility='hidden';continue;}
      const [x,y,dx,dy]=possible[0];
      el.style.visibility='visible';el.style.translate=dx+'px '+dy+'px';
      busy.push([x,y,x+w,y+h]);
    }
  }
  map.on('zoomend moveend',arrange);
  function update(states,minute,gps,vehicle){
    const keep=new Set();
    lines.forEach((r,i)=>{
      if(!all&&r!==selected)return;
      r.buses.forEach((b,j)=>{
        const info=b===states[i].bus?states[i]:Transit.snapshot(r,b,minute,gps);
        if(!info.ll||!info.gps)return;
        const key=i+'-'+j;
        keep.add(key);
        let marker=buses.get(key);
        if(!marker){
          marker=L.marker(info.ll,{title:b.busNumber,zIndexOffset:900,
            icon:L.divIcon({className:'bus-wrapper',iconSize:[38,38],iconAnchor:[19,19],
            html:'<div class="bus-pin" style="--route:'+r.color+'">'+icon('bus',21)+'<span>'+esc(r.id)+'</span></div>'})}).addTo(map);
          marker.bindPopup('<strong>'+esc(b.busNumber+' · '+r.name)+'</strong><br>From '+esc(originOf(r))+'<br>Live GPS');
          buses.set(key,marker);
          if(ready&&r===selected&&j===vehicle&&!map.getBounds().contains(marker.getLatLng()))fit();
        }else marker.setLatLng(info.ll);
      });
    });
    for(const [key,m] of buses)if(!keep.has(key)){m.remove();buses.delete(key);}
    if(!ready){draw();ready=true;fit();streets();}
    const state=states[lines.indexOf(selected)];
    retainServiceStatus=Boolean(selected.unassigned||state.off||state.bus?.replacementFor||state.bus?.status==='Delayed');
    // On any single route, a fresh GPS marker takes priority over the simulated bus.
    preview(!all&&buses.size===0);
    arrange();
  }
  function centerStop(name){
    const s=selected.stops.find(stop=>stop.name===name);
    if(!s?.ll){flash('No coordinates are saved for this stop.');return;}
    if(demoMarker){map.closePopup();fit();jumpTo(name);refresh();return;}
    map.panTo(s.ll,{animate:false});
    L.popup({offset:[0,-8]}).setLatLng(s.ll).setContent('<strong>'+esc(s.name)+'</strong><br>'+esc(selected.name)+' · '+Transit.time(s.at)+' IST').openOn(map);
  }
  function locate(){
    if(!navigator.geolocation){flash('Choose a stop manually.');return;}
    flash('Looking for the nearest boarding stop…');
    navigator.geolocation.getCurrentPosition(pos=>{
      if(destroyed)return;
      const p=[pos.coords.latitude,pos.coords.longitude];
      me?.remove();
      me=L.circleMarker(p,{color:'#fff',fillColor:'#2270d5',fillOpacity:1,radius:8,weight:3}).addTo(map).bindPopup('Your location');
      const best=lines.flatMap((line,i)=>line.stops.slice(0,-1).filter(s=>s.ll).map(s=>({s,i,km:Transit.distance(p,s.ll)}))).sort((a,b)=>a.km-b.km)[0];
      if(!best||best.km>25){flash('No mapped boarding stop within 25 km.');return;}
      if(selected!==lines[best.i])onLine(best.i);
      onStop(best.s.name,true);
      flash('Closest stop · '+best.s.name+' · '+best.km.toFixed(1)+' km');
    },()=>{if(!destroyed)flash('Location unavailable. You can still choose a stop.');},{timeout:8500,maximumAge:30000});
  }
  const observer=new ResizeObserver(()=>{if(!destroyed&&ready){map.invalidateSize({pan:false});fit();}});
  observer.observe(host);
  return {update,centerStop,previewState:()=>retainServiceStatus?null:demoState,remove(){destroyed=true;endPreview();observer.disconnect();map.remove();},
    action(a){
      if(a==='demo'){
        demoEnabled=!demoEnabled;save('sonar:preview',demoEnabled?'on':'off');
        map.closePopup();refresh();if(demoEnabled)fit();
      }
      if(a==='plus')map.zoomIn();
      if(a==='minus')map.zoomOut();
      if(a==='fit'){map.closePopup();fit();}
      if(a==='target')locate();
      if(a==='retry-map')streets();
      if(a==='all'){all=!all;map.closePopup();draw();refresh();fit();}
    }
  };
}
