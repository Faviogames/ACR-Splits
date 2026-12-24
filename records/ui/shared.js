"use strict";
// The installed rally client and development recorder share transport and Discord identity.
let state=null, toastTimer, accountChecked=false, accountLoading=false;
const token=location.hash.slice(1);
const t=value=>AppI18n.t(value);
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
function championshipAccount(){
  return JSON.stringify([state?.account?.id,state?.account?.name_chosen,AppI18n.language]);
}
async function loadAccount(){
  accountLoading=true;
  try{
    const profile=await api('/api/account');accountChecked=true;
    if(profile.name_chosen){
      text('player-name',profile.name,false);
      if(!state.installed_rallies)api('/api/sync',{}).then(refresh).catch(error=>toast(error.message));
    }
    else if(!$('publish-dialog')?.open&&!$('name-dialog').open)$('name-dialog').showModal();
  }catch(error){accountChecked=true;toast('No se pudo comprobar tu nombre. Pulsa tu perfil para reintentar.');}
  finally{accountLoading=false;}
}
async function setAuto(enabled) { try {await api("/api/auto",{enabled});await refresh();if(!state.installed_rallies)toast(enabled?"Captura automática activada":"Captura en pausa. Tus pasadas guardadas se conservan.");}catch(error){toast(error.message);await refresh();} }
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
