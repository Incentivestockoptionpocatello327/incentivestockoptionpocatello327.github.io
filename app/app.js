// Akira Pubblica: app per gestire la coda di pubblicazione (Drive + Fogli Google dietro le quinte)
const CLIENT_ID = "122990366362-7f0bebnmgf0aeehmva4vg59rh5atugji.apps.googleusercontent.com";
const SCOPE = "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets";
const FOGLIO = "1Gvg-rfLRZknY9vU2dzGlLmD6-CbDsJc6RXgQQzU_UXc";
const CARTELLA = "1zely11smvO9TV6uTUidaUu2t3qrZtKbR";
const COLONNE = ["id","file_id","nome_file","piattaforma","programmato_per","titolo","testo","stato","link","errore","aggiornato"];
const NOMI = {youtube:"YouTube", instagram:"Instagram", facebook:"Facebook", threads:"Threads", tiktok:"TikTok"};
const STATI = {da_approvare:"Da approvare", in_coda:"In coda", in_pubblicazione:"In pubblicazione", pubblicato:"Pubblicato", errore:"Errore", scartato:"Scartato"};

let token = null, scadenza = 0, client = null, righe = [];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

function avviso(t, ms = 3000) { const a = $("#avviso"); a.textContent = t; a.hidden = false; clearTimeout(a._t); a._t = setTimeout(() => a.hidden = true, ms); }

// ---------- Accesso Google ----------
function preparaAccesso() {
  if (!window.google?.accounts?.oauth2) return setTimeout(preparaAccesso, 200);
  client = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID, scope: SCOPE,
    callback: r => {
      if (r.error) { $("#nota-accesso").textContent = "Accesso non riuscito: " + r.error; return; }
      token = r.access_token; scadenza = Date.now() + (r.expires_in - 60) * 1000;
      localStorage.setItem("akira_accesso", "1");
      localStorage.setItem("akira_token", JSON.stringify({token, scadenza}));
      avvia();
    }
  });
}
function scaduto() {
  token = null; localStorage.removeItem("akira_token"); $("#accesso").hidden = false; $("#app").hidden = true; $("#menu").hidden = true; $("#aggiorna").hidden = true;
  $("#nota-accesso").textContent = "La sessione è scaduta (dura un'ora): premi il pulsante per rientrare.";
}
function accedi(silenzioso) { client.requestAccessToken({prompt: silenzioso ? "" : "select_account"}); }

async function api(url, opz = {}) {
  if (!token || Date.now() > scadenza) { scaduto(); throw new Error("Sessione scaduta: premi Accedi"); }
  const r = await fetch(url, {...opz, headers: {Authorization: "Bearer " + token, "Content-Type": "application/json", ...(opz.headers || {})}});
  if (!r.ok) throw new Error((await r.text()).slice(0, 300));
  return r.status === 204 ? null : r.json();
}

// ---------- Foglio ----------
async function caricaRighe() {
  const d = await api(`https://sheets.googleapis.com/v4/spreadsheets/${FOGLIO}/values/Coda!A2:K`);
  righe = (d.values || []).map((v, i) => { const o = {_riga: i + 2}; COLONNE.forEach((c, j) => o[c] = v[j] || ""); return o; }).filter(r => r.id);
}
async function salva(r, campi) {
  campi.aggiornato = new Date().toISOString().slice(0, 19);
  const dati = Object.entries(campi).map(([c, v]) => {
    const col = String.fromCharCode(65 + COLONNE.indexOf(c));
    return {range: `Coda!${col}${r._riga}`, values: [[v]]};
  });
  await api(`https://sheets.googleapis.com/v4/spreadsheets/${FOGLIO}/values:batchUpdate`, {method: "POST", body: JSON.stringify({valueInputOption: "RAW", data: dati})});
  Object.assign(r, campi);
}

// ---------- Visualizzazione ----------
const quando = s => { if (!s) return ""; const d = new Date(s); return d.toLocaleString("it-IT", {weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}); };
const giorno = s => new Date(s).toLocaleDateString("it-IT", {weekday: "long", day: "numeric", month: "long"});
const pulisciNome = n => n.replace(/\.[^.]+$/, "");
const badge = p => `<span class="badge ${p}">${NOMI[p] || p}</span>`;
const statoTag = s => `<span class="stato ${s}">${STATI[s] || s}</span>`;

function perVideo(lista) {
  const g = {};
  lista.forEach(r => (g[r.file_id] ||= {nome: r.nome_file, righe: []}).righe.push(r));
  Object.values(g).forEach(v => v.righe.sort((a, b) => a.programmato_per.localeCompare(b.programmato_per)));
  return Object.entries(g);
}

function mostraApprova() {
  const lista = righe.filter(r => r.stato === "da_approvare");
  $("#n-approva").textContent = lista.length || "";
  const el = $('[data-scheda="approva"]');
  if (!lista.length) { el.innerHTML = `<div class="vuoto">🎉<br>Niente da approvare.<br>Carica un video dalla scheda <b>Carica</b>.</div>`; return; }
  el.innerHTML = perVideo(lista).map(([fid, v]) => `
    <div class="video" data-file="${esc(fid)}">
      <h3><span>🎬 ${esc(pulisciNome(v.nome))}</span><button class="btn verde" data-tutti="${esc(fid)}">Approva tutti</button></h3>
      ${v.righe.map(r => `
        <div class="post" data-id="${esc(r.id)}">
          <div class="riga">${badge(r.piattaforma)}<span class="quando">${quando(r.programmato_per)}</span></div>
          ${r.piattaforma === "youtube" ? `<input type="text" class="titolo" value="${esc(r.titolo)}" placeholder="Titolo">` : ""}
          <textarea class="testo" rows="5">${esc(r.testo)}</textarea>
          <div class="azioni"><button class="btn grigio" data-scarta>Scarta</button><button class="btn verde" data-approva>Approva</button></div>
        </div>`).join("")}
    </div>`).join("");
}

function mostraCoda() {
  const lista = righe.filter(r => ["in_coda", "in_pubblicazione"].includes(r.stato)).sort((a, b) => a.programmato_per.localeCompare(b.programmato_per));
  const el = $('[data-scheda="coda"]');
  if (!lista.length) { el.innerHTML = `<div class="vuoto">Nessun post in programma.</div>`; return; }
  let html = "", ultimo = "";
  lista.forEach(r => {
    const g = giorno(r.programmato_per);
    if (g !== ultimo) { html += `<div class="giorno">${g}</div>`; ultimo = g; }
    html += `<div class="video"><div class="post"><div class="riga">${badge(r.piattaforma)}<span class="quando">${new Date(r.programmato_per).toLocaleTimeString("it-IT", {hour: "2-digit", minute: "2-digit"})}</span>${statoTag(r.stato)}</div>
      <div>${esc(pulisciNome(r.nome_file))}</div>
      ${r.stato === "in_coda" ? `<div class="azioni"><button class="btn grigio" data-indietro="${esc(r.id)}">Rimetti da approvare</button></div>` : ""}</div></div>`;
  });
  el.innerHTML = html;
}

function mostraEsito() {
  const lista = righe.filter(r => ["pubblicato", "errore"].includes(r.stato)).sort((a, b) => (b.aggiornato || "").localeCompare(a.aggiornato || ""));
  const ok = righe.filter(r => r.stato === "pubblicato").length, ko = righe.filter(r => r.stato === "errore").length;
  const prog = righe.filter(r => r.stato === "in_coda").length;
  const el = $('[data-scheda="esito"]');
  el.innerHTML = `<div class="riepilogo"><div><strong>${ok}</strong>Pubblicati</div><div><strong>${prog}</strong>In coda</div><div><strong style="color:${ko ? "#ff8a92" : "inherit"}">${ko}</strong>Errori</div></div>` +
    (lista.length ? lista.map(r => `<div class="video"><div class="post">
      <div class="riga">${badge(r.piattaforma)}<span class="quando">${quando(r.programmato_per)}</span>${statoTag(r.stato)}</div>
      <div>${esc(pulisciNome(r.nome_file))}</div>
      ${r.stato === "pubblicato" ? (r.link.startsWith("http") ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">Apri il post ↗</a>` : `<div class="quando">${esc(r.link)}</div>`) : ""}
      ${r.stato === "errore" ? `<div class="errore-testo">${esc(r.errore)}</div><div class="azioni"><button class="btn grigio" data-riprova="${esc(r.id)}">Riprova</button></div>` : ""}
    </div></div>`).join("") : `<div class="vuoto">Ancora nessuna pubblicazione.</div>`);
}

function mostraTutto() { mostraApprova(); mostraCoda(); mostraEsito(); }

async function aggiorna() {
  $("#aggiorna").disabled = true;
  try { await caricaRighe(); mostraTutto(); $("#stato-conn").textContent = "Aggiornato alle " + new Date().toLocaleTimeString("it-IT", {hour: "2-digit", minute: "2-digit"}); }
  catch (e) { avviso("Errore: " + e.message, 6000); }
  $("#aggiorna").disabled = false;
}

function avvia() {
  $("#accesso").hidden = true; $("#nota-accesso").textContent = "";
  setTimeout(pulisci, 1500); $("#app").hidden = false; $("#menu").hidden = false; $("#aggiorna").hidden = false;
  aggiorna();
}

// ---------- Azioni ----------
const trova = id => righe.find(r => r.id === id);
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.vai) {
    document.querySelectorAll("nav button").forEach(x => x.classList.toggle("attivo", x === b));
    document.querySelectorAll("[data-scheda]").forEach(s => s.hidden = s.dataset.scheda !== b.dataset.vai);
    scrollTo(0, 0); return;
  }
  const post = b.closest(".post");
  try {
    if (b.hasAttribute("data-approva") || b.hasAttribute("data-scarta")) {
      b.disabled = true; const r = trova(post.dataset.id);
      const campi = {stato: b.hasAttribute("data-approva") ? "in_coda" : "scartato", testo: post.querySelector(".testo").value};
      const t = post.querySelector(".titolo"); if (t) campi.titolo = t.value;
      await salva(r, campi); avviso(campi.stato === "in_coda" ? `✅ ${NOMI[r.piattaforma]} approvato` : "Post scartato"); mostraTutto();
    } else if (b.dataset.tutti) {
      b.disabled = true;
      for (const p of document.querySelectorAll(`.video[data-file="${CSS.escape(b.dataset.tutti)}"] .post`)) {
        const r = trova(p.dataset.id); const campi = {stato: "in_coda", testo: p.querySelector(".testo").value};
        const t = p.querySelector(".titolo"); if (t) campi.titolo = t.value;
        await salva(r, campi);
      }
      avviso("✅ Tutti approvati: partiranno agli orari indicati"); mostraTutto();
    } else if (b.dataset.indietro) {
      await salva(trova(b.dataset.indietro), {stato: "da_approvare"}); avviso("Rimesso tra quelli da approvare"); mostraTutto();
    } else if (b.dataset.riprova) {
      await salva(trova(b.dataset.riprova), {stato: "in_coda", errore: ""}); avviso("Lo riprovo alla prossima ora"); mostraTutto();
    }
  } catch (err) { b.disabled = false; avviso("Errore: " + err.message, 6000); }
});

// ---------- Pulizia: i video pubblicati ovunque vanno nel cestino di Drive ----------
async function pulisci() {
  try {
    const q1 = encodeURIComponent(`'${CARTELLA}' in parents and name = '3 - Pubblicati' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
    const c = await api(`https://www.googleapis.com/drive/v3/files?q=${q1}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`);
    if (!c.files.length) return;
    const q2 = encodeURIComponent(`'${c.files[0].id}' in parents and trashed = false`);
    const v = await api(`https://www.googleapis.com/drive/v3/files?q=${q2}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`);
    for (const f of v.files) await api(`https://www.googleapis.com/drive/v3/files/${f.id}?supportsAllDrives=true`, {method: "PATCH", body: JSON.stringify({trashed: true})});
    if (v.files.length) avviso(`🧹 ${v.files.length} video già pubblicati spostati nel cestino di Drive`, 5000);
  } catch (e) { console.log("Pulizia non riuscita", e); }
}

// ---------- Caricamento video su Drive ----------
async function cartellaDaPubblicare() {
  const q = encodeURIComponent(`'${CARTELLA}' in parents and name = '1 - Da pubblicare' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const d = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true`);
  if (!d.files.length) throw new Error("Cartella '1 - Da pubblicare' non trovata");
  return d.files[0].id;
}

$("#invia").addEventListener("click", async () => {
  const f = $("#file").files[0]; if (!f) return avviso("Scegli prima un video");
  const nome = $("#nome").value.trim();
  const ext = (f.name.match(/\.[^.]+$/) || [".mp4"])[0];
  const av = $("#avanzamento"), barra = av.querySelector(".barra div"), txt = av.querySelector("p");
  $("#invia").disabled = true; av.hidden = false; barra.style.width = "0"; txt.textContent = "Preparo il caricamento...";
  try {
    const cartella = await cartellaDaPubblicare();
    const inizio = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", {
      method: "POST",
      headers: {Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": f.type || "video/mp4", "X-Upload-Content-Length": f.size},
      body: JSON.stringify({name: (nome || pulisciNome(f.name)) + ext, parents: [cartella], description: $("#dettagli").value.trim()})
    });
    if (!inizio.ok) throw new Error(await inizio.text());
    const url = inizio.headers.get("Location");
    const PEZZO = 8 * 1024 * 1024;
    for (let da = 0; da < f.size; da += PEZZO) {
      const a = Math.min(da + PEZZO, f.size);
      await new Promise((ok, ko) => {
        const x = new XMLHttpRequest(); x.open("PUT", url);
        x.setRequestHeader("Content-Range", `bytes ${da}-${a - 1}/${f.size}`);
        x.upload.onprogress = ev => { const p = (da + ev.loaded) / f.size * 100; barra.style.width = p + "%"; txt.textContent = `Caricamento ${p.toFixed(0)}%`; };
        x.onload = () => (x.status === 308 || x.status < 300) ? ok() : ko(new Error("Caricamento interrotto (" + x.status + ")"));
        x.onerror = () => ko(new Error("Connessione persa durante il caricamento"));
        x.send(f.slice(da, a));
      });
    }
    barra.style.width = "100%"; txt.textContent = "✅ Video caricato! Entro un'ora trovi i testi nella scheda Approva.";
    $("#file").value = ""; $("#nome").value = ""; $("#dettagli").value = "";
  } catch (e) { txt.textContent = "Errore: " + e.message; }
  $("#invia").disabled = false;
});

$("#accedi").addEventListener("click", () => accedi(!!localStorage.getItem("akira_accesso")));
$("#aggiorna").addEventListener("click", aggiorna);
document.addEventListener("visibilitychange", () => { if (!document.hidden && token) aggiorna(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
preparaAccesso();
try { const t = JSON.parse(localStorage.getItem("akira_token") || "null"); if (t && Date.now() < t.scadenza) { token = t.token; scadenza = t.scadenza; avvia(); } } catch {}
