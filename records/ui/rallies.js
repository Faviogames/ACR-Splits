"use strict";

// The installed app uses the same invitations as the website. Rehearsal tools stay separate.
function rallyDirectory({root, tx, request, node, button, picker, field, stageName, label,
                         resultsDialog, onlineButton, select, home, leaderboard}) {
  const date = value => new Date(value).toLocaleString(AppI18n.language, {
    month:"short", day:"numeric", hour:"numeric", minute:"2-digit"
  });
  const signedIn = () => state.account?.signed_in && state.account.name_chosen;
  let resume, version = 0, poll = () => {};
  const website = () => window.chrome?.webview?.postMessage({action:"weekends"});

  function invitation(ev, preferred) {
    const {box, content} = resultsDialog(ev.title);
    box.className = "entry-dialog";
    const session = championshipAccount();
    const current = () => box.open && session === championshipAccount();
    const close = box.lastElementChild;
    async function load() {
      content.textContent = tx("Loading rally…","Cargando rally…");
      try {
        const d = await request("invitation",{code:ev.code});
        if (!current()) return;
        if (d.event !== ev.id) throw Error();
        content.replaceChildren();
        const roadbook = node("details","roadbook");
        roadbook.append(node("summary","",d.stages.length + tx(" stages"," tramos") + " · " +
          tx("Closes ","Cierre ") + date(d.closes)));
        d.stages.forEach((s,i) => roadbook.append(node("p","",
          (i+1)+". "+stageName(s.stage,s.stage_name)+" · "+s.start_clock+" · "+label(s.weather))));
        content.append(roadbook);
        if (d.notes) content.append(node("p","entry-notes",d.notes));
        if (d.mine?.started || Date.parse(d.closes) <= Date.now() || (!d.mine && d.taken >= d.capacity)) {
          content.append(node("p","",d.mine?.started ? tx("Start used","Salida usada") :
            Date.parse(d.closes) <= Date.now() ? tx("Closed","Cerrado") : tx("Full","Sin plazas")));
          return;
        }
        const cars = Object.entries(d.cars).map(([id,c]) => ({id,name:c.category+" · "+c.name}));
        if (!cars.length) throw Error();
        const initial = cars.find(c=>c.id===preferred)?.id || d.mine?.car || cars[0].id;
        const consent = node("input","");
        consent.type = "checkbox";
        const car = picker(cars, initial, () => {});
        content.append(field(tx("Choose your car","Elige tu coche"),car));
        if (!signedIn()) {
          content.append(button(state.account?.signed_in ? tx("Choose pilot name","Elegir nombre") :
            tx("Sign in with Discord","Entrar con Discord"), () => {
              resume = {id:ev.id,car:car.value};
              box.close();
              accountAction();
            }));
          return;
        }
        const rules = node("label","entry-rules");
        rules.append(consent,tx("I accept one start. Restarting or retiring ends my attempt. My name, car and times will be visible to competitors.",
          "Acepto una sola salida. Reiniciar o abandonar termina mi intento. Los participantes verán mi nombre, coche y tiempos."));
        const problem = node("p","pr-error");
        problem.setAttribute("role","alert");
        const submit = button(d.mine ? tx("Change car","Cambiar coche") :
          d.approval ? tx("Request entry","Solicitar plaza") : tx("Join rally","Unirme al rally"), async () => {
          if (!current() || !consent.checked || submit.disabled) return;
          submit.disabled=car.disabled=consent.disabled=true;
          close.disabled=true;
          box.oncancel=e=>e.preventDefault();
          try {
            await request("register",{account:state.account.id,code:ev.code,car:car.value,accepted:true});
            if (!current()) return;
            box.close();
            home(ev.id);
          } catch {
            problem.textContent=tx("Entry unconfirmed. Refresh to check your seat before trying again.",
              "Inscripción sin confirmar. Actualiza para comprobar tu plaza antes de reintentar.");
            close.disabled=false;
            box.oncancel=null;
            content.append(button(tx("Refresh","Actualizar"),()=>{box.close();home();},"secondary-button"));
          }
        });
        function validate() {
          submit.disabled = !consent.checked || !car.value || car.value===d.mine?.car;
        }
        car.onchange = () => { consent.checked=false; validate(); };
        consent.onchange = validate;
        validate();
        content.append(rules,submit,problem);
      } catch {
        if (current()) content.replaceChildren(node("p","pr-error",tx("Rally unavailable.","Rally no disponible.")),
          button(tx("Try again","Reintentar"),load));
      }
    }
    load();
  }

  function row(ev, local) {
    const now=Date.now(), closed=Date.parse(ev.closes_at)<=now, early=Date.parse(ev.starts_at)>now;
    const full=!ev.status && ev.taken>=ev.capacity;
    const approved=ev.status==="approved", pending=ev.status==="pending";
    const denied=ev.status==="rejected";
    const status=ev.incident ? "DNF" : ev.finished ? tx("Finished","Finalizado") :
      closed ? tx("Closed","Cerrado") : ev.started ? tx("Started","En curso") :
      pending ? tx("Awaiting approval","Pendiente de aprobación") : denied ? tx("Declined","Rechazada") :
      approved ? tx("Entered","Inscrito") : full ? tx("Full","Sin plazas") :
      early ? tx("Upcoming","Próximo") : tx("Open","Abierto");
    const item=node("article","grid-entry");
    const body=node("div","entry-body");
    const tag=node("div","entry-meta");
    tag.append(node("b","",status),node("span","",(early?tx("Starts ","Inicio "):tx("Closes ","Cierre "))+date(early?ev.starts_at:ev.closes_at)));
    body.append(tag,node("h2","",ev.title));
    const facts=[ev.stage_count+tx(" stages"," tramos"),(ev.distance_m/1000).toLocaleString(AppI18n.language,{maximumFractionDigits:2})+" km",
      ev.taken+"/"+ev.capacity+tx(" drivers"," pilotos")];
    if (ev.car) facts.push(ev.car);
    else if (ev.approval) facts.push(tx("Approval required","Requiere aprobación"));
    body.append(node("p","pr-caption",facts.join("   ·   ")));
    const controls=node("div","entry-controls");
    const inspect=()=>invitation(ev);
    const finished=ev.finished || (local && local.stages.length===local.attempts.length &&
      local.attempts.every(a=>a.state==="finished" && a.receipt));
    if (approved && finished) {
      controls.append(button(tx("Leaderboard","Clasificación"),()=>local ? select(local.id) : leaderboard(ev)));
    } else if (local && (local.attempts.length || (approved && !ev.started && local.stages[0].car_name===ev.car))) {
      controls.append(button(local.attempts.length || closed ? tx("View rally","Ver rally") : tx("Continue","Continuar"),()=>select(local.id)));
    } else if (approved && !ev.started && !closed) {
      controls.append(onlineButton({...ev,version:3}));
    } else if (!closed && !full && !ev.status && !ev.started) {
      controls.append(button(tx("Choose car","Elegir coche"),inspect));
    }
    if (approved && !finished) controls.append(button(tx("Leaderboard","Clasificación"),()=>leaderboard(ev),"secondary-button"));
    if ((approved || pending) && !ev.started && !closed && !local?.attempts.length)
      controls.append(button(tx("Change car","Cambiar coche"),inspect,"text-button"));
    item.append(body,controls);
    return item;
  }

  async function render(data, joined) {
    const generation=++version, session=championshipAccount();
    const banner=node("div","rally-banner");
    banner.append(node("b","",tx("Assetto Corsa Rally","Assetto Corsa Rally")),
      node("h1","",tx("Rallies","Rallies")),
      node("p","",tx("Choose a car. Join a rally. Launch from here.","Elige coche, inscríbete y arranca desde aquí.")));
    const bar=node("div","directory-bar");
    bar.append(node("h2","",tx("Rally calendar","Calendario de rallies")),
      button(tx("Refresh","Actualizar"),()=>home(),"secondary-button"));
    const list=node("div","directory");
    const info=node("p","pr-notice");
    info.setAttribute("role","status");
    info.hidden=true;
    const current=()=>currentView==="practice" && list.isConnected && generation===version && championshipAccount()===session;
    const fallback=()=> {
      for(const local of data.events.filter(e=>e.native_online)) {
        const item=node("article","grid-entry");
        item.append(node("h2","",local.title),button(tx("View rally","Ver rally"),()=>select(local.id)));
        list.append(item);
      }
    };
    root.replaceChildren(banner,bar,info,list);
    const waiting=node("p","pr-caption",tx("Checking rallies…","Consultando rallies…"));
    list.append(waiting);
    const link=button(tx("Rally website ↗","Web de rallies ↗"),website,"text-button");
    root.append(link);
    let polling=false;
    async function refresh(background=false) {
      if(polling || !current())return;
      polling=true;
      try {
        const {events}=await request("directory");
        if (!current() || (background && (document.querySelector("dialog[open]") || root.contains(document.activeElement)))) return;
        info.hidden=true;
        const priority=e=>Date.parse(e.closes_at)<=Date.now()?4:e.finished||e.incident?3:e.status==="approved"?0:
          Date.parse(e.starts_at)>Date.now()?2:1;
        events.sort((a,b)=>priority(a)-priority(b)||Date.parse(a.closes_at)-Date.parse(b.closes_at));
        const rows=events.map(ev=>row(ev,data.events.find(x=>x.championship===ev.id)));
        list.replaceChildren(...rows);
        for (const local of data.events.filter(e=>e.native_online && !events.some(ev=>ev.id===e.championship))) {
          list.append(button(local.title,()=>select(local.id),"secondary-button"));
        }
        if (!list.childElementCount) list.append(node("p","pr-empty",
          tx("No rallies listed yet. If you have a private invitation, open its link.",
             "Aún no hay rallies. Si tienes una invitación privada, abre su enlace.")));
        if (joined && !background) {
          const entry=events.find(e=>e.id===joined);
          if (entry?.status==="approved") onlineButton({...entry,version:3}).click();
          else {
            info.hidden=false;
            info.textContent=entry?.status==="pending"?tx("Entry requested. Waiting for approval.","Plaza solicitada. Esperando aprobación."):
              tx("Refresh to check your entry.","Actualiza para comprobar tu inscripción.");
          }
        } else if (resume && signedIn()) {
          const ev=events.find(e=>e.id===resume.id);
          if (ev && !ev.status) invitation(ev,resume.car);
          resume=null;
        }
      } catch {
        if (!current()) return;
        waiting.remove();
        if(!background)fallback();
        info.hidden=false;
        info.textContent=tx("Can't load online rallies. Check your connection and refresh.",
          "No se pudieron cargar los rallies. Comprueba tu conexión y actualiza.");
      } finally { polling=false; }
    }
    poll=()=>refresh(true);
    await refresh();
  }
  return {render,poll:()=>poll()};
}
