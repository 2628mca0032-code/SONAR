'use strict';
const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
const base=window.SONAR_API_BASE||'/api';
const memory={};
function save(key,value){
  memory[key]=value;
  try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}
}
function get(key){try{return localStorage.getItem(key);}catch{return memory[key];}}
const put=(el,value)=>{if(el&&el.textContent!==String(value))el.textContent=value;};
const originOf=r=>r.stops[0]?.name||'Origin pending';
const destination=r=>r.stops.at(-1)?.name||'Destination pending';
const startText=r=>r.stops.length?'From '+originOf(r):'Origin pending';
const lineLabel=r=>r.id+' · '+r.name+' — '+startText(r);
const current=()=>routes[active];
const busAt=(r=current())=>r?.buses[r===current()?vehicle:0];
const urlFor=(dest,r)=>'#/'+dest+'?route='+encodeURIComponent(r.id);
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
const timeNow=()=>Transit.time(Transit.currentIST());
let demoEnabled=get('sonar:preview')==='on'||(!get('sonar:preview')&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
let user=null, routes=Transit.network.map(r=>({...r,buses:[]})), active=0,vehicle=0;
let gpsMap=new Map(), page='', boarding='', disconnected=false, tracker=null,timer,dispose=()=>{};
let catalogKey='',editing=false,redirect='';
function flash(msg){
  const el=$('#toast');el.textContent=msg;el.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,3700);
}
async function api(path,method='GET',body){
  if(location.protocol==='file:')throw Error('Open START.bat to run the student portal.');
  const token=get('sonar_token'),headers={'Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),7500);
  try{
    const response=await fetch(base+path,{method,headers,cache:'no-store',signal:ctl.signal,body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(new Error(data.message||'Request failed.'),{status:response.status});
    return data;
  }catch(e){
    if(!e.status)throw Error('Cannot reach the campus server. Please try again.');
    throw e;
  }finally{clearTimeout(timeout);}
}
function setUser(u,token){
  user=u;save('ct_session',null);
  if(!u||token)save('sonar_token',token||null);
}
function choose(id,preferred){
  active=Math.max(0,routes.findIndex(r=>r.id===id));
  vehicle=0;
  const r=current();
  boarding=r?.stops.some(s=>s.name===preferred)?preferred:r?.stops[0]?.name||'';
}
function serviceNotices(){
  const target=$('#service-updates');
  if(!target)return;
  const list=routes.flatMap(line=>ServiceBoard.notices(line).map(n=>({...n,line})));
  const priority=r=>r===current()?0:r.id===user?.routeId?1:2;
  list.sort((a,b)=>priority(a.line)-priority(b.line));
  const key=JSON.stringify(list.map(n=>[n.line.id,n.line.name,n.title,n.body]));
  if(target.dataset.key===key)return;
  target.dataset.key=key;target.hidden=!list.length;
  if(list.length&&scrollY>120)flash(list[0].line.id+' · '+list[0].title);
  const card=({kind,title,body,line})=>`<div class="service-alert ${kind}">
    ${icon(kind==='replacement'?'bus':'alerts',22)}
    <div><strong>${esc(line.id)} · ${esc(line.name)} — ${esc(title)}</strong><p>${esc(body)}</p></div>
    <a class="link" href="${urlFor('track',line)}">View route ${icon('arrow',16)}</a></div>`;
  target.innerHTML=list.length?`<div class="wrap">${card(list[0])}
    ${list.length>1?`<details><summary>${list.length-1} more service update${list.length===2?'':'s'} ${icon('chevron',16)}</summary>
      ${list.slice(1).map(card).join('')}</details>`:''}</div>`:'';
}
function nav(){
  const logo='<a class="brand" href="#/" aria-label="SONAR home"><img src="assets/sonar.svg" width="44" height="44" alt="">SONAR</a>';
  const links=[['/','Home'],['/track','Track Bus'],['/schedule','Timetable'],['/about','About']];
  const account=user?`<button class="account" data-action="account" aria-expanded="false">
    <span class="avatar">${esc(initials(user.name))}</span><b>${esc(user.name.split(' ')[0])}</b>${icon('chevron',15)}</button>
    <div class="pop" hidden><small>${esc(user.role)} account</small>
    <a href="#/profile">${icon('user',17)} My profile</a>
    ${user.role==='admin'?'<a href="admin.html">Admin dashboard</a>':''}
    <button data-action="logout">${icon('logout',17)} Sign out</button></div>`:
    `<a class="btn primary compact" href="#/login">${icon('user',17)} Sign in</a>`;
  $('#header').innerHTML=`<div class="wrap navbar">${logo}
    <nav id="nav" aria-label="Main navigation">${links.map(([p,label])=>`<a href="#${p}" ${p===page?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
    <div class="head-end"><button class="gear" data-action="settings" aria-label="Settings" title="Settings">${icon('settings',22)}</button>
    ${account}<button class="mobile-btn" data-action="menu" aria-label="Menu" aria-expanded="false">${icon('menu',25)}</button></div></div>`;
  $('#footer').innerHTML=`<div class="wrap"><div class="foot-main"><div>${logo}<p>Student Online Navigation and Routing</p></div>
    <div class="foot-links"><a href="#/track">Track Bus</a><a href="#/schedule">Timetable</a>
    <a href="#/about">About</a><a href="#/about?help=1">Help</a><a href="admin.html">Admin</a></div>
    <button class="square" data-action="up" aria-label="Back to top">${icon('up')}</button></div>
    <div class="foot-small"><span>© ${new Date().getFullYear()} SONAR</span><span>${icon('pin',14)} KIET Campus, Ghaziabad</span></div></div>`;
}
function settings(){
  const d=$('#preferences');
  const dark=document.documentElement.dataset.theme==='dark';
  d.innerHTML=`<div class="row"><h2 id="settings-title">Settings</h2><button class="gear" data-action="close" aria-label="Close settings">${icon('close')}</button></div>
    <div class="setting-row">${icon(dark?'moon':'sun',23)}<div><strong>Dark mode</strong><small>Remember on this device</small></div>
    <button role="switch" aria-label="Dark mode" aria-checked="${dark}" class="toggle" data-action="theme"><span></span></button></div>
    <a class="setting-row" href="${user?'#/profile':'#/login'}">${icon('user',23)}<div><strong>${user?'Student profile':'Sign in'}</strong><small>Personal details and boarding stop</small></div>${icon('right')}</a>`;
  if(!d.open)d.showModal();
}
const routePill=r=>`<span class="route-no" style="--route:${r.color}">${esc(r.id)}</span>`;
function mapPanel(r,small){
  return `<section class="panel map-box">
    <div class="map-row"><div class="map-title">${routePill(r)}<strong>${esc(r.name)}</strong><span>${esc(startText(r))}</span></div>
      ${small?`<a class="link" href="${urlFor('track',r)}" aria-label="Open tracker">Track bus ${icon('northeast',16)}</a>`:
        '<button id="show-all" class="layer-btn" data-action="all">All routes</button>'}
    </div>
    <div class="map-root"><div id="map" class="empty-map" role="region" aria-label="Interactive campus bus map"></div>
      <button hidden type="button" class="demo-mode" id="demo-mode" data-action="demo"><b id="demo-title">Demo</b><span id="demo-caption"></span></button>
      <div class="map-control">${[['plus','Zoom in'],['minus','Zoom out'],['fit','Fit route'],['target','Find nearest stop']].map(([a,l])=>`<button class="square" title="${l}" aria-label="${l}" data-action="${a}">${icon(a,18)}</button>`).join('')}</div>
      <div class="map-state"><span id="map-mode"></span><button hidden id="retry-map" data-action="retry-map">Retry</button></div>
    </div>
    ${small?'':'<div class="map-foot"><strong id="next-stop"></strong><span id="tracking-label"></span></div>'}
  </section>`;
}
function routeList(){
  return `<div class="panel fleet" aria-label="Campus routes">
    ${routes.map((r,i)=>`<button class="ride ${active===i?'selected':''}" data-line="${i}" aria-pressed="${active===i}" style="--route:${r.color}">
      <span class="tile-bus">${icon('bus',23)}</span>
      <span class="ride-name"><strong>${esc(r.name)} <span>${esc(r.id)}</span></strong><small>${esc(startText(r))}</small></span>
      <span class="ride-eta" id="ride-${i}">${Transit.time(r.stops[0]?.at)}<small>Departure</small></span>${icon('right',17)}
    </button>`).join('')}
    <p id="no-result" hidden>No matching stop or route.</p></div>`;
}
function home(){
  $('#main').innerHTML=`
    <section class="hero">
      <div class="hero-photo"><img src="assets/campus.png" alt="Green and ivory campus bus on a tree-lined road" fetchpriority="high"></div>
      <div class="wrap"><div class="hero-copy">
        <div class="eyebrow">${icon('pin',17)} KIET Campus, Ghaziabad</div>
        <h1>Never miss your<br><em>college bus</em> again.</h1>
        <p>Find your stop, check pickup times and follow your bus on its way to campus.</p>
        <div class="actions"><a class="btn primary" href="#/track">${icon('bus',20)} Track my bus</a><a class="btn" href="#/schedule">${icon('calendar',19)} Timetable</a></div>
      </div></div>
    </section>
    <section class="wrap lines"><div class="row routes-head"><h2>Campus routes</h2>
      <label class="finder">${icon('search',18)}<input id="search" aria-label="Search routes or stops" type="search" placeholder="Search routes or stops"></label></div>
      ${disconnected?'<div class="server-note">Showing saved routes. Start the SONAR server to sign in and receive GPS updates.</div>':''}
      <div id="explorer"></div>
    </section>`;
  explore();
}
function explore(){
  dispose();dispose=()=>{};
  const r=current();
  $('#explorer').innerHTML=r?`<div class="board home-board">${routeList()}${mapPanel(r,true)}</div>`:'<p>No campus routes have been published yet.</p>';
  if(r){beginMap(r);findLines();serviceNotices();}
}
function findLines(){
  const search=$('#search');if(!search||!current())return;
  const q=search.value.toLowerCase().trim();
  const hits=routes.map(r=>[r.id,r.name,...r.stops.map(s=>s.name)].join(' ').toLowerCase().includes(q));
  $$('.ride').forEach((el,i)=>el.hidden=!hits[i]);
  $('#no-result').hidden=hits.some(Boolean);
  const first=hits.indexOf(true);
  if(first!==-1&&!hits[active]){choose(routes[first].id);explore();}
}
function clockHTML(){
  return `<div class="time-tools">${icon('clock',17)} <time id="clock">${timeNow()}</time> IST</div>`;
}
function tripBar(r){
  const b=busAt();
  const vehicleId=r.buses.length>1?`<select aria-label="Vehicle" id="choose-bus">${r.buses.map((v,i)=>`<option value="${i}" ${vehicle===i?'selected':''}>${esc(v.busNumber)}</option>`).join('')}</select>`:esc(b?.busNumber||'Unassigned');
  const details=[['Starts from',esc(originOf(r))],['Departure',Transit.time(r.stops[0]?.at)],['Destination',esc(destination(r))],['Arrival',Transit.time(r.stops.at(-1)?.at)]];
  if(b){
    details.push(['Bus',vehicleId],['Service',esc(ServiceBoard.vehicleLabel(b))]);
    if(b.plate)details.push(['Registration',esc(b.plate)]);
    if(b.driver)details.push(['Driver',esc(b.driver)]);
    if(b.capacity)details.push(['Capacity',esc(b.capacity)+' seats']);
  }
  return `<div class="trip-bar">${details.map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>`;
}
function tableHTML(r,full){
  return `<section class="panel times" style="--route:${r.color}">
    <div class="row table-title"><h2>${routePill(r)}<span>${esc(r.name)}<small>${esc(startText(r))} · ${r.stops.length} stops</small></span></h2>
    <a class="link" href="${urlFor(full?'track':'schedule',r)}">${full?'Track bus':'Timetable'} ${icon('arrow',16)}</a></div>
    ${tripBar(r)}
    <table><thead><tr><th>Stop</th><th>Scheduled</th><th id="eta-label">ETA</th><th>Status</th></tr></thead>
    <tbody>${r.stops.map((s,i)=>`<tr id="s${i}"><td><span class="stop-circle"></span>${esc(s.name)}</td><td>${Transit.time(s.at)}</td><td></td><td><span></span></td></tr>`).join('')}</tbody></table>
    ${!r.stops.length?'<p class="notice">No stops have been published for this route.</p>':''}
    <div id="time-note" class="notice"></div></section>`;
}
function stopOptions(r,value){
  return r?.stops.map(s=>`<option ${s.name===value?'selected':''}>${esc(s.name)}</option>`).join('')||'<option value="">No stops</option>';
}
function tracking(){
  const r=current(),full=page==='/schedule';
  if(!r){$('#main').innerHTML='<section class="wrap block"><h1>Routes unavailable</h1><p>No routes have been published.</p></section>';return;}
  const tabs=routes.map((l,i)=>`<button class="line-tab ${active===i?'selected':''}" aria-pressed="${i===active}" style="--route:${l.color}" data-line="${i}">
    ${routePill(l)} <span>${esc(l.name)}<small>${esc(startText(l))}</small></span></button>`).join('');
  const sidebar=`<aside class="sidebar">
    <section class="panel pickup">
      <div class="row"><label for="boarding">${icon('pin',18)} Boarding stop</label><strong id="wait"></strong></div>
      <select id="boarding" ${r.stops.length?'':'disabled'}>${stopOptions(r,boarding)}</select>
      <div class="sub" id="pickup-note"></div><div id="arrival-alert" role="status" hidden></div>
      <div id="other-lines" hidden></div></section>
    ${routeList()}</aside>`;
  $('#main').innerHTML=`<section class="wrap block"><div class="row view-title"><h1>${full?'Timetable':'Track your bus'}</h1>${clockHTML()}</div>
    ${!user&&!full?'<p class="login-note">'+icon('radio',18)+' <span><a href="#/login">Sign in</a> for live bus positions. You can view all routes and schedules here.</span></p>':''}
    ${full?`<div class="tabs">${tabs}</div>`:`<div class="board">${mapPanel(r,false)}${sidebar}</div>`}
    ${tableHTML(r,full)}</section>`;
  if(full){RoadGeometry.load(r);startTick();}else beginMap(r);
}
function beginMap(r){
  tracker=makeTracker(r,routes,selectLine,selectStop);
  startTick();
}
function startTick(){
  refresh();
  const tick=setInterval(refresh,1000);
  dispose=()=>{clearInterval(tick);tracker?.remove();tracker=null;};
}
function refresh(){
  const r=current();if(!r||(!tracker&&!$('#clock')))return;
  const m=Transit.currentIST();
  const states=routes.map(l=>Transit.snapshot(l,busAt(l),m,gpsMap)),info=states[active];
  tracker?.update(states,m,gpsMap,vehicle);
  put($('#clock'),Transit.time(m));
  const arrival=s=>s.at+info.shift, diff=s=>arrival(s)-m,passed=s=>diff(s)<-.1;
  if(tracker){
    routes.forEach((l,i)=>{
      const state=states[i],el=$('#ride-'+i);
      if(!el)return;
      if(state.off||state.gps||state.bus?.status==='Delayed'){
        const value=state.off?(l.unassigned?'Unassigned':'Unavailable'):state.gps?state.campusETA:ServiceBoard.vehicleLabel(state.bus);
        el.innerHTML=esc(value)+'<small>'+(state.gps?'To campus':'Service')+'</small>';
      }else if(state.bus?.replacementFor)el.innerHTML=esc(state.bus.busNumber)+'<small>Replacement</small>';
      else el.innerHTML=Transit.time(l.stops[0]?.at)+'<small>Departure</small>';
    });
    if(!$('#clock'))return;
    const play=tracker.previewState();
    if(play){
      const index=r.stops.findIndex(s=>s.name===boarding);
      const boardingNow=play.target===index&&play.stopped;
      put($('#wait'),boardingNow?'At stop':index<play.target?'Passed':play.remaining(index)+' sec');
      put($('#pickup-note'),boardingNow?'Demo · Bus at your stop':'Demo · '+$('#demo-caption').textContent);
      $('#arrival-alert').hidden=true;$('#other-lines').hidden=true;$('#other-lines').dataset.key='';
      put($('#next-stop'),$('#demo-caption').textContent);
      put($('#tracking-label'),'Demo trip');
      put($('#eta-label'),'Demo');
      r.stops.forEach((s,i)=>{
        const row=$('#s'+i),past=i<play.target,here=play.stopped&&i===play.target;
        row.className=past?'passed':i===play.target?'next':'';
        put(row.cells[2],past?'—':here?'Now':play.remaining(i)+' sec');
        put(row.cells[3].firstElementChild,past?'Passed':here?(i===r.stops.length-1?'Arrived':'Boarding'):i===play.target?'Up next':'Upcoming');
      });
      put($('#time-note'),'Demo trip in seconds · Scheduled pickup times are in IST.');
      return;
    }
    const s=r.stops.find(s=>s.name===boarding);
    const unknown=!Number.isFinite(s?.at)||info.held;
    put($('#wait'),unknown?'—':info.bus?.replacementFor&&!info.gps?(info.reported?'+'+info.reported+' min':'Assigned'):info.estimate?(passed(s)?'Passed':Transit.eta(diff(s))):Transit.time(s.at));
    put($('#pickup-note'),info.off?info.status:info.bus?.replacementFor&&!info.gps?'Board '+info.bus.busNumber+' · Waiting for GPS':!s?'No stops':unknown?'Time unavailable':
      (info.estimate?'Expected at '+Transit.time(arrival(s)):passed(s)?'Today’s pickup time has passed.':'Scheduled pickup · '+Transit.eta(diff(s))));
    const others=routes.flatMap((line,i)=>{
      const stop=line.stops.find(a=>a.name===boarding),st=states[i];
      if(st.held||!Number.isFinite(stop?.at))return [];
      const mins=stop.at+st.shift-m;
      return mins>=-.1?[{i,line,mins,est:st.estimate}]:[];
    }).sort((a,b)=>a.mins-b.mins);
    const soon=others.find(a=>a.est&&a.mins<=5);
    const alert=$('#arrival-alert');alert.hidden=!soon;
    if(soon)put(alert,soon.line.id+' at '+boarding+' · '+Transit.eta(soon.mins)+' — get ready to board.');
    const choices=others.filter(o=>o.i!==active),other=$('#other-lines');
    const key=JSON.stringify(choices.map(c=>[c.i,Transit.eta(c.mins)]));
    if(other.dataset.key!==key){
      other.hidden=!choices.length;other.dataset.key=key;
      other.innerHTML='<span>Also here</span>'+choices.map(o=>`<button data-transfer="${o.i}">${esc(o.line.id)} · ${esc(startText(o.line))} · ${Transit.eta(o.mins)}</button>`).join('');
    }
    const next=r.stops[info.next];
    put($('#next-stop'),info.bus?.replacementFor&&!info.gps?'Replacement · '+info.bus.busNumber:next?(info.estimate?'Next · ':'Scheduled · ')+next.name+' · '+Transit.eta(diff(next)):info.status);
    put($('#tracking-label'),info.off?'Service update':info.reported&&!info.gps?'Reported delay':disconnected?'Reconnecting':info.gps?'GPS · '+Math.max(0,Math.floor(info.age))+'s ago':info.stale?'GPS outdated':user?'No GPS signal':'Schedule only');
  }
  put($('#eta-label'),info.estimate?'ETA':'In');
  r.stops.forEach((s,i)=>{
    const tr=$('#s'+i),missing=!Number.isFinite(s.at)||info.held;
    const kind=missing?'':passed(s)?'passed':i===info.next?'next':'';
    tr.className=kind;
    put(tr.cells[2],missing||kind==='passed'?'—':Transit.eta(diff(s)));
    put(tr.cells[3].firstElementChild,info.off?'Suspended':missing?'No estimate':kind==='passed'?(info.estimate?'Passed':'Earlier'):
        kind==='next'?'Up next':info.estimate?'Upcoming':'Scheduled');
  });
  put($('#time-note'),disconnected?'Showing saved times while reconnecting.':info.off?(r.unassigned?'Waiting for a bus assignment.':'This bus is out of service.'):
    info.reported&&!info.gps?'Scheduled times in IST. Allow '+info.reported+' extra minutes for each pickup.':
    info.gps?(info.estimate?'Times in IST · Estimates use the latest GPS reading.':'GPS is outside the timed route. No arrival estimate available.'):
    (info.bus?.status==='Delayed'?'Delay reported. ':'')+'Scheduled times in IST. '+(info.stale?'The last GPS update is out of date.':user?'Waiting for current GPS.':'Sign in to view live positions.'));
}
function profileView(){
  const line=routes.find(r=>r.id===user.routeId),stop=line?.stops.find(s=>s.name===user.stop);
  const rows=items=>'<dl>'+items.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v||'Not provided')}</dd></div>`).join('')+'</dl>';
  $('#main').innerHTML=`<div class="wrap block profile">
    <div class="row view-title"><h1>My profile</h1><button class="btn compact" data-action="edit">${icon('edit',16)} Edit details</button></div>
    <div class="info-grid"><section class="panel info">
      <div class="student-id"><span class="avatar">${esc(initials(user.name))}</span><div><h2>${esc(user.name)}</h2>
      <small>${user.role==='admin'?'Administrator':'Student'} · KIET Campus</small></div></div>
      ${rows([['Roll number',user.roll],['Department',user.department],['Email address',user.email],['Mobile number',user.phone]])}
    </section>
    <section class="panel info journey"><div class="row"><h2>My commute</h2>${icon('bus',25)}</div>
    ${rows([['Route',line?line.name+' ('+line.id+')':user.routeId],['Starts from',line?originOf(line):null],
       ['Boarding stop',user.stop],['Pickup time',Number.isFinite(stop?.at)?Transit.time(stop.at)+' IST':null],['Destination',line?destination(line):null]])}
       <a class="btn primary" href="${line?urlFor('track',line):'#/track'}">Track my bus ${icon('arrow',18)}</a>
    </section></div>
    <div class="auth-alt"><button data-action="logout">Sign out</button>${user.role==='student'?'<button class="danger" data-action="delete">Delete account</button>':''}</div>
    </div>`;
}
function accountPage(){
  const profile=page==='/profile', reg=page==='/register',login=page==='/login';
  if(profile&&!editing){profileView();return;}
  const r=routes.find(line=>line.id===user?.routeId)||current();
  const field=(key,title,type='text',opts='')=>`<label>${title}<input type="${type}" name="${key}" ${opts} value="${profile?esc(user?.[key]):''}"></label>`;
  const title=profile?'Edit student details':reg?'Create account':'Welcome back';
  const detail=login?'Sign in to track your campus bus.':'Choose your usual route and boarding stop.';
  const email=field('email','Email address','email',profile?'disabled':'required autocomplete="email"');
  $('#main').innerHTML=`<section class="wrap auth ${login?'signin':'record'}">
    <div class="panel auth-inner">
      <h1>${title}</h1><p>${detail}</p>
      <form id="account-form">
      ${login?email:`
        <h3>Student information</h3>
        ${field('name','Full name','text','required minlength="3" maxlength="80" autocomplete="name"')}
        ${email}
        <div class="pair">${field('roll','Roll number','text',profile&&user.roll?'disabled':'required minlength="3" maxlength="24"')}${field('department','Department','text','required '+'list="departments" maxlength="60"')}</div>
        <datalist id="departments">${['Computer Science','Information Technology','Electronics and Communication','Mechanical Engineering','Civil Engineering','Business Administration','MCA','BCA'].map(d=>'<option>'+d+'</option>').join('')}</datalist>
        ${field('phone','Mobile number','tel','required maxlength="22" autocomplete="tel"')}
        <h3>Travel preferences</h3><label>Bus route<select name="routeId" id="my-line">
        ${routes.map(line=>`<option value="${esc(line.id)}" ${r===line?'selected':''}>${esc(lineLabel(line))}</option>`).join('')}
        </select></label><label>Boarding stop<select id="my-stop" name="stop">${stopOptions(r,user?.stop)}</select></label>`}
      ${profile?'':`<label>Password<div class="pw"><input name="password" type="password" required minlength="6" autocomplete="${reg?'new':'current'}-password"><button type="button" aria-label="Show password" data-action="password">${icon('eye')}</button></div></label>`}
      ${reg?`<label>Confirm password<input name="confirm" type="password" required minlength="6" autocomplete="new-password"></label>
        <label class="consent"><input type="checkbox" name="consent" required><span>I agree to save my student and travel details for campus transport and receive arrival reminders on this page.</span></label>`:''}
      <div id="form-error" role="alert" hidden></div>
      <button type="submit" class="btn primary">${profile?'Save changes':reg?'Create account':'Sign in'} ${icon('arrow')}</button>
      </form>
      ${profile?`<div class="auth-alt"><button data-action="cancel-edit">Cancel</button></div>`:
        `<div class="auth-alt">${reg?'Already registered? <a class="link" href="#/login">Sign in</a>':'New to SONAR? <a class="link" href="#/register">Create account</a>'}</div>`}
    </div></section>`;
}
async function submit(e){
  e.preventDefault();
  const form=e.target,btn=form.querySelector('[type=submit]'),error=$('#form-error');
  btn.disabled=true;error.hidden=true;
  const body=Object.fromEntries(new FormData(form));
  for(const k of Object.keys(body))if(!['password','confirm'].includes(k))body[k]=body[k].trim();
  const profile=page==='/profile',login=page==='/login';
  try {
    if(!login&&body.name.length<3)throw new Error('Enter at least three characters for your name.');
    if(!login){
      if((!profile&&body.roll.length<3)||!body.department)throw new Error('Enter a roll number and department.');
      if(!/^\d{10}$/.test(body.phone.replace(/\D/g,'')))throw new Error('Enter a 10-digit mobile number.');
      if(!body.routeId||!body.stop)throw new Error('Choose a route with boarding stops.');
      if(!profile&&body.password!==body.confirm)throw new Error('The passwords do not match.');
      delete body.confirm;delete body.consent;
    }
    {
      const result=await api(profile?'/auth/me':login?'/auth/login':'/auth/register',profile?'PATCH':'POST',body);
      setUser(result.user,result.token);
      if(user.role==='admin'&&!profile){location.assign('admin.html');return;}
      await sync(true);
    }
    choose(user.routeId,user.stop);
    const dest=redirect;
    redirect='';
    if(profile){editing=false;render();flash('Profile saved.');}
    else location.hash=dest?.startsWith('/')?dest:'/track';
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{btn.disabled=false;}
}
function about(){
  const help=[
    ['How does the demo work?','The yellow demo bus pauses at each stop. Choose a boarding stop to see the bus approach it. Tap Demo to switch back to the schedule. A live bus on the route automatically replaces the preview.'],
    ['What if my bus breaks down?','Check the service notice above the map. If a replacement is assigned, look for its number and follow the pickup instructions. A notice can be shown before the new bus starts sharing GPS.'],
    ['How do I track my bus?','Open Track Bus, select a route, then choose your boarding stop. Tap a stop on the map to select it.'],
    ['What do the times mean?','The timetable uses 24-hour times in India. Scheduled times come from the route plan. GPS estimates use the bus position and planned travel times between stops. Traffic may change your arrival time.'],
    ['What if GPS is unavailable?','After 90 seconds without a fresh update, the live marker disappears. The timetable stays available.'],
    ['How do I find the nearest stop?','On the map, press the crosshair and allow location access. SONAR compares your location to mapped boarding stops on this device. You can also choose a stop manually.']
  ];
  $('#main').innerHTML=`<section class="wrap block about">
  <div class="eyebrow">${icon('radio')} KIET campus transit</div>
  <h1>About SONAR</h1><p>Student Online Navigation and Routing helps KIET students find a bus, choose a boarding stop and plan their trip to campus.</p>
  <div class="actions"><a class="btn primary" href="#/track">Track my bus ${icon('arrow')}</a><a class="btn" href="#/schedule">Timetable</a></div>
  <h2>Project team</h2><div class="team">${['Akash Kumar','Aayush Bisht','Arjun Rana','Mahima Tayal'].map((name,i)=>`<div><strong>${name}</strong><small>${i===3?'Program coordinator':'Student developer'}</small></div>`).join('')}</div>
  <h2 id="help">Help</h2>${help.map(([q,a])=>`<details><summary>${q}${icon('chevron')}</summary><p>${a}</p></details>`).join('')}
  <p class="credits">Leaflet maps · Street layer © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Stop pins are approximate. Road shapes use OSRM when available. Dashed lines connect stops when a road shape is unavailable. Follow the official campus schedule.</p>
  </section>`;
  if(location.hash.includes('help='))$('#help').scrollIntoView();
}
function render(stay=false){
  $('#preferences').close();
  const y=scrollY;
  dispose();dispose=()=>{};
  const [path,query]=location.hash.slice(1).split('?');
  page=path||'/';if(page!=='/profile')editing=false;
  if(!user&&page==='/profile'){
    redirect=location.hash.slice(1);
    location.replace('#/login');return;
  }
  const id=new URLSearchParams(query).get('route');
  if(id&&id!==current()?.id)choose(id,user?.stop);
  nav();serviceNotices();
  document.title='SONAR · '+({'/track':'Track your bus','/schedule':'Timetable','/login':'Sign in','/profile':'My profile','/register':'Create account','/about':'About'}[page]||'KIET campus transit');
  if(!stay)scrollTo(0,0);
  if(['/track','/schedule'].includes(page))tracking();
  else if(['/profile','/login','/register'].includes(page))accountPage();
  else if(page==='/about')about();
  else home();
  if(stay)scrollTo(0,y);
}
function selectLine(i,preferred){
  const r=routes[i];if(!r)return;
  choose(r.id,preferred||user?.stop||boarding);
  history.replaceState(null,'','#'+page+'?route='+encodeURIComponent(r.id));
  if(page==='/'){
    explore();
    if(innerWidth<800)$('.map-box').scrollIntoView({block:'start'});
    return;
  }
  render(true);
  if(innerWidth<800&&page==='/track')$('.map-box').scrollIntoView({block:'start'});
}
function selectStop(name,move=true){
  boarding=name;
  if($('#boarding'))$('#boarding').value=boarding;
  refresh();
  if(move)tracker?.centerStop(name);
}
function dropdown(which,open) {
  const panel=which==='menu'?$('#nav'):$('.pop'),button=$('[data-action="'+which+'"]');
  if(!button||!panel)return;
  button.setAttribute('aria-expanded',String(open));
  if(which==='menu')panel.classList.toggle('open',open);
  else panel.hidden=!open;
}
function logout(){
  if(user)api('/auth/logout','POST',{}).catch(()=>{});
  setUser(null);routes=routes.map(r=>({...r,buses:r.buses.map(({busNumber,status,routeId,delayMinutes,serviceNote,replacementFor})=>({busNumber,status,routeId,delayMinutes,serviceNote,replacementFor}))}));choose();
  gpsMap.clear();catalogKey='';
  redirect='';
  location.hash='/';render();
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('button,a');
  const action=el?.dataset.action;
  for(const key of ['menu','account'])dropdown(key,key===action&&el.getAttribute('aria-expanded')!=='true');
  if(!el)return;
  if(el.matches('.skip')){e.preventDefault();$('#main').focus();return;}
  if(el.hash&&el.hash===location.hash){e.preventDefault();render();return;}
  if(el.dataset.transfer!==undefined){selectLine(Number(el.dataset.transfer),boarding);return;}
  if(el.dataset.line!==undefined){selectLine(Number(el.dataset.line));return;}
  if(el.matches('a'))$('#preferences').close();
  if(!user&&el.hash==='#/login'&&['/track','/schedule'].includes(page))redirect=location.hash.slice(1);
  if(!action)return;
  if(action==='settings')settings();
  if(action==='close')$('#preferences').close();
  if(action==='theme'){
    const dark=document.documentElement.dataset.theme!=='dark';
    document.documentElement.dataset.theme=dark?'dark':'light';
    save('sonar:theme',dark?'dark':'light');
    settings();$('.toggle').focus();
  }
  if(action==='edit'||action==='cancel-edit'){editing=action==='edit';render();}
  if(action==='logout')logout();
  if(action==='up')scrollTo({top:0,behavior:'smooth'});
  if(action==='retry')location.reload();
  if(action==='password'){
    const field=el.previousElementSibling;
    field.type=field.type==='password'?'text':'password';
    el.setAttribute('aria-label',field.type==='text'?'Hide password':'Show password');
  }
  if(action==='delete'&&confirm('Delete your account permanently? This cannot be undone.')){
    try{await api('/auth/me','DELETE');logout();}
    catch(err){flash(err.message);}
  }
  tracker?.action(action);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){dropdown('menu',false);dropdown('account',false);}});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='boarding')selectStop(el.value);
  if(el.id==='choose-bus'){vehicle=Number(el.value);render(true);}
  if(el.id==='my-line')$('#my-stop').innerHTML=stopOptions(routes.find(r=>r.id===el.value),'');
});
document.addEventListener('submit',submit);
document.addEventListener('input',e=>{if(e.target.id==='search')findLines();});
$('#preferences').addEventListener('click',e=>{if(e.target===$('#preferences'))$('#preferences').close();});
let activeFetch=null;
async function sync(initial=false){
  if(location.protocol==='file:'){disconnected=true;return;}
  if(activeFetch) {
    if(!initial)return;
    await activeFetch;
  }
  activeFetch=syncPortal(initial);
  try{await activeFetch;}finally{activeFetch=null;}
}
async function syncPortal(initial) {
  const alreadyDown=disconnected;
  try{
    const originalUser=user;
    const jobs=[user?api('/buses/locations/latest'):Promise.resolve({locations:[]})];
    jobs.push(api('/routes'),api(user?'/buses':'/buses/service'));
    const [feed,info,fleet]=await Promise.all(jobs);
    if(user!==originalUser)return;
    gpsMap=new Map();
    for(const fix of feed.locations){
      gpsMap.set(String(fix.busId),fix);gpsMap.set(fix.busNumber,fix);
    }
    const wasDown=disconnected;disconnected=false;
    if(info){
      const live=Transit.fromAPI(info.routes,fleet.buses);
      const key=JSON.stringify(live,(key,value)=>['latitude','longitude','lastUpdated','updatedAt','__v'].includes(key)?undefined:value);
      if(key!==catalogKey) {
        const id=current()?.id, oldBus=busAt()?.busNumber;
        routes=live;catalogKey=key;choose(id,boarding);
        const selected=current()?.buses||[];
        const successor=selected.findIndex(b=>b.replacementFor===oldBus);
        vehicle=successor>=0?successor:Math.max(0,selected.findIndex(b=>b.busNumber===oldBus&&ServiceBoard.runs(b)));
        if(!initial)serviceNotices();
        if(!initial&&['/','/track','/schedule'].includes(page)){
          const q=$('#search')?.value;
          render(true);if(q&&$('#search')){$('#search').value=q;findLines();}
        }
        if(!initial&&page==='/profile'&&!editing)profileView();
      }else if(wasDown&&page==='/')render(true);
    }
  }catch(e){
    if(e.status===401&&user){logout();flash('Please sign in again.');return;}
    disconnected=true;
    if(!initial&&page==='/'&&!alreadyDown)render(true);
  }
  if(!initial)refresh();
}
async function start(){
  if(location.protocol!=='file:'){
    const check=get('sonar_token')?api('/auth/me').then(({user})=>setUser(user)).catch(e=>{if(e.status===401)setUser(null);}):Promise.resolve(setUser(null));
    await check;
    await sync(true);
    setInterval(()=>{if(!document.hidden)sync();},5000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
  }
  else disconnected=true;
  choose(user?.routeId,user?.stop);
  window.addEventListener('hashchange',()=>render());
  render();
}
start();
