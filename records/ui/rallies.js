"use strict";

// The installed app uses the same invitations as the website. Rehearsal tools stay separate.
function rallyDirectory({root, tx, request, node, button, picker, field, stageName, label,
                         resultsDialog, onlineButton, select, home, leaderboard}) {
  const date = value => new Date(value).toLocaleString(AppI18n.language, {
    month:"short", day:"numeric", hour:"numeric", minute:"2-digit"
  });
  const signedIn = () => state.account?.signed_in && state.account.name_chosen;
  let resume, version = 0, poll = () => {};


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
        roadbook.append(node("summary","",d.stages.length + (d.stages.length===1?tx(" stage"," tramo"):tx(" stages"," tramos")) + " · " +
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
    item.dataset.event=ev.id;
    const body=node("div","entry-body");
    const tag=node("div","entry-meta");
    tag.append(node("b","",status));
    if(!closed)tag.append(node("span","",(early?tx("Starts ","Inicio "):tx("Closes ","Cierre "))+date(early?ev.starts_at:ev.closes_at)));
    body.append(node("h2","",ev.title));
    const facts=[ev.stage_count+(ev.stage_count===1?tx(" stage"," tramo"):tx(" stages"," tramos")),(ev.distance_m/1000).toLocaleString(AppI18n.language,{maximumFractionDigits:2})+" km",
      ev.taken+"/"+ev.capacity+tx(" drivers"," pilotos")];
    if (ev.car) facts.push(ev.car);
    else if (ev.approval) facts.push(tx("Approval required","Requiere aprobación"));
    const caption=node("p","pr-caption",facts.join("   ·   "));
    body.append(caption);
    const controls=node("div","entry-controls");
    const inspect=()=>invitation(ev);
    const finished=ev.finished || (local && local.stages.length===local.attempts.length &&
      local.attempts.every(a=>a.state==="finished" && a.receipt));
    if (approved && finished) {
      controls.append(button(tx("Leaderboard","Clasificación"),()=>local ? select(local.id) : leaderboard(ev)));
    } else if (local && (local.attempts.length || (approved && !ev.started && local.stages[0].car_name===ev.car))) {
      controls.append(button(local.attempts.length || closed ? tx("View rally","Ver rally") : tx("Open rally","Abrir rally"),()=>select(local.id)));
    } else if (approved && !ev.started && !closed) {
      controls.append(onlineButton({...ev,version:3}));
    } else if (!closed && !full && !ev.status && !ev.started) {
      controls.append(button(tx("Choose car","Elegir coche"),inspect));
    }
    if (approved && !finished) controls.append(button(tx("Leaderboard","Clasificación"),()=>leaderboard(ev),"secondary-button"));
    if ((approved || pending) && !ev.started && !closed && !local?.attempts.length)
      caption.append(button(tx("Change car","Cambiar coche"),inspect,"text-button"));
    item.append(body,tag,controls);
    return item;
  }

  async function render(data, joined) {
    const generation=++version, session=championshipAccount();
    const banner=node("div","rally-banner");
    const retry=button(tx("Refresh","Actualizar"),()=>home(),"secondary-button");
    retry.hidden=true;
    banner.append(node("h1","","Rallies"),retry);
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
    root.replaceChildren(banner,info,list);
    const waiting=node("p","pr-caption",tx("Checking rallies…","Consultando rallies…"));
    list.append(waiting);
    let polling=false, lastList="";
    async function refresh(background=false) {
      if(polling || !current())return;
      polling=true;
      try {
        const result=await request("directory");
        // Keep existing entries and results, skip listings that cannot be entered.
        const events=result.events.filter(e=>e.status || (e.taken<e.capacity && Date.parse(e.closes_at)>Date.now()));
        if (!current() || (background && document.querySelector("dialog[open]")))return;
        info.hidden=true;
        retry.hidden=!events.some(e=>e.status==="pending");
        const priority=e=>Date.parse(e.closes_at)<=Date.now()?4:e.finished||e.incident?3:e.status==="approved"?0:
          Date.parse(e.starts_at)>Date.now()?2:1;
        events.sort((a,b)=>priority(a)-priority(b)||Date.parse(a.closes_at)-Date.parse(b.closes_at));
        const versionKey=JSON.stringify(events.map(e=>[e,Date.parse(e.starts_at)>Date.now(),Date.parse(e.closes_at)<=Date.now()]));
        if(background && versionKey===lastList)return;
        const focused=document.activeElement;
        const activeKey=focused.closest(".grid-entry")?.dataset.event;
        lastList=versionKey;
        const rows=events.map(ev=>row(ev,data.events.find(x=>x.championship===ev.id)));
        list.replaceChildren(...rows);
        if(activeKey){
          const updated=rows.find(row=>row.dataset.event===activeKey);
          const buttons=updated?.querySelectorAll("button");
          const next=buttons && ([...buttons].find(b=>b.textContent===focused.textContent)||buttons[0]);
          next?.focus({preventScroll:true});
        }
        for (const local of data.events.filter(e=>e.native_online && !events.some(ev=>ev.id===e.championship))) {
          list.append(button(local.title,()=>select(local.id),"secondary-button"));
        }
        if (!list.childElementCount) list.append(node("p","pr-empty",
          tx("No rallies available right now. If you have a private invitation, open its link.",
             "No hay rallies disponibles ahora. Si tienes una invitación privada, abre su enlace.")));
        if (joined && !background) {
          const entry=events.find(e=>e.id===joined);
          if (entry?.status==="approved") onlineButton({...entry,version:3}).click();
          else {
            retry.hidden=false;
            if(entry?.status!=="pending"){
              info.hidden=false;
              info.textContent=tx("Refresh to check your entry.","Actualiza para comprobar tu inscripción.");
            }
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
        retry.hidden=false;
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
