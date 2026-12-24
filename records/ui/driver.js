"use strict";
// Installed drivers stay in the rally flow. Recorder screens belong to the development client.
const currentView="practice";
const profile=document.querySelector(".profile");
const accountDialog=$("driver-account");
const timing=$("timing-pref");
const outage=$("engine-error");

function render() {
  if(!state)return;
  if(AppI18n.language!==state.language)AppI18n.setLanguage(state.language);
  $("language-select").value=AppI18n.language;
  const signed=state.account?.signed_in, named=signed && state.account.name_chosen;
  profile.disabled=false;
  profile.classList.toggle("signed-in",!!named);
  text("player-name",named?state.account.name:t(signed?"Elegir tu nombre de piloto":"Entrar con Discord"),false);
  if(!timing.disabled)timing.checked=state.auto_capture;
  if(!signed)accountChecked=false;
  else if(!accountChecked && !accountLoading)loadAccount();
  window.practiceUI?.refresh(state);
}

async function refresh() {
  try {
    state=await api("/api/state");
  } catch {
    outage.hidden=false;
    outage.textContent=t("No se pudo conectar con la app")+" · "+t("Cierra y vuelve a abrir ACR Splits.");
    return;
  }
  outage.hidden=true;
  render();
}

profile.onclick=()=>{
  if(!state.account?.name_chosen)return accountAction();
  text("account-name",state.account.name,false);
  accountDialog.showModal();
};
accountDialog.querySelector(".dialog-close").onclick=()=>accountDialog.close();
$("account-logout").onclick=()=>{
  accountDialog.close();
  accountAction();
};
timing.onchange=async()=>{
  timing.disabled=true;
  try { await setAuto(timing.checked); }
  finally { timing.disabled=false; timing.checked=state.auto_capture; }
};

document.addEventListener("DOMContentLoaded",()=>{
  refresh();
  setInterval(refresh,750);
});
