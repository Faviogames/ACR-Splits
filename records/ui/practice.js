"use strict";
// Local rehearsals stay private. Online participation starts from an approved championship.
window.practiceUI = (() => {
  const root = $("view-practice");
  const tx = (en, es) => AppI18n.language === "es" ? es : en;
  const request = (op, args = {}) => api("/api/practice", {op, ...args});
  let organizer = false, editing = false, busy = false, initialized = false;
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
      ? "Gold Hill · 69 m · "+name.replace(/ \(Forward\)$/, "") : name.replace(/ \(Forward\)$/, "");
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
    kicker.append(node("span","slashes","//"), "ACR SPLITS   ·   "+(online ? tx("CHAMPIONSHIP","CAMPEONATO") : tx("LOCAL PRACTICE","ENSAYO LOCAL")));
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
      launcher:["Check the configured Quick Drive path, Steam build and installed stages.","Comprueba la ruta de Quick Drive, la versión de Steam y las etapas instaladas."],
      adapter:["Set up the Quick Drive add-on with ACR closed first.","Configura el complemento de Quick Drive con ACR cerrado."],
      no_stages:["No installed Contour stages were found.","No se encontraron etapas de Contour instaladas."],
      capture:["Enable automatic capture and wait for a readable ACR profile with no active run.","Activa la captura y espera a que se lea el perfil de ACR sin una pasada activa."],
      upgrade:["Update Quick Drive and its session add-on for this launch mode.","Actualiza Quick Drive y su complemento para encadenar tramos."],
      close_game:["Close ACR before starting the next stage.","Cierra ACR antes de iniciar la siguiente etapa."],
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
      perform(tx("Checking every stage in Quick Drive…","Verificando los tramos en Quick Drive…"),async()=>{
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
  async function nativeList() {
    const {box,content}=resultsDialog(tx("Online Rally Weekends","Rallies en línea"));
    content.textContent=tx("Checking your entries…","Consultando tus inscripciones…");
    try {
      const list=await request("native_events");
      content.textContent=list.events.length ? "" : tx("No approved seats yet.","Aún no tienes plazas confirmadas.");
      for(const ev of list.events){
        const row=node("div","pr-actions");
        const label=node("div","");
        label.append(node("strong","",ev.title),node("p","pr-caption",
          ev.car+" · "+new Date(ev.starts_at).toLocaleString(AppI18n.language)+" – "+
          new Date(ev.closes_at).toLocaleString(AppI18n.language)));
        row.append(label,onlineButton(ev,box));
        content.append(row);
      }
    } catch {
      content.textContent=tx("Native scoring unavailable. Check the server deployment and your Discord session.",
                             "Cronometraje nativo no disponible. Revisa el servidor y tu sesión de Discord.");
    }
  }
  async function standings(id) {
    const {content}=resultsDialog(tx("Provisional standings","Clasificación provisional"));
    content.textContent=tx("Loading…","Cargando…");
    try {
      const data=await request("standings",{event:id});
      content.textContent=data.standings.length ? "" : tx("No finishers yet.","Aún no hay llegadas.");
      for(const driver of data.standings){
        const row=node("div","pr-actions");
        row.append(node("strong","",driver.place+". "+driver.name),node("strong","pr-time",formatTime(driver.total_ms)));
        content.append(row,node("p","pr-caption",driver.stages.map(s=>ss(s.ss-1)+" "+formatTime(s.total_ms)).join(" · ")));
      }
    } catch {
      content.textContent=tx("Unable to load standings.","No se pudo cargar la clasificación.");
    }
  }
  function onlineButton(ev, nativeBox=null) {
    return button(tx("Race online","Correr en línea"),()=>{
      const dialog=node("dialog","");
      const info=node("p","",nativeBox ? tx(
        "Starting reserves the entire rally once. ACR Splits receives stage and car IDs, times, penalties and result IDs. Approved pilots see your name and provisional times. Retry any missing receipts before the event closes.",
        "La salida reserva un único intento para todo el rally. ACR Splits recibe los identificadores del tramo, coche y resultado, tiempos y penalizaciones. Los pilotos aprobados ven tu nombre y tus tiempos provisionales. Reenvía los pendientes antes del cierre.") : tx(
        "Each launch uses your only attempt. ACR Splits will receive your times and compact route samples. Completed entries appear on the website with your pilot name.",
        "Cada salida consume tu único intento. ACR Splits recibirá tus tiempos y muestras de la ruta. Al completar el rally aparecerás en la web con tu nombre de piloto."));
      const problem=node("p","pr-error");
      const enter=button(tx("Accept and open rally","Aceptar y abrir rally"),async()=>{
        enter.disabled=true;
        try {
          const result=await request(nativeBox ? "enter_native" : "enter_online",{event:ev.id});
          nativeBox?.close();
          selected=result.event;
          dialog.close();
          showView("practice");
        } catch {
          dialog.append(problem);
          problem.textContent=tx("Unable to load this route. Check your connection, approved entry and stage installation.",
                              "No se pudo cargar el recorrido. Comprueba la conexión, la inscripción y los tramos instalados.");
          enter.disabled=false;
        }
      });
      dialog.append(node("h2","",ev.title),info,button(tx("Cancel","Cancelar"),()=>dialog.close(),"secondary-button"),enter);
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
  function driver(data) {
    const event = data.events.find(e=>e.id===selected)||data.events[0];
    const role = organizer ? tx("Organizer","Organizador") : tx("Driver","Piloto");
    const identity = data.local ? tx("Local pilot","Piloto local") : "Discord";
    const top = heading(event?.title || tx("Rally practice","Ensayo de rally"),
      role+" · "+identity+" · "+(event?.native_online
        ? tx("Private Rally Weekend · Provisional results","Rally privado · Resultados provisionales")
        : event?.championship
        ? tx("One attempt per stage. Times and route samples go to ACR Splits.","Un intento por tramo. Tiempos y muestras de ruta se envían a ACR Splits.")
        : tx("One attempt per stage. Results stay on this PC.","Un intento por tramo. Los resultados se guardan en este PC.")),!!event?.championship);
    if(!data.local) top.append(button(tx("Online rallies","Rallies en línea"),nativeList,"secondary-button"));
    if(event?.native_online) top.append(button(tx("Standings","Clasificación"),()=>standings(event.id),"secondary-button"));
    else if(event?.championship) top.append(button(tx("View on website","Ver en la web"),()=>$("rally-web").click(),"secondary-button"));
    else if(data.local) top.append(checkSite());
    if (organizer && !data.local && event && !event.championship && event.stages.length>1)
      top.append(button(tx("Publish calendar","Publicar calendario"),()=>publishCalendar(event),"secondary-button"));
    if (organizer) top.append(button(tx("New rally","Nuevo rally"),create,event?"secondary-button":"primary-button"));
    if (!event) {
      root.append(node("p","pr-empty",organizer
        ? tx("Create a route from your installed Contour stages.","Crea un recorrido con tus tramos de Contour instalados.")
        : tx("No rallies available on this PC.","No hay rallies disponibles en este PC.")));
      return;
    }
    selected = event.id;
    if (data.events.length>1) root.append(field(tx("Rally","Rally"),picker(data.events.map((e,i)=>({
      id:e.id,name:"#"+(data.events.length-i)+" · "+e.title})),selected,id=>{selected=id;driver(data);})));
    const done = event.attempts.filter(a=>a.state==="finished");
    const active = event.attempts[done.length];
    const pending = event.championship && done.find(a=>!a.receipt);
    const complete = done.length===event.stages.length && !pending;
    const sum = done.reduce((n,a)=>n+a.total,0);
    const board = node("div","pr-card");
    const banner = node("div","pr-summary");
    const title = node("div","");
    title.append(node("div","eyebrow",complete ? tx("RALLY COMPLETE","RALLY TERMINADO") :
      (done.length+" / "+event.stages.length+tx(" STAGES"," TRAMOS"))),node("h2","",event.stages[0].car_name));
    const total = node("div","pr-total");
    total.append(node("small","",tx("Rally time","Tiempo total")),node("strong","",formatTime(sum)));
    banner.append(title,total);board.append(banner);
    event.stages.forEach((s,i)=>{
      const a = event.attempts[i];
      const row = node("div","pr-row"+(i===done.length?" pr-current":""));
      const detail = node("div","pr-road");
      detail.append(node("strong","",stageName(s.stage,s.stage_name)),node("div","",[
        s.start_clock,label(s.weather),s.wetness_percent+tx("% wet","% agua"),s.snow_percent+tx("% snow","% nieve")
      ].join("   ·   ")));
      const right = node("div","pr-right");
      if (a?.state==="finished") {
        if (event.championship) detail.append(node("small","",a.receipt
          ? tx("Accepted by ACR Splits","Aceptado por ACR Splits")+" · "+a.receipt.slice(0,8)
          : tx("Saved locally · awaiting receipt","Guardado en este PC · pendiente de confirmación")));
        right.append(node("strong","pr-time",formatTime(a.total)),node("small","",formatTime(a.raw)+" + "+formatTime(a.penalty)));
      } else right.textContent = i>done.length ? tx("Locked","Bloqueado") :
        active ? label(event.weekend && i>0 && active.state==="ready" ? "staged" : active.state) : tx("Next","Siguiente");
      row.append(node("b","",ss(i)),detail,right);
      board.append(row);
    });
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
      hint=tx("Reserves the whole rally. Choose Next Stage inside ACR after each finish.",
              "Reserva el rally completo. Elige Siguiente tramo en ACR tras cada llegada.");
      action=button(tx("Start rally","Iniciar rally"),()=>perform(
        tx("Reserving the rally…","Reservando el rally…"),()=>request("weekend",{event:event.id})));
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
        if(active.ss>1) hints.ready=["Choose Next Stage in ACR. The next capture is armed.",
                                   "Elige Siguiente tramo en ACR. La captura está preparada."];
        hints.driving=active.ss===event.stages.length ?
          ["Finish in ACR and open Rally Result. Leave Splits running while the time saves.",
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
    root.append(actions);
  }
  async function update(force=false) {
    const n = serial;
    try {
      const data = await request("overview");
      if (n!==serial || editing) return;
      const key = JSON.stringify(data);
      if (snapshot && snapshot!==key) {
        const previous = JSON.parse(snapshot).events;
        const changed = data.events.find(e => {
          const old = previous.find(p => p.id===e.id);
          return !old || (e.joined && !old.joined) || e.attempts.length>old.attempts.length;
        });
        if (changed) selected = changed.id;
      }
      if (force || snapshot!==key) driver(data);
      snapshot = key;
    } catch(e) {if (n===serial) failure(e.message);}
  }
  async function open() {
    if (busy) return;
    const n = ++serial;
    organizer = false;
    snapshot = "";
    editing = false;
    heading("Rallies",tx("Checking access…","Comprobando acceso…"));
    try {
      // A website outage must not hide queued results or block Supabase retries.
      const access = await request("permissions").catch(()=>({organizer:false}));
      if(n!==serial)return;
      organizer = access.organizer;
      await update(true);
    } catch(e) {if(n===serial)failure(e.message);}
  }
  setInterval(()=>{if(currentView==="practice" && !editing && !busy && snapshot)update();},2000);
  function sync(s) {
    $("practice-nav").hidden = !s.practice;
    if (!s.practice) return;
    const key = championshipAccount();
    if (!initialized) {
      initialized = true;
      document.title = "ACR Splits · Rally practice";
      const brand = document.querySelector(".brand");
      brand.classList.add("pr-brand");
      brand.setAttribute("aria-label", "ACR Splits");
      brand.querySelector("img").alt = "";
      const mark = node("strong", "", "ACR ");
      mark.append(node("span", "", "SPLITS"));
      brand.append(mark);
      session = key;
      showView("practice");
    } else if (key!==session && currentView==="practice" && !busy) {
      session = key;
      open();
    }
  }
  return {open,refresh:sync,onlineButton};
})();
