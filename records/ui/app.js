"use strict";
const token = location.hash.slice(1);
// Keep local JSON export available in source for diagnostics, hidden in normal use.
const EXPORT_ENABLED=false;
const t=value=>AppI18n.t(value);
let state = null, selectedId = null, currentView = "session", toastTimer, compact = false;
let publishing=false,publishId=null;
let accountChecked=false,accountLoading=false;
const validationReasons={route_reference_missing:'Este tramo todavía no tiene una referencia de ruta en el servidor.',start_position_mismatch:'La posición de salida no coincide con la referencia del tramo.',stage_distance_mismatch:'La distancia recorrida no coincide con la longitud del tramo.',outside_route_corridor:'La trazada se aleja del corredor del tramo.',route_progress_mismatch:'El progreso de la carrera no coincide con la ruta.',position_jump:'Se detectó un salto de posición que necesita revisión.',route_shortcut:'Se detectó un salto de progreso en el recorrido.',finish_position_mismatch:'La posición final no coincide con la llegada del tramo.',route_checkpoints_missing:'Faltan puntos de control del recorrido.'};
const $ = id => document.getElementById(id);
const formatTime = value => {
  if (!Number.isFinite(value)) return "—";
  const ms = Math.max(0, Math.round(value));
  return `${String(Math.floor(ms / 60000)).padStart(2,"0")}:${String(Math.floor(ms / 1000) % 60).padStart(2,"0")}.${String(ms % 1000).padStart(3,"0")}`;
};
const text = (id, value, translate=true) => { if(translate)value=t(value); if ($(id).textContent !== value) $(id).textContent = value; };
function toast(message) { message=t(message); $("toast").textContent = message; $("toast").classList.add("visible"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 4200); }
async function api(path, data) {
  const options = {headers:{"X-App-Token":token}};
  if (data !== undefined) { options.method="POST"; options.headers["Content-Type"]="application/json"; options.body=JSON.stringify(data); }
  const response = await fetch(path, options);
  if (!response.ok) throw new Error((await response.json()).error || "No se pudo completar la acción");
  return response.json();
}
function showView(view) {
  if(view!=='championships')closeRoom();
  currentView = view;
  if (view === "practice") window.practiceUI?.open();
  if(view==='championships')loadChampionships();
  document.querySelectorAll(".view").forEach(node => node.classList.toggle("active", node.id === `view-${view}`));
  document.querySelectorAll(".nav-item").forEach(node => {
    const active=node.dataset.view===view;
    node.classList.toggle("active",active);
    if(active)node.setAttribute("aria-current","page");
    else node.removeAttribute("aria-current");
  });

}
let rallySession='',rallySequence=0;
function championshipAccount(){
  return JSON.stringify([state?.account?.id,state?.account?.name_chosen,AppI18n.language]);
}
let activeRoom=null;
function closeRoom(){
  const room=activeRoom;
  if(!room)return;
  activeRoom=null;
  clearTimeout(room.poll);
  clearInterval(room.tick);
  if(room.driver&&room.account===state?.account?.id&&!room.closed){
    api('/api/lobby',{op:'leave',event:room.id}).catch(()=>{});
  }
}
function enterRace(ev){
  closeRoom();
  const room=activeRoom={id:ev.id};
  const panel=document.createElement('section');
  panel.className='rally-room';
  $('rally-list').replaceChildren(panel);
  const tr=(es,en)=>AppI18n.language==='es'?es:en;
  const labels={
    grid:tr('Activa la captura y espera en la salida del juego con el reloj a cero.','Enable capture and wait at the start with the game clock at zero.'),
    busy:tr('Hay otra salida activa.','Another start is active.'),
    early:tr('Aún no se ha abierto la salida o el tiempo no coincide.','Start not yet open or timing mismatch.'),
    used:tr('Intento ya utilizado.','Attempt already used.'),
    mismatch:tr('El tramo o coche no coincide con tu inscripción.','Stage or car does not match your entry.'),
    route:tr('No se pudo validar la ruta.','Route validation failed.'),
    closed:tr('Fuera de plazo.','Time limit expired.'),
    incomplete:tr('Falta el resultado oficial del juego.','Waiting for the official game result.'),
    duplicate:tr('Esta pasada ya se ha usado.','This run was already used.'),
    missed:tr('La captura cambió durante la salida. Intento consumido.','Capture changed at the start. Attempt consumed.'),
    armed:tr('¡Adelante! Cuenta la primera pasada.','Go! Only your first run counts.'),
    recording:tr('Capturando el tramo…','Recording stage…'),
    saved:tr('Resultado guardado. Envía antes del cierre.','Saved. Submit before the deadline.'),
    reset:tr('El reloj se reinició. Comprobando el resultado y sincronizando…','Clock reset. Checking the result and syncing…'),
    restarted:tr('DNF · Reinicio','DNF · Restart'),
    lost:tr('Intento reservado sin captura disponible.','Attempt reserved without an available capture.'),
    unverified:tr('Esperando un resultado válido del juego.','Waiting for a valid game result.'),
    running:tr('En tramo','Running'),waiting:tr('En espera','Waiting'),open:tr('Salida abierta','Start open'),
    dns:'DNS',dnf:'DNF'
  };
  function add(tag,content,style){
    const node=document.createElement(tag);
    node.textContent=content;
    if(style)node.className=style;
    panel.append(node);
    return node;
  }
  add('h2',ev.title);
  const clock=add('div',t('Conectando…'),'room-clock');
  clock.setAttribute('role','timer');
  const hint=add('div','','room-hint');
  const message=add('div','','race-error');
  message.setAttribute('role','status');
  const action=add('button','','primary-button'),retire=add('button',tr('Abandonar TC','Retire from stage'),'secondary-button');
  const back=add('button',tr('Volver','Back'),'secondary-button');
  back.onclick=loadChampionships;
  const rows=add('div','');
  let busy=false;
  action.hidden=retire.hidden=true;
  const prefix=tr('TC','SS');
  function draw(data,offset){
    const me=data.board.find(p=>p.self);
    let next=Infinity;
    rows.replaceChildren();
    action.hidden=retire.hidden=true;
    hint.textContent=tr('Consulta la clasificación en la web.','See standings on the website.');
    clock.textContent=tr('Tramos','Stages');
    data.schedule.forEach((leg,i)=>{
      const start=Date.parse(leg.start),end=start+leg.seconds*1000;
      const result=me?.legs[i];
      const row=document.createElement('div'),detail=document.createElement('strong');
      row.className='room-pilot';
      const label=prefix+(i+1)+' · '+leg.name;
      row.append(label+' · '+new Date(start).toLocaleString(AppI18n.language));
      detail.textContent=result?.status==='finished'?formatTime(result.raw+result.penalty):labels[result?.status]||'';
      if(result?.status==='finished')detail.className='ready';
      if(result?.status==='restarted'){
        detail.className='online';
        if(result.restart)detail.textContent+=' · '+formatTime(result.restart.from_ms)+' → '+formatTime(result.restart.to_ms);
      }
      row.append(detail);rows.append(row);
      if(!result||next!==Infinity||!['waiting','open','running'].includes(result.status))return;
      const ss=i+1,open=result.status==='open',running=result.status==='running';
      next=running?end:open?start+30000:start;
      const explain=running?labels[result.local]||labels.running:
        tr('Reloj a cero. Tienes 30 s para salir. Un reinicio detectado invalida el tramo.','Wait at zero. Start within 30 s. Detected restarts invalidate this stage.');
      hint.textContent=label+' · '+ev.car+' · '+explain;
      action.hidden=!(open||(running&&result.local==='saved'));
      action.textContent=open?tr('Tomar salida · 1 intento','Start · 1 attempt'):tr('Enviar al rally','Submit to rally');
      if(open&&state?.practice&&!state.installed_rallies){
        action.hidden=true;
        hint.textContent=tr('Usa la app estándar para tomar la salida de un tramo programado.','Use the standard app to start a scheduled stage.');
      }
      action.onclick=()=>sync(open?'start':'finish',ss);
      retire.hidden=!running||result.local==='reset';
      retire.onclick=()=>{
        if(window.confirm(tr('¿Abandonar este tramo sin posibilidad de repetirlo?','Retire from this stage with no retry?')))sync('retire',ss);
      };
      const title=running?tr('Cierre en','Deadline in'):open?tr('Salida abierta','Start open'):t('Salida en');
      function tick(){
        const seconds=Math.max(0,Math.ceil((next-offset-performance.now())/1000));
        const value=title+' '+[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
        if(clock.textContent!==value)clock.textContent=value;
        if(!seconds){
          action.disabled=retire.disabled=true;
          clearInterval(room.tick);
          if(!busy)sync();
        }
      }
      room.tick=setInterval(tick,250);
      tick();
    });
    const last=data.schedule.at(-1);
    const final=Date.parse(data.server_now)>=Date.parse(last.start)+last.seconds*1000;
    if(me?.total_ms!=null){
      clock.textContent='#'+me.rank+' · '+formatTime(me.total_ms)+' · '+me.points+' pts';
      hint.textContent=final?tr('Clasificación final','Final standings'):tr('Clasificación provisional','Provisional standings');
    }
    if(final)return null;
    return next;
  }
  async function sync(op='race',ss){
    if(busy||activeRoom!==room)return;
    busy=true;
    clearTimeout(room.poll);
    action.disabled=retire.disabled=true;
    const sent=performance.now();
    let delay=4000;
    try{
      const data=await api('/api/race',{op,event:ev.id,ss});
      if(activeRoom!==room)return;
      const now=performance.now(),offset=Date.parse(data.server_now)-(sent+now)/2;
      if(!Number.isFinite(offset)||now-sent>15000)throw Error();
      clearInterval(room.tick);
      if(op!=='race'||message.dataset.network)message.textContent='';
      delete message.dataset.network;
      action.disabled=retire.disabled=false;
      const next=draw(data,offset);
      if(next===null){delay=null;return;}
      delay=Number.isFinite(next)?Math.min(8000,Math.max(300,next-offset-now+100)):15000;
      if(!action.hidden||!retire.hidden)delay=Math.min(delay,3000);
    }catch(error){
      if(activeRoom!==room)return;
      clearInterval(room.tick);
      message.textContent=labels[error.message]||t('Sin conexión. Reintentando…');
      if(!labels[error.message])message.dataset.network='1';
      delay=op==='race'?4000:500;
      clock.textContent='—';
      hint.textContent='';
      action.hidden=retire.hidden=true;
    }finally{
      busy=false;
      if(activeRoom===room&&delay!==null)room.poll=setTimeout(sync,delay);
    }
  }
  sync();
}
function enterRoom(ev){
  closeRoom();
  const room=activeRoom={id:ev.id,driver:ev.status==='approved',account:state.account.id};
  const list=$('rally-list');
  const panel=document.createElement('section');
  panel.className='rally-room';
  function add(tag,label,style){
    const node=document.createElement(tag);
    node.textContent=label;
    if(style)node.className=style;
    panel.append(node);
    return node;
  }
  add('h2',ev.title);
  const clock=add('div',t('Conectando…'),'room-clock');
  clock.setAttribute('role','timer');
  const ready=add('button',t('Estoy listo'),'primary-button');
  ready.hidden=true;
  const leave=add('button',t('Salir de la sala'),'secondary-button');
  leave.onclick=loadChampionships;
  const hint=add('div','','room-hint');
  const roster=add('div','');
  list.replaceChildren(panel);
  function finish(){
    room.closed=true;
    if(ev.schedule?.length)return enterRace(ev);
    clearTimeout(room.poll);clearInterval(room.tick);
    clock.textContent=t('Hora de salida alcanzada');
    hint.textContent=t('La sala de prueba no inicia el juego ni consume intentos.');
    ready.hidden=true;
    roster.replaceChildren();
  }
  async function sync(op,value){
    if(activeRoom!==room||room.closed)return;
    clearTimeout(room.poll);
    ready.disabled=true;
    const sent=performance.now();
    try{
      const data=await api('/api/lobby',{event:ev.id,op,ready:value});
      if(activeRoom!==room||room.closed)return;
      const now=performance.now();
      const deadline=(now+sent)/2+Date.parse(data.starts_at)-Date.parse(data.server_now);
      if(!Number.isFinite(deadline)||now-sent>15000)throw Error();
      clearInterval(room.tick);
      function tick(){
        const s=Math.ceil((deadline-performance.now())/1000);
        if(s<=0)return finish();
        const digits=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
        const label=t('Salida en')+' '+digits;
        if(clock.textContent!==label)clock.textContent=label;
      }
      tick();
      if(room.closed)return;
      room.tick=setInterval(tick,250);
      const me=data.roster.find(p=>p.self);
      ready.hidden=!room.driver||!me;
      ready.disabled=false;
      ready.textContent=t(me?.ready?'Cancelar listo':'Estoy listo');
      ready.className=me?.ready?'secondary-button':'primary-button';
      ready.onclick=()=>sync('ready',!me?.ready);
      hint.textContent=data.roster.filter(p=>p.ready).length+'/'+data.roster.length+' '+t('listos')+' · '+
        t(room.driver?'Mantén esta sala abierta.':'Solo lectura');
      roster.replaceChildren(...data.roster.map(p=>{
        const row=document.createElement('div'),status=document.createElement('strong');
        row.className='room-pilot';
        status.textContent=t(p.ready?'Listo':p.online?'En sala':'Fuera de sala');
        status.className=p.ready?'ready':p.online?'online':'';
        row.append(p.name+' · '+p.car,status);
        return row;
      }));
    }catch(error){
      if(activeRoom!==room||room.closed)return;
      if(error.message==='closed')return finish();
      clearInterval(room.tick);
      ready.hidden=true;
      roster.replaceChildren();
      clock.textContent='—';
      if(['session','unavailable','forbidden','profile'].includes(error.message)){
        hint.textContent=t('Acceso a la sala no disponible.');
        return;
      }
      hint.textContent=t('Sin conexión. Reintentando…');
    }
    room.poll=setTimeout(()=>sync(room.driver?'presence':'lobby'),12000);
  }
  sync(room.driver?'presence':'lobby');
}
async function loadChampionships(){
  closeRoom();
  const sequence=++rallySequence;
  rallySession=championshipAccount();
  const list=$('rally-list');
  text('rally-web','Ver en la web');
  if(!state?.account?.name_chosen){
    list.textContent=t('Entra con Discord y elige tu nombre de piloto.');
    return;
  }
  list.textContent=t('Conectando…');
  try{
    const data=await api('/api/championships');
    if(sequence!==rallySequence||championshipAccount()!==rallySession)return;
    if(data.organizer)text('rally-web','Gestionar en la web');
    list.replaceChildren();
    if(!data.events.length)list.textContent=t('Aún no tienes inscripciones.');
    for(const ev of data.events){
      const section=document.createElement('section');
      section.className='page-intro';
      const status={pending:'Pendiente de aprobación',approved:'Plaza confirmada',rejected:'Solicitud rechazada'};
      const heading=document.createElement('h2');
      heading.textContent=ev.title;
      const line=document.createElement('p');
      line.textContent=[new Date(ev.starts_at).toLocaleString(AppI18n.language),
        ev.manage?t('Organizador'):'',ev.status?t(status[ev.status]):'',ev.car,
        ev.closed?t('Inscripciones cerradas'):''].filter(Boolean).join(' · ');
      const rules=document.createElement('p');
      rules.textContent=ev.rules;
      section.append(heading,line,rules);
      if(state?.practice && !state.installed_rallies && ev.status==="approved" && ev.rally_protocol===1){
        section.append(window.practiceUI.onlineButton(ev));
      }
      if(!ev.closed&&(ev.manage||ev.status==='approved')){
        const enter=document.createElement('button');
        enter.className='secondary-button';
        enter.textContent=t('Entrar en sala');
        enter.onclick=()=>enterRoom(ev);
        section.append(enter);
      }
      if(ev.schedule?.length&&(ev.manage||ev.status==='approved')){
        const stages=document.createElement('button');
        stages.className='primary-button';
        stages.textContent=AppI18n.language==='es'?'Tramos y tiempos':'Stages and times';
        stages.onclick=()=>enterRace(ev);
        section.append(stages);
      }
      list.append(section);
    }
  }catch{
    if(sequence===rallySequence)list.textContent=t('No se pudieron consultar las inscripciones.');
  }
}
$('rally-refresh').addEventListener('click',loadChampionships);
$('rally-web').addEventListener('click',()=>{
  if(window.chrome?.webview)window.chrome.webview.postMessage({action:'championships'});
  else window.open('https://acrsplits.online/#/championships','_blank','noopener,noreferrer');
});
window.addEventListener('focus',()=>{if(currentView==='championships'&&!activeRoom)loadChampionships();});
function historyTable(containerId, items, limit) {
  const container = $(containerId);
  const visible = limit ? items.slice(0,limit) : items;
  const signature = AppI18n.language+JSON.stringify(visible);
  if (container.dataset.signature === signature) return;
  container.dataset.signature = signature;
  container.replaceChildren();
  if (!visible.length) { const empty = document.createElement("p"); empty.className="empty-message"; empty.textContent="Tu próxima pasada empieza aquí. Abre la app antes de salir y completa un tramo."; empty.textContent=t(empty.textContent); container.append(empty); return; }
  const table = document.createElement("table"); table.className="history-table";
  const header = table.createTHead().insertRow();
  for (const label of ["Tramo / Coche", "Estado", "Tiempo total", "Penalización"]) { const th=document.createElement("th"); th.scope="col"; th.textContent=t(label); header.append(th); }
  const body = table.createTBody();
  for (const item of visible) {
    const row = body.insertRow(); row.className="history-row"; row.tabIndex=0; row.setAttribute("aria-label",`${item.stage}, ${formatTime(item.official_time_ms)}. ${t('Ver resultado')}`);
    const stage=row.insertCell(); stage.className="stage-cell";
    const name=document.createElement("strong"); name.textContent=item.stage;
    const country=document.createElement("span"); country.className="small-country"; country.textContent=t(item.country); name.append(country);
    const car=document.createElement("small"); car.textContent=item.car; stage.append(name,car);
    const badge=document.createElement("span"); badge.className="local-chip"; badge.textContent=t(item.publication_status==='pending'?'Pendiente':item.publication_status==='accepted'?'Publicada':item.publication_status==='rejected'?'Rechazada':'Local'); row.insertCell().append(badge);
    const time=row.insertCell(); time.className="time-cell"; time.textContent=formatTime(item.official_time_ms);
    const penalty=row.insertCell(); penalty.className="penalty-cell"; penalty.textContent=`+${(item.penalty_ms/1000).toLocaleString(AppI18n.language,{maximumFractionDigits:3})} s`;
    const select=()=>{selectedId=item.id;showView("session");render();}; row.addEventListener("click",select); row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();select();}});
  }
  container.append(table);
}
const statuses = {
  preparing:["Preparando la sesión","Esperando un guardado estable antes de capturar.","amber"],
  game_closed:["Lista para la siguiente salida","Abre ACR y carga un mapa mod. Nosotros esperamos aquí.",""],
  ready:["Lista para la siguiente salida","Detectamos el inicio y grabamos por ti.","green"],
  recording:["Grabando automáticamente","Concéntrate en el tramo. La pasada se guarda en este PC.","red"],
  waiting_result:["Esperando el resultado del juego","Si terminaste, sal de resultados para que ACR guarde el tiempo.","amber"],
  paused:["Captura en pausa","Activa la captura automática cuando quieras volver a correr.",""],
  attention:["Revisa la conexión con ACR","No se ha detenido ni modificado el juego.","amber"]
};
function render() {
  if (!state) return;
  if(AppI18n.language!==state.language)AppI18n.setLanguage(state.language);
  $("language-select").value=AppI18n.language;
  window.practiceUI?.refresh(state);
  $('export-button').hidden=!EXPORT_ENABLED;
  const items = state.history;
  const selected = items.find(item=>item.id===selectedId) || items[0];
  const running = state.live && ["recording","waiting_result"].includes(state.status);
  text("connection-label",state.connected?"ACR conectado":"Esperando ACR"); $("connection-dot").className="dot"+(state.connected?" green":"");
  $("auto-toggle").checked=state.auto_capture;

  text("player-name",state.account?.signed_in?state.account.name:t("Entrar con Discord"),false);
  const profileLabel=state.account?.signed_in?(state.account.name_chosen?(AppI18n.language==='es'?'Cerrar sesión de ':'Sign out of ')+state.account.name:'Elegir tu nombre de piloto'):'Entrar con Discord';
  document.querySelector('.profile').title=t(profileLabel);
  document.querySelector('.profile').setAttribute('aria-label',t(profileLabel));
  text("history-count",String(items.length));
  if (running) {
    text("hero-location","TRAMO ACTUAL · POR CONFIRMAR"); text("hero-stage",state.live.track_label.replace(/^\[MOD\]\s*/,""),false); text("hero-car",state.live.car,false);
    text("result-heading",state.status==="recording"?"EN TRAMO":"RELOJ DETENIDO");
    text("main-timer",formatTime(state.live.clock_ms)); text("raw-time",formatTime(state.live.clock_ms)); text("penalty-time","Pendiente"); text("total-time","Pendiente");
    text("action-note",state.start_observed?"Inicio registrado. Esperaremos el resultado oficial del juego.":"Captura parcial: la aplicación no vio el inicio de esta pasada.");
    $("result-source").hidden=true; $("publish-button").disabled=true; $("export-button").disabled=true;
  } else {
    text("hero-location",selected?`${t(selected.country).toLocaleUpperCase(AppI18n.language)} · ${t("MAPA MOD")}`:"TUS MAPAS. TUS TIEMPOS.");
    text("hero-stage",selected?.stage || t("Listos para la salida"),false); text("hero-car",selected?.car || t("Abre Assetto Corsa Rally y carga un mapa mod"),false);
    text("result-heading","ÚLTIMA PASADA"); text("main-timer",formatTime(selected?.official_time_ms)); text("raw-time",formatTime(selected?.raw_time_ms));
    text("penalty-time",selected?"+"+formatTime(selected.penalty_ms):"—"); text("total-time",formatTime(selected?.official_time_ms));
    text("action-note",selected?.publication_status==='accepted'?"Publicado automáticamente tras comprobar la trazada y los tiempos.":selected?.publication_status==='pending'?(validationReasons[selected.validation_reason]||"Pendiente de comprobación automática."):selected?"Guardado en este PC. Tú decides qué compartes.":"Abre la app antes de salir. La captura empieza automáticamente.");
    $("result-source").hidden=!selected; $("publish-button").disabled=!selected||publishing; $("export-button").disabled=!selected;
  }
  text("result-local",running?"Guardando en este PC":"Guardado local");
  const [title,description,color] = statuses[state.status] || statuses.attention;
  const rallyIdle=state.practice && currentView==="practice" && state.status==="game_closed" && !state.error;
  if(!rallyIdle || !state.installed_rallies)text("status-title",title);
  if(rallyIdle && state.installed_rallies){
    const es=AppI18n.language==="es";
    const finished=!!document.querySelector(".finish-board");
    text("status-title",finished?(es?"Rally terminado":"Rally complete"):"ACR Splits",false);
    text("status-description",finished?(es?"Clasificación provisional":"Provisional leaderboard"):
      (es?"Las horas se muestran en tu zona horaria.":"Times shown in your local time zone."),false);
  }else if(rallyIdle){
    text("status-description",AppI18n.language==="es"
      ? "Usa la pantalla de Rallies para iniciar ACR con tu coche y tus tramos."
      : "Launch ACR from Rallies to load your car and stages.",false);
  }else text("status-description",state.error || description);
  $("status-dot").className="dot"+(color?" "+color:"");
  historyTable("recent-history",items,2);

  const search=$("history-search").value.toLocaleLowerCase(AppI18n.language);
  historyTable("all-history",items.filter(item=>`${item.stage} ${item.car} ${item.country}`.toLocaleLowerCase(AppI18n.language).includes(search)));
  text("history-summary",`${items.length} ${items.length===1?t("pasada guardada"):t("pasadas guardadas")}`);
  if(currentView==='championships'&&rallySession!==championshipAccount())loadChampionships();
  if(!state.account?.signed_in)accountChecked=false;
  else if(!accountChecked&&!accountLoading)loadAccount();
}
async function loadAccount(){
  accountLoading=true;
  try{
    const profile=await api('/api/account');accountChecked=true;
    if(profile.name_chosen){text('player-name',profile.name,false);api('/api/sync',{}).then(refresh).catch(error=>toast(error.message));}
    else if(!$('publish-dialog').open&&!$('name-dialog').open)$('name-dialog').showModal();
  }catch(error){accountChecked=true;toast('No se pudo comprobar tu nombre. Pulsa tu perfil para reintentar.');}
  finally{accountLoading=false;}
}
async function refresh() { try {state=await api("/api/state");render();}catch(error){text("connection-label","App desconectada");text("status-title","No se pudo conectar con la app");text("status-description","Cierra y vuelve a abrir ACR Splits.");} }
async function setAuto(enabled) { try {await api("/api/auto",{enabled});await refresh();toast(enabled?"Captura automática activada":"Captura en pausa. Tus pasadas guardadas se conservan.");}catch(error){toast(error.message);await refresh();} }
let previousView="session";
function toggleCompact() {
  if(!compact) previousView=currentView;
  compact=!compact;document.body.classList.toggle("compact",compact);showView(compact?"session":previousView);
  window.chrome?.webview?.postMessage({action:"compact",enabled:compact});
}
document.querySelectorAll("[data-view]").forEach(node=>node.addEventListener("click",()=>showView(node.dataset.view)));
document.querySelector(".brand").addEventListener("click",event=>{event.preventDefault();showView(state?.practice?"practice":"session");});
$("auto-toggle").addEventListener("change",event=>setAuto(event.target.checked));

$("history-search").addEventListener("input",render);
$("compact-button").addEventListener("click",toggleCompact);
$("publish-button").addEventListener("click",()=>{
  const result=state?.history.find(item=>item.id===selectedId)||state?.history[0];if(!result)return;
  if(!result.can_publish){toast('Esta pasada no conserva una captura completa desde la salida. Haz un nuevo intento con la app abierta.');return;}
  if(!state.account?.signed_in){toast('Pulsa Entrar con Discord arriba a la derecha antes de enviar.');return;}
  if(!state.account?.name_chosen){$('name-dialog').showModal();return;}
  if(result.publication_status){
    if(result.publication_status==='pending'){toast(validationReasons[result.validation_reason]||'Comprobando el envío…');api('/api/sync',{}).then(refresh).catch(error=>toast(error.message));}
    else toast('Esta pasada ya está publicada.');return;
  }
  publishId=result.id;$('publish-dialog').showModal();
});
$("dialog-ok").addEventListener("click",async()=>{
  if(publishing||!publishId)return;
  publishing=true;$('dialog-ok').disabled=true;text('dialog-ok','Enviando…');
  try{const result=await api('/api/publish',{id:publishId});$('publish-dialog').close();toast(result.status==='accepted'?'Pasada validada y publicada automáticamente.':validationReasons[result.validation?.reason]||'La pasada necesita revisión.');await refresh();}
  catch(error){toast(error.message);}
  finally{publishing=false;$('dialog-ok').disabled=false;text('dialog-ok','Enviar pasada');render();}
});document.querySelector(".dialog-close").addEventListener("click",()=>$("publish-dialog").close());
$("export-button").addEventListener("click",()=>{
  if(!EXPORT_ENABLED)return;
  const result=state?.history.find(item=>item.id===selectedId)||state?.history[0];if(!result)return;
  if(window.chrome?.webview){window.chrome.webview.postMessage({action:"export",result});return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="ACR-MOD-RECORDS-resultado.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$("exit-button").addEventListener("click",()=>{if(window.chrome?.webview)window.chrome.webview.postMessage({action:"close"});else api("/api/shutdown",{}).then(()=>toast("Aplicación cerrada. Puedes cerrar esta ventana.")).catch(error=>toast(error.message));});
window.chrome?.webview?.addEventListener("message",event=>{if(event.data?.action==="exported")toast("Resultado exportado en tu PC.");});
const profile=document.querySelector('.profile');
profile.tabIndex=0;profile.setAttribute('role','button');profile.style.cursor='pointer';
async function accountAction(){
  try{
    if(state?.account?.signed_in){
      if(!state.account.name_chosen){accountChecked=false;await loadAccount();return;}
      await api('/api/auth/logout',{});await refresh();toast('Sesión cerrada en este PC.');return;
    }
    const result=await api('/api/auth/start',{});
    if(window.chrome?.webview)window.chrome.webview.postMessage({action:'login',url:result.url});
    else location.assign(result.url);
    toast('Completa el acceso en tu navegador y vuelve a la app.');
  }catch(error){toast(error.message);}
}
profile.addEventListener('click',accountAction);
profile.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();accountAction();}});
$('name-dialog').querySelector('.name-close').addEventListener('click',()=>$('name-dialog').close());
$('name-logout').addEventListener('click',async()=>{
  if($('save-name').disabled)return;
  try{await api('/api/auth/logout',{});$('name-dialog').close();await refresh();toast('Sesión cerrada en este PC.');}
  catch(error){text('name-error',error.message);}
});
$('pilot-name').addEventListener('input',()=>{$('name-confirm').checked=false;text('name-error','');});
$('name-form').addEventListener('submit',async event=>{
  event.preventDefault();if(!$('name-form').reportValidity())return;
  $('save-name').disabled=true;text('name-error','');
  $('pilot-name').disabled=true;$('name-confirm').disabled=true;
  try{
    const profile=await api('/api/account',{name:$('pilot-name').value});
    $('name-dialog').close();text('player-name',profile.name,false);await refresh();toast((AppI18n.language==='es'?'Nombre de piloto guardado: ':'Pilot name saved: ')+profile.name);
  }catch(error){text('name-error',error.message);}
  finally{$('save-name').disabled=false;$('pilot-name').disabled=false;$('name-confirm').disabled=false;}
});
AppI18n.translateStatic();
$('language-select').addEventListener('change',async event=>{
  const language=event.target.value;
  try{await api('/api/language',{language});if(state)state.language=language;AppI18n.setLanguage(language);window.chrome?.webview?.postMessage({action:'language',language});render();}
  catch(error){toast(error.message);event.target.value=AppI18n.language;}
});
refresh();setInterval(refresh,750);


