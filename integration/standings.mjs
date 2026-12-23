// Use the website's existing signed-in Supabase client. No service key or pilot ID.
export async function showNativeStandings(root, event, supabase) {
  return showStandings(root, event, async () => {
    const {data, error} = await supabase.rpc("acr_weekend_v2", {
      payload: {action:"standings", version:2, event}
    });
    if (error || data?.provisional !== true) throw new Error("standings unavailable");
    return data;
  });
}

// Legacy Free Practice championships use the site's authenticated POST helper.
export async function showStandings(root, event, post) {
  const time = ms => String(Math.floor(ms/60000)).padStart(2,"0") + ":" +
    String(Math.floor(ms/1000)%60).padStart(2,"0") + "." + String(ms%1000).padStart(3,"0");
  const element = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const loading = element("p", "Cargando clasificación…");
  root.replaceChildren(loading);
  try {
    const data = await post({op:"rally", version:1, action:"standings", event});
    if (loading.parentNode !== root) return;
    if (data.event !== event || !Array.isArray(data.standings)) throw new Error();
    if (!data.standings.length) {
      loading.textContent = "Aún no hay pilotos que hayan terminado todos los tramos.";
      return;
    }
    const table = document.createElement("table");
    table.createCaption().textContent = data.provisional
      ? "Clasificación provisional · penalizaciones incluidas"
      : "Clasificación general · penalizaciones incluidas";
    const header = table.createTHead().insertRow();
    for (const title of ["Pos.", "Piloto", ...data.standings[0].stages.map(s => "TC " + s.ss), "Total"]) {
      const th = element("th", title);
      th.scope = "col";
      header.append(th);
    }
    const body = table.createTBody();
    for (const pilot of data.standings) {
      const row = body.insertRow();
      row.insertCell().textContent = pilot.place;
      const name = element("th", pilot.name);
      name.scope = "row";
      row.append(name);
      for (const s of pilot.stages) {
        const cell = row.insertCell();
        cell.textContent = time(s.total_ms);
        if (s.penalty_ms) cell.append(element("small", " (+" + time(s.penalty_ms) + ")"));
      }
      row.insertCell().textContent = time(pilot.total_ms);
    }
    root.replaceChildren(table);
  } catch {
    loading.textContent = "No se pudo cargar la clasificación. Vuelve a intentarlo.";
  }
}
