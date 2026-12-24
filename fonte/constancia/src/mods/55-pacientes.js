/* ---------- Pacientes: internados, transitórios e altas ----------
   Tudo fica só neste aparelho (IndexedDB): nunca vai para a nuvem nem para o backup comum. */
const PT = { started: false, ready: false, ok: true, err: "", patients: {}, meta: {}, urls: {}, unlocked: false, hiddenAt: 0 };
const PTDB = {
  db: null,
  open(name) {
    return new Promise((res, rej) => {
      let r; try { r = indexedDB.open(name, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = () => { const d = r.result; for (const s of ["patients", "meta", "blobs"]) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" }); };
      r.onsuccess = () => { this.db = r.result; res(); }; r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked"));
    });
  },
  req(store, mode, fn) { return new Promise((res, rej) => { try { const t = this.db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); } catch (e) { rej(e); } }); },
  all(s) { return this.req(s, "readonly", st => st.getAll()); },
  get(s, id) { return this.req(s, "readonly", st => st.get(id)); },
  put(s, o) { return this.req(s, "readwrite", st => st.put(o)); },
  del(s, id) { return this.req(s, "readwrite", st => st.delete(id)); }
};
async function ptInit() {
  if (PT.started) return; PT.started = true;
  try {
    if (!("indexedDB" in window) || !indexedDB) throw new Error("sem IndexedDB");
    await PTDB.open("constancia-pacientes-" + userKey);
    for (const p of await PTDB.all("patients")) PT.patients[p.id] = p;
    for (const m of await PTDB.all("meta")) PT.meta[m.id] = m;
  } catch (e) { PT.ok = false; PT.err = String(e && e.message || e); }
  PT.ready = true; ver++; scheduleRender();
}
AFTER_RENDER.push(() => { if (!PT.started && mode !== "loading") ptInit(); });
let ptPersistAsked = false;
function ptSave(p) {
  p.updatedAt = Date.now(); PT.patients[p.id] = p; ver++;
  PTDB.put("patients", p).catch(ptFail);
  if (!ptPersistAsked) { ptPersistAsked = true; try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {} }
  scheduleRender();
}
function ptFail(e) { toast(e && e.name === "QuotaExceededError" ? "Sem espaço neste aparelho. Apague fotos ou altas antigas." : "Não consegui salvar no aparelho. Tente de novo."); }
const ptList = () => Object.values(PT.patients);
const ptActive = kind => ptList().filter(p => !p.archived && p.kind === kind);
const ptPhotos = pid => Object.values(PT.meta).filter(m => m.pid === pid).sort((a, b) => a.at - b.at);
const bedTxt = p => p.leito ? (/^\d/.test(String(p.leito)) ? "Leito " + p.leito : p.leito) : "";
const ptName = p => p.nome || (p.leito ? "Leito " + p.leito : "Sem nome");
const ptAge = p => [p.idade ? p.idade + (/\D/.test(String(p.idade)) ? "" : "a") : "", p.sexo || ""].filter(Boolean).join(" ");
const ptDays = p => p.admit ? Math.max(1, Math.round((parseYmd(today()) - parseYmd(p.admit)) / 864e5) + 1) : null;
const GRAV = { estavel: ["Estável", "green"], atencao: ["Atenção", "amber"], grave: ["Grave", "red"] };
const TSTAT = { avaliar: "Aguardando avaliação", obs: "Em observação", medicado: "Medicado", exame: "Aguardando exame", parecer: "Aguardando parecer/vaga" };
const OUTCOME = { alta: "Alta", liberado: "Liberado", transferido: "Transferido", obito: "Óbito", evasao: "Evasão" };
function atbLines(p) {
  return String(p.atb || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)[\s·\-–—,:]*(?:desde|in[ií]cio|iniciad[oa] em|em)?\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*$/i);
    if (!m || !m[1].trim()) return { txt: l };
    const t = parseYmd(today()); let y = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : t.getFullYear();
    let d = `${y}-${pad(+m[3])}-${pad(+m[2])}`; if (!m[4] && d > today()) d = `${y - 1}-${pad(+m[3])}-${pad(+m[2])}`;
    const D = Math.round((t - parseYmd(d)) / 864e5) + 1;
    return { txt: m[1].trim(), D, start: d };
  });
}
const atbTxt = a => a.D ? `${a.txt} D${a.D}` : a.txt;
const reavLate = p => p.reavAt && p.reavAt <= Date.now();
const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
function waitTxt(ms) { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${pad(m % 60)}`; }

/* ---- PIN ---- */
const PIN_KEY = () => "constancia.ptpin." + userKey;
const ptPin = () => lsGet(PIN_KEY(), null);
async function hashPin(pin) {
  const s = "constancia:" + pin;
  try { if (crypto && crypto.subtle) { const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join(""); } } catch {}
  let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return "f" + h.toString(16);
}
const ptLocked = () => !!ptPin() && !PT.unlocked;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) PT.hiddenAt = Date.now();
  else if (ptPin() && PT.unlocked && PT.hiddenAt && Date.now() - PT.hiddenAt > 5 * 60000) { PT.unlocked = false; if (state.tab === "pacientes") render(); }
});

/* ---- fotos ---- */
function loadImg(file) { return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => res({ im, u }); im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("imagem")); }; im.src = u; }); }
function draw(im, max) { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c; }
async function ptAddPhotos(files, pid) {
  const list = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(f.name || "")); if (!list.length) return;
  if (!PT.patients[pid]) return;
  toast(list.length > 1 ? `Salvando ${list.length} fotos…` : "Salvando foto…");
  let ok = 0;
  for (const f of list) {
    try {
      const { im, u } = await loadImg(f), full = draw(im, 1800), th = draw(im, 360);
      const blob = await new Promise(r => full.toBlob(r, "image/jpeg", .82)); URL.revokeObjectURL(u);
      const id = uid(), meta = { id, pid, at: Date.now() + ok, caption: "", thumb: th.toDataURL("image/jpeg", .7), w: full.width, h: full.height };
      await PTDB.put("blobs", { id, blob }); await PTDB.put("meta", meta); PT.meta[id] = meta; ok++;
    } catch (e) { if (e && e.name === "QuotaExceededError") { ptFail(e); break; } toast("Não consegui abrir uma das imagens (formato não suportado)."); }
  }
  if (ok) { const p = PT.patients[pid]; ptSave(p); toast(ok > 1 ? `${ok} fotos salvas` : "Foto salva"); }
}
async function ptPhotoUrl(id) {
  if (PT.urls[id]) return PT.urls[id];
  const r = await PTDB.get("blobs", id); if (!r) return null;
  return (PT.urls[id] = URL.createObjectURL(r.blob));
}
async function ptDelPhoto(id) { await PTDB.del("blobs", id).catch(() => {}); await PTDB.del("meta", id).catch(() => {}); if (PT.urls[id]) URL.revokeObjectURL(PT.urls[id]); delete PT.urls[id]; delete PT.meta[id]; ver++; }

/* ---- resumo para passagem de plantão ---- */
function ptSummary(p) {
  const L = [], pend = (p.pend || []).filter(x => !x.done), evo = (p.evo || [])[0];
  if (p.kind === "internado") L.push(`${p.leito ? bedTxt(p) + " · " : ""}${ptName(p)}${ptAge(p) ? ", " + ptAge(p) : ""}${p.setor ? " · " + p.setor : ""}${ptDays(p) ? ` · D${ptDays(p)} de internação` : ""}`);
  else L.push(`${p.leito ? p.leito + " · " : ""}${ptName(p)}${ptAge(p) ? ", " + ptAge(p) : ""}${p.chegada ? " · chegou " + hm(p.chegada) : ""} · ${TSTAT[p.status] || ""}`);
  if (p.queixa) L.push("QP: " + p.queixa);
  if (p.hd) L.push("HD: " + p.hd);
  if (p.kind === "internado" && p.grav) L.push("Gravidade: " + GRAV[p.grav][0].toLowerCase());
  if (p.alergias) L.push("Alergias: " + p.alergias);
  if (p.comorb) L.push("Comorbidades: " + p.comorb);
  const atb = atbLines(p); if (atb.length) L.push("ATB: " + atb.map(atbTxt).join(", "));
  if (p.meds) L.push("Em uso: " + p.meds.replace(/\n+/g, "; "));
  if (p.exames) L.push("Exames: " + p.exames.replace(/\n+/g, "; "));
  if (p.plano) L.push("Plano: " + p.plano.replace(/\n+/g, "; "));
  if (pend.length) L.push("Pendências: " + pend.map(x => x.text).join("; "));
  if (p.reavAt && p.kind !== "internado") L.push("Reavaliar às " + hm(p.reavAt));
  if (evo) L.push(`Última evolução (${fmtShort(ymd(new Date(evo.at)))} ${hm(evo.at)}): ${evo.text.replace(/\n+/g, " ")}`);
  return L.join("\n");
}
function copyText(text, label) {
  const fallback = () => openSheet("Copiar", `<p class="small muted" style="margin:0">Selecione o texto e copie.</p><textarea id="ptCopyBox" class="search" style="min-height:280px;font-size:14px">${esc(text)}</textarea>`, "var(--sky)");
  try { navigator.clipboard.writeText(text).then(() => toast(label || "Copiado"), () => { fallback(); setTimeout(() => $("#ptCopyBox")?.select(), 50); }); }
  catch { fallback(); setTimeout(() => $("#ptCopyBox")?.select(), 50); }
}

/* ---- tela ---- */
const ptS = () => (state.pt ||= { sub: "internado", id: null, q: "" });
function ptRow(p) {
  const pend = (p.pend || []).filter(x => !x.done).length, nph = ptPhotos(p.id).length, sel = ptS().id === p.id;
  if (p.archived) return `<button class="pt-row" data-a="ptOpen" data-id="${p.id}" aria-current="${sel}"><span class="pt-bed">${esc(p.leito || "—")}</span><span class="grow"><b>${esc(ptName(p))}</b> <small class="muted">${esc(ptAge(p))}</small><span class="pt-sub">${esc(p.hd || p.queixa || "")}</span></span><span class="pchip" style="--p:var(--slate)">${OUTCOME[p.outcome] || "Arquivado"} · ${p.outAt ? fmtShort(ymd(new Date(p.outAt))) : ""}</span></button>`;
  const meta = []; if (p.kind === "internado" && ptDays(p)) meta.push(`D${ptDays(p)}`); if (pend) meta.push(`${pend} ${pend > 1 ? "pendências" : "pendência"}`); if (nph) meta.push(`${nph} ${nph > 1 ? "fotos" : "foto"}`);
  const atb = p.kind === "internado" ? atbLines(p).filter(a => a.D) : [];
  if (p.kind === "internado") return `<button class="pt-row" data-a="ptOpen" data-id="${p.id}" aria-current="${sel}" style="--g:var(--${GRAV[p.grav || "estavel"][1]})"><span class="pt-bed">${esc(p.leito || "—")}</span><span class="grow"><b>${esc(ptName(p))}</b> <small class="muted">${esc(ptAge(p))}</small><span class="pt-sub">${esc(p.hd || "Sem diagnóstico anotado")}</span><span class="pt-meta">${meta.map(esc).join(" · ")}${atb.length ? ` · ATB ${atb.map(a => esc(atbTxt(a))).join(", ")}` : ""}</span></span><i class="gdot" title="${GRAV[p.grav || "estavel"][0]}"></i></button>`;
  return `<button class="pt-row" data-a="ptOpen" data-id="${p.id}" aria-current="${sel}" style="--g:var(--sky)"><span class="pt-bed small">${p.chegada ? hm(p.chegada) : "—"}</span><span class="grow"><b>${esc(ptName(p))}</b> <small class="muted">${esc(ptAge(p))}${p.leito ? " · " + esc(p.leito) : ""}</small><span class="pt-sub">${esc(p.hd || p.queixa || "")}</span><span class="pt-meta"><span class="tstat">${TSTAT[p.status || "avaliar"]}</span>${p.reavAt ? ` <span class="dchip ${reavLate(p) ? "late" : "today"}">reavaliar ${hm(p.reavAt)}</span>` : ""}${meta.length ? " · " + meta.map(esc).join(" · ") : ""}${p.chegada ? ` · há ${waitTxt(p.chegada)}` : ""}</span></span></button>`;
}
function ptListHtml() {
  const s = ptS(), q = norm(s.q);
  let list = s.sub === "arquivo" ? ptList().filter(p => p.archived) : ptActive(s.sub);
  if (q) list = list.filter(p => norm([p.nome, p.leito, p.setor, p.hd, p.queixa, p.hda].join(" ")).includes(q));
  if (!list.length) return s.q ? `<div class="empty">Ninguém encontrado para “${esc(s.q)}”.</div>` : s.sub === "internado" ? `<div class="empty"><b>Nenhum paciente internado</b>Adicione os pacientes da enfermaria ou da UTI que você acompanha: leito, diagnóstico, antibióticos (com o dia de uso calculado), pendências, evoluções e fotos de exames.<button class="btn" data-a="ptNew">+ Paciente internado</button></div>` : s.sub === "transitorio" ? `<div class="empty"><b>Nenhum paciente transitório</b>Pacientes do pronto atendimento que ainda não internaram: queixa, conduta, status e horário para reavaliar, com aviso na hora.<button class="btn" data-a="ptNew">+ Paciente transitório</button></div>` : `<div class="empty">Nenhuma alta ou liberação arquivada.</div>`;
  if (s.sub === "internado") {
    const by = {}; for (const p of list) (by[p.setor || ""] ||= []).push(p);
    return Object.keys(by).sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b, "pt")).map(k => `${Object.keys(by).length > 1 || k ? `<div class="todo-g">${esc(k || "Sem setor")} · ${by[k].length}</div>` : ""}<div class="box">${by[k].sort((a, b) => String(a.leito || "zz").localeCompare(String(b.leito || "zz"), "pt", { numeric: true })).map(ptRow).join("")}</div>`).join("");
  }
  if (s.sub === "transitorio") return `<div class="box">${list.sort((a, b) => (reavLate(b) ? 1 : 0) - (reavLate(a) ? 1 : 0) || (a.reavAt || 9e15) - (b.reavAt || 9e15) || (a.chegada || 0) - (b.chegada || 0)).map(ptRow).join("")}</div>`;
  return `<div class="box">${list.sort((a, b) => (b.outAt || 0) - (a.outAt || 0)).map(ptRow).join("")}</div>`;
}
function ptSection(title, body, opts = "") { return body ? `<section class="pt-sec ${opts}"><span class="eyebrow">${title}</span>${body}</section>` : ""; }
const ptText = t => t ? `<div class="pt-text">${esc(t)}</div>` : "";
function ptDetail(p) {
  const isInt = p.kind === "internado", photos = ptPhotos(p.id), pend = p.pend || [], evo = p.evo || [];
  let h = `<div class="pt-head"><button class="icon-btn pt-back" data-a="ptBack" aria-label="Voltar para a lista">‹</button><div class="grow"><span class="eyebrow">${p.archived ? (OUTCOME[p.outcome] || "Arquivado") + (p.outAt ? " em " + fmtShort(ymd(new Date(p.outAt))) : "") : isInt ? `Internado${p.setor ? " · " + esc(p.setor) : ""}${ptDays(p) ? ` · D${ptDays(p)} de internação` : ""}` : `Transitório${p.chegada ? " · chegou às " + hm(p.chegada) + ` (há ${waitTxt(p.chegada)})` : ""}`}</span>
    <h2 class="pt-title">${p.leito ? `<span class="pt-bed big">${esc(p.leito)}</span>` : ""}${esc(ptName(p))}${ptAge(p) ? ` <small>${esc(ptAge(p))}</small>` : ""}</h2></div></div>`;
  h += `<div class="row pt-actions"><button class="btn sm" data-a="ptEdit" data-id="${p.id}">Editar dados</button><button class="btn sm ghost" data-a="ptCopy" data-id="${p.id}">Copiar resumo</button>${p.archived ? `<button class="btn sm ghost" data-a="ptRestore" data-id="${p.id}">Reabrir</button><button class="btn sm danger" data-a="ptDelete" data-id="${p.id}">Apagar</button>` : `${isInt ? "" : `<button class="btn sm soft" data-a="ptToInt" data-id="${p.id}">Internar</button>`}<button class="btn sm ghost" data-a="ptOut" data-id="${p.id}">${isInt ? "Alta / saída" : "Liberar / saída"}</button>`}</div>`;
  if (!p.archived) {
    if (isInt) h += `<div class="chips sm">${Object.entries(GRAV).map(([k, [l, t]]) => `<button class="chipbtn" data-a="ptGrav" data-id="${p.id}" data-v="${k}" aria-pressed="${(p.grav || "estavel") === k}" style="--c:var(--${t});--c-soft:var(--${t}-soft)">${l}</button>`).join("")}</div>`;
    else h += `<div class="chips sm">${Object.entries(TSTAT).map(([k, l]) => `<button class="chipbtn" data-a="ptStatus" data-id="${p.id}" data-v="${k}" aria-pressed="${(p.status || "avaliar") === k}" style="--c:var(--sky);--c-soft:var(--sky-soft)">${l}</button>`).join("")}</div>
      <div class="pt-reav ${reavLate(p) ? "late" : ""}"><span class="grow">${p.reavAt ? `<b>Reavaliar às ${hm(p.reavAt)}</b>${reavLate(p) ? " · horário passou" : ` · em ${Math.max(0, Math.round((p.reavAt - Date.now()) / 60000))} min`}` : "Sem horário de reavaliação"}</span>${[30, 60, 120].map(m => `<button class="btn sm ghost" data-a="ptReav" data-id="${p.id}" data-m="${m}">+${m < 60 ? m + " min" : m / 60 + " h"}</button>`).join("")}<input type="time" id="ptReavAt" data-pt-reav="${p.id}" aria-label="Horário para reavaliar" value="${p.reavAt ? hm(p.reavAt) : ""}">${p.reavAt ? `<button class="x" data-a="ptReav" data-id="${p.id}" data-m="0" aria-label="Tirar horário">×</button>` : ""}</div>`;
  }
  if (p.alergias) h += `<div class="pt-allergy"><b>Alergias:</b> ${esc(p.alergias)}</div>`;
  h += `<div class="pt-grid">`;
  h += ptSection(isInt ? "Diagnóstico" : "Queixa e hipótese", (p.queixa ? `<div class="pt-text"><b>QP:</b> ${esc(p.queixa)}</div>` : "") + (p.hd ? `<div class="pt-text"><b>HD:</b> ${esc(p.hd)}</div>` : "") + ptText(p.hda));
  h += ptSection("Comorbidades", ptText(p.comorb));
  const atb = atbLines(p);
  h += ptSection("Antibióticos", atb.length ? `<div class="chips sm">${atb.map(a => `<span class="atb">${esc(a.txt)}${a.D ? ` <b>D${a.D}</b>` : ""}</span>`).join("")}</div>` : "");
  h += ptSection("Medicações / prescrição", ptText(p.meds));
  h += ptSection("Exames", ptText(p.exames));
  h += ptSection(isInt ? "Plano" : "Conduta", ptText(p.plano));
  h += `</div>`;
  if (!p.hd && !p.queixa && !p.hda && !p.plano && !p.meds && !p.exames && !atb.length) h += `<div class="empty small">Sem dados clínicos ainda. Toque em <b>Editar dados</b> para anotar diagnóstico, medicações, exames e plano.</div>`;
  // pendências
  h += `<section class="pt-sec"><span class="eyebrow">Pendências · ${pend.filter(x => !x.done).length}</span>${pend.length ? `<div class="todos">${pend.map(x => `<div class="todo ${x.done ? "done" : ""}" style="--p:var(--sky)"><button class="ncheck" data-a="ptPend" data-id="${p.id}" data-k="${x.id}" aria-pressed="${!!x.done}" aria-label="Concluir"></button><span class="todo-t grow">${esc(x.text)}</span><button class="x" data-a="ptPendDel" data-id="${p.id}" data-k="${x.id}" aria-label="Apagar pendência">×</button></div>`).join("")}</div>` : ""}
    <form data-form="ptPend" data-id="${p.id}" class="pt-inline" data-keep="ptPendIn"><input class="search" id="ptPendIn" name="t" placeholder="ex.: cobrar tomografia, ver hemocultura, falar com a família" autocomplete="off"><button class="btn" type="submit" aria-label="Adicionar pendência">+</button></form></section>`;
  // fotos
  h += `<section class="pt-sec" data-pt-drop="${p.id}"><div class="sec-head"><span class="eyebrow">Fotos · ${photos.length}</span><span class="row"><label class="btn sm" for="ptCam">Câmera<input type="file" id="ptCam" accept="image/*" capture="environment" data-pt-photo="${p.id}" hidden></label><label class="btn sm ghost" for="ptGal">Galeria<input type="file" id="ptGal" accept="image/*" multiple data-pt-photo="${p.id}" hidden></label></span></div>
    ${photos.length ? `<div class="pt-photos">${photos.map(m => `<button class="pt-ph" data-a="ptPhoto" data-k="${m.id}"><img src="${m.thumb}" alt="${esc(m.caption || "Foto do caso")}"><span>${m.caption ? esc(m.caption) : fmtShort(ymd(new Date(m.at))) + " " + hm(m.at)}</span></button>`).join("")}</div>` : `<div class="empty small">Fotos de ECG, exames, raio-X, lesões, prescrição.${isWide() ? " Você também pode arrastar imagens para cá ou colar com Ctrl+V." : ""}</div>`}</section>`;
  // evoluções
  h += `<section class="pt-sec"><span class="eyebrow">Evoluções e anotações · ${evo.length}</span>
    <form data-form="ptEvo" data-id="${p.id}" class="pt-evo-form"><textarea id="ptEvoIn" name="t" rows="3" placeholder="Evolução, intercorrência, resultado de exame, conversa com a família…"></textarea><button class="btn" type="submit">Salvar anotação</button></form>
    ${evo.length ? `<div class="pt-evos">${evo.map(e => `<div class="pt-evo"><div class="row"><b class="num">${fmtShort(ymd(new Date(e.at)))} · ${hm(e.at)}</b><span class="grow"></span><button class="x" data-a="ptEvoDel" data-id="${p.id}" data-k="${e.id}" aria-label="Apagar anotação">×</button></div><div class="pt-text">${esc(e.text)}</div></div>`).join("")}</div>` : ""}</section>`;
  return h;
}
VIEWS.pacientes = function viewPacientes() {
  if (!PT.started) ptInit();
  let h = `<div class="sec-head"><h1 class="h-sec">Pacientes</h1><span class="row">${ptPin() && PT.unlocked ? `<button class="btn sm ghost" data-a="ptLockNow">Bloquear</button>` : ""}<button class="btn sm ghost" data-a="ptOptions">Opções</button>${ptLocked() || !PT.ready || !PT.ok ? "" : `<button class="btn" data-a="ptNew">+ Paciente</button>`}</span></div>`;
  if (!PT.ready) return h + `<div class="loading"><div class="spin"></div>Abrindo os pacientes…</div>`;
  if (!PT.ok) return h + `<div class="err">Este navegador não deixa guardar dados de pacientes aqui (${esc(PT.err)}). Isso acontece em janela anônima ou com o armazenamento bloqueado. Abra o app normalmente ou instalado.</div>`;
  if (ptLocked()) return h + `<section class="pt-lock card"><span class="eyebrow">Protegido por PIN</span><h2 class="h-sec">Digite seu PIN</h2><form data-form="ptUnlock" class="row"><input class="search" id="ptPinIn" name="pin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" style="max-width:180px" autofocus><button class="btn" type="submit">Abrir</button></form><p class="small muted" style="margin:0">O PIN protege só esta seção, neste aparelho.</p></section>`;
  const s = ptS(), nI = ptActive("internado").length, nT = ptActive("transitorio").length, nA = ptList().filter(p => p.archived).length;
  const sel = s.id && PT.patients[s.id] ? PT.patients[s.id] : null; if (!sel) s.id = null;
  const tl = (t, n) => `${t}<b class="pt-n">${n}</b>`;
  h += seg("pt", { internado: tl("Internados", nI), transitorio: tl("Transitórios", nT), arquivo: tl("Altas", nA) }, s.sub, "ptSub").replace('class="seg"', 'class="seg pt-tabs"');
  let L = `<div class="pt-tools"><input class="search" id="ptQ" data-pt-q="1" type="search" placeholder="Buscar nome, leito, diagnóstico…" value="${esc(s.q)}" aria-label="Buscar pacientes">${s.sub === "internado" && nI ? `<button class="btn sm ghost" data-a="ptHandoff">Copiar passagem de plantão</button>` : ""}${s.sub === "transitorio" && nT ? `<button class="btn sm ghost" data-a="ptHandoffT">Copiar lista</button>` : ""}</div>` + ptListHtml();
  L += `<p class="small muted" style="margin:0">Os pacientes ficam guardados só neste aparelho: não vão para a nuvem nem para o backup comum. Prefira iniciais e leito no lugar do nome completo.</p>`;
  const R = sel ? ptDetail(sel) : `<div class="empty pt-empty-detail">Escolha um paciente na lista para ver o caso.</div>`;
  return h + `<div class="pt-split ${sel ? "has-sel" : ""}"><div class="pt-list">${L}</div><div class="pt-detail">${R}</div></div>`;
};
function ptForm(p) {
  const isInt = p.kind === "internado", setores = [...new Set(ptList().map(x => x.setor).filter(Boolean))];
  return `<form data-form="ptStore" data-id="${p.id || ""}">
    <div class="field"><span>Tipo</span>${radios("kind", { internado: "Internado", transitorio: "Transitório (PA)" }, p.kind)}</div>
    <div class="fields"><label class="field" style="grid-column:span 2"><span>Nome ou iniciais</span><input id="pt-n" name="nome" value="${esc(p.nome || "")}" placeholder="ex.: J.S.M." autocomplete="off"></label><label class="field"><span>Idade</span><input id="pt-i" name="idade" inputmode="numeric" value="${esc(p.idade || "")}" placeholder="ex.: 68 ou 8m"></label></div>
    <div class="field"><span>Sexo</span>${radios("sexo", { M: "Masculino", F: "Feminino", "": "Não informar" }, p.sexo || "")}</div>
    <div class="fields"><label class="field"><span>${isInt ? "Leito" : "Leito / sala / box"}</span><input id="pt-l" name="leito" value="${esc(p.leito || "")}" autocomplete="off"></label><label class="field"><span>Setor / hospital</span><input id="pt-s" name="setor" list="ptSetores" value="${esc(p.setor || "")}" placeholder="ex.: Enfermaria, UTI, PA" autocomplete="off"></label>
      <label class="field" data-show-if="kind=internado"><span>Data da internação</span><input id="pt-a" type="date" name="admit" value="${esc(p.admit || today())}" max="${today()}"></label>
      <label class="field" data-show-if="kind=transitorio"><span>Chegada</span><input id="pt-c" type="time" name="chegada" value="${p.chegada ? hm(p.chegada) : nowHM()}"></label></div>
    <datalist id="ptSetores">${setores.map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <label class="field" data-show-if="kind=transitorio"><span>Queixa principal</span><input id="pt-q" name="queixa" value="${esc(p.queixa || "")}"></label>
    <label class="field"><span>Hipótese diagnóstica / diagnóstico</span><input id="pt-hd" name="hd" value="${esc(p.hd || "")}"></label>
    <label class="field"><span>História / resumo do caso</span><textarea id="pt-h" name="hda">${esc(p.hda || "")}</textarea></label>
    <div class="fields"><label class="field"><span>Comorbidades</span><input id="pt-cm" name="comorb" value="${esc(p.comorb || "")}"></label><label class="field"><span>Alergias</span><input id="pt-al" name="alergias" value="${esc(p.alergias || "")}" placeholder="nega / dipirona…"></label></div>
    <label class="field"><span>Antibióticos — um por linha, com a data de início (o app calcula o dia)</span><textarea id="pt-atb" name="atb" style="min-height:70px" placeholder="Ceftriaxona 20/12&#10;Azitromicina 20/12">${esc(p.atb || "")}</textarea></label>
    <label class="field"><span>Medicações / prescrição</span><textarea id="pt-m" name="meds" style="min-height:70px">${esc(p.meds || "")}</textarea></label>
    <label class="field"><span>Exames e resultados</span><textarea id="pt-e" name="exames" style="min-height:70px">${esc(p.exames || "")}</textarea></label>
    <label class="field"><span>Plano / conduta</span><textarea id="pt-p" name="plano" style="min-height:70px">${esc(p.plano || "")}</textarea></label>
    <button class="btn big" type="submit">${p.id ? "Salvar" : "Adicionar paciente"}</button></form>`;
}
Object.assign(A, {
  ptSub(el) { const s = ptS(); s.sub = el.dataset.v; s.id = null; render(); },
  ptOpen(el) { ptS().id = el.dataset.id; render(); if (!isWide()) window.scrollTo(0, 0); },
  ptBack() { ptS().id = null; render(); },
  ptNew() { const s = ptS(); openSheet("Novo paciente", ptForm({ kind: s.sub === "transitorio" ? "transitorio" : "internado", grav: "estavel", status: "avaliar" }), "var(--sky)"); setTimeout(() => $("#pt-n")?.focus(), 60); },
  ptEdit(el) { const p = PT.patients[el.dataset.id]; if (p) openSheet("Dados do paciente", ptForm(p), "var(--sky)"); },
  ptGrav(el) { const p = clone(PT.patients[el.dataset.id]); p.grav = el.dataset.v; ptSave(p); },
  ptStatus(el) { const p = clone(PT.patients[el.dataset.id]); p.status = el.dataset.v; ptSave(p); },
  ptReav(el) { audioUnlock(); const p = clone(PT.patients[el.dataset.id]), m = +el.dataset.m; p.reavAt = m ? Date.now() + m * 60000 : null; p.reavFired = null; ptSave(p); if (m) toast(`Aviso para reavaliar às ${hm(p.reavAt)}`); },
  ptPend(el) { const p = clone(PT.patients[el.dataset.id]); const x = (p.pend || []).find(y => y.id === el.dataset.k); if (x) { x.done = !x.done; ptSave(p); } },
  ptPendDel(el) { const p = clone(PT.patients[el.dataset.id]); p.pend = (p.pend || []).filter(y => y.id !== el.dataset.k); ptSave(p); },
  ptEvoDel(el) { if (!armed(el)) return; const p = clone(PT.patients[el.dataset.id]); p.evo = (p.evo || []).filter(y => y.id !== el.dataset.k); ptSave(p); },
  ptToInt(el) { const p = clone(PT.patients[el.dataset.id]); p.kind = "internado"; p.admit = today(); p.grav = p.grav || "estavel"; p.reavAt = null; ptSave(p); ptS().sub = "internado"; toast("Paciente movido para Internados"); },
  ptOut(el) {
    const p = PT.patients[el.dataset.id];
    openSheet(p.kind === "internado" ? "Alta / saída" : "Liberar / saída", `<p class="small muted" style="margin:0">O paciente vai para a aba Altas, com tudo o que foi anotado. Dá para reabrir depois.</p><div class="list">${Object.entries(OUTCOME).map(([k, l]) => `<button class="btn ${k === (p.kind === "internado" ? "alta" : "liberado") ? "" : "ghost"}" data-a="ptOutDo" data-id="${p.id}" data-v="${k}">${l}</button>`).join("")}</div>`, "var(--sky)");
  },
  ptOutDo(el) { const p = clone(PT.patients[el.dataset.id]); p.archived = true; p.outcome = el.dataset.v; p.outAt = Date.now(); p.reavAt = null; ptSave(p); closeSheet(); ptS().id = null; toast(`${OUTCOME[p.outcome]} registrada · ${ptName(p)}`); },
  ptRestore(el) { const p = clone(PT.patients[el.dataset.id]); p.archived = false; p.outcome = null; p.outAt = null; ptSave(p); ptS().sub = p.kind; toast("Paciente reaberto"); },
  async ptDelete(el) {
    if (!armed(el)) return; const id = el.dataset.id;
    for (const m of ptPhotos(id)) await ptDelPhoto(m.id);
    await PTDB.del("patients", id).catch(ptFail); delete PT.patients[id]; ptS().id = null; ver++; render(); toast("Paciente apagado deste aparelho");
  },
  ptCopy(el) { copyText(ptSummary(PT.patients[el.dataset.id]), "Resumo copiado"); },
  ptHandoff() {
    const list = ptActive("internado").sort((a, b) => (a.setor || "").localeCompare(b.setor || "", "pt") || String(a.leito || "zz").localeCompare(String(b.leito || "zz"), "pt", { numeric: true }));
    copyText(`Passagem de plantão · ${fmtDay(today())} ${nowHM()}\n${list.length} internados\n\n` + list.map(ptSummary).join("\n\n"), "Passagem copiada");
  },
  ptHandoffT() { const list = ptActive("transitorio").sort((a, b) => (a.chegada || 0) - (b.chegada || 0)); copyText(`Transitórios · ${fmtDay(today())} ${nowHM()}\n\n` + list.map(ptSummary).join("\n\n"), "Lista copiada"); },
  async ptPhoto(el) {
    const m = PT.meta[el.dataset.k]; if (!m) return;
    const list = ptPhotos(m.pid), i = list.findIndex(x => x.id === m.id), url = await ptPhotoUrl(m.id);
    openSheet(m.caption || "Foto", `<div class="pt-viewer"><img src="${url || m.thumb}" alt="${esc(m.caption || "Foto do caso")}"></div>
      <div class="row"><button class="btn sm ghost" data-a="ptPhoto" data-k="${list[(i - 1 + list.length) % list.length].id}" ${list.length < 2 ? "disabled" : ""}>‹ Anterior</button><span class="grow small muted" style="text-align:center">${i + 1} de ${list.length} · ${fmtDay(ymd(new Date(m.at)))} ${hm(m.at)}</span><button class="btn sm ghost" data-a="ptPhoto" data-k="${list[(i + 1) % list.length].id}" ${list.length < 2 ? "disabled" : ""}>Próxima ›</button></div>
      <form data-form="ptCaption" data-k="${m.id}" class="row"><input class="search grow" id="ptCapIn" name="c" value="${esc(m.caption || "")}" placeholder="Legenda (ex.: ECG da admissão)"><button class="btn" type="submit">Salvar legenda</button></form>
      <button class="btn danger" data-a="ptPhotoDel" data-k="${m.id}">Apagar foto</button>`, "var(--sky)");
  },
  async ptPhotoDel(el) { if (!armed(el)) return; const m = PT.meta[el.dataset.k]; await ptDelPhoto(el.dataset.k); closeSheet(); if (m && PT.patients[m.pid]) ptSave(PT.patients[m.pid]); else render(); toast("Foto apagada"); },
  ptLockNow() { PT.unlocked = false; render(); },
  ptOptions() {
    const pin = ptPin(), arch = ptList().filter(p => p.archived), old = arch.filter(p => p.outAt && Date.now() - p.outAt > 30 * 864e5), nT = ptActive("transitorio").length;
    const nPh = Object.keys(PT.meta).length;
    openSheet("Pacientes · opções", `<div class="card small">Os dados de pacientes ficam só neste aparelho e neste navegador: ${ptList().length} pacientes e ${nPh} fotos. Eles não entram no backup comum do app e não vão para a nuvem. Para levar a outro aparelho, use Exportar e Importar.</div>
      <section class="sec"><span class="eyebrow">PIN</span>${pin ? `<div class="row"><span class="grow small">Esta seção pede PIN ao abrir e se bloqueia após 5 min fora do app.</span><button class="btn sm danger" data-a="ptPinOff">Remover PIN</button></div>` : `<form data-form="ptPinSet" class="row"><input class="search" id="ptPinNew" name="pin" type="password" inputmode="numeric" placeholder="Novo PIN (4+ dígitos)" style="max-width:200px" autocomplete="new-password"><button class="btn" type="submit">Proteger com PIN</button></form><p class="small muted" style="margin:0">Se esquecer o PIN, não há como recuperar os pacientes sem apagar os dados do app.</p>`}</section>
      <section class="sec"><span class="eyebrow">Fim do plantão</span><button class="btn ghost" data-a="ptEndShift" ${nT ? "" : "disabled"}>Liberar todos os transitórios (${nT})</button></section>
      <section class="sec"><span class="eyebrow">Cópia de segurança</span><div class="row"><button class="btn grow" data-a="ptExport">Exportar pacientes (.json)</button><label class="btn ghost grow" for="ptImp">Importar<input type="file" id="ptImp" accept=".json,application/json" data-pt-import="1" hidden></label></div><p class="small muted" style="margin:0">O arquivo leva as fotos junto e não tem senha: guarde em lugar seguro e apague quando não precisar mais.</p></section>
      <section class="sec"><span class="eyebrow">Limpeza</span><button class="btn danger" data-a="ptPurgeOld" ${old.length ? "" : "disabled"}>Apagar altas com mais de 30 dias (${old.length})</button><button class="btn danger" data-a="ptPurgeAll" ${ptList().length ? "" : "disabled"}>Apagar todos os pacientes deste aparelho</button></section>`, "var(--sky)");
  },
  ptPinOff(el) { if (!armed(el)) return; lsSet(PIN_KEY(), null); PT.unlocked = false; closeSheet(); render(); toast("PIN removido"); },
  ptEndShift(el) { if (!armed(el)) return; for (const p of ptActive("transitorio")) { const q = clone(p); q.archived = true; q.outcome = "liberado"; q.outAt = Date.now(); q.reavAt = null; ptSave(q); } closeSheet(); toast("Transitórios liberados"); },
  async ptPurgeOld(el) { if (!armed(el)) return; for (const p of ptList().filter(p => p.archived && p.outAt && Date.now() - p.outAt > 30 * 864e5)) { for (const m of ptPhotos(p.id)) await ptDelPhoto(m.id); await PTDB.del("patients", p.id).catch(() => {}); delete PT.patients[p.id]; } ver++; closeSheet(); render(); toast("Altas antigas apagadas"); },
  async ptPurgeAll(el) { if (!armed(el)) return; for (const m of Object.keys(PT.meta)) await ptDelPhoto(m); for (const id of Object.keys(PT.patients)) { await PTDB.del("patients", id).catch(() => {}); delete PT.patients[id]; } ptS().id = null; ver++; closeSheet(); render(); toast("Pacientes apagados deste aparelho"); },
  async ptExport() {
    toast("Preparando o arquivo…");
    const photos = [];
    for (const m of Object.values(PT.meta)) { const r = await PTDB.get("blobs", m.id); if (!r) continue; const data = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(r.blob); }); photos.push({ ...m, data }); }
    const ok = await saveTextFile(`pacientes-${today()}.json`, JSON.stringify({ app: "constancia-pacientes", v: 1, at: Date.now(), patients: ptList(), photos }), "application/json");
    if (ok) toast("Arquivo exportado");
  }
});
Object.assign(FORMS, {
  ptStore(f, fd) {
    const id = f.dataset.id || uid(), old = PT.patients[id] || { pend: [], evo: [], grav: "estavel", status: "avaliar", createdAt: Date.now() };
    const g = k => String(fd.get(k) || "").trim(), kind = fd.get("kind") || "internado";
    if (!g("nome") && !g("leito")) return toast("Informe o nome, as iniciais ou o leito.");
    let chegada = old.chegada || null;
    if (kind === "transitorio" && g("chegada")) { const d = new Date(), [hh, mm] = g("chegada").split(":").map(Number); d.setHours(hh, mm, 0, 0); if (d.getTime() - Date.now() > 3600000) d.setDate(d.getDate() - 1); chegada = d.getTime(); }
    if (kind === "transitorio" && !chegada) chegada = Date.now();
    const p = { ...clone(old), id, kind, nome: g("nome"), idade: g("idade"), sexo: fd.get("sexo") || "", leito: g("leito"), setor: g("setor"), admit: kind === "internado" ? (g("admit") || old.admit || today()) : old.admit || "", chegada, queixa: g("queixa"), hd: g("hd"), hda: g("hda"), comorb: g("comorb"), alergias: g("alergias"), atb: g("atb"), meds: g("meds"), exames: g("exames"), plano: g("plano") };
    ptSave(p); const s = ptS(); s.id = id; if (!p.archived) s.sub = kind; closeSheet(); toast(f.dataset.id ? "Dados salvos" : "Paciente adicionado");
  },
  ptPend(f, fd) { const t = String(fd.get("t") || "").trim(); if (!t) return; const p = clone(PT.patients[f.dataset.id]); p.pend = [...(p.pend || []), { id: uid(), text: t, done: false }]; ptSave(p); renderKeep("ptPendIn"); },
  ptEvo(f, fd) { const t = String(fd.get("t") || "").trim(); if (!t) return; const p = clone(PT.patients[f.dataset.id]); p.evo = [{ id: uid(), at: Date.now(), text: t }, ...(p.evo || [])]; ptSave(p); renderDeferred = false; render(); toast("Anotação salva"); },
  async ptCaption(f, fd) { const m = PT.meta[f.dataset.k]; if (!m) return; m.caption = String(fd.get("c") || "").trim(); await PTDB.put("meta", m).catch(ptFail); ver++; closeSheet(); render(); },
  async ptUnlock(f, fd) { const ok = (await hashPin(String(fd.get("pin") || ""))) === ptPin(); if (ok) { PT.unlocked = true; render(); } else { toast("PIN incorreto"); f.reset(); $("#ptPinIn")?.focus(); } },
  async ptPinSet(f, fd) { const pin = String(fd.get("pin") || "").trim(); if (pin.length < 4) return toast("Use pelo menos 4 dígitos."); lsSet(PIN_KEY(), await hashPin(pin)); PT.unlocked = true; closeSheet(); render(); toast("Seção protegida com PIN"); }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.ptPhoto && t.files && t.files.length) { ptAddPhotos(t.files, t.dataset.ptPhoto); t.value = ""; }
  if (t.dataset && t.dataset.ptReav && t.value) { const p = clone(PT.patients[t.dataset.ptReav]); const d = new Date(), [hh, mm] = t.value.split(":").map(Number); d.setHours(hh, mm, 0, 0); if (Date.now() - d.getTime() > 3600000) d.setDate(d.getDate() + 1); p.reavAt = d.getTime(); p.reavFired = null; ptSave(p); audioUnlock(); toast(`Aviso para reavaliar às ${hm(p.reavAt)}`); }
  if (t.dataset && t.dataset.ptImport && t.files && t.files[0]) {
    t.files[0].text().then(async txt => {
      let d; try { d = JSON.parse(txt); } catch { return toast("Esse arquivo não é uma exportação de pacientes."); }
      if (!d || d.app !== "constancia-pacientes") return toast("Esse arquivo não é uma exportação de pacientes.");
      let n = 0;
      for (const p of d.patients || []) if (p && p.id) { PT.patients[p.id] = p; await PTDB.put("patients", p).catch(() => {}); n++; }
      for (const ph of d.photos || []) { if (!ph || !ph.id || !ph.data) continue; const blob = await (await fetch(ph.data)).blob(); const { data, ...meta } = ph; await PTDB.put("blobs", { id: ph.id, blob }).catch(() => {}); await PTDB.put("meta", meta).catch(() => {}); PT.meta[ph.id] = meta; }
      ver++; closeSheet(); render(); toast(`${n} pacientes importados`);
    }); t.value = "";
  }
});
document.addEventListener("input", e => { const t = e.target; if (t.dataset && t.dataset.ptQ) { ptS().q = t.value; const pos = t.selectionStart; renderDeferred = false; render(); const n = $("#ptQ"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } } });
document.addEventListener("dragover", e => { if (e.target.closest && e.target.closest("[data-pt-drop]")) { e.preventDefault(); e.target.closest("[data-pt-drop]").classList.add("drop-on"); } });
document.addEventListener("dragleave", e => { const z = e.target.closest && e.target.closest("[data-pt-drop]"); if (z) z.classList.remove("drop-on"); });
document.addEventListener("drop", e => { const z = e.target.closest && e.target.closest("[data-pt-drop]"); if (!z) return; e.preventDefault(); z.classList.remove("drop-on"); if (e.dataTransfer && e.dataTransfer.files.length) ptAddPhotos(e.dataTransfer.files, z.dataset.ptDrop); });
document.addEventListener("paste", e => {
  if (state.tab !== "pacientes" || ptLocked()) return; const id = ptS().id; if (!id || !$("#sheet").hidden) return;
  const files = [...(e.clipboardData && e.clipboardData.files || [])].filter(f => /^image\//.test(f.type)); if (files.length) { e.preventDefault(); ptAddPhotos(files, id); }
});
/* aviso na hora de reavaliar */
let ptLastCheck = 0;
TICKS.push(() => {
  if (!PT.ready || !PT.ok || Date.now() - ptLastCheck < 10000) return; ptLastCheck = Date.now();
  for (const p of ptActive("transitorio")) {
    if (!p.reavAt || p.reavAt > Date.now() || p.reavFired === p.reavAt) continue;
    const q = clone(p); q.reavFired = p.reavAt; ptSave(q);
    if (Date.now() - p.reavAt > 3 * 3600000) continue;
    const who = `${p.leito ? p.leito + " · " : ""}${ptLocked() ? "paciente transitório" : ptName(p)}`;
    chime("lembrete"); buzz([300, 150, 300, 150, 300]); notify("Reavaliar paciente", who); showAlert("Reavaliar paciente", who, "var(--sky)");
  }
});
/* resumo na tela Hoje */
function ptHojeCard() {
  if (!PT.ready || !PT.ok) return "";
  const I = ptActive("internado"), T = ptActive("transitorio"); if (!I.length && !T.length) return "";
  const reav = T.filter(p => p.reavAt).sort((a, b) => a.reavAt - b.reavAt), pend = I.concat(T).reduce((s, p) => s + (p.pend || []).filter(x => !x.done).length, 0);
  const locked = ptLocked();
  return `<section class="pt-hoje" style="--tone:var(--sky)"><div class="sec-head"><h2 class="h-sec">Pacientes</h2><button class="link" data-a="tab" data-to="pacientes">abrir</button></div>
    <div class="stats"><div class="stat"><b class="num">${I.length}</b><span>internados</span></div><div class="stat"><b class="num">${T.length}</b><span>transitórios</span></div><div class="stat"><b class="num">${pend}</b><span>pendências</span></div></div>
    ${reav.length ? `<div class="todos">${reav.slice(0, 4).map(p => `<button class="todo-main pt-mini" data-a="ptGo" data-id="${p.id}"><span class="dchip ${reavLate(p) ? "late" : "today"}">${hm(p.reavAt)}</span> <span class="todo-t">Reavaliar ${esc([p.leito, locked ? "" : ptName(p)].filter(Boolean).join(" · ") || "paciente")}</span></button>`).join("")}</div>` : ""}</section>`;
}
Object.assign(A, { ptGo(el) { const p = PT.patients[el.dataset.id]; if (!p) return; const s = ptS(); s.sub = p.kind; s.id = p.id; A.tab({ dataset: { to: "pacientes" } }); } });
