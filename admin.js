'use strict';
const $=id=>document.getElementById(id);
const desk=$('desk'),editor=$('editor'),form=$('edit-form');
const token=localStorage.getItem('sonar_token');
const {runs,spare,notices,vehicleLabel}=ServiceBoard;
const sections={
  fleet:['Fleet','Fleet overview','Bus fleet','Search bus, route or driver','bus'],
  routes:['Routes','Routes & stops','Route directory','Search route or stop','route'],
  alerts:['Alerts','Service updates','Recent activity','Search activity','alerts'],
  students:['Students','Student directory','Registered students','Search name, roll or stop','user']
};
let section='fleet',filter='all',buses=[],routes=[],students=[],events=[],profile=null;
let revision=0,editing=null,toastTimer,sharing=null,refreshing=false,routeIndex=new Map();
const currentPage=()=>Object.hasOwn(sections,location.hash.slice(1))?location.hash.slice(1):'fleet';
const findBus=id=>buses.find(b=>b._id===id);
const routeName=id=>routeIndex.get(id)?.name||'Route pending';
const origin=id=>routeIndex.get(id)?.stops[0]?.name||'Origin pending';
const routeLabel=id=>id+' · '+routeName(id)+' from '+origin(id);
const stamp=iso=>new Date(iso).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:true});
const time=()=>new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata'});
const canReplace=b=>b.status==='Out of Service'&&!!b.routeId;
const keyFor=b=>spare(b)?'free':b.status==='Delayed'?'delay':runs(b)?'active':'off';
const matches=(...terms)=>terms.join(' ').toLowerCase().includes($('search').value.trim().toLowerCase());
const action=(type,id,label,style='')=>`<button type="button" class="btn compact ${style}" data-op="${type}" data-key="${esc(id)}">${label}</button>`;
const noData=message=>`<p class="empty">${esc(message)}</p>`;
function toast(s){
  clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,4200);
}
function statusText(text){$('feedback').textContent=text;$('feedback').hidden=!text;}
async function request(path,method='GET',body){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch('/api'+path,{method,signal:controller.signal,cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(Error(data.message||'Request failed.'),{status:response.status});
    return data;
  }catch(e){
    if(!e.status)throw Error('Server unavailable. Check the connection and retry.');
    throw e;
  }finally{clearTimeout(timeout);}
}
function denied(message){
  if(editor.open)editor.close();
  if(sharing){clearTimeout(sharing.timer);sharing=null;}
  profile=null;
  desk.hidden=true;$('loading').hidden=false;$('sections').innerHTML='';
  $('loading').innerHTML=`${esc(message)} <a class="link" href="index.html#/login">Sign in as administrator ${icon('arrow',16)}</a>`;
}
async function load(full=false){
  const seq=++revision;
  try{
    if(!token)return denied('Sign in with your admin account. For first-time local setup, close the server and open ADMIN.bat.');
    if(!profile||full){
      const me=await request('/auth/me');
      if(seq!==revision)return;
      if(me.user.role!=='admin')return denied('This page is for transport administrators.');
      profile=me.user;
      $('account').textContent='Signed in as '+profile.name;
      $('logout').hidden=false;
    }
    const data=await Promise.all([request('/buses'),request('/routes'),request('/buses/history'),
      section==='students'?request('/admin/students'):Promise.resolve({students:[]})]);
    if(seq!==revision)return;
    const catalog=data[0].buses.sort((a,b)=>a.busNumber.localeCompare(b.busNumber,'en',{numeric:true}));
    const dirty=desk.hidden||full||JSON.stringify([buses,routes,events,students])!==JSON.stringify([catalog,data[1].routes,data[2].events,data[3].students]);
    buses=catalog;routes=data[1].routes;events=data[2].events;students=data[3].students;
    routeIndex=new Map(Transit.fromAPI(routes,[]).map(r=>[r.id,r]));
    if(sharing&&!runs(findBus(sharing.id)||{})){clearTimeout(sharing.timer);sharing=null;statusText('The bus went offline. GPS sharing has stopped.');}
    $('loading').hidden=true;desk.hidden=false;
    if(dirty)render();
    $('refresh').innerHTML=icon('radio',15)+' Updated '+time()+' IST';
    if($('feedback').dataset.error){delete $('feedback').dataset.error;statusText('');}
  }catch(e){
    if(seq!==revision)return;
    if([401,403].includes(e.status))return denied('Please sign in with an administrator account.');
    if(desk.hidden){$('loading').innerHTML=esc(e.message)+' <button class="link" type="button" data-op="retry">Retry</button>';}
    else{statusText(e.message+' Displaying the last successful update.');$('feedback').dataset.error='yes';}
  }
}
function table(head,body){
  if(!body.length)return noData($('search').value||filter!=='all'?'No matching results.':'No records yet.');
  return `<table><thead><tr>${head.map(v=>'<th scope="col">'+v+'</th>').join('')}</tr></thead><tbody>${body.map(row=>'<tr>'+row.map((v,i)=>'<td data-label="'+head[i]+'">'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
}
const info=(label,detail)=>`<div class="stack"><strong>${esc(label||'—')}</strong><small>${esc(detail)}</small></div>`;
function badge(b){
  return `<span class="tag ${keyFor(b)}">${esc(vehicleLabel(b))}</span>`;
}
function summary(){
  const groups=[['all','All buses','bus'],['active','On time','route'],['delay','Delayed','clock'],['free','Free buses','layers'],['off','Unavailable','alerts']];
  const cards=groups.map(([key,title,glyph])=>`<button type="button" class="metric ${key}" data-filter="${key}" aria-pressed="${filter===key}">
    <span class="metric-icon">${icon(glyph,22)}</span><span>${title}<b>${key==='all'?buses.length:buses.filter(b=>keyFor(b)===key).length}</b></span>
    </button>`).join('');
  const pending=buses.filter(canReplace);
  return `<div class="metrics">${cards}</div>`+pending.map(b=>`<div class="callout">
    ${icon('alerts',22)}<div><strong>${esc(b.busNumber)} needs a replacement on ${esc(b.routeId)}</strong>
    <p>${esc(routeLabel(b.routeId))} · ${buses.filter(spare).length} free buses</p></div>
    ${buses.some(spare)?action('replace',b._id,'Send replacement','primary'):action('addSpare',b._id,'Add spare bus','primary')}</div>`).join('');
}
function fleet(){
  const list=buses.filter(b=>(filter==='all'||filter===keyFor(b))&&matches(b.busNumber,b.driver,b.plate,b.routeId,routeName(b.routeId),origin(b.routeId),vehicleLabel(b)));
  const rows=list.map(b=>{
    const live=sharing?.id===b._id;
    const fix=b.lastUpdated?stamp(b.lastUpdated):'No GPS fix';
    return [
      `<div class="vehicle"><span>${icon('bus',21)}</span>${info(b.busNumber,b.plate||'Plate pending')}</div>`,
      b.routeId?info(b.routeId+' · '+routeName(b.routeId),'From '+origin(b.routeId)):info(spare(b)?'Spare pool':'Unassigned','No active route'),
      info(b.driver||'Unassigned',b.capacity?b.capacity+' seats':'Capacity pending'),
      badge(b)+(b.replacementFor?'<small class="replaces">For '+esc(b.replacementFor)+'</small>':''),
      runs(b)?`<button class="gps ${live?'live':''}" type="button" data-op="gps" data-key="${esc(b._id)}">${icon('radio',16)} ${live?'Stop GPS':'Share GPS'}</button>
        <small class="fix">${esc(fix)}</small>`:'—',
      action('manage',b._id,'Manage '+icon('right',14))
    ];
  });
  return table(['Vehicle','Route','Driver','Status','Location','Actions'],rows);
}
function routeRows(){
  const list=routes.filter(r=>matches(r.routeId,r.name,...r.stops.map(s=>s.name)));
  return table(['Route','Stops in travel order','Departure','Buses','Actions'],list.map(r=>{
    const line=routeIndex.get(r.routeId);
    return [info(r.routeId,r.name),`<div class="stop-sequence">${esc(r.stops.map(s=>s.name).join(' → '))}</div>`,
      Transit.time(line?.stops[0]?.at),String(buses.filter(b=>b.routeId===r.routeId&&runs(b)).length),
      action('route',r._id,'Edit')+action('deleteRoute',r._id,'Delete','delete-btn')];
  }));
}
function studentRows(){
  return table(['Student','Roll number','Department','Route','Boarding stop'],students.filter(s=>matches(s.name,s.roll,s.email,s.department,s.stop,s.routeId)).map(s=>[
    info(s.name,s.email),esc(s.roll||'—'),esc(s.department||'—'),esc(s.routeId||'—'),esc(s.stop||'—')
  ]));
}
function activeAlerts(){
  const list=Transit.fromAPI(routes,buses).flatMap(line=>notices(line).map(n=>
    `<div class="service-alert ${n.kind}">${icon(n.kind==='replacement'?'bus':'alerts',21)}
    <div><strong>${esc(line.id)} · ${esc(line.name)} — ${esc(n.title)}</strong><p>${esc(n.body)}</p></div>
    <a class="link" href="index.html#/track?route=${encodeURIComponent(line.id)}">Student view ${icon('arrow',16)}</a></div>`));
  return list;
}
function alertRows(){
  return table(['Time (IST)','Bus','Route','Update'],events.filter(e=>matches(e.busNumber,e.type,e.message,e.routeId)).map(e=>[
    esc(stamp(e.at)),esc(e.busNumber),esc(e.routeId||'—'),esc(e.message)
  ]));
}
function render(){
  const alerts=activeAlerts();
  $('sections').innerHTML=Object.entries(sections).map(([id,entry])=>
    `<a href="#${id}" ${section===id?'aria-current="page"':''}>${entry[0]}${id==='alerts'&&alerts.length?'<b>'+alerts.length+'</b>':''}</a>`).join('');
  const [,title,sub,placeholder,glyph]=sections[section];
  $('eyebrow').innerHTML=icon(glyph,17)+' KIET Campus · Transport desk';
  $('heading').textContent=title;
  $('section-name').textContent=sub;
  $('search').placeholder=placeholder;
  $('add').hidden=!['fleet','routes'].includes(section);
  $('add').innerHTML=icon('plus',19)+(section==='fleet'?'Add bus':'Add route');
  $('summary').innerHTML=section==='fleet'?summary():section==='alerts'?
    '<h2 class="current-title">Current student notices</h2>'+(alerts.join('')||'<p class="empty panel">All routes are operating without reported issues.</p>'):'';
  renderRows();
}
function renderRows(){
  $('records').innerHTML=({fleet,routes:routeRows,students:studentRows,alerts:alertRows})[section]();
}
function modal(title,subtitle,content,submit,warning=false){
  form.innerHTML=`<div class="row dialog-head"><h2 id="editor-title">${esc(title)}</h2>
    <button type="button" class="gear" data-op="close" aria-label="Close">${icon('close',21)}</button></div>
    <p class="description">${esc(subtitle)}</p>${content}
    <div role="alert" id="form-error" hidden></div>
    ${submit?`<div class="dialog-actions"><button type="button" data-op="close" class="btn compact">Cancel</button><button type="submit" class="btn compact primary ${warning?'destructive':''}">${esc(submit)}</button></div>`:''}`;
  if(!editor.open)editor.showModal();
  editor.scrollTop=0;
}
const input=(name,title,value='',attrs='')=>`<label>${title}<input name="${name}" value="${esc(value??'')}" ${attrs}></label>`;
const pair=(a,b)=>'<div class="pair">'+a+b+'</div>';
const delayField=(v=0,required=false)=>input('delayMinutes',required?'Delay in minutes':'Extra minutes for pickup',v,
  'type="number" min="'+(required?1:0)+'" max="720" required');
const noteField=(v='')=>input('serviceNote','Message for students (optional)',v,'maxlength="180" placeholder="e.g. Wait at your usual stop"');
const routeField=(free=false)=>`<label>Assign to<select required name="routeId">
  ${free?'<option value="SPARE_POOL">Free bus · No route</option>':'<option value="">Choose a route</option>'}
  ${routes.filter(r=>r.active!==false).map(r=>{
    const blocked=buses.some(b=>b.routeId===r.routeId&&canReplace(b));
    return `<option value="${esc(r.routeId)}" ${blocked?'disabled':''}>${esc(routeLabel(r.routeId))}${blocked?' · Use Send replacement':''}</option>`;
  }).join('')}</select></label>`;
function spareField(optional){
  return `<label>Free bus<select name="spareId" ${optional?'':'required'}>
    <option value="">${optional?'Arrange a replacement later':'Choose a free bus'}</option>
    ${buses.filter(spare).map(v=>`<option value="${esc(v._id)}">${esc(v.busNumber)} · ${esc(v.plate||'Plate pending')} · ${v.capacity||'—'} seats</option>`).join('')}
    </select></label>`;
}
function openAction(op,key){
  const b=findBus(key);
  const route=routes.find(r=>r._id===key);
  const context=b?b.busNumber+' · '+(b.routeId?routeLabel(b.routeId):'No current route'):'';
  editing={op,key,revision:b?.revision||0};
  if(op==='add'||op==='addSpare'||op==='edit'){
    const item=op==='edit'?b:null;
    const fields=(item?'':input('busNumber','Bus number','','required maxlength="32" placeholder="BUS-05"'))+
      input('plate','Registration number',item?.plate,'required maxlength="32" placeholder="UP14 AB 1234"')+
      pair(input('driver','Driver name',item?.driver,'maxlength="80"'),input('capacity','Seats',item?.capacity||50,'required type="number" min="1" max="200"'))+
      (item||op==='addSpare'?'':routeField(true));
    return modal(item?'Edit '+item.busNumber:op==='addSpare'?'Add a spare bus':'Add bus',
      item?'Update registration, driver and seating capacity.':op==='addSpare'?'Save this bus, then confirm its dispatch to '+b.routeId+'.':
      'Choose a route or keep the bus free for replacements.',fields,item?'Save changes':'Add bus');
  }
  if(op==='route'){
    const r=route||{};
    const display=route?Transit.fromAPI([{...r,active:true}],[])[0]:null;
    const stops=display?.stops.map(s=>[s.name,Number.isFinite(s.at)?Transit.time(s.at):'',...(s.ll||[])].join(' | ')).join('\n')||'';
    const fields=pair(input('routeId','Route ID',r.routeId,'required maxlength="22" '+(route?'readonly':'pattern="[A-Za-z0-9_\\-]+" placeholder="R5"')),input('color','Line colour',r.color||'#08795a','type="color"'))+
      input('name','Route name',r.name,'required maxlength="80"')+
      `<label>Stops in travel order<textarea name="stops" required rows="7" placeholder="Ghaziabad | 07:30 | 28.6643 | 77.4235&#10;KIET | 08:12 | 28.75244 | 77.49902">${esc(stops)}</textarea></label>
      <p class="hint">One stop per line · Name | HH:MM (IST) | Latitude | Longitude</p>`;
    return modal(route?'Edit route':'Add route','Use increasing times from departure to campus.',fields,route?'Save route':'Add route');
  }
  if(op==='deleteRoute'&&route)return modal('Delete '+route.routeId+'?',route.name+' will be removed from the timetable. Assigned routes cannot be deleted.','','Delete route',true);
  if(!b)return toast('This bus is no longer in the fleet.');
  if(op==='manage'){
    const choice=(type,glyph,title,hint)=>`<button data-key="${esc(key)}" data-op="${type}" type="button" class="choice">
      ${icon(glyph,20)}${info(title,hint)}${icon('right',16)}</button>`;
    let html='<div class="current-bus">'+badge(b)+'<span>'+esc(b.plate||'Plate pending')+'</span></div>';
    if(canReplace(b))html+=buses.some(spare)?choice('replace','bus','Send replacement','Choose a spare for '+b.routeId):choice('addSpare','bus','Add spare bus','No free bus is currently available');
    if(spare(b))html+=choice('assign','route','Assign to route','Start a new trip on an active route');
    if(b.status==='Out of Service'||b.status==='Delayed'||b.replacementFor)
      html+=choice('restore','clock',b.routeId?'Mark on time':'Mark repaired',b.routeId?'Clear the student notice and delay':'Return this bus to the spare pool');
    if(runs(b))html+=choice('delay','clock','Report delay','Update pickup times and notify students');
    if(runs(b)||spare(b))html+=choice('incident','alerts','Report incident',b.routeId?'Take this bus off the route and arrange a replacement':'Remove this bus from the spare pool');
    if(runs(b))html+=choice('release','layers','Release to spare pool','End this assignment and stop GPS');
    html+=choice('edit','edit','Edit bus','Change driver, registration or seats');
    html+=action('remove',key,'Remove bus','delete-btn');
    return modal('Manage '+b.busNumber,b.routeId?routeLabel(b.routeId):'No current route',html);
  }
  if(op==='assign')return modal('Assign bus',context,routeField(),'Assign bus');
  if(op==='delay')return modal('Report delay',context,delayField(b.delayMinutes||10,true)+noteField(b.serviceNote),'Notify students');
  if(op==='incident'){
    const fields=b.routeId?noteField()+(buses.some(spare)?spareField(true)+'<div id="replacement-extra" hidden>'+delayField()+'</div>':
      '<p class="hint">No spare is free. Students will see that this bus is unavailable.</p>'):'';
    return modal('Report incident',context+'. GPS sharing will stop.'+(b.routeId?' The student portal will show this update.':''),fields,b.routeId?'Publish update':'Mark unavailable',true);
  }
  if(op==='replace')return modal('Send replacement',context+'. Students will see the new bus number.',spareField(false)+delayField()+noteField(),'Send replacement');
  if(op==='restore')return modal(b.routeId?'Restore on-time service?':'Return bus to spare pool?',context+'. '+(b.routeId?'The delay and replacement notices will be cleared.':'The bus will be available for dispatch.'),'','Confirm');
  if(op==='release')return modal('Release '+b.busNumber+'?',context+'. The assignment ends and GPS stops. Students will see if no bus remains.','','Release bus');
  if(op==='remove')return modal('Remove '+b.busNumber+'?',context+'. This removes its fleet record. For a temporary breakdown, use Report incident instead.','','Remove bus',true);
}
function parseStops(data){
  const rows=data.stops.trim().split(/\r?\n/).filter(v=>v.trim());
  if(rows.length<2)throw Error('Enter at least two stops.');
  let previous=-1;
  data.stops=rows.map((row,i)=>{
    const parts=row.split('|').map(s=>s.trim());
    const [name,clock,lat,lng]=parts;
    if(parts.length!==4||!name||!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)||!lat||!lng||!Transit.isPoint([Number(lat),Number(lng)]))
      throw Error('Check name, time and coordinates on line '+(i+1)+'.');
    const [h,m]=clock.split(':').map(Number),at=h*60+m;
    if(at<=previous)throw Error('Times must increase from the first stop to the last.');
    previous=at;if(!i)data.startMinutes=at;
    return {name,sequence:i+1,etaMinutes:at-data.startMinutes,latitude:Number(lat),longitude:Number(lng)};
  });
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  const {op,key,revision:version}=editing;
  const data=Object.fromEntries(new FormData(form)),btn=form.querySelector('[type=submit]');
  if(!btn||btn.disabled)return;
  const error=$('form-error');error.hidden=true;btn.disabled=true;
  try{
    if(op==='route'){
      parseStops(data);
      await request('/routes'+(key?'/'+key:''),key?'PATCH':'POST',data);
    }else if(op==='deleteRoute')await request('/routes/'+key,'DELETE',{});
    else if(op==='add'||op==='addSpare'){
      if(data.routeId==='SPARE_POOL'||op==='addSpare')data.routeId='';
      await request('/buses','POST',data);
    }else{
      if(op==='incident'&&data.spareId)data.replacementNote=data.serviceNote;
      await request('/buses/'+key,op==='remove'?'DELETE':'PATCH',{...data,action:op,revision:version});
      if(['incident','release','remove'].includes(op)&&sharing?.id===key){
        clearTimeout(sharing.timer);sharing=null;statusText('');
      }
    }
    editor.close();
    filter='all';$('search').value='';
    toast(({incident:'Incident recorded and service updated.',delay:'Delay published to students.',replace:'Replacement dispatched. Students can see the new bus.',remove:'Bus removed.',restore:'Service updated.',route:'Route saved.'})[op]||'Changes saved.');
    await load(true);
    if(op==='addSpare'&&canReplace(findBus(key)||{})){
      openAction('replace',key);
      const bus=buses.find(b=>b.busNumber===data.busNumber.trim().toUpperCase());
      if(bus&&form.elements.spareId)form.elements.spareId.value=bus._id;
    }
  }catch(e){
    error.textContent=e.message;error.hidden=false;btn.disabled=false;
    if(e.status===409)load();
  }
});
form.addEventListener('change',e=>{
  if(e.target.name==='spareId'&&$('replacement-extra'))$('replacement-extra').hidden=!e.target.value;
});
async function stopGPS(){
  const active=sharing;
  if(!active)return;
  sharing=null;clearTimeout(active.timer);renderRows();
  try{
    await active.pending?.catch(()=>{});
    await request('/buses/'+active.id+'/location','POST',{active:false});
    statusText('GPS sharing stopped.');await load();
  }catch{statusText('Stopped on this device. The last marker will expire after 90 seconds.');}
}
function gps(id){
  if(sharing?.id===id)return stopGPS();
  if(sharing)return toast('Stop sharing the other bus first.');
  if(!navigator.geolocation||!window.isSecureContext)return statusText('GPS requires localhost or HTTPS and location permission.');
  const bus=findBus(id);
  if(!bus||!runs(bus))return;
  if(!confirm('Share this device location with students on '+bus.busNumber+'? Only continue if you are on that bus.'))return;
  const active=sharing={id};
  renderRows();statusText('Waiting for a GPS reading…');
  function again(){if(sharing===active)active.timer=setTimeout(read,5000);}
  function read(){
    if(sharing!==active)return;
    navigator.geolocation.getCurrentPosition(async pos=>{
      if(sharing!==active)return;
      try{
        active.pending=request('/buses/'+id+'/location','POST',{latitude:pos.coords.latitude,longitude:pos.coords.longitude,routeId:bus.routeId});
        const data=await active.pending;
        if(sharing!==active)return;
        statusText('Sharing GPS for '+bus.busNumber+'. Keep this tab open and stop sharing at the end of the trip.');
        if(findBus(id))findBus(id).lastUpdated=data.bus.lastUpdated;
        renderRows();
      }catch(e){
        if(sharing!==active)return;
        statusText(e.message);
        if([401,403,404,409].includes(e.status)){sharing=null;renderRows();return;}
      }
      again();
    },err=>{
      if(sharing!==active)return;
      if(err.code===1){sharing=null;renderRows();statusText('Allow location access to share GPS.');}
      else{statusText('Waiting for a location fix…');again();}
    },{enableHighAccuracy:true,maximumAge:2000,timeout:15000});
  }
  read();
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const {op,key,filter:group}=el.dataset;
  if(group){filter=group;$('search').value='';render();return;}
  if(op==='close')return editor.close();
  if(op==='retry')return load(true);
  if(op==='gps')return gps(key);
  if(op)openAction(op,key);
});
$('add').onclick=()=>openAction(section==='routes'?'route':'add');
$('find-icon').innerHTML=icon('search',17);
$('student-link').innerHTML+=' '+icon('northeast',15);
$('logout').innerHTML=icon('logout',17)+' Sign out';
$('logout').onclick=async()=>{
  await stopGPS();
  try{await request('/auth/logout','POST',{});}catch{}
  localStorage.removeItem('sonar_token');location.replace('index.html#/login');
};
$('search').oninput=renderRows;
$('refresh').onclick=()=>load(true);
function changeSection(){
  section=currentPage();filter='all';$('search').value='';
  editor.close();
  if(profile){render();scrollTo(0,0);}
  load(true);
}
window.addEventListener('hashchange',changeSection);
window.addEventListener('storage',e=>{if(e.key==='sonar_token'&&e.newValue!==token)location.reload();});
setInterval(async()=>{
  if(!profile||document.hidden||refreshing||editor.open)return;
  refreshing=true;try{await load();}finally{refreshing=false;}
},10000);
changeSection();
