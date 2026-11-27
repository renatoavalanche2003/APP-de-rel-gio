/* ---------- Cardio: blocos dentro do treino ou sessões avulsas ---------- */
// dist: usa distância · speed: mostra km/h · pace: unidade do pace · incl: inclinação · level: nível/resistência · m: distância em metros
const CARDIO = {
  corrida: { l: "Corrida (rua)", dist: 1, pace: "km" },
  esteira: { l: "Esteira", dist: 1, speed: 1, pace: "km", incl: 1 },
  caminhada: { l: "Caminhada", dist: 1, pace: "km", incl: 1 },
  bike: { l: "Bike ergométrica", dist: 1, speed: 1, level: 1, cad: 1 },
  ciclismo: { l: "Ciclismo (rua)", dist: 1, speed: 1 },
  eliptico: { l: "Elíptico", dist: 1, level: 1, cad: 1 },
  remo: { l: "Remo", dist: 1, m: 1, pace: "500", level: 1, cad: 1 },
  escada: { l: "Escada / simulador", level: 1 },
  natacao: { l: "Natação", dist: 1, m: 1, pace: "100" },
  corda: { l: "Pular corda" },
  hiit: { l: "HIIT / intervalado" },
  esporte: { l: "Esporte (futsal, etc.)" },
  outro: { l: "Outro" }
};
const cmod = c => CARDIO[c && c.mod] || CARDIO.outro;
function parseDur(v) {
  const s = String(v ?? "").trim().toLowerCase().replace(",", "."); if (!s) return 0;
  let m = s.match(/^(\d+)\s*h\s*(\d+)?\s*(?:m|min)?$/); if (m) return num(m[1]) * 60 + num(m[2] || 0);
  m = s.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutos?)?$/); if (m) return num(m[1]);
  const p = s.split(":").map(Number); if (p.some(isNaN)) return 0;
  if (p.length === 2) return p[0] + p[1] / 60;
  if (p.length === 3) return p[0] * 60 + p[1] + p[2] / 60;
  return 0;
}
function fmtDur(min) { if (!(min > 0)) return "—"; const s = Math.round(min * 60), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; }
function fmtPace(minPerKm) { if (!(minPerKm > 0) || !isFinite(minPerKm)) return "—"; const s = Math.round(minPerKm * 60); return `${Math.floor(s / 60)}:${pad(s % 60)}`; }
function cardioCalc(c) {
  let min = num(c.min), km = num(c.km), kmh = num(c.kmh), pace = num(c.pace);
  if (min && km) { kmh = km / (min / 60); pace = min / km; }
  else if (min && kmh) { km = kmh * min / 60; pace = 60 / kmh; }
  else if (min && pace) { km = min / pace; kmh = 60 / pace; }
  else if (km && kmh) { min = km / kmh * 60; pace = 60 / kmh; }
  else if (km && pace) { min = km * pace; kmh = 60 / pace; }
  else if (kmh) pace = 60 / kmh; else if (pace) kmh = 60 / pace;
  const r = x => x ? Math.round(x * 1000) / 1000 : 0;
  return { min: r(min), km: r(km), kmh: r(kmh), pace: r(pace) };
}
function paceTxt(c) { // pace na unidade do esporte
  const md = cmod(c); if (!c.pace) return "";
  if (md.pace === "500") return `${fmtPace(c.pace / 2)}/500 m`;
  if (md.pace === "100") return `${fmtPace(c.pace / 10)}/100 m`;
  return `${fmtPace(c.pace)}/km`;
}
const distTxt = c => !c.km ? "" : cmod(c).m ? `${fmtNum(Math.round(c.km * 1000))} m` : `${fmtNum(Math.round(c.km * 100) / 100)} km`;
function hrZone(hr) {
  const max = num((doc("prefs") || {}).fcMax); if (!max || !hr) return "";
  const p = hr / max; const z = p < .6 ? 1 : p < .7 ? 2 : p < .8 ? 3 : p < .9 ? 4 : 5;
  return `Z${z} (${Math.round(p * 100)}% FCmáx)`;
}
function cardioParts(c) {
  const md = cmod(c), out = [];
  if (c.min) out.push(fmtDur(c.min)); if (c.km) out.push(distTxt(c));
  if (md.pace && c.pace) out.push(paceTxt(c)); if ((md.speed || !md.pace) && c.kmh && md.dist) out.push(`${fmtNum(Math.round(c.kmh * 10) / 10)} km/h`);
  if (num(c.incline)) out.push(`incl. ${fmtNum(num(c.incline))}%`); if (num(c.level)) out.push(`nível ${fmtNum(num(c.level))}`); if (num(c.cad)) out.push(`${fmtNum(num(c.cad))} rpm`);
  if (num(c.hrAvg)) out.push(`FC ${num(c.hrAvg)}${num(c.hrMax) ? "/" + num(c.hrMax) : ""} bpm`); if (num(c.kcal)) out.push(`${fmtNum(num(c.kcal))} kcal`); if (num(c.rpe)) out.push(`RPE ${num(c.rpe)}`);
  return out;
}
const cardioLine = c => cmod(c).l + (cardioParts(c).length ? " · " + cardioParts(c).join(" · ") : "");
const blocksOf = w => (w && w.cardio) || [];
const blockFilled = c => num(c.min) > 0 || num(c.km) > 0;
function cardioCard(c, i, editable) {
  const md = cmod(c), z = hrZone(num(c.hrAvg));
  return `<div class="cardio-card">
    <div class="ex-head"><b>${esc(md.l)}</b>${editable ? `<button class="btn sm ghost" data-a="editCardio" data-i="${i}">${blockFilled(c) ? "Editar" : "Preencher"}</button><button class="x" data-a="removeCardio" data-i="${i}" aria-label="Remover cardio">×</button>` : ""}</div>
    ${blockFilled(c) ? `<div class="cstats">${c.min ? `<div><b class="num">${fmtDur(c.min)}</b><span>tempo</span></div>` : ""}${c.km ? `<div><b class="num">${distTxt(c)}</b><span>distância</span></div>` : ""}${md.pace && c.pace ? `<div><b class="num">${paceTxt(c).split("/")[0]}</b><span>pace /${paceTxt(c).split("/")[1]}</span></div>` : ""}${(md.speed || (!md.pace && md.dist)) && c.kmh ? `<div><b class="num">${fmtNum(Math.round(c.kmh * 10) / 10)}</b><span>km/h</span></div>` : ""}${num(c.hrAvg) ? `<div><b class="num">${num(c.hrAvg)}</b><span>FC média${z ? " · " + z.split(" ")[0] : ""}</span></div>` : ""}</div>` : `<div class="small muted">Toque em Preencher para anotar tempo, distância e o resto.</div>`}
    ${(() => { const rest = []; if (num(c.incline)) rest.push(`inclinação ${fmtNum(num(c.incline))}%`); if (num(c.level)) rest.push(`nível ${fmtNum(num(c.level))}`); if (num(c.cad)) rest.push(`cadência ${fmtNum(num(c.cad))}`); if (num(c.hrMax)) rest.push(`FC máx ${num(c.hrMax)}`); if (num(c.kcal)) rest.push(`${fmtNum(num(c.kcal))} kcal`); if (num(c.rpe)) rest.push(`RPE ${num(c.rpe)}/10`); if (z) rest.push(z); return rest.length ? `<div class="small muted">${rest.join(" · ")}</div>` : ""; })()}
    ${c.intervals ? `<div class="small"><b>Intervalos:</b> ${esc(c.intervals)}</div>` : ""}${c.notes ? `<div class="small muted">${esc(c.notes)}</div>` : ""}
  </div>`;
}
function cardioForm(c, opts) {
  c = c || { mod: (doc("prefs") || {}).lastCardio || "corrida" };
  const md = cmod(c), v = x => x ? fmtNum(x).replace(/\./g, "") : "";
  return `<form data-form="cardio" data-i="${opts.i ?? ""}" data-mode="${opts.mode}">
    ${opts.mode === "solo" ? `<div class="fields"><label class="field"><span>Data</span><input id="cd-date" type="date" name="date" value="${opts.date || today()}" max="${today()}"></label><label class="field"><span>Hora (opcional)</span><input id="cd-time" type="time" name="time"></label></div>` : ""}
    <label class="field"><span>Modalidade</span><select id="cd-mod" name="mod" data-cardio-mod="1">${Object.entries(CARDIO).map(([k, x]) => `<option value="${k}" ${k === c.mod ? "selected" : ""}>${x.l}</option>`).join("")}</select></label>
    <div class="fields">
      <label class="field"><span>Tempo (min ou h:mm:ss)</span><input id="cd-min" name="min" inputmode="text" placeholder="30 ou 28:45" value="${c.min ? fmtDur(c.min) : ""}"></label>
      <label class="field" data-cf="dist"><span>Distância (${md.m ? "m" : "km"})</span><input id="cd-km" name="km" inputmode="decimal" placeholder="${md.m ? "1500" : "5"}" value="${c.km ? v(md.m ? Math.round(c.km * 1000) : Math.round(c.km * 100) / 100) : ""}"></label>
      <label class="field" data-cf="speed"><span>Velocidade (km/h)</span><input id="cd-kmh" name="kmh" inputmode="decimal" placeholder="10" value="${c.kmh && md.speed ? v(Math.round(c.kmh * 10) / 10) : ""}"></label>
      <label class="field" data-cf="pace"><span>Pace (min/km)</span><input id="cd-pace" name="pace" inputmode="text" placeholder="5:30" value="${c.pace && md.pace === "km" ? fmtPace(c.pace) : ""}"></label>
      <label class="field" data-cf="incl"><span>Inclinação (%)</span><input id="cd-incl" name="incline" inputmode="decimal" value="${esc(c.incline || "")}"></label>
      <label class="field" data-cf="level"><span>Nível / carga</span><input id="cd-level" name="level" inputmode="decimal" value="${esc(c.level || "")}"></label>
      <label class="field" data-cf="cad"><span>Cadência (rpm/spm)</span><input id="cd-cad" name="cad" inputmode="numeric" value="${esc(c.cad || "")}"></label>
    </div>
    <p class="calc-out small" id="cdOut" aria-live="polite"></p>
    <div class="fields"><label class="field"><span>FC média (bpm)</span><input id="cd-hr" name="hrAvg" inputmode="numeric" value="${esc(c.hrAvg || "")}"></label><label class="field"><span>FC máxima (bpm)</span><input id="cd-hrmax" name="hrMax" inputmode="numeric" value="${esc(c.hrMax || "")}"></label><label class="field"><span>Calorias (kcal)</span><input id="cd-kcal" name="kcal" inputmode="numeric" value="${esc(c.kcal || "")}"></label></div>
    <label class="field"><span>Intervalos (opcional)</span><input id="cd-int" name="intervals" placeholder="ex.: 8 × 400 m forte / 90 s trote" value="${esc(c.intervals || "")}"></label>
    <div class="field"><span>Esforço percebido (RPE)</span><div class="rpe">${Array.from({ length: 10 }, (_, k) => `<label><input type="radio" name="rpe" value="${k + 1}" ${num(c.rpe) === k + 1 ? "checked" : ""}><span>${k + 1}</span></label>`).join("")}</div></div>
    <label class="field"><span>Anotações</span><input id="cd-notes" name="notes" placeholder="terreno, clima, como se sentiu…" value="${esc(c.notes || "")}"></label>
    <button class="btn big" type="submit">${opts.mode === "solo" ? "Salvar cardio" : opts.i !== undefined && opts.i !== "" ? "Salvar" : "Adicionar ao treino"}</button></form>`;
}
function cardioFormSync(f) {
  if (!f) return; const md = CARDIO[f.mod.value] || CARDIO.outro;
  const show = { dist: md.dist, speed: md.speed || (md.dist && !md.pace), pace: md.pace === "km", incl: md.incl, level: md.level, cad: md.cad };
  for (const el of f.querySelectorAll("[data-cf]")) { const on = !!show[el.dataset.cf]; el.hidden = !on; }
  const lab = f.querySelector('[data-cf="dist"] span'); if (lab) lab.textContent = `Distância (${md.m ? "m" : "km"})`;
  const c = cardioFromForm(f), out = $("#cdOut");
  if (out) { const parts = cardioParts(c).filter(p => !/^(incl|nível|FC|RPE|\d+ kcal|\d+ rpm)/.test(p)); out.textContent = parts.length >= 2 || (parts.length && (c.pace || c.kmh)) ? "→ " + parts.join(" · ") : "Preencha dois entre tempo, distância, velocidade e pace: o app calcula o resto."; }
}
function cardioFromForm(f) {
  const md = CARDIO[f.mod.value] || CARDIO.outro, g = n => f.elements[n] ? f.elements[n].value : "";
  let km = num(g("km")); if (md.m) km = km / 1000;
  const raw = { min: parseDur(g("min")), km: md.dist ? km : 0, kmh: (md.speed || (md.dist && !md.pace)) ? num(g("kmh")) : 0, pace: md.pace === "km" ? parseDur(g("pace")) : 0 };
  const calc = cardioCalc(raw);
  const fdv = new FormData(f);
  return { mod: f.mod.value, ...calc, incline: md.incl ? num(g("incline")) || "" : "", level: md.level ? num(g("level")) || "" : "", cad: md.cad ? num(g("cad")) || "" : "",
    hrAvg: num(g("hrAvg")) || "", hrMax: num(g("hrMax")) || "", kcal: num(g("kcal")) || "", rpe: num(fdv.get("rpe")) || "", intervals: g("intervals").trim(), notes: g("notes").trim() };
}
document.addEventListener("input", e => { const f = e.target.closest && e.target.closest('form[data-form="cardio"]'); if (f) cardioFormSync(f); });
document.addEventListener("change", e => { const f = e.target.closest && e.target.closest('form[data-form="cardio"]'); if (f) cardioFormSync(f); });
const openCardioSheet = (title, c, opts) => { openSheet(title, cardioForm(c, opts), "var(--blue)"); cardioFormSync($('form[data-form="cardio"]')); };

Object.assign(A, {
  addCardio() { openCardioSheet("Cardio", null, { mode: "draft" }); },
  editCardio(el) { const d = getDraft(); if (!d) return; const i = +el.dataset.i; openCardioSheet("Cardio", (d.cardio || [])[i], { mode: "draft", i }); },
  removeCardio(el) { if (!armed(el)) return; const d = getDraft(); d.cardio = (d.cardio || []).filter((_, k) => k !== +el.dataset.i); saveDraft(d); render(); },
  logCardio(el) { openCardioSheet("Registrar cardio", null, { mode: "solo", date: el.dataset.d }); },
  setFcMax() { openSheet("Zonas de frequência cardíaca", `<form data-form="fcMax"><label class="field"><span>Sua FC máxima (bpm)</span><input id="fc-max" name="fc" inputmode="numeric" value="${(doc("prefs") || {}).fcMax || ""}" placeholder="ex.: 190"></label><p class="small muted" style="margin:0">O ideal é a FC máxima medida num teste ou no pico de um tiro forte. A fórmula 208 − 0,7 × idade (Tanaka, 2001) é uma estimativa e erra para mais ou para menos em cerca de 10 bpm. Com ela, o app mostra a zona da FC média de cada cardio: Z1 &lt; 60%, Z2 60–70%, Z3 70–80%, Z4 80–90%, Z5 ≥ 90%.</p><button class="btn big" type="submit">Salvar</button></form>`, "var(--blue)"); }
});
Object.assign(FORMS, {
  cardio(f) {
    const c = cardioFromForm(f);
    if (!blockFilled(c) && !c.intervals) return toast("Anote pelo menos o tempo ou a distância.");
    put("docs", "prefs", { ...(doc("prefs") || {}), lastCardio: c.mod });
    if (f.dataset.mode === "solo") {
      const fd = new FormData(f), date = fd.get("date") || today(), tm = String(fd.get("time") || ""), id = uid();
      let at = Date.now(); if (tm) { const x = parseYmd(date); const [hh, mm] = tm.split(":").map(Number); x.setHours(hh, mm); at = x.getTime(); }
      put("workouts", id, { id, name: cmod(c).l, type: "cardio", date, startedAt: at, durationMin: Math.round(c.min) || 0, exercises: [], cardio: [c], notes: "", rpe: c.rpe || "", templateId: null, createdAt: Date.now() });
      closeSheet(); toast(`Cardio salvo · ${cardioParts(c).slice(0, 3).join(" · ")}`); return;
    }
    const d = getDraft(); if (!d) return closeSheet();
    d.cardio = d.cardio || []; const i = f.dataset.i;
    if (i !== "") d.cardio[+i] = c; else d.cardio.push(c);
    saveDraft(d); closeSheet(); render();
  },
  fcMax(f, fd) { const v = num(fd.get("fc")); put("docs", "prefs", { ...(doc("prefs") || {}), fcMax: v >= 120 && v <= 230 ? v : null }); closeSheet(); }
});

/* aba Cardio */
function cardioHistory() {
  const out = [];
  for (const w of Object.values(S.workouts)) blocksOf(w).forEach((c, i) => { if (blockFilled(c)) out.push({ w, c, i, date: w.date, at: w.startedAt || 0 }); });
  for (const w of Object.values(S.workouts)) if (!blocksOf(w).length && num(w.distance)) out.push({ w, c: { mod: w.type === "corrida" ? "corrida" : "outro", km: num(w.distance), min: num(w.durationMin), ...cardioCalc({ km: num(w.distance), min: num(w.durationMin) }) }, i: -1, date: w.date, at: w.startedAt || 0 });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}
function viewCardio() {
  const H = cardioHistory(), t = today(), ws = weekStart(t), ms = monthStart(t);
  const sum = (from, k) => H.filter(x => x.date >= from).reduce((s, x) => s + num(x.c[k]), 0);
  const d = getDraft();
  let h = `<div class="row"><button class="btn big grow" style="--tone:var(--blue)" data-a="logCardio">Registrar cardio</button>${d ? `<button class="btn ghost" data-a="addCardioToDraft">Adicionar ao treino aberto</button>` : ""}</div>`;
  h += `<div class="stats"><div class="stat"><b class="num">${fmtNum(Math.round(sum(ws, "km") * 10) / 10)} km</b><span>nesta semana</span></div><div class="stat"><b class="num">${fmtMin(sum(ws, "min"))}</b><span>de cardio na semana</span></div><div class="stat"><b class="num">${fmtNum(Math.round(sum(ms, "km") * 10) / 10)} km</b><span>no mês</span></div></div>`;
  // km por semana (8 semanas)
  const wk = []; for (let i = 7; i >= 0; i--) { const s = addDays(ws, -7 * i); wk.push({ label: fmtShort(s), v: H.filter(x => x.date >= s && x.date <= addDays(s, 6)).reduce((a, x) => a + num(x.c.km), 0) || null }); }
  if (H.length) h += `<section class="card" style="--tone:var(--blue)"><div class="row"><b class="grow">Distância por semana</b><span class="small muted">km</span></div>${progChart(wk, { label: "Distância por semana", unit: "km", kind: "bar" }, "blue")}</section>`;
  // por modalidade
  const by = {}; for (const x of H) (by[x.c.mod] ||= []).push(x.c);
  const mods = Object.entries(by).sort((a, b) => b[1].length - a[1].length);
  if (mods.length) h += `<section class="sec"><span class="eyebrow">Por modalidade</span><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Modalidade</th><th>Sessões</th><th>Total</th><th>Maior distância</th><th>Melhor pace</th></tr></thead><tbody>${mods.map(([k, list]) => {
    const md = CARDIO[k] || CARDIO.outro, km = list.reduce((s, c) => s + num(c.km), 0), mn = list.reduce((s, c) => s + num(c.min), 0);
    const far = list.reduce((m, c) => num(c.km) > num(m.km || 0) ? c : m, {}), best = list.filter(c => c.pace && num(c.km) >= (md.m ? .1 : 1)).reduce((m, c) => !m || c.pace < m.pace ? c : m, null);
    return `<tr><td>${esc(md.l)}</td><td>${list.length}</td><td>${km ? distTxt({ mod: k, km }) + " · " : ""}${fmtMin(mn)}</td><td>${far.km ? distTxt(far) : "—"}</td><td>${best && md.pace ? paceTxt(best) : best ? fmtNum(Math.round(best.kmh * 10) / 10) + " km/h" : "—"}</td></tr>`;
  }).join("")}</tbody></table></div></section>`;
  const fc = num((doc("prefs") || {}).fcMax);
  h += `<div class="card row small"><span class="grow">${fc ? `FC máxima: <b>${fc} bpm</b>. As zonas aparecem em cada cardio com FC média.` : "Defina sua FC máxima para ver a zona de cada cardio."}</span><button class="btn sm ghost" data-a="setFcMax">${fc ? "Alterar" : "Definir"}</button></div>`;
  h += `<section class="sec"><span class="eyebrow">Histórico</span>${H.length ? `<div class="box">${H.slice(0, 40).map(x => `<button class="session" data-a="openSession" data-id="${x.w.id}"><span class="typebar" style="--tc:var(--blue)"></span><span class="d"><b>${parseYmd(x.date).getDate()}</b><span>${MES[parseYmd(x.date).getMonth()].slice(0, 3)}</span></span><span class="grow"><b>${esc(cmod(x.c).l)}</b><span class="meta" style="display:block">${cardioParts(x.c).join(" · ")}${x.w.type !== "cardio" && x.w.name ? ` · no treino ${esc(x.w.name)}` : ""}</span></span></button>`).join("")}</div>` : `<div class="empty"><b>Nenhum cardio ainda</b>Registre uma corrida, esteira, bike ou qualquer outro cardio. Basta anotar dois entre tempo, distância, velocidade e pace: o app calcula o resto. Dentro de um treino de musculação, use “+ Cardio”.</div>`}</section>`;
  return h;
}
Object.assign(A, { addCardioToDraft() { state.treinoSub = "sessao"; render(); A.addCardio(); } });
