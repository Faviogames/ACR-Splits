"use strict";
// Local rehearsals stay private. Online participation starts from an approved championship.
window.practiceUI = (() => {
  const root = $("view-practice");
  const tx = (en, es) => AppI18n.language === "es" ? es : en;
  const request = (op, args = {}) => api("/api/practice", {op, ...args});
  let organizer = false, editing = false, busy = false, initialized = false;
  let installed=false;
  let selected = "", session = "", snapshot = "", serial = 0, cache = null, draft;
  const options = {
    launching:["Launching","Abriendo"], ready:["Service park","Asistencia"],
    staged:["Next stage","Siguiente tramo"],
    driving:["Driving","En pista"], interrupted:["Retired","Retirado"],
    morning:["Morning","Mañana"], noon:["Noon","Mediodía"], evening:["Evening","Tarde"],
    night:["Night","Noche"], clear:["Clear","Despejado"], lightclouds:["Light clouds","Pocas nubes"],
    heavyclouds:["Heavy clouds","Muy nublado"], lightfog:["Light fog","Neblina"],
    heavyfog:["Heavy fog","Niebla densa"], lightrain:["Light rain","Lluvia ligera"],
    heavyrain:["Heavy rain","Lluvia intensa"], storm:["Storm","Tormenta"],
    lightsnow:["Light snow","Nevada ligera"], heavysnow:["Heavy snow","Nevada intensa"],
    blizzard:["Blizzard","Ventisca"]
  };
  const label = key => options[key] ? tx(...options[key]) : key;
  const ss = i => tx("SS","TC")+String(i+1).padStart(2,"0");
  const stageName = (id, name) => id === "ContourLidar8c25e502748dFullForward"
      ? "Gold Hill Small · 69 m" : name.replace(/ \(Forward\)$/, "");
  function node(tag, cls, text) {
    const n = document.createElement(tag);
    n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function button(title, handler, cls = "primary-button") {
    const b = node("button", cls, title);
    b.type = "button";
    b.onclick = handler;
    return b;
  }
  function field(title, input) {
    const n = node("label", "pr-field", title);
    n.append(input);
    return n;
  }
  function picker(list, value, changed) {
    const select = node("select", "");
    for (const item of list) {
      const opt = typeof item === "string" ? {id:item, name:label(item)} : item;
      select.add(new Option(opt.name, opt.id));
    }
    select.value = value;
    select.onchange = () => changed(select.value);
    return select;
  }
  function heading(title, subtitle, online=false) {
    const top = node("div","pr-top"), intro = node("div","page-intro");
    const kicker = node("div","eyebrow");
    if(!installed)kicker.append(node("span","slashes","//"), "ACR SPLITS   ·   "+(online ? tx("CHAMPIONSHIP","CAMPEONATO") : tx("LOCAL PRACTICE","ENSAYO LOCAL")));
    intro.append(kicker,node("h1","",title), node("p","",subtitle));
    top.append(intro);
    root.replaceChildren(top);
    const info = node("div","pr-notice");
    info.setAttribute("role","status");
    info.hidden = true;
    root.append(info);
    return top;
  }
  function message(text, error = false) {
    let info = root.querySelector(".pr-notice");
    if (!info) { heading("Rallies",""); info = root.querySelector(".pr-notice"); }
    info.hidden = !text;
    info.classList.toggle("pr-error", error);
    info.textContent = text;
  }
  function failure(code) {
    const messages = {
      server:["No confirmation from ACR Splits. Check your approved entry, event window and connection.","Sin confirmación de ACR Splits. Comprueba tu inscripción, las fechas y la conexión."],
      login:["Sign in with Discord and choose a pilot name to continue.","Inicia sesión con Discord y elige un nombre de piloto."],
      launcher:["Repair ACR Splits with the latest installer.","Repara ACR Splits con el instalador más reciente."],
      adapter:["Close ACR and choose Prepare rally to set up the add-on.","Cierra ACR y elige Preparar rally para configurar el complemento."],
      no_stages:["No installed Contour stages were found.","No se encontraron etapas de Contour instaladas."],
      capture:["Check your ACR profile and timing settings before starting.","Comprueba tu perfil de ACR y el cronometraje antes de iniciar."],
      upgrade:["Update ACR Splits and prepare the rally again.","Actualiza ACR Splits y vuelve a preparar el rally."],
      close_game:["Close ACR before starting the next stage.","Cierra ACR antes de iniciar la siguiente etapa."],
      steam:["Open Steam and check your login before spending your start.","Abre Steam y comprueba tu sesión antes de gastar tu salida."],
      window:["Outside the rally window. Check the start and closing times.","Fuera de plazo. Comprueba la salida y el cierre."],
      refresh_entry:["Your car changed. Return to All rallies and prepare again.","Cambió tu coche. Vuelve a Todos los rallies y prepara el rally de nuevo."],
      mismatch:["The stage or settings changed. Check the installation.","La etapa o sus condiciones cambiaron. Revisa la instalación."],
      wetness:["Raise the starting wetness for the selected weather.","Aumenta la humedad inicial para ese clima."],
      busy:["Another stage is still active.","Hay otra etapa activa."],
      locked:["This stage is locked or already attempted.","Este tramo está bloqueado o ya se intentó."],
      interrupted:["Launch not confirmed. The attempt was reserved.","Salida sin confirmar. El intento quedó reservado."],
      forbidden:["Only organizers can create a rally.","Solo los organizadores pueden crear un rally."]
    };
    message(tx(...(messages[code] || ["Check your selections and try again.","Revisa las opciones e inténtalo de nuevo."])), true);
  }
  async function perform(title, job) {
    if (busy) return;
    const current = ++serial;
    busy = true;
    root.inert = true;
    message(title);
    try {
      await job();
      if (current === serial && !editing) await update(true);
    } catch (err) {
      if (!editing) await update(true);
      failure(err.message);
    } finally {
      root.inert = false;
      busy = false;
    }
  }
  function defaultRow(i) {
    const ids = ["8c25e502748d", "83d59aac2cc7", "50fc9107d53d"];
    const available = cache.stages;
    const stage = available.find(s => s.id === "ContourLidar"+ids[i]+"FullForward") ||
      available.find(s => !draft.stages.some(r => r.stage === s.id)) || available[0];
    const weather = ["clear","lightrain","heavyclouds"][i%3];
    return {stage:stage.id, time_of_day:["morning","noon","evening"][i%3],
      weather:stage.weather.includes(weather) ? weather : stage.weather[0],
      wetness_percent:[0,50,75][i%3], snow_percent:0};
  }
  async function create() {
    await perform(tx("Reading installed stages…","Leyendo etapas instaladas…"), async () => {
      cache = await request("catalog");
      draft = {title:"Christmas Rally", car:cache.cars.find(c=>c.id==="SkodaFabiaRSRally2")?.id || cache.cars[0].id, stages:[]};
      for (let i=0; i<Math.min(3, cache.stages.length); i++) draft.stages.push(defaultRow(i));
      editing = true;
      editor();
    });
  }
  function percent(row, key, min, disabled) {
    const input = node("input","");
    input.type = "number";
    input.min = min;
    input.max = 100;
    input.value = row[key];
    input.disabled = disabled;
    input.required = true;
    input.oninput = () => { row[key] = input.valueAsNumber; };
    return input;
  }
  function editor() {
    const top = heading(tx("Create a rally","Crear un rally"),
      tx("Organizer · Set one car and the starting conditions for each stage.",
         "Organizador · Elige un coche y las condiciones iniciales de cada tramo."));
    top.append(button(tx("Cancel","Cancelar"), () => { editing = false; update(true); }, "secondary-button"));
    const form = node("form","pr-form");
    const name = node("input","");
    name.maxLength = 64; name.required = true;
    name.value = draft.title;
    name.oninput = () => {draft.title = name.value;};
    const basic = node("div","pr-basics");
    basic.append(field(tx("Rally name","Nombre del rally"),name),
                 field(tx("Car for all stages","Coche para todos los tramos"),picker(cache.cars,draft.car,v=>draft.car=v)));
    form.append(basic);
    draft.stages.forEach((row, i) => {
      const stage = cache.stages.find(s => s.id === row.stage);
      const box = node("fieldset","pr-edit");
      box.append(node("legend","",ss(i)));
      const roads = cache.stages.map(s => ({id:s.id, name:stageName(s.id,s.name)}));
      box.append(
        field(tx("Stage","Tramo"),picker(roads,row.stage,v=>{
          row.stage = v;
          const s = cache.stages.find(x=>x.id===v);
          if (!s.weather.includes(row.weather)) row.weather = s.weather[0];
          if (!s.snow) row.snow_percent = 0;
          editor();
        })),
        field(tx("Time","Hora"),picker(cache.times,row.time_of_day,v=>row.time_of_day=v)),
        field(tx("Weather","Clima"),picker(stage.weather,row.weather,v=>{
          row.weather = v;
          row.wetness_percent = Math.max(cache.minimum[v]||0,row.wetness_percent||0);
          editor();
        })),
        field(tx("Wet %","Agua %"),percent(row,"wetness_percent",cache.minimum[row.weather]||0,false)),
        field(tx("Snow %","Nieve %"),percent(row,"snow_percent",0,!stage.snow)));
      const remove = button("×",()=>{draft.stages.splice(i,1);editor();},"pr-remove");
      remove.setAttribute("aria-label",tx("Remove ","Quitar ")+ss(i));
      remove.disabled = draft.stages.length===1;
      box.append(remove);
      form.append(box);
    });
    const actions = node("div","pr-actions");
    const add = button(tx("+ Add stage","+ Añadir tramo"),()=>{draft.stages.push(defaultRow(draft.stages.length));editor();},"secondary-button");
    add.disabled = draft.stages.length>=12;
    const submit = node("button","primary-button",tx("Create rally","Crear rally"));
    submit.type = "submit";
    actions.append(add,submit);
    form.append(actions,node("p","pr-caption",tx(
      "The route locks on creation. Times resolve to each stage’s local clock. Results stay on this PC.",
      "El recorrido queda fijo al crear el rally. La hora depende del tramo. Los resultados se guardan en este PC.")));
    form.onsubmit = e => {
      e.preventDefault();
      perform(tx("Checking every stage…","Verificando los tramos…"),async()=>{
        selected = (await request("create",draft)).event;
        editing = false;
        window.scrollTo(0,0);
      });
    };
    root.append(form);
    if (!cache.adapter) failure("adapter");
  }
  function resultsDialog(title) {
    const box = node("dialog","");
    const content = node("div","");
    box.append(node("h2","",title),content,
      button(tx("Close","Cerrar"),()=>box.close(),"secondary-button"));
    box.onclose=()=>box.remove();
    document.body.append(box);
    box.showModal();
    return {box,content};
  }
  async function publishCalendar(event) {
    const {box,content}=resultsDialog(tx("Publish calendar","Publicar calendario"));
    content.textContent=tx("Looking for your championships…","Buscando tus campeonatos…");
    try {
      const data=await api("/api/championships");
      const events=data.events.filter(e=>e.manage);
      if(!events.length){
        content.textContent=tx("Create a single-car championship on ACR Splits first.",
          "Primero crea un campeonato de un solo coche en ACR Splits.");
        return;
      }
      const choice=picker(events.map(e=>({id:e.id,name:e.title+" · "+new Date(e.starts_at).toLocaleString()})),
        events[0].id,()=>{confirmBox.checked=false;});
      const confirmBox=node("input","");
      confirmBox.type="checkbox";
      const consent=node("label","");
      consent.append(confirmBox,tx(" Lock this calendar for seven days of scoring from the championship start. This cannot be edited.",
        " Fijar este recorrido para siete días de competición desde el inicio del campeonato. No se podrá modificar."));
      const error=node("p","pr-error");
      const submit=button(tx("Publish","Publicar"),async()=>{
        if(!confirmBox.checked)return;
        submit.disabled=true;
        choice.disabled=true;
        try{
          await request("publish_native",{event:event.id,championship:choice.value});
          box.close();
          message(tx("Calendar published. Approved drivers can open Online rallies.",
            "Calendario publicado. Los pilotos aprobados pueden entrar en Rallies en línea."));
        }catch{
          error.textContent=tx("Check the event owner, single car, installed stages and any previous calendar.",
            "Comprueba el organizador, el coche único, los tramos instalados y si ya existe un calendario.");
          submit.disabled=false;
          choice.disabled=false;
        }
      });
      content.replaceChildren(node("p","",event.title+" · "+event.stages.length+" SS · "+event.stages[0].car_name),
        field(tx("Your championship","Tu campeonato"),choice),consent,error,submit);
    }catch{
      content.textContent=tx("Could not load championships.","No se pudieron cargar los campeonatos.");
    }
  }
  // Show approved web registrations on this PC without importing or reserving them.
  async function upcoming(container, data) {
    try {
      const {events}=await request("invited_events");
      if(!container.isConnected || championshipAccount()!==session)return;
      const rows=[];
      for(const ev of events){
        if(ev.started || Date.parse(ev.closes_at)<=Date.now()) continue;
        const local=data.events.find(x=>x.championship===ev.id);
        if(local && local.stages[0].car_name===ev.car)continue;
        const row=node("div","pr-actions");
        row.append(node("strong","",ev.title),node("span","pr-caption",
          ev.car+" · "+tx("Closes ","Cierre ")+new Date(ev.closes_at).toLocaleString(AppI18n.language)),onlineButton(ev));
        rows.push(row);
      }
      container.replaceChildren(...rows);
      container.hidden=!rows.length;
    } catch {
      container.replaceChildren(node("p","pr-caption",tx(
        "Unable to refresh invitations. Open Online rallies to retry.",
        "No se pudieron actualizar las invitaciones. Abre Rallies en línea para reintentar.")));
      container.hidden=false;
    }
  }
  async function nativeList() {
    const {box,content}=resultsDialog(tx("Online Rally Weekends","Rallies en línea"));
    content.textContent=tx("Checking your entries…","Consultando tus inscripciones…");
    try {
      const [fresh,legacy]=await Promise.allSettled([request("invited_events"),installed?Promise.resolve({events:[]}):request("native_events")]);
      if(fresh.status==="rejected" && (installed || legacy.status==="rejected")) throw Error("server");
      const list={events:[...(fresh.value?.events||[]),...(legacy.value?.events||[])]};
      content.textContent=list.events.length ? "" : tx("No approved seats yet.","Aún no tienes plazas confirmadas.");
      if(fresh.status==="rejected") content.append(node("p","pr-error",tx(
        "Invitation service unavailable. Only older calendars can be shown.",
        "Servicio de invitaciones no disponible. Solo se muestran calendarios anteriores.")));
      for(const ev of list.events){
        const row=node("div","pr-actions");
        const label=node("div","");
        label.append(node("strong","",ev.title),node("p","pr-caption",
          ev.car+" · "+new Date(ev.starts_at).toLocaleString(AppI18n.language)+" – "+
          new Date(ev.closes_at).toLocaleString(AppI18n.language)));
        if(ev.category)label.append(node("p","pr-caption",ev.category+" · "+
          (ev.incident?"DNF":ev.finished?tx("Finished","Finalizado"):ev.started?tx("Attempt spent","Intento consumido"):tx("One attempt","Un intento"))));
        row.append(label,onlineButton(ev,box));
        content.append(row);
      }
    } catch {
      content.textContent=tx("Native scoring unavailable. Check the server deployment and your Discord session.",
                             "Cronometraje nativo no disponible. Revisa el servidor y tu sesión de Discord.");
    }
  }
  // Reuse this board after the finish and in the calendar dialog.
  function resultsBoard(parent,id,ev) {
    const account=championshipAccount();
    const head=node("div","directory-bar");
    const title=node("h2","",tx("Leaderboard","Clasificación"));
    const count=node("span","result-count");
    const summary=node("span","pr-caption",tx("Provisional · Penalties included","Provisional · Incluye penalizaciones"));
    const jump=button("",()=>centerDriver(true),"jump-result");
    jump.title=tx("Show my row","Ver mi fila");
    jump.hidden=true;
    const refresh=button(tx("Refresh","Actualizar"),load,"secondary-button");
    head.append(title,count,summary,jump,refresh);
    const content=node("div","results-content");
    content.tabIndex=0;
    content.setAttribute("role","region");
    content.setAttribute("aria-label",title.textContent);
    const status=node("p","pr-caption",tx("Loading…","Cargando…"));
    status.setAttribute("role","status");
    parent.append(head,status,content);

    let previous="", centered=false;
    // Show the visible range even on systems that hide the scrollbar.
    function updateRange() {
      const body=content.querySelector("tbody");
      if(!body)return;
      const start=content.scrollTop+content.querySelector("thead").offsetHeight;
      const end=content.scrollTop+content.clientHeight;
      const drivers=body.querySelectorAll(".driver-row");
      let first, last;
      for(const [i,row] of drivers.entries()){
        if(row.offsetTop>=end)break;
        if(rowBottom(row)>start){
          first??=i+1;
          last=i+1;
        }
      }
      count.textContent=first && (first>1 || last<drivers.length)
        ? first+"–"+last+" / "+drivers.length : String(drivers.length);
    }
    function rowBottom(row) {
      const next=row.nextElementSibling;
      return row.offsetTop+row.offsetHeight+(next?.matches(".split-row")?next.offsetHeight:0);
    }
    content.addEventListener("scroll",updateRange,{passive:true});
    new ResizeObserver(updateRange).observe(content);
    function centerDriver(focus) {
      const row=content.querySelector(".my-result");
      if(!row)return;
      const header=content.querySelector("thead").offsetHeight;
      const above=Math.floor((content.clientHeight-header-row.offsetHeight)/(2*row.offsetHeight));
      content.scrollTop=row.offsetTop-header-above*row.offsetHeight;
      if(focus)content.focus({preventScroll:true});
      centered=true;
    }
    function stageDetails(driver) {
      const details=node("div","stage-breakdown");
      details.append(node("strong","",[driver.name,driver.car_name].filter(Boolean).join(" · ")));
      for(const [index,stage] of (driver.stages||[]).entries()){
        const split=node("div","");
        split.append(node("b","",ss((stage.ss||index+1)-1)),node("span","",formatTime(stage.total_ms)));
        if(stage.penalty_ms>0)split.append(node("small","",
          tx("Includes +","Incluye +")+formatTime(stage.penalty_ms)+tx(" penalty"," de penalización")));
        details.append(split);
      }
      if(!driver.stages?.length)details.append(node("span","",tx("Stage times unavailable","Sin tiempos por tramo")));
      return details;
    }
    function renderRows(rows) {
      // Anchor to the first visible competitor when the order changes. Never
      // send the reader back to their own result on every 30-second refresh.
      const top=content.scrollTop;
      const start=top+(content.querySelector("thead")?.offsetHeight||0);
      const visible=[...content.querySelectorAll(".driver-row")].find(row=>rowBottom(row)>start);
      const offset=visible ? visible.offsetTop-top : 0;
      const expanded=new Set([...content.querySelectorAll('[aria-expanded="true"]')].map(b=>b.closest("tr").dataset.driver));
      const focused=content.contains(document.activeElement) ? document.activeElement.closest("tr")?.dataset.driver : null;
      const table=node("table","results-table");
      table.setAttribute("aria-label",title.textContent);
      const header=table.createTHead().insertRow();
      for(const text of ["#",tx("Driver","Piloto"),tx("Car","Coche"),"Total",tx("Gap","Diferencia")]){
        const cell=node("th","",text);
        cell.scope="col";
        header.append(cell);
      }
      const body=table.createTBody();
      const first=rows[0]?.total_ms;
      let anchor,refocus;
      jump.hidden=true;
      count.textContent=String(rows.length);
      for(const driver of rows){
        const tr=body.insertRow();
        const key=String(driver.pilot_id||driver.name);
        tr.dataset.driver=key;
        if(key===visible?.dataset.driver)anchor=tr;
        const mine=driver.pilot_id ? driver.pilot_id===state.account.id : driver.name===state.account.name;
        const total=formatTime(driver.total_ms);
        const gap=driver.total_ms===first?"—":"+"+formatTime(driver.total_ms-first);
        tr.className=mine?"driver-row my-result":"driver-row";
        if(mine){
          jump.hidden=false;
          jump.textContent=tx("You","Tú")+" · P"+driver.place+" · "+total+(gap==="—"?"":" · "+gap);
        }
        tr.insertCell().textContent=driver.place;
        const name=tr.insertCell();
        const toggle=button(driver.name+(mine?tx(" · You"," · Tú"):""),()=>expand(!extra.parentNode),"driver-name");
        name.append(toggle);
        if(key===focused)refocus=toggle;
        const car=tr.insertCell();
        car.textContent=driver.car_name||"—";
        car.title=car.textContent;
        tr.insertCell().textContent=total;
        tr.insertCell().textContent=gap;

        const extra=node("tr","split-row");
        const detail=extra.insertCell();
        detail.colSpan=5;
        function expand(open) {
          toggle.setAttribute("aria-expanded",String(open));
          if(open){
            if(!detail.firstChild)detail.append(stageDetails(driver));
            tr.after(extra);
          } else extra.remove();
          if(tr.isConnected)updateRange();
        }
        expand(expanded.has(key));
        tr.onclick=e=>{if(!toggle.contains(e.target))toggle.click();};
      }
      content.replaceChildren(...(rows.length?[table]:[]));
      if(!centered && top===0)centerDriver(false);
      else content.scrollTop=anchor && top>0 ? anchor.offsetTop-offset : top;
      refocus?.focus({preventScroll:true});
      updateRange();
    }
    async function load() {
      if(refresh.disabled || !parent.isConnected || account!==championshipAccount())return;
      refresh.disabled=true;
      try {
        const data=await (ev ? request("invitation",{code:ev.code}) : request("standings",{event:id}));
        if(!parent.isConnected || account!==championshipAccount())return;
        if(ev && data.event!==ev.id)throw Error();
        const rows=data.standings;
        if(!Array.isArray(rows))throw Error();
        const key=JSON.stringify(rows);
        status.textContent=rows.length?"":tx("No finishers yet.","Aún no hay llegadas.");
        if(key!==previous)renderRows(rows);
        previous=key;
      } catch {
        status.textContent=tx("Could not refresh results. Check your connection and try again.",
          "No se pudo actualizar la clasificación. Comprueba tu conexión y vuelve a intentarlo.");
      } finally { refresh.disabled=false; }
    }
    load();
    const timer=setInterval(()=>{
      if(!parent.isConnected || account!==championshipAccount() || (parent.closest("dialog") && !parent.closest("dialog").open)){
        clearInterval(timer);
      } else if(!document.hidden && currentView==="practice") load();
    },30000);
  }
  function standings(id,ev) {
    const {box,content}=resultsDialog(ev?.title || tx("Rally results","Resultados del rally"));
    box.classList.add("results-dialog");
    resultsBoard(content,id,ev);
  }
  function readiness(info, enter, ev) {
    const checks=node("div","pr-checklist");
    checks.setAttribute("aria-live","polite");
    const retry=button(tx("Check again","Comprobar de nuevo"),verify,"secondary-button");
    info.after(checks,retry);
    function afterSetup({data}){
      if(data?.action!=="rallySetup")return;
      retry.disabled=false;
      if(data.status==="failed"){
        checks.textContent=tx("Setup could not finish. Close ACR, check folder permissions and try again.",
          "No se pudo completar la instalación. Cierra ACR, revisa los permisos de la carpeta e inténtalo otra vez.");
      } else verify();
    }
    const host=window.chrome?.webview;
    host?.addEventListener?.("message",afterSetup);
    info.closest("dialog").addEventListener("close",()=>host?.removeEventListener?.("message",afterSetup),{once:true});
    async function verify(){
      enter.disabled=true;
      retry.hidden=true;
      checks.textContent=tx("Checking ACR, car and stages…","Comprobando ACR, coche y tramos…");
      const line=(ok,name)=>{
        const row=node("div","");
        row.append(node("span","",name),node("strong",ok?"pr-ok":"pr-error",ok?tx("Ready","Listo"):tx("Missing","Falta")));
        checks.append(row);
      };
      try {
        const r=await request("check_invitation",{event:ev.id});
        checks.replaceChildren();
        line(r.adapter,tx("Rally add-on","Complemento de rally"));
        line(r.car_ready,r.car);
        for(const s of r.roads)line(s.installed,stageName(s.id,s.name));
        if(r.ready){
          checks.append(node("strong","verified",tx("Verified calendar · ACR ","Calendario verificado · ACR ")+r.build));
          enter.disabled=false;
          // Importing the verified route is reversible and never reserves a start.
          if(installed && info.closest("dialog")?.open){retry.hidden=true;enter.click();}
        } else {
          const hint=(en,es)=>checks.append(node("p","",tx(en,es)));
          if(installed && ["install","update"].includes(r.setup)){
            hint("Close ACR, then review the included add-on. This does not use your start.",
                 "Cierra ACR y revisa el complemento incluido. No consume tu salida.");
            const setup=button(r.setup==="install"?tx("Set up rally add-on","Configurar complemento"):
              tx("Update rally add-on","Actualizar complemento"),()=>{
              setup.disabled=retry.disabled=true;
              window.chrome.webview.postMessage({action:"setupRally"});
            });
            checks.append(setup);
          } else if(!r.adapter){
            hint("An existing or incomplete add-on blocks setup. Check your UE4SS installation. No files were replaced.",
                 "Un complemento existente o incompleto bloquea la instalación. Revisa UE4SS. No se reemplazó ningún archivo.");
          }
          if(!r.car_ready)hint("Verify the game files in Steam.","Verifica los archivos del juego en Steam.");
          if(r.roads.some(s=>!s.installed))hint("Install the missing Contour stages with ACR closed, then check again.",
              "Instala los tramos de Contour que faltan con ACR cerrado y vuelve a comprobar.");
          if(r.error)hint("Check stage versions and ACR build "+r.build+".","Revisa los tramos y la versión de ACR "+r.build+".");
        }
      } catch (error) {
        const errors={
          game:tx("ACR was not found. Install Assetto Corsa Rally in a Steam library and open Steam.",
                  "No se encontró ACR. Instala Assetto Corsa Rally en una biblioteca de Steam y abre Steam."),
          build:tx("Unsupported ACR build. Check for updates to ACR and ACR Splits.",
                   "Versión de ACR incompatible. Busca actualizaciones de ACR y ACR Splits."),
          launcher:tx("The built-in launcher could not run. Repair ACR Splits using the latest installer.",
                      "No se pudo iniciar el lanzador integrado. Repara ACR Splits con el último instalador."),
          locked:tx("You already used this start.","Ya usaste esta salida."),
          login:tx("Sign in again with your Discord account.","Vuelve a iniciar sesión con Discord.")
        };
        checks.textContent=errors[error.message]||tx("Check your connection and reopen the rally.",
          "Comprueba tu conexión y vuelve a abrir el rally.");
      }
      retry.hidden=!enter.disabled || (installed && !!checks.querySelector(".verified"));
    }
    verify();
  }
  function onlineButton(ev, nativeBox=null) {
    return button(ev.version===3?(ev.started?tx("View entry","Ver inscripción"):tx("Prepare rally","Preparar rally")):
      tx("Race online","Correr en línea"),()=>{
      const dialog=node("dialog","");
      dialog.className="rally-check";
      const info=node("div","",nativeBox || ev.version===3 ? tx(
        "ACR Splits receives stage, car and result IDs, times and penalties. Other drivers can see your name and times. Submit before closing.",
        "ACR Splits recibe los identificadores del tramo, coche y resultado, tiempos y penalizaciones. Los pilotos aprobados ven tu nombre y tus tiempos. Envía antes del cierre.") : tx(
        "Each launch uses your only attempt. ACR Splits will receive your times and compact route samples. Completed entries appear on the website with your pilot name.",
        "Cada salida consume tu único intento. ACR Splits recibirá tus tiempos y muestras de la ruta. Al completar el rally aparecerás en la web con tu nombre de piloto."));
      const problem=node("p","pr-error");
      const enter=button(tx("Open rally details","Ver detalles del rally"),async()=>{
        enter.disabled=true;
        try {
          const identity=championshipAccount();
          const result=await request(ev.version===3 ? "enter_invitation" : nativeBox ? "enter_native" : "enter_online",{event:ev.id});
          if(!dialog.open || identity!==championshipAccount())return;
          nativeBox?.close();
          selected=result.event;
          dialog.close();
          if(installed) open(selected);
          else showView("practice");
        } catch (error) {
          enter.hidden=false;
          dialog.append(problem);
          if(ev.version===3){
            const text={
              no_stages:tx("Install the Contour stages listed in the invitation.","Instala los tramos de Contour de la invitación."),
              locked:tx("This start was spent on another installation.","La salida ya se usó en otra instalación."),
              mismatch:tx("The game build, car or stages differ from the invitation.","La versión, el coche o los tramos no coinciden."),
              upgrade:tx("Update ACR Splits and prepare again.","Actualiza ACR Splits y vuelve a preparar el rally.")
            };
            problem.textContent=text[error.message]||tx("Check your entry and installed stages.","Comprueba tu inscripción y los tramos instalados.");
            enter.disabled=false;
            return;
          }
          problem.textContent=tx("Unable to load this route. Check your connection, approved entry and stage installation.",
                              "No se pudo cargar el recorrido. Comprueba la conexión, la inscripción y los tramos instalados.");
          enter.disabled=false;
        }
      });
      if(installed) info.textContent=tx("Checking your car and stages uses no start.","Comprobar tu coche y los tramos no consume la salida.");
      if(!installed && ev.version===3)info.append(node("p","pr-caption",tx(
        "Preparation does not launch ACR. Confirming “Use my start” spends your only attempt. Restarting or retiring ends it.",
        "Preparar no inicia ACR. Confirmar «Usar mi salida» consume tu único intento. Reiniciar o abandonar lo termina.")));
      dialog.append(node("h2","",ev.title),info,button(tx("Cancel","Cancelar"),()=>dialog.close(),"secondary-button"),enter);
      if(installed && !ev.started)enter.hidden=true;
      if(ev.version===3 && !ev.started)readiness(info,enter,ev);
      dialog.onclose=()=>dialog.remove();
      document.body.append(dialog);
      dialog.showModal();
    });
  }
  function checkSite() {
    return button(tx("Check website","Comprobar web"),async()=>{
      try {
        const site=await request("website");
        if(!site.ready) return failure("server");
        message(site.scoring ? tx("Scoring is available for approved championships. Local rallies stay private.",
                                  "Hay cronometraje para campeonatos aprobados. Los ensayos son privados.") :
          tx("Connected to acrsplits.online. Sign in with Discord to check your Rally Weekend entries.",
             "Conectado a acrsplits.online. Entra con Discord para consultar tus rallies en línea."));
      } catch { failure("server"); }
    },"secondary-button");
  }
  const directory=rallyDirectory({
    root, tx, request, node, button, picker, field, stageName, label, resultsDialog, onlineButton,
    select:id=>open(id), home:joined=>open("",joined),
    leaderboard:ev=>standings(null,ev)
  });
  function driver(data,joined) {
    if(installed && !selected) return directory.render(data,joined);

    const event = data.events.find(e=>e.id===selected)||data.events[0];
    const role = organizer ? tx("Organizer","Organizador") : tx("Driver","Piloto");
    const identity = data.local ? tx("Local pilot","Piloto local") : "Discord";
    const top = heading(event?.title || (data.local?tx("Rally practice","Ensayo de rally"):tx("My rallies","Mis rallies")),
      role+" · "+identity+" · "+(event?.native_online
        ? tx("Rally Weekend · Provisional results","Rally · Resultados provisionales")
        : event?.championship
        ? tx("One attempt per stage. Times and route samples go to ACR Splits.","Un intento por tramo. Tiempos y muestras de ruta se envían a ACR Splits.")
        : !event && !data.local ? tx("Invitations","Invitaciones")
        : tx("One attempt per stage. Results stay on this PC.","Un intento por tramo. Los resultados se guardan en este PC.")),!!event?.championship||(!event&&!data.local));
    if(installed) {
      top.querySelector(".eyebrow").replaceChildren(button(tx("← All rallies","← Todos los rallies"),()=>open(),"text-button"));
      top.querySelector(".page-intro p").textContent="";
    } else if(!data.local) top.append(button(tx("Online rallies","Rallies en línea"),nativeList,"secondary-button"));
    if(event?.native_online){
      top.append(button(tx("Leaderboard","Clasificación"),()=>standings(event.id),"secondary-button"));
      if(!installed) root.append(node("p","pr-caption",tx(
        "ACR shows an AI crew in the game. Open Standings here to compare registered drivers.",
        "ACR muestra una tripulación de IA en el juego. Abre Clasificación aquí para comparar a los pilotos inscritos.")));
    }
    else if(event?.championship) top.append(button(tx("View on website","Ver en la web"),()=>$("rally-web").click(),"secondary-button"));
    else if(data.local) top.append(checkSite());
    if (organizer && !data.local && event && !event.championship && event.stages.length>1)
      top.append(button(tx("Publish calendar","Publicar calendario"),()=>publishCalendar(event),"secondary-button"));
    if (organizer) top.append(button(tx("New rally","Nuevo rally"),create,event?"secondary-button":"primary-button"));
    if(!installed && !data.local && !event?.attempts.some(a=>["launching","ready","driving"].includes(a.state))){
      const entries=node("div","pr-card");
      entries.id="upcoming-rallies";
      entries.hidden=true;
      root.append(entries);
      upcoming(entries,data);
    }
    if (!event) {
      root.append(node("p","pr-empty",organizer
        ? tx("Create a route from your installed Contour stages.","Crea un recorrido con tus tramos de Contour instalados.")
        : data.local ? tx("No rallies available on this PC.","No hay rallies disponibles en este PC.")
        : tx("Approved invitations appear here. Use the same Discord account as on the website.",
             "Aquí aparecen tus invitaciones aprobadas. Usa la misma cuenta de Discord que en la web.")));
      return;
    }
    selected = event.id;
    if (!installed && data.events.length>1) root.append(field(tx("Rally","Rally"),picker(data.events.map((e,i)=>({
      id:e.id,name:"#"+(data.events.length-i)+" · "+e.title})),selected,id=>{selected=id;driver(data);})));
    const done = event.attempts.filter(a=>a.state==="finished");
    const active = event.attempts[done.length];
    const pending = event.championship && done.find(a=>!a.receipt);
    const complete = done.length===event.stages.length && !pending;
    if(installed && complete && event.native_online){
      window.scrollTo(0,0);
      top.classList.add("finish-title");
      top.querySelector(".secondary-button")?.remove();
      top.querySelector(".page-intro p").textContent=tx("Finished","Finalizado");
      const panel=node("section","finish-board");
      root.append(panel);
      resultsBoard(panel,event.id);
    }
    const sum = done.reduce((n,a)=>n+a.total,0);
    const board = node("div","pr-card");
    const banner = node("div","pr-summary");
    const title = node("div","");
    title.append(node("div","eyebrow",complete ? tx("RALLY COMPLETE","RALLY TERMINADO") :
      (done.length+" / "+event.stages.length+tx(" STAGES"," TRAMOS"))),node("h2","",event.stages[0].car_name));
    const total = node("div","pr-total");
    total.append(node("small","",tx("Rally time","Tiempo total")),node("strong","",formatTime(sum)));
    banner.append(title);
    if(done.length || !installed)banner.append(total);
    if(!installed || !complete)board.append(banner);
    event.stages.forEach((s,i)=>{
      const a = event.attempts[i];
      const row = node("div","pr-row"+(i===done.length && event.window!=="closed"?" pr-current":""));
      const detail = node("div","pr-road");
      detail.append(node("strong","",stageName(s.stage,s.stage_name)),node("div","",[
        s.start_clock,label(s.weather),s.wetness_percent && s.wetness_percent+tx("% wet","% agua"),
        s.snow_percent && s.snow_percent+tx("% snow","% nieve")
      ].filter(Boolean).join("   ·   ")));
      const right = node("div","pr-right");
      if (a?.state==="finished") {
        if(event.championship && !a.receipt)detail.append(node("small","",tx("Saved locally · upload pending","Guardado en el PC · envío pendiente")));
        right.append(node("strong","pr-time",formatTime(a.total)));
        if(a.penalty)right.append(node("small","",formatTime(a.raw)+" + "+formatTime(a.penalty)));
      } else if(i===done.length && event.window!=="closed"){
        right.textContent=active ? label(event.weekend && i>0 && active.state==="ready" ? "staged" : active.state) :
          event.window==="early"?"":tx("Next","Siguiente");
      }
      row.append(node("b","",ss(i)),detail,right);
      board.append(row);
    });
    if(installed && complete && event.native_online){
      const details=node("details","personal-stages");
      details.append(node("summary","",tx("My stages","Mis tramos")+" · "+event.stages[0].car_name),board);
      root.append(details);
      return;
    }
    root.append(board);
    const actions = node("div","pr-actions");
    let hint, action;
    if (pending && (!active || active.state==="interrupted")) {
      hint=tx("Waiting for the server. Retry sends the saved time without starting a new attempt.",
              "Esperando al servidor. Reenviar el tiempo guardado no consume otro intento.");
      action=button(tx("Retry submission","Reenviar tiempo"),()=>perform(
        tx("Checking receipt…","Comprobando recibo…"),()=>request("sync",{event:event.id})));
    } else if (complete) {
      hint=tx("All times saved. Penalties are included. This rally is closed to further attempts.",
              "Tiempos guardados con penalizaciones. Este rally no admite más intentos.");
    } else if (!event.joined) {
      hint=tx("Joining does not use your attempt.","Inscribirte no consume el intento.");
      action=button(tx("Join rally","Unirme al rally"),()=>perform(tx("Joining…","Inscribiendo…"),()=>request("join",{event:selected})));
    } else if (!active && event.transition==="waiting") {
      hint=tx("Time saved. Stay at Service Park while the next stage loads.",
              "Tiempo guardado. Quédate en el parque de asistencia mientras se carga el siguiente tramo.");
    } else if (event.native_online && !active && !done.length) {
      if(event.opens){
        const early=event.window==="early", closed=event.window==="closed";
        const date=new Date(early?event.opens:event.closes).toLocaleString(AppI18n.language,{
          month:"short",day:"numeric",hour:"numeric",minute:"2-digit"
        });
        const deadline=(early?tx("Starts ","Inicio "):closed?tx("Closed ","Cerrado "):tx("Closes ","Cierre "))+date;
        if(installed)top.querySelector(".page-intro p").textContent=deadline;
        else board.before(node("p","pr-caption",deadline));
        if(event.window!=="open")return;
      }
      hint=tx("One start. Keep Steam open and ACR closed.","Una salida. Mantén Steam abierto y ACR cerrado.");
      if(installed && state.auto_capture===false){
        hint=tx("Timing is off. Enable it to record this rally.","El cronometraje está desactivado. Actívalo para registrar el rally.");
        action=button(tx("Enable timing","Activar cronometraje"),()=>setAuto(true));
      } else if(installed && state.connected){
        hint=tx("Close ACR before launching this rally.","Cierra ACR antes de iniciar este rally.");
      } else if(installed && state.status==="attention"){
        hint=tx("Check your ACR profile before starting.","Revisa tu perfil de ACR antes de iniciar.");
      } else if(installed && state.status==="preparing"){
        hint=tx("Checking your ACR profile…","Comprobando tu perfil de ACR…");
      } else {
        action=button(installed ? tx("Launch game","Iniciar juego") : tx("Start rally","Iniciar rally"),()=>{
          if(!event.opens)return perform(tx("Reserving the rally…","Reservando el rally…"),()=>request("weekend",{event:event.id}));
          const dialog=node("dialog","");
          dialog.append(node("h2","",event.stages[0].car_name),node("p","",event.title+" · "+event.stages[0].stage_name),
            node("p","",tx("ACR Splits receives your stage, car, result IDs, times and penalties. Drivers see your name and times.",
                           "ACR Splits recibe los identificadores del tramo, coche y resultado, tiempos y penalizaciones. Los pilotos ven tu nombre y tiempos.")),
            node("p","",tx("This spends your only attempt, even if launch fails. No restarts.",
                           "Gastarás tu único intento incluso si falla el inicio. Sin reinicios.")),
            button(tx("Cancel","Cancelar"),()=>dialog.close(),"secondary-button"),
            button(tx("Use my start","Usar mi salida"),()=>{
              dialog.close();
              perform(tx("Reserving…","Reservando…"),()=>request("weekend",{event:event.id}));
            }));
          dialog.onclose=()=>dialog.remove();
          document.body.append(dialog);
          dialog.showModal();
        });
      }
    } else if (!active && !done.length && data.local && !event.championship && event.stages.length>1 &&
               event.stages.every(s=>/^ContourLidar[a-f0-9]{12}FullForward$/.test(s.stage))) {
      const mode = picker([
        {id:"weekend",name:tx("Rally Weekend · native trial","Fin de semana de rally · prueba nativa")},
        {id:"start_auto",name:tx("Free Practice · continuous","Práctica libre · continua")},
        {id:"start",name:tx("Free Practice · manual","Práctica libre · manual")}
      ],"weekend",()=>describe());
      const details = node("p","pr-caption");
      function describe() {
        details.textContent = mode.value==="weekend"
          ? tx("One attempt per stage. Choose Next Stage in ACR after each finish. Open Rally Result at the end. Local rehearsal only.",
               "Un intento por tramo. Elige Siguiente tramo en ACR tras cada llegada. Consulta el resultado del rally al terminar. Solo ensayo local.")
          : mode.value==="start_auto"
          ? tx("Each launch uses one attempt. Choose Service Park after each finish to load the next stage.",
               "Cada salida consume un intento. Vuelve a asistencia para cargar el siguiente tramo.")
          : tx("Each launch uses one attempt. Close ACR between stages.","Cada salida consume un intento. Cierra ACR entre tramos.");
      }
      describe();
      root.append(field(tx("Launch mode","Modo de inicio"),mode));
      actions.append(details,button(tx("Start rally","Iniciar rally"),()=>perform(
        tx("Checking stages and starting ACR…","Verificando tramos y abriendo ACR…"),
        ()=>mode.value==="weekend" ? request("weekend",{event:event.id}) : request(mode.value,{event:event.id,ss:1}))));
      root.append(actions);
      return;
    } else if (!active) {
      const n=done.length+1;
      const auto = node("input","");
      auto.type = "checkbox";
      if (n<event.stages.length && event.transition!=="paused") {
        auto.checked = true;
        const option=node("label","pr-caption");
        option.append(auto,tx(" Load each next stage at Service Park and use its one attempt",
                              " Cargar cada tramo al volver a asistencia y consumir su único intento"));
        root.append(option);
      }
      hint=event.transition==="paused" ?
        tx("Your time is saved. Automatic transfer paused before reserving the next stage. Close ACR to resume.",
           "Tiempo guardado. La carga se detuvo antes de reservar el siguiente tramo. Cierra ACR para continuar.") :
        tx("Each launch uses one attempt. After finishing, choose Service Park and wait for your time to save.",
           "Cada salida consume un intento. Al terminar elige Parque de asistencia y espera a que se guarde el tiempo.");
      action=button(tx("Start stage ","Iniciar tramo ")+n,()=>perform(
        tx("Starting ACR. Waiting for the service park…","Abriendo ACR. Esperando al parque de asistencia…"),
        ()=>request(auto.checked?"start_auto":"start",{event:selected,ss:n})));
    } else {
      const hints={
        launching:["Starting ACR…","Abriendo ACR…"],
        ready:["Service park confirmed. Start driving in ACR.","Parque de asistencia confirmado. Inicia el tramo en ACR."],
        driving:["After finishing, choose Service Park in ACR. Stay there while your result is checked.",
                 "Al terminar, elige Parque de asistencia en ACR y espera a que se verifique el tiempo."],
        interrupted:["Attempt closed without a verified finish. No restart is available.",
                     "Intento cerrado sin llegada verificada. No se puede reiniciar."]
      };
      if (event.weekend) {
        if(active.ss>1) hints.ready=["Choose Next Stage in ACR.",
                                   "Elige Siguiente tramo en ACR."];
        hints.driving=active.ss===event.stages.length ?
          ["Open Rally Result in ACR after the finish. Keep Splits running.",
           "Termina en ACR y abre el resultado del rally. Deja Splits abierto mientras se guarda el tiempo."] :
          ["After finishing, choose Next Stage in ACR.","Al terminar, elige Siguiente tramo en ACR."];
      }
      hint=tx(...hints[active.state]);
      if (["ready","driving"].includes(active.state)) {
        action = button(tx("Retire…","Abandonar…"),()=>{
          const dialog = node("dialog","");
          dialog.append(node("h2","",tx("Retire from this rally?","¿Abandonar este rally?")),
            node("p","",tx("Wait for ACR to save and close the game first. Retiring ends this entry permanently, even if a result arrives later.",
              "Espera a que ACR guarde y cierra el juego. Si abandonas, se cerrará tu participación aunque llegue un resultado después.")),
            button(tx("Keep waiting","Seguir esperando"),()=>dialog.close(),"secondary-button"),
            button(tx("Retire permanently","Abandonar definitivamente"),()=>{
              dialog.close();
              perform(tx("Closing entry…","Cerrando inscripción…"),()=>request("retire",{event:event.id,ss:active.ss}));
            }));
          document.body.append(dialog);
          dialog.onclose = () => dialog.remove();
          dialog.showModal();
        },"secondary-button");
      }
    }
    actions.append(node("p","pr-caption",hint));
    if(action) actions.append(action);
    if(installed && !complete){
      actions.classList.add("race-action");
      board.before(actions);
    } else root.append(actions);
  }
  async function update(force=false,joined) {
    const n = serial;
    try {
      const data = await request("overview");
      if (n!==serial || editing) return;
      for(const ev of data.events)if(ev.opens)ev.window=Date.now()<Date.parse(ev.opens)?"early":
        Date.now()<Date.parse(ev.closes)?"open":"closed";
      // Only re-render for changed launch prerequisites while waiting to start.
      const launch=data.events.find(e=>e.id===selected && !e.attempts.length);
      if(installed && launch)launch.readiness=[state.auto_capture,state.connected,state.status];
      const key = JSON.stringify(data);
      if (!installed && snapshot && snapshot!==key) {
        const previous = JSON.parse(snapshot).events;
        const changed = data.events.find(e => {
          const old = previous.find(p => p.id===e.id);
          return !old || (e.joined && !old.joined) || e.attempts.length>old.attempts.length;
        });
        if (changed) selected = changed.id;
      }
      if (installed && selected && !data.events.some(e=>e.id===selected)) selected="";
      if (force || snapshot!==key) driver(data,joined);
      snapshot = key;
    } catch(e) {
      if(n!==serial)return;
      if(installed && !snapshot){
        heading("Rallies","");
        root.append(button(tx("Try again","Reintentar"),()=>open(selected,joined)));
      }
      failure(e.message);
    }
  }
  async function open(id="",joined) {
    if (busy) return;
    if(installed) {selected=id;window.scrollTo(0,0);}
    const n = ++serial;
    session=championshipAccount();
    organizer = false;
    snapshot = "";
    editing = false;
    if(installed && (!state?.account?.signed_in || !state.account.name_chosen)){
      directory.render({events:[]});
      return;
    }
    if(installed) {
      root.replaceChildren(node("p","pr-caption",tx("Loading…","Cargando…")));
      await update(true,joined);
      return;
    }
    heading("Rallies",tx("Checking access…","Comprobando acceso…"));
    try {
      // A website outage must not hide queued results or block Supabase retries.
      const access = await request("permissions").catch(()=>({organizer:false}));
      if(n!==serial)return;
      organizer = access.organizer;
      await update(true,joined);
    } catch(e) {if(n===serial)failure(e.message);}
  }
  setInterval(()=>{if(currentView==="practice" && !editing && !busy && snapshot)update();},2000);
  setInterval(()=>{
    if(installed && !selected && currentView==="practice" && !busy && !document.hidden &&
       !document.querySelector("dialog[open]")) {
      directory.poll();
    }
    const box=$("upcoming-rallies");
    if(box && snapshot && currentView==="practice" && !editing && !busy && !document.hidden)
      upcoming(box,JSON.parse(snapshot));
  },30000);
  function sync(s) {
    installed=!!s.installed_rallies;
    if(!installed)$("practice-nav").hidden = !s.practice;
    if (!s.practice) return;
    const key = championshipAccount();
    if(installed && initialized && key!==session && currentView==="practice"){
      for(const dialog of document.querySelectorAll("dialog[open]:not(#name-dialog)"))dialog.close();
    }
    if (!initialized) {
      initialized = true;
      if(!installed)document.title = "ACR Splits · Rally practice";
      session = key;
      if(installed)open();
      else showView("practice");
    } else if (key!==session && currentView==="practice" && !busy) {
      const samePilot=JSON.parse(session)[0]===state.account?.id;
      session = key;
      open(samePilot?selected:"");
    }
  }
  return {open,refresh:sync,onlineButton};
})();
