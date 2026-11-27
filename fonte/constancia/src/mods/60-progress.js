/* ---------- Progresso: gráficos com filtros ---------- */
const P_AREAS = { metas: ["Metas", "blue"], treino: ["Treino", "red"], dieta: ["Dieta", "green"], peso: ["Peso", "amber"], sono: ["Sono", "indigo"], foco: ["Foco", "violet"] };
const P_PERIODS = { 7: "7 dias", 30: "30 dias", 90: "3 meses", 365: "1 ano" };
function pState() { return (state.prog ||= { area: "metas", metric: "", period: 30, goalId: "", ex: "" }); }
function buckets(period) {
  const end = today(), start = addDays(end, -(period - 1)), out = [];
  if (period <= 31) { for (let d = start; d <= end; d = addDays(d, 1)) out.push({ from: d, to: d, label: String(parseYmd(d).getDate()), key: d }); return { out, unit: "dia" }; }
  if (period <= 120) { for (let d = weekStart(start); d <= end; d = addDays(d, 7)) out.push({ from: d, to: addDays(d, 6), label: fmtShort(d), key: d }); return { out, unit: "semana" }; }
  for (let d = monthStart(start); d <= end; d = addDays(monthEnd(d), 1)) out.push({ from: d, to: monthEnd(d), label: MES[parseYmd(d).getMonth()].slice(0, 3), key: d }); return { out, unit: "mês" };
}
function series(perDay, period, agg = "sum") {
  // perDay: Map(date → value) ; agg: sum | avg | max
  const { out, unit } = buckets(period);
  return { unit, pts: out.map(b => {
    let s = 0, n = 0, mx = null;
    for (let d = b.from; d <= b.to; d = addDays(d, 1)) if (perDay.has(d)) { const v = perDay.get(d); s += v; n++; mx = mx == null ? v : Math.max(mx, v); }
    return { ...b, v: n ? (agg === "avg" ? s / n : agg === "max" ? mx : s) : null };
  }) };
}
function goalPerDay(g, what) {
  const m = new Map(), idx = dailyIndex()[g.id] || {};
  for (const [d, v] of Object.entries(idx)) m.set(d, what === "acc" ? (v.amt ? v.cor / v.amt * 100 : null) : g.type === "tempo" ? v.amt / 60 : v.amt);
  for (const [k, v] of m) if (v == null) m.delete(k);
  return m;
}
function metricDefs() {
  const ps = pState(), gs = Object.values(S.goals).sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));
  switch (ps.area) {
    case "metas": {
      const defs = { cumpridas: { label: "Metas diárias cumpridas (%)", unit: "%", agg: "avg", kind: "bar", target: 100, data: () => { const daily = goalsActive().filter(g => g.period === "dia" && num(g.target)); const m = new Map(); if (!daily.length) return m; for (let i = 0; i < ps.period; i++) { const d = addDays(today(), -i); const live = daily.filter(g => (g.startDate || "0000") <= d && ymd(new Date(g.createdAt || 0)) <= d); if (live.length) m.set(d, live.filter(g => progress(g, d).met).length / live.length * 100); } return m; } } };
      for (const g of gs) {
        defs["g:" + g.id] = { label: `${g.name}${g.archived ? " (arquivada)" : ""}`, unit: g.type === "tempo" ? "h" : unitWord(g) || "", agg: "sum", kind: "bar", tone: catTone(g.cat), target: g.period === "dia" ? (g.type === "tempo" ? num(g.target) / 60 : num(g.target)) : null, targetUnit: g.period === "dia" ? "dia" : null, data: () => goalPerDay(g) };
        if (g.type === "questoes") defs["a:" + g.id] = { label: `${g.name} · acerto (%)`, unit: "%", agg: "avg", kind: "line", tone: catTone(g.cat), data: () => goalPerDay(g, "acc") };
      }
      return defs;
    }
    case "treino": {
      const per = f => { const m = new Map(); for (const w of Object.values(S.workouts)) m.set(w.date, (m.get(w.date) || 0) + f(w)); return m; };
      const exs = allExerciseNames().filter(x => exHistory(x.name).length);
      const defs = {
        freq: { label: "Dias treinados", unit: "dias", agg: "sum", kind: "bar", target: null, weeklyTarget: weekTarget(), data: () => { const m = new Map(); for (const w of Object.values(S.workouts)) m.set(w.date, 1); return m; } },
        min: { label: "Tempo de treino", unit: "min", agg: "sum", kind: "bar", data: () => per(w => num(w.durationMin)) },
        vol: { label: "Volume (kg × reps)", unit: "kg", agg: "sum", kind: "bar", data: () => per(w => (w.exercises || []).reduce((s, e) => s + setStats(e.sets).vol, 0)) },
        ckm: { label: "Cardio · distância", unit: "km", agg: "sum", kind: "bar", data: () => { const m = new Map(); for (const x of cardioHistory()) m.set(x.date, (m.get(x.date) || 0) + num(x.c.km)); for (const [k, v] of m) if (!v) m.delete(k); return m; } },
        cmin: { label: "Cardio · tempo", unit: "min", agg: "sum", kind: "bar", data: () => { const m = new Map(); for (const x of cardioHistory()) m.set(x.date, (m.get(x.date) || 0) + num(x.c.min)); return m; } },
        chr: { label: "Cardio · FC média", unit: "bpm", agg: "avg", kind: "line", data: () => { const m = new Map(), n = new Map(); for (const x of cardioHistory()) if (num(x.c.hrAvg)) { m.set(x.date, (m.get(x.date) || 0) + num(x.c.hrAvg)); n.set(x.date, (n.get(x.date) || 0) + 1); } for (const [k, v] of m) m.set(k, v / n.get(k)); return m; } }
      };
      const cmods = [...new Set(cardioHistory().map(x => x.c.mod))];
      for (const k of cmods) {
        const md = CARDIO[k] || CARDIO.outro, list = () => cardioHistory().filter(x => x.c.mod === k);
        if (md.pace === "km") defs["pace:" + k] = { label: `${md.l} · pace (min/km)`, unit: "/km", agg: "avg", kind: "line", pace: true, lowerBetter: true, data: () => { const m = new Map(), n = new Map(); for (const x of list()) if (x.c.pace && x.c.km >= .5) { m.set(x.date, (m.get(x.date) || 0) + x.c.pace); n.set(x.date, (n.get(x.date) || 0) + 1); } for (const [d, v] of m) m.set(d, v / n.get(d)); return m; } };
        else if (md.dist) defs["spd:" + k] = { label: `${md.l} · velocidade média`, unit: "km/h", agg: "avg", kind: "line", data: () => { const m = new Map(); for (const x of list()) if (x.c.kmh) m.set(x.date, x.c.kmh); return m; } };
        if (md.dist) defs["dist:" + k] = { label: `${md.l} · distância`, unit: "km", agg: "sum", kind: "bar", data: () => { const m = new Map(); for (const x of list()) if (x.c.km) m.set(x.date, (m.get(x.date) || 0) + x.c.km); return m; } };
      }
      for (const x of exs) defs["ex:" + x.name] = { label: `${x.name} · 1RM estimado`, unit: "kg", agg: "max", kind: "line", data: () => { const m = new Map(); for (const h of exHistory(x.name)) m.set(h.date, Math.max(m.get(h.date) || 0, h.e1rm)); return m; } };
      for (const x of exs) defs["top:" + x.name] = { label: `${x.name} · carga máxima`, unit: "kg", agg: "max", kind: "line", data: () => { const m = new Map(); for (const h of exHistory(x.name)) m.set(h.date, Math.max(m.get(h.date) || 0, h.top.kg)); return m; } };
      return defs;
    }
    case "dieta": {
      const T = plan() ? nutriTargets(plan()) : {};
      const per = f => { const m = new Map(); for (const d of Object.keys(S.days)) { const v = f(d); if (v != null) m.set(d, v); } return m; };
      return {
        ades: { label: "Adesão às refeições (%)", unit: "%", agg: "avg", kind: "bar", target: 80, data: () => per(d => { const x = dietDay(d); return x && (x.done || Object.keys(dayDoc(d).meals).length) ? x.pct * 100 : null; }) },
        kcal: { label: "Calorias (estimadas)", unit: "kcal", agg: "avg", kind: "bar", target: T.kcal || null, data: () => per(d => { const n = dayNutri(d); return n.kcal || null; }) },
        prot: { label: "Proteína (g)", unit: "g", agg: "avg", kind: "bar", target: T.p || null, data: () => per(d => { const n = dayNutri(d); return n.p || null; }) },
        agua: { label: "Água (L)", unit: "L", agg: "avg", kind: "bar", target: num(plan() && plan().targets && plan().targets.water_l) || null, data: () => per(d => dayDoc(d).water ? dayDoc(d).water / 1000 : null) }
      };
    }
    case "peso": return {
      kg: { label: "Peso corporal", unit: "kg", agg: "avg", kind: "line", data: () => { const m = new Map(); for (const b of Object.values(S.body || {})) m.set(b.date, num(b.kg)); return m; } },
      cintura: { label: "Cintura", unit: "cm", agg: "avg", kind: "line", data: () => { const m = new Map(); for (const b of Object.values(S.body || {})) if (num(b.waist)) m.set(b.date, num(b.waist)); return m; } }
    };
    case "sono": {
      const per = f => { const m = new Map(); for (const n of sleepNights()) { const v = f(n); if (v != null) m.set(n.date, v); } return m; };
      return {
        horas: { label: "Horas de sono", unit: "h", agg: "avg", kind: "bar", target: 7, data: () => per(n => n.minutes / 60) },
        eff: { label: "Eficiência (Maré)", unit: "%", agg: "avg", kind: "line", data: () => per(n => n.eff != null ? n.eff * 100 : null) },
        kss: { label: "Sonolência ao acordar (1–9)", unit: "", agg: "avg", kind: "line", data: () => per(n => n.kss || null) },
        deitar: { label: "Horário de deitar", unit: "", agg: "avg", kind: "line", clock: true, data: () => per(n => { if (!n.bed) return null; let m = hmToMin(n.bed); if (m < 720) m += 1440; return m / 60; }) }
      };
    }
    case "foco": return {
      min: { label: "Minutos de foco", unit: "min", agg: "sum", kind: "bar", data: () => { const m = new Map(); for (const f of Object.values(S.focus || {})) m.set(f.date, (m.get(f.date) || 0) + num(f.minutes)); return m; } },
      sess: { label: "Sessões de foco", unit: "", agg: "sum", kind: "bar", data: () => { const m = new Map(); for (const f of Object.values(S.focus || {})) m.set(f.date, (m.get(f.date) || 0) + 1); return m; } }
    };
  }
  return {};
}
const fmtVal = (v, def) => v == null ? "—" : def.pace ? fmtPace(v) + "/km" : def.clock ? minToHm(v * 60) : def.unit === "h" ? fmtMin(v * 60) : `${fmtNum(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10)}${def.unit ? (def.unit === "%" ? "%" : " " + def.unit) : ""}`;
function progChart(pts, def, tone) {
  const W = 360, H = 200, L = 44, R = 10, T = 14, B = 26, vals = pts.map(p => p.v).filter(v => v != null);
  if (!vals.length) return `<div class="empty">Ainda não há dados para este gráfico no período.</div>`;
  let lo = def.kind === "line" ? Math.min(...vals) : 0, hi = Math.max(...vals, def.target || 0);
  if (def.kind === "line") { const pd = (hi - lo) * 0.15 || 1; lo = Math.max(0, lo - pd); hi += pd; } else hi = hi * 1.1 || 1;
  const n = pts.length, bw = (W - L - R) / n, x = i => L + i * bw + bw / 2, y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(def.label)}">`;
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${def.pace ? fmtPace(v) : def.clock ? minToHm(v * 60) : fmtNum(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10)}</text>`; }
  const step = Math.ceil(n / 8);
  pts.forEach((p, i) => { if (i % step === 0 || i === n - 1) s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>`; });
  if (def.kind === "bar") pts.forEach((p, i) => { if (p.v == null || p.v <= 0) return; const met = def.target && p.v >= def.target; s += `<rect x="${x(i) - Math.max(2, bw * .34)}" y="${y(p.v)}" width="${Math.max(4, bw * .68)}" height="${Math.max(1, y(lo) - y(p.v))}" rx="2.5" fill="var(--${tone})" opacity="${met ? 1 : .62}"/>`; });
  else {
    const P = pts.map((p, i) => p.v == null ? null : [x(i), y(p.v)]).filter(Boolean);
    s += `<path d="${P.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1)).join("")}" fill="none" stroke="var(--${tone})" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    P.forEach((q, i) => s += `<circle cx="${q[0]}" cy="${q[1]}" r="${i === P.length - 1 ? 4.5 : 2.8}" fill="${i === P.length - 1 ? `var(--${tone})` : "var(--surface)"}" stroke="var(--${tone})" stroke-width="2"/>`);
  }
  if (def.target) s += `<line class="tgt" x1="${L}" x2="${W - R}" y1="${y(def.target)}" y2="${y(def.target)}"/><text x="${W - R}" y="${y(def.target) - 4}" text-anchor="end">meta</text>`;
  return s + "</svg>";
}
VIEWS.progresso = function viewProgresso() {
  const ps = pState(), [, tone0] = P_AREAS[ps.area];
  const defs = metricDefs(), keys = Object.keys(defs);
  if (!keys.includes(ps.metric)) ps.metric = keys[0] || "";
  const def = defs[ps.metric];
  let h = `<div class="sec-head"><h1 class="h-sec">Progresso</h1></div>`;
  h += `<div class="chips" role="group" aria-label="Área">${Object.entries(P_AREAS).map(([k, [l, t]]) => `<button class="chipbtn" data-a="progArea" data-v="${k}" aria-pressed="${k === ps.area}" style="--c:var(--${t});--c-soft:var(--${t}-soft)">${l}</button>`).join("")}</div>`;
  if (!def) return h + `<div class="empty">${ps.area === "metas" ? "Crie uma meta para ver o progresso." : "Sem dados ainda."}</div>`;
  h += `<div class="fields"><label class="field"><span>O que mostrar</span><select id="progMetric" data-prog="metric">${keys.map(k => `<option value="${esc(k)}" ${k === ps.metric ? "selected" : ""}>${esc(defs[k].label)}</option>`).join("")}</select></label>
    <label class="field"><span>Período</span><select id="progPeriod" data-prog="period">${Object.entries(P_PERIODS).map(([k, l]) => `<option value="${k}" ${+k === +ps.period ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>`;
  const tone = def.tone || tone0;
  const ser = series(def.data(), +ps.period, def.agg);
  const d2 = { ...def }; if (ser.unit !== "dia" && def.agg === "sum") d2.target = def.weeklyTarget && ser.unit === "semana" ? def.weeklyTarget : null; else if (ser.unit === "dia" && def.weeklyTarget) d2.target = null;
  const vals = ser.pts.map(p => p.v).filter(v => v != null);
  const total = vals.reduce((a, b) => a + b, 0), avg = vals.length ? total / vals.length : null, best = vals.length ? (def.ascBetter === false ? Math.min(...vals) : Math.max(...vals)) : null;
  const half = Math.floor(vals.length / 2), a1 = half ? vals.slice(0, half).reduce((a, b) => a + b, 0) / half : null, a2 = half ? vals.slice(-half).reduce((a, b) => a + b, 0) / half : null;
  const trend = a1 && a2 != null ? (a2 - a1) / Math.abs(a1) * 100 : null;
  h += `<section class="card prog" style="--tone:var(--${tone})"><div class="row"><b class="grow">${esc(def.label)}</b><span class="small muted">por ${ser.unit}</span></div>${progChart(ser.pts, d2, tone)}</section>`;
  h += `<div class="stats">${def.agg === "sum" && !def.clock ? `<div class="stat"><b class="num">${fmtVal(total, def)}</b><span>total no período</span></div>` : `<div class="stat"><b class="num">${fmtVal(vals[vals.length - 1], def)}</b><span>mais recente</span></div>`}<div class="stat"><b class="num">${fmtVal(avg, def)}</b><span>média por ${ser.unit} com dado</span></div><div class="stat"><b class="num ${trend == null ? "" : (def.lowerBetter ? trend <= 0 : trend >= 0) ? "up" : "down"}">${trend == null || !isFinite(trend) ? "—" : (trend >= 0 ? "+" : "") + Math.round(trend) + "%"}</b><span>tendência (2ª metade × 1ª)</span></div></div>`;
  if (ps.area === "peso") {
    const list = Object.values(S.body || {}).sort((a, b) => b.date.localeCompare(a.date));
    h += `<section class="sec"><div class="sec-head"><span class="eyebrow">Registros de peso</span><button class="btn sm" data-a="logBody">+ Registrar peso</button></div>${list.length ? `<div class="box hist">${list.slice(0, 40).map((b, i) => { const prev = list[i + 1]; const dl = prev ? num(b.kg) - num(prev.kg) : null; return `<div class="hist-row"><b class="num">${fmtNum(num(b.kg))} kg</b><div class="grow small"><b>${fmtDay(b.date)}</b>${num(b.waist) ? ` · cintura ${fmtNum(num(b.waist))} cm` : ""}${dl != null ? ` · <span class="${dl <= 0 ? "up" : "down"}">${dl > 0 ? "+" : ""}${fmtNum(Math.round(dl * 10) / 10)} kg</span>` : ""}${b.note ? `<p>${esc(b.note)}</p>` : ""}</div><button class="x" data-a="delBody" data-id="${b.id}" aria-label="Apagar">×</button></div>`; }).join("")}</div>` : `<div class="empty">Registre o peso de manhã, em jejum, uma ou duas vezes por semana. A média semanal mostra a tendência melhor que o número de um dia, que oscila com água e glicogênio.</div>`}</section>`;
  }
  if (ps.area === "sono" && !sleepNights().length) h += `<div class="empty">Use o Maré ou registre noites na seção Sono.</div>`;
  return h;
};
Object.assign(A, {
  progArea(el) { const ps = pState(); ps.area = el.dataset.v; ps.metric = ""; render(); },
  logBody() {
    const last = Object.values(S.body || {}).sort((a, b) => b.date.localeCompare(a.date))[0];
    openSheet("Registrar peso", `<form data-form="body"><div class="fields"><label class="field"><span>Data</span><input id="b-d" type="date" name="date" value="${today()}" max="${today()}"></label><label class="field"><span>Peso (kg)</span><input id="b-k" name="kg" inputmode="decimal" required value="${last ? last.kg : ""}"></label><label class="field"><span>Cintura (cm, opcional)</span><input id="b-w" name="waist" inputmode="decimal"></label></div><label class="field"><span>Nota</span><input id="b-n" name="note" placeholder="em jejum, após treino…"></label><button class="btn big" type="submit">Salvar</button></form>`, "var(--amber)");
  },
  delBody(el) { if (!armed(el)) return; del("body", el.dataset.id); }
});
Object.assign(FORMS, {
  body(f, fd) { const kg = num(fd.get("kg")); if (kg <= 20 || kg > 400) return toast("Confira o peso."); const id = uid(); put("body", id, { id, date: fd.get("date") || today(), kg, waist: num(fd.get("waist")) || null, note: String(fd.get("note") || "").trim() }); closeSheet(); toast("Peso registrado"); }
});
document.addEventListener("change", e => { const t = e.target; if (t.dataset && t.dataset.prog) { const ps = pState(); ps[t.dataset.prog] = t.dataset.prog === "period" ? +t.value : t.value; render(); } });
