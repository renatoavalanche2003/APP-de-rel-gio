"use strict";
/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const weekStart = s => { const d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
const monthStart = s => s.slice(0, 7) + "-01";
const monthEnd = s => { const d = parseYmd(monthStart(s)); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const num = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
const fmtNum = n => (Math.round(n * 10) / 10).toLocaleString("pt-BR");
const fmtMin = m => { m = Math.round(m); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h}h${pad(r)}` : `${h}h`; };
const fmtClock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + pad(m) : m) + ":" + pad(x); };
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const DOW_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const fmtShort = s => { const d = parseYmd(s); return `${d.getDate()} ${MES[d.getMonth()].slice(0, 3)}`; };
const fmtDay = s => { const d = parseYmd(s); return `${DOW[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()].slice(0, 3)}`; };
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
function lsGet(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } }
function lsSet(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} }

const OFFLINE = false, SEED = null;

/* ---------- armazenamento ---------- */
const COLLS = ["goals", "logs", "workouts", "templates", "days", "docs", "events", "notes", "sleep", "body", "focus"];
const S = Object.fromEntries(COLLS.map(c => [c, {}]));
let store = null, mode = "loading", userKey = "local", ver = 0;
const LS_DATA = "constancia.v1";

const Local = {
  init() { const d = lsGet(LS_DATA, null); if (d) for (const c of COLLS) S[c] = d[c] || {}; else if (SEED) { for (const c of COLLS) S[c] = clone(SEED[c] || {}); this.save(); } },
  save() { lsSet(LS_DATA, S); },
  put(c, id, o) { S[c] = { ...S[c], [id]: o }; ver++; this.save(); },
  del(c, id) { const m = { ...S[c] }; delete m[id]; S[c] = m; ver++; this.save(); }
};

const Cloud = {
  base: null, busy: new Map(), pending: new Map(),
  init(db, id) {
    this.base = db.doc("data/users/" + id + "/app");
    let left = COLLS.length;
    return new Promise(resolve => {
      const done = () => { if (--left === 0) resolve(); };
      for (const c of COLLS) {
        let first = true;
        this.base.collection(c).onSnapshot(snap => {
          const m = {};
          for (const d of snap.docs) m[d.id] = d.data();
          for (const [k, v] of this.pending) { const [pc, pid] = k.split("/"); if (pc === c) { if (v === null) delete m[pid]; else m[pid] = v; } }
          S[c] = m; ver++;
          if (first) { first = false; done(); } else scheduleRender();
        }, err => {
          console.warn("snapshot", c, err);
          if (first) { first = false; done(); }
          if (err && err.code === "revoked") toast("O acesso aos dados foi encerrado nesta visualização.");
        });
      }
      setTimeout(() => { if (left > 0) { left = 1; done(); } }, 12000);
    });
  },
  put(c, id, o) { S[c] = { ...S[c], [id]: o }; ver++; this.write(c, id, o); },
  del(c, id) { const m = { ...S[c] }; delete m[id]; S[c] = m; ver++; this.write(c, id, null); },
  write(c, id, o) { const k = c + "/" + id; this.pending.set(k, o); if (!this.busy.get(k)) this.flush(c, id, k); },
  async flush(c, id, k) {
    this.busy.set(k, true);
    while (this.pending.has(k)) {
      const o = this.pending.get(k);
      const ref = this.base.collection(c).doc(id);
      try { if (o === null) await ref.delete(); else await ref.set(o); }
      catch (e) { if (this.pending.get(k) === o) this.pending.delete(k); this.busy.delete(k); return onWriteError(e); }
      if (this.pending.get(k) === o) this.pending.delete(k);
    }
    this.busy.delete(k);
  }
};

function onWriteError(e) {
  const code = e && e.code;
  if (code === "invalid_argument" || code === "not_granted" || code === "revoked") {
    // sem permissão de escrita na conta → continuar salvando neste aparelho
    mode = "local"; store = Local; Local.save(); renderSync();
    toast("Sem permissão para salvar na conta. Seus registros agora ficam salvos neste aparelho.");
  } else if (code === "quota_exceeded") {
    toast("O espaço de dados está cheio. Apague registros antigos para continuar.");
  } else {
    toast("Não foi possível salvar agora. Tente de novo em instantes.");
  }
}
const put = (c, id, o) => { store.put(c, id, o); scheduleRender(); };
const del = (c, id) => { store.del(c, id); scheduleRender(); };
const doc = id => S.docs[id] || null;

/* ---------- estado de tela ---------- */
const TABS = ["hoje", "metas", "foco", "treino", "dieta", "agenda", "notas", "sono", "progresso", "mascotes", "pacientes"];
const VIEWS = { metas: () => viewMetas(), treino: () => viewTreino(), dieta: () => viewDieta() }; // módulos registram as outras seções
const TICKS = []; // funções chamadas a cada segundo pelos módulos
const AFTER_RENDER = [];
const state = {
  tab: (() => { try { const h = location.hash.slice(1); return h === "amanha" ? "agenda" : TABS.includes(h) ? h : "hoje"; } catch { return "hoje"; } })(),
  agSub: (() => { try { return location.hash === "#amanha" ? "amanha" : "cal"; } catch { return "cal"; } })(),
  goalId: null, goalFilter: "ativas",
  treinoSub: "sessao", calMonth: today().slice(0, 7), calDay: today(), progEx: null, progMetric: "e1rm",
  dietSub: "hoje", dietDate: today(), job: null, subsQuery: "", analysis: null,
  calc: { a: "Arroz branco cozido", q: "100", u: "g", b: "Batata-doce cozida", mode: "macro", res: null }
};
let sampleFn = null, sampleImages = null, rest = null;

/* ---------- metas ---------- */
const GOAL_TYPES = { tempo: "Tempo", contagem: "Contagem", questoes: "Questões" };
const PERIODS = { dia: "Diária", semana: "Semanal", mes: "Mensal", total: "Total" };
const CATS = { estudo: "Estudo", leitura: "Leitura", idiomas: "Idiomas", treino: "Treino", saude: "Saúde", trabalho: "Trabalho", habito: "Hábito", outro: "Outro" };
const CAT_TONE = { estudo: "blue", leitura: "violet", idiomas: "teal", treino: "red", saude: "green", trabalho: "amber", habito: "pink", outro: "slate" };
const catTone = c => CAT_TONE[c] || "slate";
const catStyle = c => `--tone:var(--${catTone(c)});--tone-soft:var(--${catTone(c)}-soft)`;

let _idx = { ver: -1, map: {} };
function dailyIndex() {
  if (_idx.ver === ver) return _idx.map;
  const map = {};
  for (const l of Object.values(S.logs)) {
    const g = (map[l.goalId] ||= {}); const d = (g[l.date] ||= { amt: 0, cor: 0 });
    d.amt += num(l.amount); d.cor += num(l.correct);
  }
  _idx = { ver, map }; return map;
}
function goalRange(g, ref = today()) {
  switch (g.period) {
    case "dia": return [ref, ref];
    case "semana": { const s = weekStart(ref); return [s, addDays(s, 6)]; }
    case "mes": return [monthStart(ref), monthEnd(ref)];
    default: return [g.startDate || "0000-01-01", g.deadline || "9999-12-31"];
  }
}
function sumRange(goalId, a, b) {
  const m = dailyIndex()[goalId] || {}; let amt = 0, cor = 0;
  for (const [d, v] of Object.entries(m)) if (d >= a && d <= b) { amt += v.amt; cor += v.cor; }
  return { amt, cor };
}
function progress(g, ref = today()) {
  const [a, b] = goalRange(g, ref); const { amt, cor } = sumRange(g.id, a, b); const target = num(g.target);
  return { amt, cor, target, pct: target > 0 ? Math.min(1, amt / target) : 0, from: a, to: b, met: target > 0 && amt >= target };
}
function prevRef(g, ref) { return g.period === "dia" ? addDays(ref, -1) : g.period === "semana" ? addDays(weekStart(ref), -1) : addDays(monthStart(ref), -1); }
function streak(g) {
  if (g.period === "total" || !num(g.target)) return 0;
  let ref = today(), n = progress(g, ref).met ? 1 : 0;
  for (let i = 0; i < 500; i++) { ref = prevRef(g, ref); if (g.startDate && ref < goalRange(g, g.startDate)[0]) break; if (progress(g, ref).met) n++; else break; }
  return n;
}
const unitWord = g => g.type === "questoes" ? "questões" : (g.unit || "");
const fmtAmt = (g, v) => g.type === "tempo" ? fmtMin(v) : `${fmtNum(v)}${unitWord(g) ? " " + esc(unitWord(g)) : ""}`;
const fmtAmtBig = (g, v) => g.type === "tempo" ? fmtMin(v) : fmtNum(v);
const goalsActive = () => Object.values(S.goals).filter(g => !g.archived).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const periodWord = g => ({ dia: ["dia", "dias"], semana: ["semana", "semanas"], mes: ["mês", "meses"] }[g.period] || ["", ""]);


/* ---------- treino ---------- */
const WTYPES = { musculacao: "Musculação", cardio: "Cardio", corrida: "Corrida", futsal: "Futsal", funcional: "Funcional", mobilidade: "Mobilidade", outro: "Outro" };
const WCOLOR = { musculacao: "var(--red)", cardio: "var(--blue)", corrida: "var(--blue)", futsal: "var(--green)", funcional: "var(--yellow)", mobilidade: "var(--muted)", outro: "var(--muted)" };
const DEFAULT_EX = ["Supino reto", "Supino inclinado", "Crucifixo", "Crossover", "Desenvolvimento", "Elevação lateral", "Tríceps corda", "Tríceps testa", "Mergulho", "Rosca direta", "Rosca martelo", "Puxada frontal", "Barra fixa", "Remada curvada", "Remada baixa", "Pulldown", "Agachamento livre", "Leg press", "Hack", "Cadeira extensora", "Mesa flexora", "Cadeira flexora", "Stiff", "Levantamento terra", "Afundo", "Búlgaro", "Elevação pélvica", "Cadeira abdutora", "Panturrilha em pé", "Abdominal", "Prancha"];
const DRAFT_KEY = () => "constancia.draft." + userKey;
const getDraft = () => lsGet(DRAFT_KEY(), null);
const saveDraft = d => lsSet(DRAFT_KEY(), d);
const workoutsSorted = () => Object.values(S.workouts).sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt || 0) - (a.startedAt || 0));
const e1rm = (kg, reps) => reps <= 1 ? kg : kg * (1 + reps / 30); // Epley
function setStats(sets) {
  let top = null, best = 0, vol = 0, n = 0;
  for (const s of sets || []) {
    const kg = num(s.kg), r = num(s.reps); if (r <= 0) continue; n++;
    vol += kg * r; const e = e1rm(kg, r); if (e > best) best = e;
    if (!top || kg > top.kg || (kg === top.kg && r > top.reps)) top = { kg, reps: r };
  }
  return { top, e1rm: best, vol, n };
}
function exHistory(name, excludeId) {
  const k = norm(name), out = [];
  for (const w of Object.values(S.workouts)) {
    if (w.id === excludeId) continue;
    for (const ex of w.exercises || []) if (norm(ex.name) === k) { const st = setStats(ex.sets); if (st.n) out.push({ date: w.date, at: w.startedAt || 0, sets: ex.sets, ...st }); }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
}
function suggestNext(hist) {
  if (!hist.length) return null;
  const last = hist[hist.length - 1], prev = hist[hist.length - 2];
  const valid = last.sets.filter(s => num(s.reps) > 0);
  if (!valid.length || !last.top) return null;
  const kg = last.top.kg, step = kg >= 40 ? 2.5 : kg >= 10 ? 2 : 1;
  const topSets = valid.filter(s => num(s.kg) === kg);
  const minReps = Math.min(...topSets.map(s => num(s.reps)));
  if (prev && prev.top && prev.top.kg === kg) {
    const prevMin = Math.min(...prev.sets.filter(s => num(s.kg) === kg && num(s.reps) > 0).map(s => num(s.reps)));
    if (minReps >= prevMin && minReps >= 6) return { kg: kg + step, why: `você repetiu ${fmtNum(kg)} kg mantendo ≥ ${minReps} reps em todas as séries` };
    return { kg, why: `mantenha ${fmtNum(kg)} kg e busque +1 rep por série antes de subir` };
  }
  if (minReps >= 10) return { kg: kg + step, why: `todas as séries com ${fmtNum(kg)} kg passaram de 10 reps` };
  return { kg, why: `consolide ${fmtNum(kg)} kg: repita a carga e tente +1 rep` };
}
function allExerciseNames() {
  const counts = new Map();
  const add = (n, w = 1) => { const k = norm(n); if (!k) return; const c = counts.get(k) || { name: n, n: 0 }; c.n += w; counts.set(k, c); };
  for (const w of Object.values(S.workouts)) for (const ex of w.exercises || []) add(ex.name, 3);
  for (const t of Object.values(S.templates)) for (const ex of t.exercises || []) add(ex.name, 1);
  for (const n of DEFAULT_EX) add(n, 0);
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "pt"));
}
const weekTarget = () => num((doc("prefs") || {}).weeklyWorkouts) || 4;
function workoutDays(a, b) { const s = new Set(); for (const w of Object.values(S.workouts)) if (w.date >= a && w.date <= b) s.add(w.date); return s; }

/* ---------- dieta ---------- */
const dayDoc = d => S.days[d] || { meals: {}, subs: {}, water: 0, note: "" };
const plan = () => doc("plan");
const mealsSorted = p => [...((p && p.meals) || [])].sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
function dietDay(d) {
  const p = plan(); if (!p || !p.meals || !p.meals.length) return null;
  const dd = dayDoc(d); let done = 0;
  for (const m of p.meals) { const st = dd.meals[m.id]; if (st === "ok" || st === "sub") done++; }
  return { done, total: p.meals.length, pct: done / p.meals.length };
}
const itemText = it => [it.qty, it.food].filter(Boolean).join(" ") + (it.obs ? ` (${it.obs})` : "");

/* ---------- render ---------- */
let renderQueued = false, renderDeferred = false;
function scheduleRender() {
  if (renderQueued) return; renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    const a = document.activeElement;
    if (a && a.closest && a.closest("#view") && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { renderDeferred = true; return; }
    render();
  });
}
document.addEventListener("focusout", () => { if (renderDeferred) setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest("#view") && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) { renderDeferred = false; render(); } }, 60); });

function render() {
  const d = new Date();
  $("#today-label").textContent = `${DOW_LONG[d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}`;
  renderSync();
  const main = $("#main"); main.dataset.tab = state.tab;
  for (const b of document.querySelectorAll(".rail button[data-to]")) {
    const on = b.dataset.to === state.tab; b.setAttribute("aria-current", on ? "page" : "false");
    b.querySelector(".dot")?.remove();
    const live = b.dataset.to === "treino" ? getDraft() && !getDraft().manual : b.dataset.to === "foco" ? typeof focusRunning === "function" && focusRunning() : false;
    if (live) b.insertAdjacentHTML("beforeend", '<i class="dot" aria-label="em andamento"></i>');
  }
  if (mode === "loading") return;
  const fn = VIEWS[state.tab] || VIEWS.hoje;
  $("#view").innerHTML = fn();
  for (const f of AFTER_RENDER) try { f(); } catch (e) { console.warn(e); }
  tick();
}
function renderSync() {
  const el = $("#sync"); el.className = "sync " + mode;
  el.querySelector("span").textContent = mode === "cloud" ? "Na sua conta" : mode === "local" ? "Neste aparelho" : "Carregando";
}
function seg(name, opts, cur, action) {
  return `<div class="seg" role="group">${Object.entries(opts).map(([k, l]) => `<button type="button" data-a="${action}" data-v="${k}" aria-pressed="${k === cur}">${l}</button>`).join("")}</div>`;
}
const meter = (pct, c) => `<span class="meter"${c ? ` style="--c:${c}"` : ""}><i style="width:${Math.round(Math.max(0, Math.min(1, pct)) * 100)}%"></i></span>`;

/* ===== HOJE ===== */
function metasHoje() {
  const gs = goalsActive(); if (!gs.length) return null;
  const daily = gs.filter(g => g.period === "dia" && num(g.target));
  const pool = daily.length ? daily : gs.filter(g => num(g.target));
  if (!pool.length) return null;
  return pool.reduce((s, g) => s + progress(g).pct, 0) / pool.length;
}
const onb = (c, n, t, d, a, l) => `<div class="card row" style="--tone:${c};border-left:5px solid ${c}"><div class="grow"><span class="eyebrow">Passo ${n}</span><div><b>${t}</b></div><div class="small muted">${d}</div></div><button class="btn" data-a="${a}">${l}</button></div>`;

/* ===== METAS ===== */
function viewMetas() {
  if (state.goalId && S.goals[state.goalId]) return viewGoal(S.goals[state.goalId]);
  state.goalId = null;
  const all = Object.values(S.goals), arch = all.filter(g => g.archived);
  const gs = state.goalFilter === "arquivadas" ? arch : goalsActive();
  let h = `<div class="sec-head"><h1 class="h-sec">Metas</h1><button class="btn" data-a="newGoal">+ Nova meta</button></div>`;
  if (arch.length) h += seg("f", { ativas: "Ativas", arquivadas: `Arquivadas (${arch.length})` }, state.goalFilter, "goalFilter");
  if (!gs.length) {
    h += state.goalFilter === "arquivadas" ? `<div class="empty">Nenhuma meta arquivada.</div>` :
      `<div class="empty"><b>Nenhuma meta ainda</b>Exemplos: “Estudar 4h por dia”, “300 questões por semana”, “Ler 20 páginas por dia”, “Revisar cardiologia até 30 nov”.<button class="btn" data-a="newGoal">Criar primeira meta</button></div>`;
    return h;
  }
  return h + `<div class="list goal-grid">${gs.map(goalCard).join("")}</div>`;
}
function goalCard(g) {
  const p = progress(g), s = streak(g), pw = periodWord(g);
  const extra = g.period === "total" && g.deadline ? (() => { const left = Math.round((parseYmd(g.deadline) - parseYmd(today())) / 864e5); const rem = Math.max(0, p.target - p.amt); return left >= 0 ? `${left} dias · faltam ${fmtAmt(g, rem)}` : "prazo encerrado"; })() : "";
  return `<article class="goal ${p.met ? "is-done" : ""}" style="${catStyle(g.cat)}">
    <button class="goal-main" data-a="openGoal" data-id="${g.id}">
      <span class="goal-top"><span class="chip t">${CATS[g.cat] || "Outro"}</span><span class="per">${PERIODS[g.period]}${extra ? " · " + extra : ""}</span></span>
      <span class="goal-name">${esc(g.name)}</span>
      <span class="goal-nums"><b class="num">${fmtAmtBig(g, p.amt)}</b><span class="of">/ ${fmtAmt(g, p.target)}</span>${g.type === "questoes" && p.amt ? `<span class="acc">${Math.round(p.cor / p.amt * 100)}% acerto</span>` : ""}${p.met ? '<span class="chip" style="color:var(--ok)">batida</span>' : ""}</span>
      ${meter(p.pct)}
    </button>
    <div class="goal-act">${g.type === "tempo" ? `<button class="btn soft" data-a="focusGoal" data-id="${g.id}">▶ Foco</button>` : ""}<button class="btn ${g.type === "tempo" ? "ghost" : "soft"}" data-a="logGoal" data-id="${g.id}">+ Registrar</button>
    ${s > 1 ? `<span class="streak">${s} ${pw[1]} seguid${g.period === "semana" ? "as" : "os"}</span>` : ""}</div>
  </article>`;
}
function viewGoal(g) {
  const p = progress(g);
  const logs = Object.values(S.logs).filter(l => l.goalId === g.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  const total = logs.reduce((s, l) => s + num(l.amount), 0), tcor = logs.reduce((s, l) => s + num(l.correct), 0);
  const last14 = []; for (let i = 13; i >= 0; i--) { const d = addDays(today(), -i); last14.push({ d, v: sumRange(g.id, d, d).amt }); }
  const avg = last14.reduce((s, x) => s + x.v, 0) / 14;
  const dayTarget = g.period === "dia" ? num(g.target) : null;
  let h = `<div class="row" style="${catStyle(g.cat)}"><button class="icon-btn" data-a="closeGoal" aria-label="Voltar">‹</button><div class="grow"><span class="eyebrow" style="color:var(--tone)">${CATS[g.cat] || "Outro"} · ${GOAL_TYPES[g.type]} · ${PERIODS[g.period]}</span><h1 class="h-sec">${esc(g.name)}</h1></div><button class="btn ghost sm" data-a="editGoal" data-id="${g.id}">Editar</button></div>`;
  h += `<div class="card" style="display:flex;flex-direction:column;gap:8px;${catStyle(g.cat)};border-top:4px solid var(--tone)"><div class="goal-nums"><b class="num">${fmtAmtBig(g, p.amt)}</b><span class="of">/ ${fmtAmt(g, p.target)} ${g.period === "total" ? "no total" : "neste período"}</span></div>${meter(p.pct, p.met ? "var(--ok)" : "")}
    ${g.period === "total" && g.deadline ? (() => { const left = Math.round((parseYmd(g.deadline) - parseYmd(today())) / 864e5) + 1; const rem = Math.max(0, p.target - p.amt); return `<div class="small muted">Prazo ${fmtShort(g.deadline)} · ${left > 0 ? `${left} dias restantes · ritmo necessário: <b>${fmtAmt(g, rem / left)}</b> por dia` : "encerrado"}</div>`; })() : ""}
    <div class="row">${g.type === "tempo" ? `<button class="btn" data-a="focusGoal" data-id="${g.id}">▶ Foco</button>` : ""}<button class="btn ${g.type === "tempo" ? "ghost" : ""}" data-a="logGoal" data-id="${g.id}">+ Registrar</button></div></div>`;
  h += `<div class="stats"><div class="stat"><b class="num">${fmtAmtBig(g, total)}</b><span>total registrado</span></div><div class="stat"><b class="num">${fmtAmtBig(g, avg)}</b><span>média/dia (14 d)</span></div>${g.type === "questoes" ? `<div class="stat"><b class="num">${total ? Math.round(tcor / total * 100) : 0}%</b><span>acerto geral</span></div>` : `<div class="stat"><b class="num">${streak(g)}</b><span>${periodWord(g)[1] || "períodos"} seguidos</span></div>`}</div>`;
  h += `<section class="sec" style="${catStyle(g.cat)}"><span class="eyebrow">Últimos 14 dias</span><div class="card">${barChart(last14, dayTarget, g)}</div></section>`;
  h += `<section class="sec"><span class="eyebrow">Anotações da meta</span><div class="field"><textarea id="goalNotes" data-goal-notes="${g.id}" placeholder="Plano, temas, observações… salva sozinho ao sair do campo">${esc(g.notes || "")}</textarea></div></section>`;
  h += `<section class="sec"><span class="eyebrow">Histórico</span>${logs.length ? `<div class="box hist">${logs.slice(0, 200).map(l => `<div class="hist-row"><b class="num">${g.type === "tempo" ? fmtMin(num(l.amount)) : fmtNum(num(l.amount))}</b><div class="grow"><div class="small"><b>${fmtDay(l.date)}</b>${g.type === "questoes" && num(l.amount) ? ` · ${fmtNum(num(l.correct))} certas (${Math.round(num(l.correct) / num(l.amount) * 100)}%)` : ""}</div>${l.note ? `<p>${esc(l.note)}</p>` : ""}</div><button class="x" data-a="delLog" data-id="${l.id}" aria-label="Apagar registro">×</button></div>`).join("")}</div>` : `<div class="empty">Nenhum registro ainda.</div>`}</section>`;
  h += `<div class="row"><button class="btn ghost" data-a="archiveGoal" data-id="${g.id}">${g.archived ? "Reativar" : "Arquivar"}</button><button class="btn danger" data-a="delGoal" data-id="${g.id}">Excluir meta</button></div>`;
  return h;
}
function barChart(pts, target, g) {
  const W = 340, H = 150, L = 34, B = 22, T = 8;
  const max = Math.max(target || 0, ...pts.map(p => p.v), 1) * 1.1;
  const bw = (W - L - 4) / pts.length;
  const y = v => T + (H - T - B) * (1 - v / max);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Registros dos últimos 14 dias">`;
  for (const f of [0, .5, 1]) { const v = max / 1.1 * f; s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${g.type === "tempo" ? fmtMin(v) : fmtNum(v)}</text>`; }
  pts.forEach((p, i) => {
    const x = L + i * bw + 2, h = Math.max(0, (H - T - B) - (y(p.v) - T));
    if (p.v > 0) s += `<rect class="barr ${target && p.v >= target ? "met" : ""}" x="${x}" y="${y(p.v)}" width="${bw - 4}" height="${h}" rx="2"/>`;
    if (i % 2 === 1 || i === pts.length - 1) s += `<text x="${x + (bw - 4) / 2}" y="${H - 6}" text-anchor="middle">${parseYmd(p.d).getDate()}</text>`;
  });
  if (target) s += `<line class="tgt" x1="${L}" x2="${W}" y1="${y(target)}" y2="${y(target)}"/>`;
  return s + "</svg>";
}

/* ===== TREINO ===== */
function viewTreino() {
  let h = `<h1 class="h-sec">Treino</h1>` + seg("t", { sessao: "Sessão", cardio: "Cardio", calendario: "Calendário", progressao: "Carga", modelos: "Modelos" }, state.treinoSub, "treinoSub");
  if (state.treinoSub === "cardio") return h + viewCardio();
  if (state.treinoSub === "calendario") return h + viewCal();
  if (state.treinoSub === "progressao") return h + viewProg();
  if (state.treinoSub === "modelos") return h + viewModelos();
  const d = getDraft();
  if (d) return h + viewLive(d);
  const ws = workoutsSorted();
  h += `<div class="list"><button class="btn big" data-a="startWorkout">Começar treino</button><div class="row"><button class="btn soft grow" style="--tone:var(--blue);--tone-soft:var(--blue-soft)" data-a="logCardio">Registrar cardio</button><button class="btn ghost grow" data-a="pastWorkout">Registrar treino que já fiz</button></div></div>`;
  if (!ws.length) return h + `<div class="empty"><b>Nenhum treino registrado</b>Ao começar, o cronômetro do treino roda sozinho. Em cada exercício você anota carga e repetições; na próxima vez o app mostra o que fez e sugere a carga seguinte.</div>`;
  h += `<section class="sec"><span class="eyebrow">Últimos treinos</span><div class="box">${ws.slice(0, 15).map(sessionRow).join("")}</div></section>`;
  return h;
}
function sessionRow(w) {
  const dt = parseYmd(w.date), vol = (w.exercises || []).reduce((s, e) => s + setStats(e.sets).vol, 0);
  const cb = (w.cardio || []).filter(blockFilled), nex = (w.exercises || []).length;
  const meta = [fmtMin(num(w.durationMin))]; if (nex) meta.push(`${nex} exercícios`); if (vol) meta.push(`${fmtNum(vol)} kg de volume`);
  for (const c of cb) meta.push(`${cb.length > 1 || nex ? cmod(c).l.split(" (")[0].toLowerCase() + " " : ""}${[distTxt(c), cmod(c).pace && c.pace ? paceTxt(c) : ""].filter(Boolean).join(" · ") || fmtDur(c.min)}`);
  if (num(w.distance) && !cb.length) meta.push(`${fmtNum(num(w.distance))} km`);
  return `<button class="session" data-a="openSession" data-id="${w.id}"><span class="typebar" style="--tc:${WCOLOR[w.type] || "var(--red)"}"></span><span class="d"><b>${dt.getDate()}</b><span>${MES[dt.getMonth()].slice(0, 3)}</span></span><span class="grow"><b>${esc(w.name || WTYPES[w.type])}</b><span class="meta" style="display:block">${meta.join(" · ")}</span></span></button>`;
}
function viewLive(d) {
  let h = `<section class="live"><div class="row"><div class="grow"><span class="eyebrow">${d.manual ? (d.editingId ? "Editando treino" : "Registro manual") : "Em andamento"} · ${WTYPES[d.type] || ""}</span><div><b style="font-size:18px">${esc(d.name)}</b></div>${d.manual ? `<div class="small muted">${fmtDay(d.date)}</div>` : ""}</div>${d.manual ? "" : `<b class="num clock" data-clock="workout"></b>`}</div>`;
  if (!d.manual) h += `<div class="rest ${rest ? "on" : ""}" id="rest"><span class="eyebrow">Descanso</span><b class="num" data-clock="rest">${rest ? "" : "—"}</b><span class="grow"></span>${[60, 90, 120, 180].map(s => `<button class="btn sm ghost" data-a="rest" data-s="${s}">${s < 120 ? s + "s" : s / 60 + "min"}</button>`).join("")}${rest ? `<button class="btn sm danger" data-a="rest" data-s="0">Parar</button>` : ""}</div>`;
  h += `</section>`;
  const cardioFirst = d.type === "cardio" || d.type === "corrida";
  const exList = (d.exercises || []).length ? `<div class="list ex-grid">${d.exercises.map(ex => exCard(ex, d)).join("")}</div>` : "";
  const cdList = (d.cardio || []).length ? `<div class="list ex-grid">${d.cardio.map((c, i) => cardioCard(c, i, true)).join("")}</div>` : "";
  h += cardioFirst ? cdList + exList : exList + cdList;
  h += `<div class="row"><button class="btn soft grow" data-a="addExercise">+ Exercício</button><button class="btn soft grow" style="--tone:var(--blue);--tone-soft:var(--blue-soft)" data-a="addCardio">+ Cardio</button></div>`;
  h += `<div class="card"><div class="fields"><label class="field"><span>Esforço geral (RPE 1–10)</span><input id="d-rpe" data-draft="rpe" inputmode="numeric" value="${esc(d.rpe || "")}" placeholder="opcional"></label>${d.manual ? `<label class="field"><span>Duração (min)</span><input id="d-dur" data-draft="durationMin" inputmode="numeric" value="${esc(d.durationMin || "")}"></label>` : ""}</div><label class="field" style="margin-top:10px"><span>Anotações do treino</span><textarea id="d-notes" data-draft="notes" placeholder="Como se sentiu, dores, ajustes…">${esc(d.notes || "")}</textarea></label></div>`;
  h += `<div class="list"><button class="btn big" data-a="finishWorkout">${d.editingId ? "Salvar alterações" : "Finalizar treino"}</button><button class="btn danger" data-a="discardWorkout">${d.editingId ? "Cancelar edição" : "Descartar treino"}</button></div>`;
  return h;
}
function exCard(ex, d) {
  const hist = exHistory(ex.name, d.editingId), last = hist[hist.length - 1];
  const best = hist.reduce((m, x) => Math.max(m, x.e1rm), 0), sug = suggestNext(hist);
  const cur = setStats(ex.sets);
  const prNow = best && cur.e1rm > best;
  const hint = last ? `Última (${fmtShort(last.date)}): <strong>${last.sets.filter(s => num(s.reps) > 0).map(s => `${fmtNum(num(s.kg))}×${fmtNum(num(s.reps))}`).join(" · ")}</strong>${sug ? ` · sugestão: <strong>${fmtNum(sug.kg)} kg</strong>` : ""}` : (ex.target ? `Alvo do modelo: ${esc(ex.target)} reps` : "Primeira vez neste exercício.");
  return `<div class="ex" data-ex="${ex.id}"><div class="ex-head"><b>${esc(ex.name)}${prNow ? '<span class="pr">RECORDE</span>' : ""}</b><button class="x" data-a="removeEx" data-id="${ex.id}" aria-label="Remover exercício">×</button></div>
    <div class="ex-hint">${hint}</div>
    <table class="sets"><thead><tr><th>Série</th><th>kg</th><th>reps</th><th></th></tr></thead><tbody>
    ${ex.sets.map((s, i) => { const ps = last && (last.sets.filter(x => num(x.reps) > 0)[i] || last.sets[last.sets.length - 1]); return `<tr class="${s.done ? "done" : ""}"><td>${i + 1}</td><td><input id="s-${ex.id}-${i}-kg" data-set="${ex.id}:${i}:kg" inputmode="decimal" value="${esc(s.kg)}" placeholder="${ps ? fmtNum(num(ps.kg)) : "kg"}" aria-label="Carga série ${i + 1}"></td><td><input id="s-${ex.id}-${i}-reps" data-set="${ex.id}:${i}:reps" inputmode="numeric" value="${esc(s.reps)}" placeholder="${ps ? fmtNum(num(ps.reps)) : (ex.target ? esc(String(ex.target).split(/[-–]/).pop()) : "reps")}" aria-label="Repetições série ${i + 1}"></td><td><button class="check" data-a="setDone" data-ex="${ex.id}" data-i="${i}" aria-label="Série feita">✓</button></td></tr>`; }).join("")}
    </tbody></table>
    <div class="row"><button class="btn sm soft" data-a="addSet" data-ex="${ex.id}">+ série</button>${ex.sets.length > 1 ? `<button class="btn sm ghost" data-a="removeSet" data-ex="${ex.id}">− série</button>` : ""}<span class="grow"></span>${cur.vol ? `<span class="small muted">${fmtNum(cur.vol)} kg vol.</span>` : ""}</div></div>`;
}
function viewCal() {
  const [y, m] = state.calMonth.split("-").map(Number);
  const first = new Date(y, m - 1, 1), start = addDays(ymd(first), -((first.getDay() + 6) % 7));
  const byDay = {}; for (const w of Object.values(S.workouts)) (byDay[w.date] ||= []).push(w);
  const mFrom = `${state.calMonth}-01`, mTo = monthEnd(mFrom);
  const inMonth = Object.values(S.workouts).filter(w => w.date >= mFrom && w.date <= mTo);
  const days = new Set(inMonth.map(w => w.date)).size, mins = inMonth.reduce((s, w) => s + num(w.durationMin), 0);
  const vol = inMonth.reduce((s, w) => s + (w.exercises || []).reduce((a, e) => a + setStats(e.sets).vol, 0), 0);
  let h = `<div class="row"><button class="icon-btn" data-a="calNav" data-v="-1" aria-label="Mês anterior">‹</button><h2 class="grow" style="text-align:center;font-family:var(--f-display);font-size:24px;text-transform:uppercase">${MES[m - 1]} ${y}</h2><button class="icon-btn" data-a="calNav" data-v="1" aria-label="Próximo mês">›</button></div>`;
  h += `<div class="cal">${["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(d => `<span class="h">${d}</span>`).join("")}`;
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i); if (i >= 35 && d.slice(0, 7) !== state.calMonth) break;
    const ws = byDay[d] || [], mn = ws.reduce((s, w) => s + num(w.durationMin), 0);
    h += `<button class="${d.slice(0, 7) !== state.calMonth ? "out" : ""} ${d === today() ? "today" : ""} ${ws.length ? "has" : ""} ${d === state.calDay ? "sel" : ""}" data-a="calDay" data-v="${d}" aria-label="${fmtDay(d)}${ws.length ? ", " + ws.length + " treino" : ""}"><span>${parseYmd(d).getDate()}</span><small>${ws.length ? fmtMin(mn) : ""}</small></button>`;
  }
  const ckm = inMonth.reduce((s, w) => s + (w.cardio || []).reduce((a, c) => a + num(c.km), 0) + (!(w.cardio || []).length ? num(w.distance) : 0), 0);
  h += `</div><div class="stats four"><div class="stat"><b class="num">${fmtNum(Math.round(ckm * 10) / 10)}</b><span>km de cardio</span></div><div class="stat"><b class="num">${days}</b><span>dias treinados</span></div><div class="stat"><b class="num">${fmtMin(mins)}</b><span>tempo total</span></div><div class="stat"><b class="num">${vol >= 1000 ? fmtNum(vol / 1000) + "t" : fmtNum(vol)}</b><span>volume (kg)</span></div></div>`;
  // frequência semanal
  const wt = weekTarget(); let wk = ""; let ws0 = weekStart(mFrom);
  while (ws0 <= mTo) { const n = workoutDays(ws0, addDays(ws0, 6)).size; wk += `<div class="mini"><span class="grow small">${fmtShort(ws0)} – ${fmtShort(addDays(ws0, 6))}</span><b class="num">${n}/${wt}</b>${meter(n / wt, n >= wt ? "var(--ok)" : "var(--red)")}</div>`; ws0 = addDays(ws0, 7); }
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">Frequência semanal</span><button class="link" data-a="setWeekTarget">meta: ${wt} por semana</button></div><div class="box">${wk}</div></section>`;
  const sel = byDay[state.calDay] || [];
  h += `<section class="sec"><span class="eyebrow">${fmtDay(state.calDay)}</span>${sel.length ? `<div class="box">${sel.map(sessionRow).join("")}</div>` : `<div class="empty">Sem treino neste dia.<button class="btn sm soft" data-a="pastWorkout" data-d="${state.calDay}">Registrar treino neste dia</button></div>`}</section>`;
  return h;
}
function viewProg() {
  const names = allExerciseNames().filter(x => exHistory(x.name).length);
  if (!names.length) return `<div class="empty"><b>Sem histórico de carga ainda</b>Registre treinos com carga e repetições. Aqui aparece a evolução de cada exercício: carga máxima, 1RM estimado (Epley) e volume.</div>`;
  if (!state.progEx || !names.some(n => norm(n.name) === norm(state.progEx))) state.progEx = names[0].name;
  const hist = exHistory(state.progEx);
  const key = { e1rm: "e1rm", top: "top", vol: "vol" }[state.progMetric];
  const val = x => key === "top" ? x.top.kg : x[key];
  const pts = hist.map(x => ({ d: x.date, v: val(x) }));
  const bestTop = hist.reduce((m, x) => x.top.kg > m.kg || (x.top.kg === m.kg && x.top.reps > m.reps) ? x.top : m, { kg: 0, reps: 0 });
  const bestE = Math.max(...hist.map(x => x.e1rm)), bestV = Math.max(...hist.map(x => x.vol));
  const sug = suggestNext(hist);
  let h = `<label class="field"><span>Exercício</span><select id="progEx" data-bind="progEx">${names.map(n => `<option ${norm(n.name) === norm(state.progEx) ? "selected" : ""}>${esc(n.name)}</option>`).join("")}</select></label>`;
  h += `<div class="stats"><div class="stat"><b class="num">${fmtNum(bestTop.kg)}<small style="font-size:14px"> kg</small></b><span>maior carga (${fmtNum(bestTop.reps)} reps)</span></div><div class="stat"><b class="num">${fmtNum(bestE)}</b><span>1RM estimado</span></div><div class="stat"><b class="num">${fmtNum(bestV)}</b><span>maior volume</span></div></div>`;
  h += seg("m", { e1rm: "1RM estimado", top: "Carga máx.", vol: "Volume" }, state.progMetric, "progMetric");
  h += `<div class="card">${pts.length > 1 ? lineChart(pts, key === "vol" ? "kg·reps" : "kg") : `<p class="muted small" style="margin:0">Registre este exercício em mais um treino para ver a curva.</p>`}</div>`;
  if (sug) h += `<div class="suggest"><b>Próxima sessão: ${fmtNum(sug.kg)} kg</b> — ${esc(sug.why)}. Lógica de progressão dupla: sobe a carga quando as repetições se mantêm em todas as séries.</div>`;
  h += `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Melhor série</th><th>1RM est.</th><th>Volume</th><th>Δ 1RM</th></tr></thead><tbody>${hist.slice().reverse().map((x, i, arr) => { const p = arr[i + 1]; const dlt = p ? x.e1rm - p.e1rm : 0; return `<tr><td>${fmtShort(x.date)}</td><td>${fmtNum(x.top.kg)} × ${fmtNum(x.top.reps)}</td><td>${fmtNum(x.e1rm)}</td><td>${fmtNum(x.vol)}</td><td class="${dlt > 0 ? "up" : dlt < 0 ? "down" : ""}">${p ? (dlt > 0 ? "+" : "") + fmtNum(dlt) : "—"}</td></tr>`; }).join("")}</tbody></table></div>`;
  return h;
}
function lineChart(pts, unit) {
  const W = 340, H = 170, L = 38, R = 10, T = 12, B = 24;
  const xs = pts.map(p => parseYmd(p.d).getTime()), x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1;
  let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); } const padv = (hi - lo) * .15; lo = Math.max(0, lo - padv); hi += padv;
  const X = t => L + (W - L - R) * ((t - x0) / Math.max(1, x1 - x0)), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução em ${unit}">`;
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${fmtNum(v)}</text>`; }
  const path = pts.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  s += `<path class="area" d="${path}L${X(xs[xs.length - 1]).toFixed(1)},${H - B}L${X(xs[0]).toFixed(1)},${H - B}Z"/><path class="ln" d="${path}"/>`;
  pts.forEach((p, i) => { const last = i === pts.length - 1; s += `<circle class="${last ? "end" : "pt"}" cx="${X(xs[i])}" cy="${Y(p.v)}" r="${last ? 5 : 3}"/>`; });
  s += `<text x="${L}" y="${H - 6}">${fmtShort(pts[0].d)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtShort(pts[pts.length - 1].d)}</text>`;
  const lp = pts[pts.length - 1]; s += `<text x="${Math.min(W - R - 2, X(xs[xs.length - 1]))}" y="${Math.max(10, Y(lp.v) - 9)}" text-anchor="end" style="fill:var(--ink);font-weight:700">${fmtNum(lp.v)}</text>`;
  return s + "</svg>";
}
function viewModelos() {
  const ts = Object.values(S.templates).sort((a, b) => a.name.localeCompare(b.name, "pt"));
  let h = `<div class="row"><p class="grow small muted" style="margin:0">Modelos são treinos fixos (A, B, C…). Ao iniciar um, os exercícios entram prontos com a carga da última vez.</p><button class="btn" data-a="editTemplate">+ Modelo</button></div>`;
  if (!ts.length) return h + `<div class="empty"><b>Nenhum modelo</b>Crie um, ou abra um treino já feito e toque em “Salvar como modelo”.</div>`;
  return h + `<div class="list">${ts.map(t => `<div class="card" style="display:flex;flex-direction:column;gap:8px"><div class="row"><b class="grow" style="font-size:17px">${esc(t.name)}</b><span class="chip">${WTYPES[t.type] || ""}</span></div><div class="small muted">${[...(t.exercises || []).map(e => esc(e.name) + (e.sets ? ` ${e.sets}×${esc(e.target || "")}` : "")), ...(t.cardio || []).map(c => "Cardio: " + esc(cmod(c).l))].join(" · ") || "sem exercícios"}</div><div class="row"><button class="btn sm" data-a="startTemplate" data-id="${t.id}">Iniciar</button><button class="btn sm ghost" data-a="editTemplate" data-id="${t.id}">Editar</button><button class="btn sm danger" data-a="delTemplate" data-id="${t.id}">Excluir</button></div></div>`).join("")}</div>`;
}

/* ===== DIETA ===== */
function viewDieta() {
  const p = plan();
  let h = `<h1 class="h-sec">Dieta</h1>` + seg("d", { hoje: "Dia", plano: "Plano", subs: "Substituições" }, state.dietSub, "dietSub");
  if (state.job && (state.job.kind === "subs") === (state.dietSub === "subs")) h += jobPanel();
  if (state.dietSub === "plano") return h + viewPlano(p);
  if (state.dietSub === "subs") return h + viewSubs(p);
  if (!p || !p.meals || !p.meals.length) return h + (state.job ? "" : uploadBlock("plan"));
  const d = state.dietDate, dd = dayDoc(d), st = dietDay(d), ms = mealsSorted(p), hm = nowHM();
  const next = d === today() ? (ms.find(m => !dd.meals[m.id] && (m.time || "99") >= hm) || ms.find(m => !dd.meals[m.id])) : null;
  h += `<div class="row"><button class="icon-btn" data-a="dietNav" data-v="-1" aria-label="Dia anterior">‹</button><b class="grow" style="text-align:center">${d === today() ? "Hoje · " : ""}${fmtDay(d)}</b><button class="icon-btn" data-a="dietNav" data-v="1" aria-label="Próximo dia" ${d >= today() ? "disabled" : ""}>›</button></div>`;
  h += `<div class="cols diet"><div class="col sticky">${nutriPanel(d, p)}<div class="row small"><b>${st.done} de ${st.total} refeições</b><span class="grow">${meter(st.pct, "var(--green)")}</span></div></div>`;
  h += `<div class="col"><div class="list">${ms.map(m => mealCard(m, dd, d, next && next.id === m.id)).join("")}</div></div></div>`;
  h += `<label class="field"><span>Anotação do dia</span><textarea id="dayNote" data-day-note="${d}" placeholder="Fome, sono, treino, eventos…">${esc(dd.note || "")}</textarea></label>`;
  // últimos 7 dias
  let w7 = ""; for (let i = 6; i >= 0; i--) { const x = addDays(d, -i), s = dietDay(x), dt = parseYmd(x); w7 += `<div class="${x === d ? "today" : ""}"><span>${DOW[dt.getDay()]}</span><b>${s && s.done ? Math.round(s.pct * 100) : "–"}</b><span class="pips"><i class="${s && s.pct >= .8 ? "g" : ""}"></i></span></div>`; }
  h += `<section class="sec"><span class="eyebrow">Adesão (% das refeições) — 7 dias</span><div class="week">${w7}</div></section>`;
  h += `<label class="btn ghost" for="planFileDia">Plano novo? Enviar PDF<input type="file" id="planFileDia" data-upload="plan" accept=".pdf,.docx,.txt,.md,image/*" hidden></label>`;
  return h;
}
function targetsLine(p) {
  const t = p.targets || {}; const parts = [];
  if (num(t.kcal)) parts.push(fmtNum(num(t.kcal)) + " kcal"); if (num(t.protein_g)) parts.push("P " + fmtNum(num(t.protein_g)) + " g"); if (num(t.carbs_g)) parts.push("C " + fmtNum(num(t.carbs_g)) + " g"); if (num(t.fat_g)) parts.push("G " + fmtNum(num(t.fat_g)) + " g");
  return parts.length ? `<div class="small muted">Meta diária: ${parts.join(" · ")}</div>` : "";
}
function mealCard(m, dd, d, isNext) {
  const st = dd.meals[m.id] || "";
  return `<div class="meal ${isNext ? "next" : ""} st-${st}"><div class="meal-head"><span class="meal-time">${esc(m.time || "—")}</span><span class="meal-name">${esc(m.name)}${mealKcalChip(m)}</span>${isNext ? '<span class="chip t">próxima</span>' : ""}</div>
    <ul class="items">${(m.items || []).map((it, i) => `<li><button data-a="itemSubs" data-m="${m.id}" data-i="${i}">${it.qty ? `<span class="qty">${esc(it.qty)}</span> ` : ""}${esc(it.food)}${it.obs ? ` <small>${esc(it.obs)}</small>` : ""}</button></li>`).join("") || '<li class="muted">Sem itens</li>'}</ul>
    ${dd.subs && dd.subs[m.id] && st === "sub" ? `<p class="subnote">Troca: ${esc(dd.subs[m.id])}</p>` : ""}
    <div class="meal-act"><button class="btn sm ghost ok" aria-pressed="${st === "ok"}" data-a="mealStatus" data-id="${m.id}" data-v="ok" data-d="${d}">Cumprida</button><button class="btn sm ghost sub" aria-pressed="${st === "sub"}" data-a="mealSub" data-id="${m.id}" data-d="${d}">Substituí</button><button class="btn sm ghost skip" aria-pressed="${st === "skip"}" data-a="mealStatus" data-id="${m.id}" data-v="skip" data-d="${d}">Pulei</button></div></div>`;
}
function uploadBlock(kind) {
  const isPlan = kind === "plan";
  return `<label class="drop" for="${kind}File"><input type="file" id="${kind}File" data-upload="${kind}" accept=".pdf,.docx,.txt,.md,.csv,image/*"><b>${isPlan ? (plan() ? "Enviar plano novo" : "Enviar plano alimentar") : "Enviar lista de substituições"}</b><span class="small muted">PDF, Word (.docx), foto ou texto. ${isPlan ? "Toque e escolha o PDF do nutricionista. O plano é atualizado na hora, e dá para desfazer." : "PDF, Word ou texto da lista de equivalências."}${sampleFn ? "" : " Aceita PDF com texto e Word (.docx)."}</span></label>
    <div class="row"><button class="btn ghost grow" data-a="pasteText" data-k="${kind}">Colar texto</button>${isPlan ? `<button class="btn ghost grow" data-a="editMeal">Montar manualmente</button>` : ""}</div>`;
}
function jobPanel() {
  const j = state.job;
  if (j.stage === "busy") return `<div class="job"><span class="spin"></span><span>${esc(j.msg)}</span></div>`;
  if (j.stage === "error") return `<div class="err"><b>Não deu certo.</b> ${esc(j.msg)} <button class="link" data-a="clearJob">Fechar</button></div>`;
  if (j.stage === "done") return `<div class="card row" style="border:2px solid var(--green)"><div class="grow"><b>${j.kind === "plan" ? "Plano atualizado" : "Substituições atualizadas"}</b><div class="small muted">${esc(j.msg)}${j.name ? " · " + esc(j.name) : ""}</div></div><button class="btn sm ghost" data-a="undoImport">Desfazer</button><button class="x" data-a="clearJob" aria-label="Fechar">×</button></div>`;
  if (j.stage === "review") return `<section class="card" style="display:flex;flex-direction:column;gap:10px;border:2px solid var(--yellow)"><span class="eyebrow">Confira antes de salvar</span><div class="small">O formato deste arquivo não ficou claro para o leitor automático. Corrija o texto abaixo se precisar. Linhas com <b>#</b> são refeições (com horário); as outras são itens no formato <b>quantidade · alimento</b>.</div>
      <textarea id="reviewText" class="search" style="min-height:300px;font-size:14px;line-height:1.5">${esc(j.text)}</textarea>
      <div class="row"><button class="btn grow" data-a="saveReview">Salvar plano</button><button class="btn ghost" data-a="clearJob">Descartar</button></div></section>`;
  if (j.stage === "preview" && j.kind === "subs") {
    const r = j.result;
    return `<section class="card" style="display:flex;flex-direction:column;gap:10px;border:2px solid var(--green)"><span class="eyebrow">Revise antes de salvar</span>${j.note ? `<div class="small muted">${esc(j.note)}</div>` : ""}<div class="small"><b>${r.groups.length} grupos</b> · ${r.groups.reduce((s, g) => s + g.options.length, 0)} opções</div><div class="list">${r.groups.slice(0, 6).map(groupHtml).join("")}</div>${r.groups.length > 6 ? `<div class="small muted">…e mais ${r.groups.length - 6} grupos.</div>` : ""}<div class="row"><button class="btn grow" data-a="saveSubs">Salvar substituições</button><button class="btn ghost" data-a="clearJob">Descartar</button></div></section>`;
  }
  return "";
}
function viewPlano(p) {
  if (!p) return state.job ? "" : uploadBlock("plan");
  let h = `<div class="card" style="display:flex;flex-direction:column;gap:6px"><div class="row"><div class="grow"><span class="eyebrow">Plano atual</span><div><b>${esc(p.source || "Plano alimentar")}</b></div><div class="small muted">${p.importedAt ? "Atualizado em " + fmtShort(ymd(new Date(p.importedAt))) : ""}</div></div><button class="btn sm ghost" data-a="editTargets">Metas</button></div>${targetsLine(p)}</div>`;
  if (p.notes) h += `<section class="sec"><span class="eyebrow">Orientações</span><div class="note">${esc(p.notes)}</div></section>`;
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">Refeições</span><button class="btn sm soft" data-a="editMeal">+ Refeição</button></div><div class="list">${mealsSorted(p).map(m => `<div class="meal"><div class="meal-head"><span class="meal-time">${esc(m.time || "—")}</span><span class="meal-name">${esc(m.name)}</span><button class="btn sm ghost" data-a="editMeal" data-id="${m.id}">Editar</button></div><ul class="items">${(m.items || []).map(it => `<li>${it.qty ? `<span class="qty">${esc(it.qty)}</span> ` : ""}${esc(it.food)}${it.obs ? ` <small>${esc(it.obs)}</small>` : ""}</li>`).join("")}</ul></div>`).join("")}</div></section>`;
  h += `<button class="btn ghost" data-a="editPlanText">Editar plano como texto</button><section class="sec"><span class="eyebrow">Trocar o plano</span>${uploadBlock("plan")}<button class="btn danger" data-a="delPlan">Apagar plano</button></section>`;
  return h;
}
function groupHtml(g) {
  return `<div class="group"><h3>${esc(g.group || "Grupo")}</h3>${g.base ? `<div class="small muted">Base: ${esc(g.base)}</div>` : ""}<ul>${g.options.map(o => `<li>${o.qty ? `<b>${esc(o.qty)}</b> ` : ""}${esc(o.food)}</li>`).join("")}</ul></div>`;
}
function matchGroups(food, groups) {
  const words = norm(food).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !["integral", "cozido", "cozida", "grelhado", "grelhada", "light", "desnatado", "natural", "colher", "fatia", "fatias", "unidade", "unidades"].includes(w));
  if (!words.length) return [];
  return groups.filter(g => { const hay = norm([g.group, g.base, ...g.options.map(o => o.food)].join(" ")); return words.some(w => hay.includes(w)); });
}
/* tabela de composição (por 100 g) — TACO/UNICAMP 4ª ed.; itens marcados com fonte própria quando ausentes na TACO */
const TACO = [
  // nome, grupo, kcal, proteína, carboidrato, gordura, fibra, [unidade, gramas], fonte
  ["Arroz branco cozido", "carb", 128, 2.5, 28.1, 0.2, 1.6],
  ["Arroz integral cozido", "carb", 124, 2.6, 25.8, 1.0, 2.7],
  ["Macarrão cozido", "carb", 158, 5.8, 30.9, 0.9, 1.8, null, "USDA"],
  ["Batata-doce cozida", "carb", 77, 0.6, 18.4, 0.1, 2.2],
  ["Batata inglesa cozida", "carb", 52, 1.2, 11.9, 0.0, 1.3],
  ["Mandioca cozida", "carb", 125, 0.6, 30.1, 0.3, 1.6],
  ["Cuscuz de milho cozido", "carb", 113, 2.2, 25.3, 0.7, 2.1],
  ["Pão francês", "carb", 300, 8.0, 58.6, 3.1, 2.3, ["unidade", 50]],
  ["Pão de forma tradicional", "carb", 260, 9.2, 48.0, 3.2, 2.4, ["fatia", 25], "média de rótulos"],
  ["Pão de forma integral", "carb", 253, 9.4, 49.9, 3.7, 6.9, ["fatia", 25]],
  ["Aveia em flocos", "carb", 394, 13.9, 66.6, 8.5, 9.1],
  ["Feijão carioca cozido", "carb", 76, 4.8, 13.6, 0.5, 8.5],
  ["Feijão preto cozido", "carb", 77, 4.5, 14.0, 0.5, 8.4],
  ["Mel", "carb", 309, 0.0, 84.0, 0.0, 0.0],
  ["Banana prata", "fruta", 98, 1.3, 26.0, 0.1, 2.0],
  ["Banana nanica", "fruta", 92, 1.4, 23.8, 0.1, 1.9],
  ["Maçã Fuji", "fruta", 56, 0.3, 15.2, 0.0, 1.3],
  ["Mamão papaia", "fruta", 40, 0.5, 10.4, 0.1, 1.0],
  ["Laranja pera", "fruta", 37, 1.0, 8.9, 0.1, 0.8],
  ["Manga Tommy", "fruta", 51, 0.9, 12.8, 0.2, 2.1],
  ["Abacaxi", "fruta", 48, 0.9, 12.3, 0.1, 1.0],
  ["Melancia", "fruta", 33, 0.9, 8.1, 0.0, 0.1],
  ["Uva Itália", "fruta", 53, 0.7, 13.6, 0.2, 0.9],
  ["Morango", "fruta", 30, 0.9, 6.8, 0.3, 1.7],
  ["Açaí (polpa congelada)", "fruta", 58, 0.8, 6.2, 3.9, 2.6],
  ["Frango, peito sem pele, grelhado", "prot", 159, 32.0, 0.0, 2.5, 0],
  ["Frango, peito sem pele, cozido", "prot", 163, 31.5, 0.0, 3.2, 0],
  ["Frango, coxa sem pele, cozida", "prot", 167, 26.9, 0.0, 5.8, 0],
  ["Patinho sem gordura, grelhado", "prot", 219, 35.9, 0.0, 7.3, 0],
  ["Filé mignon sem gordura, grelhado", "prot", 220, 32.8, 0.0, 8.8, 0],
  ["Músculo sem gordura, cozido", "prot", 194, 31.2, 0.0, 6.7, 0],
  ["Coxão mole sem gordura, cozido", "prot", 219, 32.4, 0.0, 8.9, 0],
  ["Coxão duro sem gordura, cozido", "prot", 217, 31.9, 0.0, 8.9, 0],
  ["Carne moída (acém), cozida", "prot", 212, 26.7, 0.0, 10.9, 0],
  ["Tilápia grelhada", "prot", 128, 26.2, 0.0, 2.7, 0, null, "USDA"],
  ["Atum em conserva (óleo)", "prot", 166, 26.2, 0.0, 6.0, 0],
  ["Sardinha em conserva (óleo)", "prot", 285, 15.9, 0.0, 24.0, 0],
  ["Ovo de galinha cozido", "prot", 146, 13.3, 0.6, 9.5, 0, ["unidade", 50]],
  ["Queijo mussarela", "prot", 330, 22.6, 3.0, 25.2, 0, ["fatia", 15]],
  ["Queijo minas frescal", "prot", 264, 17.4, 3.2, 20.2, 0],
  ["Requeijão cremoso", "gord", 257, 9.6, 2.4, 23.4, 0],
  ["Iogurte natural integral", "prot", 51, 4.1, 1.9, 3.0, 0],
  ["Leite integral", "prot", 61, 2.9, 4.3, 3.2, 0],
  ["Azeite de oliva", "gord", 884, 0.0, 0.0, 100.0, 0],
  ["Amendoim torrado", "gord", 606, 22.5, 18.7, 54.0, 7.8],
  ["Castanha-do-pará", "gord", 643, 14.5, 15.1, 63.5, 7.9],
  ["Abacate", "gord", 96, 1.2, 6.0, 8.4, 6.3]
].map(([name, cat, kcal, p, c, g, f, unit, src]) => ({ name, cat, kcal, p, c, g, f, unit: unit || null, src: src || "TACO" }));
const MAIN = { carb: ["c", "carboidrato"], fruta: ["c", "carboidrato"], prot: ["p", "proteína"], gord: ["g", "gordura"] };
const tacoFind = n => TACO.find(t => t.name === n) || null;
function calcSwap(a, grams, b, mode) {
  const key = mode === "kcal" ? "kcal" : MAIN[a.cat][0];
  if (!b[key]) return { error: `${b.name} quase não tem ${mode === "kcal" ? "calorias" : MAIN[a.cat][1]}; não dá para equivaler por esse critério.` };
  const gb = grams * a[key] / b[key];
  const tot = (x, gr) => ({ kcal: x.kcal * gr / 100, p: x.p * gr / 100, c: x.c * gr / 100, g: x.g * gr / 100, f: x.f * gr / 100 });
  const A = tot(a, grams), B = tot(b, gb);
  const ref = mode === "kcal" ? MAIN[a.cat][0] : "kcal";
  const dev = A[ref] ? Math.abs(B[ref] - A[ref]) / A[ref] : 0;
  const sameGroup = MAIN[a.cat][0] === MAIN[b.cat][0];
  const verdictKey = !sameGroup ? "evitar" : dev <= 0.12 ? "boa" : dev <= 0.3 ? "aceitavel" : "evitar";
  const verdict = { boa: "Boa troca", aceitavel: "Aceitável", evitar: "Atenção" }[verdictKey];
  const notes = [];
  if (!sameGroup) notes.push(`Grupos diferentes: ${a.name.toLowerCase()} é fonte de ${MAIN[a.cat][1]} e ${b.name.toLowerCase()} de ${MAIN[b.cat][1]}. A troca muda a composição da refeição.`);
  const dk = B.kcal - A.kcal, df = B.f - A.f, dg = B.g - A.g, dp = B.p - A.p;
  if (mode !== "kcal" && Math.abs(dk) >= 15) notes.push(`${dk > 0 ? "+" : "−"}${fmtNum(Math.abs(dk))} kcal em relação ao original${Math.abs(dg) >= 3 ? `, quase tudo vindo de ${dg > 0 ? "gordura a mais" : "gordura a menos"} (9 kcal/g)` : ""}.`);
  if (mode === "kcal" && Math.abs(dp) >= 5) notes.push(`Mesmas calorias, mas ${fmtNum(Math.abs(dp))} g de proteína ${dp > 0 ? "a mais" : "a menos"}.`);
  if (MAIN[a.cat][0] === "c" && Math.abs(df) >= 1) notes.push(df > 0 ? `${fmtNum(df)} g a mais de fibra: a fibra solúvel forma gel, retarda o esvaziamento gástrico e a absorção de glicose; o pico glicêmico fica mais baixo e a saciedade dura mais.` : `${fmtNum(-df)} g a menos de fibra: a glicose chega mais rápido ao sangue (pico glicêmico e de insulina maiores) e a saciedade é menor. Junte com salada ou proteína na mesma refeição.`);
  if (MAIN[a.cat][0] === "p" && Math.abs(dg) >= 3 && mode !== "kcal") notes.push(dg > 0 ? "Mais gordura também deixa a digestão mais lenta (colecistocinina retarda o esvaziamento gástrico): mais saciedade, mais calorias." : "Opção mais magra: mesma proteína com menos calorias.");
  return { gb, A, B, verdict, verdictKey, notes };
}
function fmtUnits(t, grams) { return t.unit ? ` (≈ ${fmtNum(grams / t.unit[1])} ${t.unit[0]}${Math.abs(grams / t.unit[1] - 1) > 0.05 ? "s" : ""})` : ""; }
function calcHtml() {
  const c = state.calc, a = tacoFind(c.a), b = tacoFind(c.b);
  const opts = sel => TACO.map(t => `<option ${t.name === sel ? "selected" : ""}>${esc(t.name)}</option>`).join("");
  let h = `<section class="card" style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">Calculadora de troca · funciona offline</span>
    <form data-form="calc"><div class="fields"><label class="field" style="grid-column:1/-1"><span>Alimento do plano</span><select id="c-a" name="a" data-calc="a">${opts(c.a)}</select></label>
    <label class="field"><span>Quantidade</span><span class="row" style="flex-wrap:nowrap"><input id="c-q" name="q" inputmode="decimal" value="${esc(c.q)}" style="flex:1">${a && a.unit ? `<select id="c-u" name="u" data-calc="u" style="width:auto"><option value="g" ${c.u !== "un" ? "selected" : ""}>g</option><option value="un" ${c.u === "un" ? "selected" : ""}>${a.unit[0]}</option></select>` : `<b class="muted">g</b>`}</span></label>
    <label class="field" style="grid-column:1/-1"><span>Trocar por</span><select id="c-b" name="b" data-calc="b">${opts(c.b)}</select></label>
    <div class="field"><span>Igualar por</span>${radios("mode", { macro: a ? MAIN[a.cat][1][0].toUpperCase() + MAIN[a.cat][1].slice(1) : "Macro", kcal: "Calorias" }, c.mode)}</div></div>
    <button class="btn" type="submit">Calcular</button></form>`;
  if (c.res && a && b) {
    const r = c.res;
    if (r.error) h += `<div class="err">${esc(r.error)}</div>`;
    else {
      const row = (l, k, u) => `<tr><td>${l}</td><td>${fmtNum(r.A[k])}${u}</td><td>${fmtNum(r.B[k])}${u}</td></tr>`;
      h += `<div style="display:flex;flex-direction:column;gap:8px"><div class="row"><span class="verdict v-${r.verdictKey}">${r.verdict}</span><b class="grow">${fmtNum(Math.round(r.gb))} g de ${esc(b.name.toLowerCase())}${fmtUnits(b, r.gb)}</b></div>
        <div class="tbl-wrap"><table class="tbl" style="min-width:300px"><thead><tr><th></th><th>${fmtNum(r.ga)} g ${esc(a.name.split(/[,(]/)[0].toLowerCase())}</th><th>${fmtNum(Math.round(r.gb))} g ${esc(b.name.split(/[,(]/)[0].toLowerCase())}</th></tr></thead><tbody>${row("kcal", "kcal", "")}${row("Proteína", "p", " g")}${row("Carboidrato", "c", " g")}${row("Gordura", "g", " g")}${row("Fibra", "f", " g")}</tbody></table></div>
        ${r.notes.map(n => `<p class="small" style="margin:0">${esc(n)}</p>`).join("")}
        <p class="small muted" style="margin:0">Valores por 100 g da ${a.src === "TACO" && b.src === "TACO" ? "TACO" : "TACO; " + [a, b].filter(x => x.src !== "TACO").map(x => `${x.name.toLowerCase()}: ${x.src}`).join(", ")}. Ajustes no plano: combine com seu nutricionista.</p></div>`;
    }
  }
  return h + `</section>`;
}
function viewSubs(p) {
  const subs = doc("subs"), groups = (subs && subs.groups) || [];
  let h = calcHtml();
  if (sampleFn) h += `<section class="card" style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">Analisar com o Claude (qualquer alimento)</span>
    <form data-form="analyze"><div class="fields"><label class="field"><span>Alimento do plano</span><input id="an-from" name="from" list="planFoods" placeholder="ex.: 100 g de arroz branco" required value="${esc(state.analysis && state.analysis.from || "")}"></label><label class="field"><span>Quero trocar por</span><input id="an-to" name="to" placeholder="ex.: batata-doce" required value="${esc(state.analysis && state.analysis.to || "")}"></label></div>
    <datalist id="planFoods">${(p && p.meals || []).flatMap(m => (m.items || []).map(it => `<option value="${esc([it.qty, it.food].filter(Boolean).join(" "))}">`)).join("")}</datalist>
    <button class="btn" type="submit">Analisar com o Claude</button></form>
    ${analysisHtml()}</section>`;
  const hist = ((doc("analyses") || {}).items || []).slice(0, 8);
  if (hist.length) h += `<section class="sec"><span class="eyebrow">Análises anteriores</span><div class="box hist">${hist.map((a, i) => `<div class="hist-row"><span class="verdict v-${a.verdictKey}">${esc(a.verdict)}</span><div class="grow small"><b>${esc(a.from)} → ${esc(a.to)}</b><p>${esc(a.equivalent || "")}</p></div><button class="x" data-a="showAnalysis" data-i="${i}" aria-label="Ver análise">›</button></div>`).join("")}</div></section>`;
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">Lista de substituições${subs && subs.source ? " · " + esc(subs.source) : ""}</span></div>`;
  if (!groups.length && !(subs && subs.raw)) return h + (state.job ? "" : uploadBlock("subs")) + `</section>`;
  h += `<input class="search" id="subsQuery" data-bind="subsQuery" type="search" placeholder="Buscar alimento na lista…" value="${esc(state.subsQuery)}">`;
  const q = norm(state.subsQuery);
  const shown = q ? groups.filter(g => norm([g.group, g.base, ...g.options.map(o => o.food)].join(" ")).includes(q)) : groups;
  h += shown.length ? `<div class="list">${shown.map(groupHtml).join("")}</div>` : groups.length ? `<div class="empty">Nada encontrado para “${esc(state.subsQuery)}”.</div>` : "";
  if (!groups.length && subs.raw) h += `<div class="note">${esc(q ? subs.raw.split("\n").filter(l => norm(l).includes(q)).join("\n") : subs.raw)}</div>`;
  h += `<details><summary class="small muted" style="cursor:pointer">Trocar lista de substituições</summary><div style="margin-top:10px;display:flex;flex-direction:column;gap:10px">${uploadBlock("subs")}<button class="btn danger" data-a="delSubs">Apagar lista</button></div></details></section>`;
  return h;
}
function analysisHtml() {
  const a = state.analysis; if (!a) return "";
  if (a.busy) return `<div class="job"><span class="spin"></span>Comparando ${esc(a.from)} com ${esc(a.to)}…</div>`;
  if (a.error) return `<div class="err">${esc(a.error)}</div>`;
  const r = a.result; if (!r) return "";
  return `<div style="display:flex;flex-direction:column;gap:8px"><div class="row"><span class="verdict v-${r.verdictKey}">${esc(r.verdict)}</span><b class="grow">${esc(r.equivalent || "")}</b></div>
    ${r.comparison && r.comparison.length ? `<div class="tbl-wrap"><table class="tbl" style="min-width:300px"><thead><tr><th></th><th>${esc(a.from)}</th><th>${esc(a.to)}</th></tr></thead><tbody>${r.comparison.map(c => `<tr><td>${esc(c.nutrient)}</td><td>${esc(c.original)}</td><td>${esc(c.substitute)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${r.explanation ? `<p style="margin:0">${esc(r.explanation)}</p>` : ""}${r.physiology ? `<p class="small muted" style="margin:0"><b>Fisiologia:</b> ${esc(r.physiology)}</p>` : ""}
    <p class="small muted" style="margin:0">Valores aproximados (referência TACO). Ajustes de plano devem ser combinados com sua nutricionista.</p></div>`;
}

/* ---------- relógios ---------- */
function tick() {
  for (const f of TICKS) try { f(); } catch (e) { console.warn(e); }
  const d = getDraft();
  for (const el of document.querySelectorAll('[data-clock="workout"]')) el.textContent = d && d.startedAt ? fmtClock(Date.now() - d.startedAt) : "";
  if (rest) {
    const left = rest.endsAt - Date.now(); const el = $('[data-clock="rest"]');
    if (left <= 0) {
      rest = null; try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch {}
      const box = $("#rest"); if (box) { box.classList.remove("on"); box.classList.add("ring"); if (el) el.textContent = "0:00"; setTimeout(() => scheduleRender(), 2200); }
    } else if (el) el.textContent = fmtClock(left + 999);
  }
}
setInterval(tick, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleRender(); });

/* ---------- sheet / toast ---------- */
let sheetSubmit = null;
function openSheet(title, body, tone) {
  const sh = $("#sheet");
  sh.innerHTML = `<div class="sheet-backdrop" data-a="closeSheet"></div><div class="sheet-panel" role="dialog" aria-modal="true" aria-label="${esc(title)}" style="${tone ? `--tone:${tone};--tone-soft:var(--surface-2)` : ""}"><div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-a="closeSheet" aria-label="Fechar">×</button></div><div class="sheet-body">${body}</div></div>`;
  sh.hidden = false; document.body.classList.add("locked");
  updateConditional(sh);
}
function closeSheet() { const sh = $("#sheet"); sh.hidden = true; sh.innerHTML = ""; document.body.classList.remove("locked"); sheetSubmit = null; if (renderDeferred) { renderDeferred = false; render(); } }
let toastT = 0;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }
function armed(el) {
  if (el.dataset.armed) return true;
  el.dataset.armed = "1"; const old = el.innerHTML; el.innerHTML = el.classList.contains("x") ? "Apagar?" : "Toque de novo para confirmar";
  setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.innerHTML = old; } }, 3500);
  return false;
}
function updateConditional(root) {
  for (const f of root.querySelectorAll("form")) {
    const fd = new FormData(f);
    for (const el of f.querySelectorAll("[data-show-if]")) {
      const ok = el.dataset.showIf.split(";").every(c => { const [k, vs] = c.split("="); return vs.split("|").includes(String(fd.get(k) ?? "")); });
      el.hidden = !ok; for (const i of el.querySelectorAll("input,select,textarea")) i.disabled = !ok;
    }
  }
}
const radios = (name, opts, cur) => `<div class="radios">${Object.entries(opts).map(([k, l]) => `<label><input type="radio" name="${name}" value="${k}" ${k === cur ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;

/* ---------- formulários ---------- */
function goalForm(g) {
  g = g || { type: "tempo", period: "dia", cat: "estudo" };
  const tgt = num(g.target);
  return `<form data-form="goal" data-id="${g.id || ""}">
    <label class="field"><span>Nome da meta</span><input id="g-name" name="name" required maxlength="80" value="${esc(g.name || "")}" placeholder="ex.: Estudar clínica médica"></label>
    <div class="field"><span>O que você vai medir</span>${radios("type", GOAL_TYPES, g.type)}</div>
    <label class="field" data-show-if="type=contagem"><span>Unidade</span><input id="g-unit" name="unit" value="${esc(g.unit || "")}" placeholder="páginas, aulas, flashcards, km…"></label>
    <div class="field"><span>Período</span>${radios("period", PERIODS, g.period)}</div>
    <div class="fields" data-show-if="type=tempo"><label class="field"><span>Meta: horas</span><input id="g-h" name="th" inputmode="numeric" value="${g.type === "tempo" ? Math.floor(tgt / 60) : ""}"></label><label class="field"><span>minutos</span><input id="g-m" name="tm" inputmode="numeric" value="${g.type === "tempo" ? Math.round(tgt % 60) : ""}"></label></div>
    <label class="field" data-show-if="type=contagem|questoes"><span>Meta (quantidade)</span><input id="g-t" name="target" inputmode="decimal" value="${g.type !== "tempo" && tgt ? tgt : ""}"></label>
    <div class="fields" data-show-if="period=total"><label class="field"><span>Início</span><input id="g-start" type="date" name="startDate" value="${esc(g.startDate || today())}"></label><label class="field"><span>Prazo</span><input id="g-dl" type="date" name="deadline" value="${esc(g.deadline || "")}"></label></div>
    <div class="field"><span>Categoria (cada uma tem sua cor)</span><div class="catpick">${Object.entries(CATS).map(([k, l]) => `<label style="--c:var(--${catTone(k)});--c-soft:var(--${catTone(k)}-soft)"><input type="radio" name="cat" value="${k}" ${k === (g.cat || "estudo") ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></div>
    <label class="field"><span>Anotações</span><textarea id="g-notes" name="notes" placeholder="Opcional">${esc(g.notes || "")}</textarea></label>
    <button class="btn big" type="submit">${g.id ? "Salvar meta" : "Criar meta"}</button></form>`;
}
function logForm(g, preMin) {
  return `<form data-form="log" data-id="${g.id}" data-timer="${preMin != null ? 1 : ""}">
    <label class="field"><span>Data</span><input id="l-date" type="date" name="date" value="${today()}" max="${today()}"></label>
    ${g.type === "tempo" ? `<div class="fields"><label class="field"><span>Horas</span><input id="l-h" name="h" inputmode="numeric" value="${preMin != null ? Math.floor(preMin / 60) : ""}"></label><label class="field"><span>Minutos</span><input id="l-m" name="m" inputmode="numeric" value="${preMin != null ? preMin % 60 : ""}"></label></div>` :
      g.type === "questoes" ? `<div class="fields"><label class="field"><span>Questões feitas</span><input id="l-a" name="amount" inputmode="numeric" required></label><label class="field"><span>Acertos</span><input id="l-c" name="correct" inputmode="numeric"></label></div>` :
        `<label class="field"><span>Quantidade (${esc(g.unit || "unidades")})</span><input id="l-a" name="amount" inputmode="decimal" required></label>`}
    <label class="field"><span>Anotação</span><textarea id="l-note" name="note" placeholder="${g.type === "questoes" ? "Tema, subtemas, banca…" : "O que foi feito, observações…"}"></textarea></label>
    <button class="btn big" type="submit">Salvar registro</button>${preMin != null ? `<button class="btn danger" type="button" data-a="focusDiscard">Descartar este tempo</button>` : ""}</form>`;
}
const FORMS = {
  goal(f, fd) {
    const id = f.dataset.id || uid(), old = S.goals[id] || {};
    const type = fd.get("type"), period = fd.get("period");
    const target = type === "tempo" ? num(fd.get("th")) * 60 + num(fd.get("tm")) : num(fd.get("target"));
    if (!String(fd.get("name") || "").trim()) return toast("Dê um nome para a meta.");
    if (target <= 0) return toast("Defina quanto quer cumprir (meta maior que zero).");
    put("goals", id, { ...clone(old), id, name: String(fd.get("name")).trim(), type, period, target, unit: type === "contagem" ? String(fd.get("unit") || "").trim() : "", cat: fd.get("cat"), notes: String(fd.get("notes") || ""), startDate: period === "total" ? fd.get("startDate") || today() : (old.startDate || today()), deadline: period === "total" ? fd.get("deadline") || "" : "", createdAt: old.createdAt || Date.now(), archived: !!old.archived });
    closeSheet(); toast(f.dataset.id ? "Meta atualizada" : "Meta criada");
  },
  log(f, fd) {
    const g = S.goals[f.dataset.id]; if (!g) return closeSheet();
    let amount, correct = 0;
    if (g.type === "tempo") amount = num(fd.get("h")) * 60 + num(fd.get("m")); else { amount = num(fd.get("amount")); correct = Math.min(amount, num(fd.get("correct"))); }
    if (amount <= 0) return toast("Informe um valor maior que zero.");
    const id = uid(); put("logs", id, { id, goalId: g.id, date: fd.get("date") || today(), amount, correct, note: String(fd.get("note") || "").trim(), createdAt: Date.now() });
    if (f.dataset.timer && typeof focusSaved === "function") focusSaved(amount, g.id);
    closeSheet(); toast(`Registrado: ${g.type === "tempo" ? fmtMin(amount) : fmtNum(amount)} em ${g.name}`);
  },
  start(f, fd) {
    const t = S.templates[fd.get("template")];
    const past = f.dataset.past === "1";
    const exercises = t ? (t.exercises || []).map(e => newEx(e.name, Math.max(1, num(e.sets) || 3), e.target)) : [];
    const name = String(fd.get("name") || "").trim() || (t ? t.name : WTYPES[fd.get("type")] || "Treino");
    const type = fd.get("type") || (t && t.type) || "musculacao";
    const cardio = t && t.cardio ? t.cardio.map(c => ({ mod: c.mod })) : (type === "cardio" || type === "corrida") && !exercises.length ? [{ mod: type === "corrida" ? "corrida" : ((doc("prefs") || {}).lastCardio || "esteira") }] : [];
    saveDraft({ id: uid(), name, type, date: past ? (fd.get("date") || today()) : today(), startedAt: past ? null : Date.now(), manual: past, durationMin: past ? num(fd.get("dur")) || "" : "", exercises, cardio, notes: "", distance: "", rpe: "", templateId: t ? t.id : null });
    state.tab = "treino"; state.treinoSub = "sessao"; closeSheet(); render(); window.scrollTo(0, 0);
  },
  finish(f, fd) {
    const d = getDraft(); if (!d) return closeSheet();
    const exercises = (d.exercises || []).map(e => ({ name: e.name, notes: e.notes || "", sets: e.sets.filter(s => num(s.reps) > 0).map(s => ({ kg: num(s.kg), reps: num(s.reps) })) })).filter(e => e.sets.length);
    const id = d.editingId || d.id, old = S.workouts[id] || {};
    const cardio = (d.cardio || []).filter(c => blockFilled(c) || c.intervals);
    put("workouts", id, { id, name: d.name, type: d.type, date: fd.get("date") || d.date, startedAt: d.startedAt || old.startedAt || Date.now(), durationMin: num(fd.get("dur")), exercises, cardio, notes: d.notes || "", distance: cardio.length ? "" : num(d.distance) || "", rpe: num(d.rpe) || "", templateId: d.templateId || null, createdAt: old.createdAt || Date.now() });
    if (fd.get("asTemplate") && (exercises.length || cardio.length)) { const tid = uid(); put("templates", tid, { id: tid, name: d.name, type: d.type, exercises: exercises.map(e => ({ name: e.name, sets: e.sets.length, target: e.sets.map(s => s.reps).join("-") })), cardio: cardio.map(c => ({ mod: c.mod })) }); }
    saveDraft(null); rest = null; closeSheet();
    const vol = exercises.reduce((s, e) => s + setStats(e.sets).vol, 0);
    const km = cardio.reduce((s, c) => s + num(c.km), 0);
    toast(`Treino salvo · ${fmtMin(num(fd.get("dur")))}${vol ? " · " + fmtNum(vol) + " kg" : ""}${km ? " · " + fmtNum(Math.round(km * 100) / 100) + " km" : ""}`);
  },
  template(f, fd) {
    const id = f.dataset.id || uid();
    const lines = String(fd.get("ex") || "").split("\n").map(l => l.trim()).filter(Boolean), cardio = [];
    const cardioKey = l => { const x = norm(l.replace(/^cardio\s*:?\s*/i, "")); return Object.keys(CARDIO).find(k => x === k || x.startsWith(norm(CARDIO[k].l.split(" (")[0]))); };
    const exercises = lines.filter(l => { if (/^cardio\b/i.test(l)) { cardio.push({ mod: cardioKey(l) || "outro" }); return false; } return true; }).map(l => { const m = l.match(/^(.*?)\s+(\d+)\s*[x×X]\s*([\d\s\-–a]+)$/); return m ? { name: m[1].trim(), sets: +m[2], target: m[3].replace(/\s/g, "") } : { name: l, sets: 3, target: "" }; });
    if (!String(fd.get("name") || "").trim()) return toast("Dê um nome ao modelo.");
    put("templates", id, { id, name: String(fd.get("name")).trim(), type: fd.get("type"), exercises, cardio }); closeSheet(); toast("Modelo salvo");
  },
  weekTarget(f, fd) { const p = { ...(doc("prefs") || {}), weeklyWorkouts: Math.max(1, Math.min(14, num(fd.get("n")) || 4)) }; put("docs", "prefs", p); closeSheet(); },
  meal(f, fd) {
    const p = clone(plan()) || { meals: [], targets: {}, notes: "", source: "Plano montado no app", importedAt: Date.now() };
    const id = f.dataset.id || uid();
    const items = String(fd.get("items") || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => { const parts = l.split(/\s+·\s+|\s+\|\s+/); return parts.length > 1 ? { qty: parts[0] === "—" ? "" : parts[0], food: parts[1], obs: parts.slice(2).join(" ") } : splitQty(l); });
    const old = (p.meals.find(m => m.id === id) || {}).items || [];
    for (const it of items) { const o = old.find(x => norm(x.food) === norm(it.food) && norm(x.qty) === norm(it.qty)); if (o && o.kcal) it.kcal = o.kcal; if (!it.obs && o && o.obs) it.obs = o.obs; }
    const ov = k => { const v = String(fd.get(k) || "").trim(); return v === "" ? undefined : num(v); };
    const meal = { id, name: String(fd.get("name") || "Refeição").trim(), time: String(fd.get("time") || ""), items, kcal: ov("mk"), p: ov("mp"), c: ov("mc"), g: ov("mg") };
    for (const k of ["kcal", "p", "c", "g"]) if (meal[k] === undefined) delete meal[k];
    const i = p.meals.findIndex(m => m.id === id); if (i >= 0) p.meals[i] = meal; else p.meals.push(meal);
    put("docs", "plan", p); closeSheet(); toast("Refeição salva");
  },
  targets(f, fd) {
    const p = clone(plan()); if (!p) return closeSheet();
    p.targets = { kcal: num(fd.get("kcal")) || null, protein_g: num(fd.get("p")) || null, carbs_g: num(fd.get("c")) || null, fat_g: num(fd.get("g")) || null, water_l: num(fd.get("w")) || null };
    p.notes = String(fd.get("notes") || ""); put("docs", "plan", p); closeSheet();
  },
  mealSub(f, fd) {
    const d = f.dataset.d, id = f.dataset.id, dd = clone(dayDoc(d));
    dd.meals = { ...dd.meals, [id]: "sub" }; dd.subs = { ...(dd.subs || {}), [id]: String(fd.get("what") || "").trim() };
    put("days", d, dd); closeSheet();
  },
  paste(f, fd) { const txt = String(fd.get("txt") || ""); const k = f.dataset.k; closeSheet(); if (txt.trim()) runImport(k, { text: txt, name: "Texto colado" }); },
  calc(f, fd) {
    const c = state.calc; c.a = fd.get("a"); c.b = fd.get("b"); c.q = String(fd.get("q") || ""); c.u = fd.get("u") || "g"; c.mode = fd.get("mode") || "macro";
    const a = tacoFind(c.a), b = tacoFind(c.b); let grams = num(c.q); if (c.u === "un" && a && a.unit) grams *= a.unit[1];
    if (!a || !b || grams <= 0) return toast("Informe a quantidade do alimento original.");
    c.res = { ...calcSwap(a, grams, b, c.mode), ga: grams }; render();
  },
  analyze(f, fd) { runAnalysis(String(fd.get("from") || "").trim(), String(fd.get("to") || "").trim()); },
  restore(f, fd) {
    let data; try { data = JSON.parse(String(fd.get("json") || "")); } catch { return toast("Esse texto não é um backup válido."); }
    if (!data || typeof data !== "object") return toast("Esse texto não é um backup válido.");
    let n = 0; for (const c of COLLS) for (const [id, o] of Object.entries(data[c] || {})) { if (o && typeof o === "object") { store.put(c, id, o); n++; } }
    closeSheet(); scheduleRender(); toast(`${n} itens restaurados`);
  }
};
function newEx(name, n = 3, target = "") { return { id: uid(), name, target: target || "", sets: Array.from({ length: n }, () => ({ kg: "", reps: "", done: false })), notes: "" }; }
function splitQty(l) {
  l = l.replace(/^[-•*·◦▪➤>•\s]+/, "").trim();
  const m = l.match(/^(\d+[.,/]?\d*\s*(?:g|gr|kg|ml|l|mg|un\.?|unid\.?|unidades?|fatias?|colher(?:es)?(?:\s+de)?(?:\s*\((?:sopa|chá|sobremesa)\)|\s+(?:sopa|chá|sobremesa))?|xícaras?(?:\s+de\s+chá)?|copos?|porç(?:ão|ões)|conchas?|scoops?|pegadores?|escumadeiras?|filés?|pedaços?|potes?)?)\s*(?:de\s+|-\s+|–\s+)?(.+)$/i);
  if (m && m[2]) return { qty: m[1].trim(), food: m[2].trim(), obs: "" };
  return { qty: "", food: l, obs: "" };
}

/* ---------- ações ---------- */
const A = {
  tab(el) { state.tab = el.dataset.to; if (state.tab !== "metas") state.goalId = null; railOpen(false); try { history.replaceState(null, "", "#" + state.tab); } catch {} render(); window.scrollTo(0, 0); },
  railToggle() { railOpen(!document.body.classList.contains("rail-open")); },
  closeSheet() { closeSheet(); },
  openData() {
    const cloud = mode === "cloud";
    const hasLocal = !!lsGet(LS_DATA, null);
    openSheet("Seus dados", `<div class="card small">${cloud ? "<b>Salvo na sua conta Claude.</b> Os dados são privados: cada pessoa que abre este app vê apenas os próprios registros, e eles aparecem em qualquer aparelho onde você abrir o app." : (OFFLINE ? "<b>Versão offline.</b> Os dados ficam salvos neste navegador e funcionam sem internet. Eles somem se você limpar os dados de navegação do Chrome, então baixe um backup de vez em quando. O backup também leva seus dados para a versão online (Copiar backup → Restaurar), e vice-versa." : "<b>Salvo só neste aparelho.</b> Para sincronizar entre aparelhos, abra o app dentro do Claude com sua conta. Use o backup abaixo para levar os dados para outro lugar.")}</div>
      ${cloud && hasLocal ? `<div class="banner">Há registros salvos neste aparelho de antes. <button class="btn sm" data-a="importLocal">Enviar para a conta</button></div>` : ""}
      <div class="stats"><div class="stat"><b class="num">${Object.keys(S.goals).length}</b><span>metas</span></div><div class="stat"><b class="num">${Object.keys(S.logs).length}</b><span>registros</span></div><div class="stat"><b class="num">${Object.keys(S.workouts).length}</b><span>treinos</span></div></div>
      ${OFFLINE ? `<div class="row"><button class="btn grow" data-a="downloadBackup">Baixar backup (.json)</button><label class="btn ghost grow" for="bkFile">Restaurar de arquivo<input type="file" id="bkFile" data-backup="1" accept=".json,application/json" hidden></label></div>` : ""}
      <button class="btn ghost" data-a="copyBackup">Copiar backup (texto)</button><textarea id="backupOut" class="search" style="min-height:70px" hidden readonly></textarea>
      <form data-form="restore"><label class="field"><span>Restaurar backup</span><textarea id="r-json" name="json" placeholder="Cole aqui o texto do backup"></textarea></label><button class="btn ghost" type="submit">Restaurar</button></form>
      <button class="btn danger" data-a="wipeAll">Apagar todos os meus dados</button>`);
  },
  async copyBackup() {
    const txt = JSON.stringify(S); const out = $("#backupOut");
    try { await navigator.clipboard.writeText(txt); toast("Backup copiado. Cole num lugar seguro (notas, e-mail)."); }
    catch { out.hidden = false; out.value = txt; out.focus(); out.select(); toast("Selecione e copie o texto abaixo."); }
  },
  downloadBackup() {
    const blob = new Blob([JSON.stringify(S)], { type: "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `constancia-backup-${today()}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast("Backup baixado");
  },
  importLocal() { const d = lsGet(LS_DATA, null); if (!d) return; let n = 0; for (const c of COLLS) for (const [id, o] of Object.entries(d[c] || {})) if (!S[c][id]) { store.put(c, id, o); n++; } lsSet(LS_DATA, null); closeSheet(); scheduleRender(); toast(`${n} itens enviados para a conta`); },
  wipeAll(el) { if (!armed(el)) return; for (const c of COLLS) for (const id of Object.keys(S[c])) store.del(c, id); saveDraft(null); closeSheet(); scheduleRender(); toast("Dados apagados"); },
  /* metas */
  newGoal() { openSheet("Nova meta", goalForm(), "var(--blue)"); },
  editGoal(el) { openSheet("Editar meta", goalForm(S.goals[el.dataset.id]), "var(--blue)"); },
  openGoal(el) { state.tab = "metas"; state.goalId = el.dataset.id; render(); window.scrollTo(0, 0); },
  closeGoal() { state.goalId = null; render(); },
  goalFilter(el) { state.goalFilter = el.dataset.v; render(); },
  logGoal(el) { const g = S.goals[el.dataset.id]; if (g) openSheet(g.name, logForm(g), "var(--blue)"); },
  archiveGoal(el) { const g = clone(S.goals[el.dataset.id]); g.archived = !g.archived; put("goals", g.id, g); if (g.archived) state.goalId = null; toast(g.archived ? "Meta arquivada" : "Meta reativada"); },
  delGoal(el) { if (!armed(el)) return; const id = el.dataset.id; for (const l of Object.values(S.logs)) if (l.goalId === id) store.del("logs", l.id); del("goals", id); state.goalId = null; toast("Meta excluída"); },
  delLog(el) { if (!armed(el)) return; del("logs", el.dataset.id); },
  /* treino */
  treinoSub(el) { state.treinoSub = el.dataset.v; render(); },
  startWorkout() { openStart(false); },
  pastWorkout(el) { openStart(true, el.dataset.d); },
  startTemplate(el) { if (getDraft()) { state.treinoSub = "sessao"; render(); return toast("Já há um treino aberto."); } const t = S.templates[el.dataset.id]; saveDraft({ id: uid(), name: t.name, type: t.type || "musculacao", date: today(), startedAt: Date.now(), manual: false, durationMin: "", exercises: (t.exercises || []).map(e => newEx(e.name, Math.max(1, num(e.sets) || 3), e.target)), cardio: (t.cardio || []).map(c => ({ mod: c.mod })), notes: "", distance: "", rpe: "", templateId: t.id }); state.tab = "treino"; state.treinoSub = "sessao"; render(); window.scrollTo(0, 0); },
  addExercise() {
    const names = allExerciseNames();
    openSheet("Adicionar exercício", `<input class="search" id="exSearch" data-filter="exList" placeholder="Buscar ou digitar novo exercício" autocomplete="off"><button class="btn" data-a="addExNew" id="exNew" hidden></button><div class="pick" id="exList">${names.map(n => `<button type="button" data-a="addEx" data-name="${esc(n.name)}" data-k="${esc(norm(n.name))}"><span>${esc(n.name)}</span>${n.n >= 3 ? `<small>${Math.floor(n.n / 3)}× feito</small>` : ""}</button>`).join("")}</div>`, "var(--red)");
  },
  _openStart(past, date) {
    const ts = Object.values(S.templates).sort((a, b) => a.name.localeCompare(b.name, "pt"));
    if (getDraft()) { state.tab = "treino"; state.treinoSub = "sessao"; render(); return toast("Já há um treino aberto. Finalize ou descarte antes."); }
    openSheet(past ? "Registrar treino feito" : "Começar treino", `<form data-form="start" data-past="${past ? 1 : 0}">
      ${ts.length ? `<div class="field"><span>Modelo</span><div class="radios" style="flex-direction:column"><label><input type="radio" name="template" value="" checked><span>Treino livre</span></label>${ts.map(t => `<label><input type="radio" name="template" value="${t.id}"><span>${esc(t.name)}</span></label>`).join("")}</div></div>` : ""}
      <label class="field"><span>Nome (opcional)</span><input id="w-name" name="name" placeholder="ex.: Treino A – peito e tríceps"></label>
      <label class="field"><span>Tipo</span><select id="w-type" name="type">${Object.entries(WTYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
      ${past ? `<div class="fields"><label class="field"><span>Data</span><input id="w-date" type="date" name="date" value="${date || today()}" max="${today()}"></label><label class="field"><span>Duração (min)</span><input id="w-dur" name="dur" inputmode="numeric" required></label></div>` : ""}
      <button class="btn big" type="submit">${past ? "Continuar" : "Iniciar cronômetro"}</button></form>`, "var(--red)");
  },
  addEx(el) { const d = getDraft(); if (!d) return closeSheet(); const name = el.dataset.name; const last = exHistory(name).pop(); d.exercises.push(newEx(name, last ? Math.max(1, last.sets.filter(s => num(s.reps) > 0).length) : 3)); saveDraft(d); closeSheet(); render(); setTimeout(() => document.querySelector(`[data-ex="${d.exercises[d.exercises.length - 1].id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50); },
  addExNew() { const v = $("#exSearch").value.trim(); if (v) A.addEx({ dataset: { name: v[0].toUpperCase() + v.slice(1) } }); },
  removeEx(el) { if (!armed(el)) return; const d = getDraft(); d.exercises = d.exercises.filter(e => e.id !== el.dataset.id); saveDraft(d); render(); },
  addSet(el) { const d = getDraft(); const ex = d.exercises.find(e => e.id === el.dataset.ex); const l = ex.sets[ex.sets.length - 1] || {}; ex.sets.push({ kg: l.kg || "", reps: "", done: false }); saveDraft(d); render(); },
  removeSet(el) { const d = getDraft(); const ex = d.exercises.find(e => e.id === el.dataset.ex); if (ex.sets.length > 1) ex.sets.pop(); saveDraft(d); render(); },
  setDone(el) {
    const d = getDraft(); const ex = d.exercises.find(e => e.id === el.dataset.ex); const i = +el.dataset.i; const s = ex.sets[i];
    const row = el.closest("tr"); const [ik, ir] = row.querySelectorAll("input");
    if (!s.done) { if (s.kg === "" && ik.placeholder && ik.placeholder !== "kg") s.kg = ik.placeholder.replace(",", "."); if (s.reps === "" && ir.placeholder && ir.placeholder !== "reps") s.reps = ir.placeholder.replace(",", "."); if (!num(s.reps)) return toast("Anote as repetições da série."); }
    s.done = !s.done; saveDraft(d);
    if (s.done && !d.manual) { const secs = (doc("prefs") || {}).rest || 90; rest = { endsAt: Date.now() + secs * 1000 }; }
    render();
  },
  rest(el) { const s = +el.dataset.s; rest = s ? { endsAt: Date.now() + s * 1000 } : null; if (s) put("docs", "prefs", { ...(doc("prefs") || {}), rest: s }); else render(); },
  finishWorkout() {
    const d = getDraft(); if (!d) return;
    const cmin = (d.cardio || []).reduce((s, c) => s + num(c.min), 0);
    const dur = d.manual ? (num(d.durationMin) || Math.round(cmin)) : Math.max(1, Math.round((Date.now() - d.startedAt) / 60000));
    const sets = (d.exercises || []).reduce((s, e) => s + e.sets.filter(x => num(x.reps) > 0).length, 0);
    const nc = (d.cardio || []).filter(blockFilled).length, empty = (d.cardio || []).length - nc;
    openSheet(d.editingId ? "Salvar alterações" : "Finalizar treino", `<form data-form="finish"><div class="card small">${esc(d.name)} · ${(d.exercises || []).length} exercícios · ${sets} séries anotadas${nc ? ` · ${nc} ${nc > 1 ? "blocos" : "bloco"} de cardio` : ""}${d.exercises.some(e => e.sets.some(s => !num(s.reps))) ? "<br><span class='muted'>Séries sem repetições anotadas não serão salvas.</span>" : ""}${empty ? "<br><span class='muted'>Cardio sem tempo nem distância não será salvo.</span>" : ""}</div>
      <div class="fields"><label class="field"><span>Data</span><input id="f-date" type="date" name="date" value="${d.date}" max="${today()}"></label><label class="field"><span>Duração (min)</span><input id="f-dur" name="dur" inputmode="numeric" value="${dur || ""}" required></label></div>
      ${d.editingId ? "" : `<label class="row small"><input type="checkbox" name="asTemplate" id="f-tpl"> Salvar também como modelo</label>`}
      <button class="btn big" type="submit">Salvar treino</button></form>`, "var(--red)");
  },
  discardWorkout(el) { if (!armed(el)) return; saveDraft(null); rest = null; render(); },
  openSession(el) {
    const w = S.workouts[el.dataset.id]; if (!w) return;
    openSheet(w.name || WTYPES[w.type], `<div class="small muted">${fmtDay(w.date)} · ${WTYPES[w.type] || ""} · ${fmtMin(num(w.durationMin))}${num(w.distance) ? ` · ${fmtNum(num(w.distance))} km` : ""}${num(w.rpe) ? ` · RPE ${w.rpe}` : ""}</div>
      ${(w.cardio || []).map((c, i) => cardioCard(c, i, false)).join("")}
      ${(w.exercises || []).map(e => { const st = setStats(e.sets); return `<div class="card"><b>${esc(e.name)}</b><div class="small" style="margin-top:4px">${e.sets.map(s => `${fmtNum(s.kg)} kg × ${fmtNum(s.reps)}`).join(" · ")}</div><div class="small muted">1RM est. ${fmtNum(st.e1rm)} · volume ${fmtNum(st.vol)} kg</div></div>`; }).join("") || ((w.cardio || []).length ? "" : '<div class="muted small">Sem exercícios anotados.</div>')}
      ${w.notes ? `<div class="note">${esc(w.notes)}</div>` : ""}
      <div class="row"><button class="btn sm" data-a="editSession" data-id="${w.id}">Editar</button><button class="btn sm ghost" data-a="sessionToTemplate" data-id="${w.id}">Salvar como modelo</button><button class="btn sm ghost" data-a="repeatSession" data-id="${w.id}">Repetir hoje</button><button class="btn sm danger" data-a="delSession" data-id="${w.id}">Excluir</button></div>`, "var(--red)");
  },
  editSession(el) {
    if (getDraft()) { closeSheet(); return toast("Finalize o treino aberto antes de editar outro."); }
    const w = S.workouts[el.dataset.id];
    saveDraft({ id: w.id, editingId: w.id, name: w.name, type: w.type, date: w.date, startedAt: w.startedAt, manual: true, durationMin: w.durationMin, exercises: (w.exercises || []).map(e => ({ id: uid(), name: e.name, target: "", notes: e.notes || "", sets: e.sets.map(s => ({ kg: String(s.kg), reps: String(s.reps), done: true })) })), cardio: clone(w.cardio || []), notes: w.notes || "", distance: w.distance || "", rpe: w.rpe || "", templateId: w.templateId });
    closeSheet(); state.tab = "treino"; state.treinoSub = "sessao"; render(); window.scrollTo(0, 0);
  },
  repeatSession(el) {
    if (getDraft()) { closeSheet(); return toast("Já há um treino aberto."); }
    const w = S.workouts[el.dataset.id];
    saveDraft({ id: uid(), name: w.name, type: w.type, date: today(), startedAt: Date.now(), manual: false, durationMin: "", exercises: (w.exercises || []).map(e => newEx(e.name, e.sets.length)), cardio: (w.cardio || []).map(c => ({ mod: c.mod })), notes: "", distance: "", rpe: "", templateId: w.templateId });
    closeSheet(); state.tab = "treino"; state.treinoSub = "sessao"; render(); window.scrollTo(0, 0);
  },
  sessionToTemplate(el) { const w = S.workouts[el.dataset.id]; const id = uid(); put("templates", id, { id, name: w.name || WTYPES[w.type], type: w.type, exercises: (w.exercises || []).map(e => ({ name: e.name, sets: e.sets.length, target: e.sets.map(s => s.reps).join("-") })), cardio: (w.cardio || []).map(c => ({ mod: c.mod })) }); closeSheet(); toast("Modelo criado em Treino › Modelos"); },
  delSession(el) { if (!armed(el)) return; del("workouts", el.dataset.id); closeSheet(); toast("Treino excluído"); },
  calNav(el) { const [y, m] = state.calMonth.split("-").map(Number); const d = new Date(y, m - 1 + +el.dataset.v, 1); state.calMonth = ymd(d).slice(0, 7); render(); },
  calDay(el) { state.calDay = el.dataset.v; if (el.dataset.v.slice(0, 7) !== state.calMonth) state.calMonth = el.dataset.v.slice(0, 7); render(); },
  setWeekTarget() { openSheet("Meta semanal", `<form data-form="weekTarget"><label class="field"><span>Treinos por semana</span><input id="wt-n" name="n" inputmode="numeric" value="${weekTarget()}"></label><button class="btn big" type="submit">Salvar</button></form>`, "var(--red)"); },
  progMetric(el) { state.progMetric = el.dataset.v; render(); },
  editTemplate(el) {
    const t = S.templates[el.dataset.id] || { name: "", type: "musculacao", exercises: [] };
    openSheet(t.id ? "Editar modelo" : "Novo modelo", `<form data-form="template" data-id="${t.id || ""}"><label class="field"><span>Nome</span><input id="t-name" name="name" required value="${esc(t.name)}" placeholder="Treino A – Superiores"></label>
      <label class="field"><span>Tipo</span><select id="t-type" name="type">${Object.entries(WTYPES).map(([k, l]) => `<option value="${k}" ${k === t.type ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Exercícios — um por linha, com séries × reps. Para cardio, escreva “Cardio: esteira”</span><textarea id="t-ex" name="ex" style="min-height:160px" placeholder="Supino reto 4x8-10&#10;Remada curvada 4x10&#10;Desenvolvimento 3x12&#10;Cardio: esteira">${esc([...(t.exercises || []).map(e => `${e.name}${e.sets ? ` ${e.sets}x${e.target || ""}` : ""}`), ...(t.cardio || []).map(c => "Cardio: " + cmod(c).l.split(" (")[0])].join("\n"))}</textarea></label>
      <button class="btn big" type="submit">Salvar modelo</button></form>`, "var(--red)");
  },
  delTemplate(el) { if (!armed(el)) return; del("templates", el.dataset.id); },
  /* dieta */
  dietSub(el) { state.dietSub = el.dataset.v; render(); },
  goDietUpload() { state.tab = "dieta"; state.dietSub = plan() ? "plano" : "hoje"; render(); window.scrollTo(0, 0); },
  dietNav(el) { const n = addDays(state.dietDate, +el.dataset.v); if (n <= today()) { state.dietDate = n; render(); } },
  mealStatus(el) { const d = el.dataset.d, id = el.dataset.id, dd = clone(dayDoc(d)); dd.meals = { ...dd.meals }; dd.meals[id] = dd.meals[id] === el.dataset.v ? undefined : el.dataset.v; if (!dd.meals[id]) delete dd.meals[id]; put("days", d, dd); },
  mealSub(el) {
    const d = el.dataset.d, id = el.dataset.id, dd = dayDoc(d);
    if (dd.meals[id] === "sub") { const x = clone(dd); delete x.meals[id]; return put("days", d, x); }
    const m = (plan().meals || []).find(x => x.id === id); const groups = ((doc("subs") || {}).groups) || [];
    const sugg = []; for (const it of m.items || []) for (const g of matchGroups(it.food, groups)) if (!sugg.includes(g)) sugg.push(g);
    openSheet("Substituição · " + m.name, `<form data-form="mealSub" data-d="${d}" data-id="${id}"><label class="field"><span>O que você trocou?</span><textarea id="ms-what" name="what" placeholder="ex.: arroz por 150 g de batata-doce">${esc((dd.subs || {})[id] || "")}</textarea></label><button class="btn big" type="submit">Marcar como feita com substituição</button></form>${sugg.length ? `<span class="eyebrow">Equivalências da sua lista</span>${sugg.slice(0, 4).map(groupHtml).join("")}` : ""}`, "var(--green)");
  },
  itemSubs(el) {
    const m = (plan().meals || []).find(x => x.id === el.dataset.m); const it = m.items[+el.dataset.i];
    const groups = matchGroups(it.food, ((doc("subs") || {}).groups) || []);
    openSheet(it.food, `<div class="card"><b>${esc(itemText(it))}</b><div class="small muted">${esc(m.name)}${m.time ? " · " + esc(m.time) : ""}</div></div>
      ${groups.length ? `<span class="eyebrow">Pode trocar por (da sua lista)</span>${groups.map(groupHtml).join("")}` : `<div class="empty">${doc("subs") ? "Nenhum grupo da sua lista combina com este alimento." : "Você ainda não enviou a lista de substituições."}</div>`}
      <button class="btn" data-a="askSwap" data-from="${esc([it.qty, it.food].filter(Boolean).join(" "))}">Calcular outra troca</button>`, "var(--green)");
  },
  askSwap(el) {
    const from = el.dataset.from, nf = norm(from), m = from.match(/(\d+[.,]?\d*)\s*g\b/);
    const t = TACO.find(x => nf.includes(norm(x.name).split(/[ ,(]/)[0]) && norm(x.name).split(/[ ,(]/).slice(0, 2).every(w => w.length < 3 || nf.includes(w))) || TACO.find(x => nf.includes(norm(x.name).split(/[ ,(]/)[0]));
    if (t) { state.calc.a = t.name; state.calc.u = "g"; state.calc.mode = "macro"; state.calc.res = null; if (m) state.calc.q = m[1].replace(",", "."); }
    state.analysis = { from, to: "" }; state.dietSub = "subs"; closeSheet(); render(); window.scrollTo(0, 0);
  },
  showAnalysis(el) { const a = ((doc("analyses") || {}).items || [])[+el.dataset.i]; if (a) { state.analysis = { from: a.from, to: a.to, result: a }; render(); window.scrollTo(0, 0); } },
  water(el) { const d = state.tab === "dieta" ? state.dietDate : today(); const dd = clone(dayDoc(d)); dd.water = Math.max(0, (dd.water || 0) + +el.dataset.v); put("days", d, dd); },
  pasteText(el) { openSheet(el.dataset.k === "plan" ? "Colar plano alimentar" : "Colar substituições", `<form data-form="paste" data-k="${el.dataset.k}"><label class="field"><span>Texto</span><textarea id="p-txt" name="txt" style="min-height:220px" required placeholder="Cole aqui o conteúdo do arquivo"></textarea></label><button class="btn big" type="submit">Organizar</button></form>`, "var(--green)"); },
  editMeal(el) {
    const m = ((plan() || {}).meals || []).find(x => x.id === el.dataset.id) || { name: "", time: "", items: [] };
    openSheet(m.id ? "Editar refeição" : "Nova refeição", `<form data-form="meal" data-id="${m.id || ""}"><div class="fields"><label class="field"><span>Refeição</span><input id="m-name" name="name" required value="${esc(m.name)}" placeholder="Almoço"></label><label class="field"><span>Horário</span><input id="m-time" type="time" name="time" value="${esc(m.time || "")}"></label></div>
      <label class="field"><span>Itens — um por linha (quantidade · alimento · obs)</span><textarea id="m-items" name="items" style="min-height:170px" placeholder="150 g · arroz branco&#10;120 g · frango grelhado&#10;à vontade · salada verde">${esc((m.items || []).map(it => [it.qty, it.food, it.obs].filter(Boolean).length > 1 ? [it.qty || "—", it.food, it.obs].filter(Boolean).join(" · ") : it.food).join("\n"))}</textarea></label>
      <details${m.kcal != null || m.p != null ? " open" : ""}><summary class="small muted" style="cursor:pointer">Valores da refeição (opcional, substitui a estimativa)</summary><div class="fields" style="margin-top:8px"><label class="field"><span>kcal</span><input id="m-k" name="mk" inputmode="decimal" value="${m.kcal ?? ""}"></label><label class="field"><span>Proteína (g)</span><input id="m-p" name="mp" inputmode="decimal" value="${m.p ?? ""}"></label><label class="field"><span>Carbo (g)</span><input id="m-c" name="mc" inputmode="decimal" value="${m.c ?? ""}"></label><label class="field"><span>Gordura (g)</span><input id="m-g" name="mg" inputmode="decimal" value="${m.g ?? ""}"></label></div></details>
      <button class="btn big" type="submit">Salvar refeição</button>${m.id ? `<button class="btn danger" type="button" data-a="delMeal" data-id="${m.id}">Excluir refeição</button>` : ""}</form>`, "var(--green)");
  },
  delMeal(el) { if (!armed(el)) return; const p = clone(plan()); p.meals = p.meals.filter(m => m.id !== el.dataset.id); put("docs", "plan", p); closeSheet(); },
  editTargets() { const p = plan(); const t = p.targets || {}; openSheet("Metas da dieta", `<form data-form="targets"><div class="fields"><label class="field"><span>kcal</span><input id="tg-k" name="kcal" inputmode="numeric" value="${t.kcal || ""}"></label><label class="field"><span>Proteína (g)</span><input id="tg-p" name="p" inputmode="numeric" value="${t.protein_g || ""}"></label><label class="field"><span>Carboidrato (g)</span><input id="tg-c" name="c" inputmode="numeric" value="${t.carbs_g || ""}"></label><label class="field"><span>Gordura (g)</span><input id="tg-g" name="g" inputmode="numeric" value="${t.fat_g || ""}"></label><label class="field"><span>Água (L)</span><input id="tg-w" name="w" inputmode="decimal" value="${t.water_l || ""}"></label></div><label class="field"><span>Orientações gerais</span><textarea id="tg-n" name="notes">${esc(p.notes || "")}</textarea></label><button class="btn big" type="submit">Salvar</button></form>`, "var(--green)"); },
  delPlan(el) { if (!armed(el)) return; del("docs", "plan"); },
  delSubs(el) { if (!armed(el)) return; del("docs", "subs"); },
  clearJob() { state.job = null; render(); },
  undoImport() {
    const j = state.job; if (!j || !j.prev) return;
    if (j.kind === "plan") { if (j.prev.plan) put("docs", "plan", j.prev.plan); else del("docs", "plan"); }
    if (j.prev.subs !== undefined || j.kind === "subs") { if (j.prev.subs) put("docs", "subs", j.prev.subs); else if (doc("subs")) del("docs", "subs"); }
    state.job = null; render(); toast("Importação desfeita");
  },
  saveReview() {
    const j = state.job, txt = $("#reviewText") ? $("#reviewText").value : j.text;
    const meals = textToPlan(txt); if (!meals.length) return toast("Nenhuma refeição no texto. Use # antes do nome de cada refeição.");
    applyPlan({ ...j.result, meals }, j.name);
  },
  editPlanText() { const p = plan(); state.job = { kind: "plan", stage: "review", result: { ...clone(p), substitutions: [] }, text: planToText(p), name: p.source }; state.dietSub = "plano"; render(); window.scrollTo(0, 0); },
  saveSubs() { const r = state.job.result; put("docs", "subs", { groups: r.groups, raw: r.raw || "", source: state.job.name || "", importedAt: Date.now() }); state.job = null; render(); toast("Lista de substituições salva"); }
};

const openStart = (past, date) => A._openStart(past, date);

/* ---------- importação de arquivos ---------- */
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_W = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const MAMMOTH = "https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js";
const loaded = {};
function loadScript(src) { return loaded[src] ||= new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error("Não foi possível carregar o leitor de arquivos. Verifique a conexão.")); }; document.head.appendChild(s); }); }
/* ---- extração: PDF vira linhas com colunas (" | ") a partir da posição x/y do texto ---- */
function rowsFromItems(items) {
  const its = [];
  for (const it of items || []) {
    if (!it || !it.str || !it.str.trim() || !it.transform) continue;
    const h = Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || it.height || 10;
    its.push({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width > 0 ? it.width : it.str.length * h * 0.5, h });
  }
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of its) {
    let r = null;
    for (let i = rows.length - 1; i >= 0 && i >= rows.length - 4; i--) if (Math.abs(rows[i].y - it.y) <= Math.max(1.5, Math.min(rows[i].h, it.h) * 0.45)) { r = rows[i]; break; }
    if (r) { r.items.push(it); r.h = Math.max(r.h, it.h); } else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  return rows.map(r => {
    r.items.sort((a, b) => a.x - b.x);
    let t = "", end = null;
    for (const it of r.items) {
      if (end !== null) { const gap = it.x - end; if (gap > it.h * 1.1) t += " | "; else if (gap > it.h * 0.12 && !/\s$/.test(t) && !/^\s/.test(it.s)) t += " "; }
      t += it.s; end = Math.max(end ?? -1e9, it.x + it.w);
    }
    return t.replace(/\s+/g, " ").replace(/(\s*\|\s*)+/g, " | ").replace(/^\s*\|\s*|\s*\|\s*$/g, "").trim();
  }).filter(Boolean);
}
function joinPages(pages) {
  // remove cabeçalho/rodapé que se repete em várias páginas
  const key = l => norm(l).replace(/\d+/g, "#");
  const seen = new Map();
  if (pages.length >= 2) for (const p of pages) for (const k of new Set(p.map(key))) seen.set(k, (seen.get(k) || 0) + 1);
  const lim = Math.max(2, Math.ceil(pages.length * 0.5));
  return pages.map(p => p.filter(l => !(pages.length >= 2 && (seen.get(key(l)) || 0) >= lim && l.length < 120)).join("\n")).join("\n");
}
async function extractPdf(file) {
  await loadScript(PDFJS); await loadScript(PDFJS_W);
  const lib = window.pdfjsLib; lib.GlobalWorkerOptions.workerSrc = PDFJS_W;
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) { const page = await pdf.getPage(i); pages.push(rowsFromItems((await page.getTextContent()).items)); }
  const text = joinPages(pages);
  if (text.replace(/\s/g, "").length >= 80) return { text };
  // PDF escaneado → imagens das páginas
  const max = Math.min(pdf.numPages, (sampleImages && sampleImages.maxCount) || 4, 6), images = [];
  for (let i = 1; i <= max; i++) {
    const page = await pdf.getPage(i), vp = page.getViewport({ scale: 1.6 }), c = document.createElement("canvas");
    c.width = vp.width; c.height = vp.height; await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    images.push(await new Promise(r => c.toBlob(r, "image/jpeg", .85)));
  }
  return { images, scanned: true };
}
function linesFromHtml(html) {
  const docu = new DOMParser().parseFromString(html, "text/html"), out = [];
  const walk = el => {
    for (const n of el.children) {
      const tag = n.tagName;
      if (tag === "TABLE") { for (const tr of n.querySelectorAll("tr")) { const cells = [...tr.children].map(td => td.textContent.replace(/\s+/g, " ").trim()).filter(Boolean); if (cells.length) out.push(cells.join(" | ")); } }
      else if (/^(P|H\d|LI)$/.test(tag)) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t) out.push(t); }
      else walk(n);
    }
  };
  walk(docu.body); return out.join("\n");
}
async function extractFile(file) {
  const n = file.name.toLowerCase(), t = file.type || "";
  if (t.startsWith("image/")) return { images: [file] };
  if (n.endsWith(".pdf") || t === "application/pdf") return extractPdf(file);
  if (n.endsWith(".docx")) { await loadScript(MAMMOTH); const r = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }); return { text: linesFromHtml(r.value) }; }
  if (n.endsWith(".doc") || n.endsWith(".pages")) throw new Error("Esse formato não é lido aqui. Salve como .docx ou PDF e envie de novo.");
  return { text: await file.text() };
}
const PLAN_PROMPT = `Converta o plano alimentar abaixo (feito por nutricionista) em JSON. Responda SOMENTE com JSON neste formato:
{"meals":[{"name":"Café da manhã","time":"07:00","items":[{"food":"Pão integral","qty":"2 fatias","obs":"","kcal":133}]}],
 "targets":{"kcal":2400,"protein_g":160,"carbs_g":250,"fat_g":70,"water_l":3},
 "notes":"orientações gerais do plano, resumidas em até 6 linhas",
 "substitutions":[{"group":"Carboidratos","base":"100 g de arroz branco","options":[{"food":"Batata-doce cozida","qty":"150 g"}]}]}
Regras: copie alimentos e quantidades exatamente como estão; não invente nada. "kcal" do item só se o arquivo trouxer (senão omita). "time" em HH:MM ou "" se não houver. Em "targets" use null quando o valor não aparecer. Se uma refeição tiver opções alternativas (Opção 1, Opção 2), mantenha todos os itens e escreva "Opção 2" etc. em "obs". Se o arquivo tiver lista de substituições/equivalências, preencha "substitutions"; senão use []. Ordene as refeições pelo horário.`;
const SUBS_PROMPT = `Converta a lista de substituições/equivalências alimentares abaixo em JSON. Responda SOMENTE com JSON neste formato:
{"groups":[{"group":"Carboidratos","base":"100 g de arroz branco cozido","options":[{"food":"Batata-doce cozida","qty":"150 g"}]}]}
Regras: copie alimentos e quantidades exatamente; não invente. "base" é o alimento de referência do grupo, se houver (senão ""). Um grupo por bloco/categoria do original.`;
function normalizePlan(r) {
  if (!r || !Array.isArray(r.meals)) throw new Error("Não encontrei refeições no arquivo.");
  const meals = r.meals.filter(m => m && (m.name || (m.items || []).length)).map(m => ({ id: uid(), name: String(m.name || "Refeição").trim(), time: /^\d{1,2}:\d{2}$/.test(String(m.time || "").trim()) ? String(m.time).trim().padStart(5, "0") : "", items: (Array.isArray(m.items) ? m.items : []).map(it => typeof it === "string" ? splitQty(it) : { food: String(it.food || "").trim(), qty: String(it.qty || "").trim(), obs: String(it.obs || "").trim(), ...(num(it.kcal) > 0 ? { kcal: num(it.kcal) } : {}) }).filter(it => it.food) }));
  if (!meals.length) throw new Error("Não encontrei refeições no arquivo.");
  const t = r.targets || {}; const tn = k => (num(t[k]) > 0 ? num(t[k]) : null);
  return { meals, targets: { kcal: tn("kcal"), protein_g: tn("protein_g"), carbs_g: tn("carbs_g"), fat_g: tn("fat_g"), water_l: tn("water_l") }, notes: String(r.notes || "").trim(), substitutions: normalizeGroups(r.substitutions || []) };
}
function normalizeGroups(gs) { return (Array.isArray(gs) ? gs : []).map(g => ({ group: String(g.group || "").trim(), base: String(g.base || "").trim(), options: (Array.isArray(g.options) ? g.options : []).map(o => typeof o === "string" ? splitQty(o) : { food: String(o.food || "").trim(), qty: String(o.qty || "").trim() }).filter(o => o.food) })).filter(g => g.options.length); }
const QTY_RE = /\(\s*([A-Za-zÀ-ú][A-Za-zÀ-ú ]*?(?:\((?:es|s)\))?)\s*:\s*([\d.,\/]+)\s*\)/;
function qtyWord(unit, n) {
  const u = norm(unit).replace(/\((es|s)\)/, ""), many = num(n) !== 1;
  if (/^grama/.test(u)) return n + " g";
  if (/^mililitro/.test(u)) return n + " ml";
  if (/^unidade/.test(u)) return n + " un.";
  if (/^fatia/.test(u)) return n + (many ? " fatias" : " fatia");
  if (/^dosador/.test(u)) return n + (many ? " dosadores" : " dosador");
  if (/^colher/.test(u)) return n + " " + (many ? unit.toLowerCase().replace(/^colher/, "colheres") : unit.toLowerCase());
  return n + " " + unit.toLowerCase();
}
function parseAlt(t) {
  const m = t.match(QTY_RE);
  const food = t.replace(QTY_RE, "").replace(/\s+/g, " ").replace(/\s*,\s*varejo\b/i, "").replace(/\s+([,)])/g, "$1").replace(/\s*[-–]\s*$/, "").trim();
  return { food, qty: m ? qtyWord(m[1], m[2]) : "" };
}
function parseItemText(t, obs) {
  const raw = t.split(/\s+OU\s+/).map(parseAlt).filter(a => a.food), alts = [];
  for (let i = 0; i < raw.length; i++) { // "Peito de galinha OU frango grelhado (300 g)" = um alimento só
    if (!raw[i].qty && i + 1 < raw.length && raw.slice(i + 1).some(a => a.qty)) { raw[i + 1] = { ...raw[i + 1], food: raw[i].food + " ou " + raw[i + 1].food }; continue; }
    alts.push(raw[i]);
  }
  if (alts.length <= 1) return { item: { qty: (alts[0] || {}).qty || "", food: (alts[0] || { food: t }).food, obs: obs || "" }, alts };
  const same = alts.every(a => a.qty === alts[0].qty);
  return { item: same ? { qty: alts[0].qty, food: alts.map(a => a.food).join(" OU "), obs: obs || "" } : { qty: "", food: alts.map(a => a.qty ? `${a.food} (${a.qty})` : a.food).join(" OU "), obs: obs || "" }, alts };
}
/* ---- leitura do plano sem IA ---- */
const UNIT_SRC = "g|gr|grs|gramas?|kg|ml|mls|l|litros?|mg|un|und|unid|unidades?|fatias?|colher(?:es)?(?:\\s+de)?(?:\\s*\\(?\\s*(?:sopa|ch[aá]|sobremesa|caf[eé])\\s*\\)?)?(?:\\s+(?:cheias?|rasas?))?|cs|csp|cc|ct|cch|x[ií]caras?(?:\\s+de\\s+ch[aá])?|x[ií]c|copos?(?:\\s+(?:americanos?|duplos?|grandes?|pequenos?))?|porç(?:ão|ões|oes|ao)|conchas?(?:\\s+(?:m[eé]dias?|cheias?|pequenas?|grandes?))?|pegadores?|escumadeiras?(?:\\s+(?:m[eé]dias?|cheias?))?|scoops?|dosador(?:es)?|medidas?|medidores?|pedaços?|potes?|potinhos?|fil[eé]s?|bifes?|postas?|sach[eê]s?|c[aá]psulas?|caps|comprimidos?|folhas?|ramos?|punhados?|pires|pratos?(?:\\s+(?:de\\s+sobremesa|raso|fundo))?|cubos?|rodelas?|tiras?|bolas?|gomos?|cachos?|latas?|garrafas?|tabletes?|barras?|bisnaguinhas?|torradas?";
const NUM_SRC = "(?:\\d+(?:[.,/]\\d+)?|½|¼|¾|meia|meio|uma?|dois|duas|tr[eê]s|quatro|cinco|seis)";
const QTY_START = new RegExp(`^(${NUM_SRC}\\s*(?:${UNIT_SRC})(?![a-zà-ú])\\.?(?:\\s*\\(\\s*\\d+[.,]?\\d*\\s*(?:g|ml)\\s*\\))?)\\s*(?:de\\s+|-\\s+|–\\s+|:\\s*)?(.+)$`, "i");
const QTY_END = new RegExp(`^(.+?)[\\s,:;\\-–—(]+(${NUM_SRC}\\s*(?:${UNIT_SRC})(?![a-zà-ú])\\.?(?:\\s*(?:\\(|-|–)?\\s*\\d+[.,]?\\d*\\s*(?:g|ml)\\s*\\)?)?)\\)?\\.?$`, "i");
const QTY_CELL = new RegExp(`^(?:${NUM_SRC}\\s*(?:${UNIT_SRC})(?![a-zà-ú])\\.?.*|\\(?\\d+[.,]?\\d*\\s*(?:g|ml|kg|l)\\)?|[àa] vontade|livre|q\\.?\\s*b\\.?|a gosto)$`, "i");
const TIME_SRC = "\\b([01]?\\d|2[0-3])\\s*(?::|h|hs|horas?)\\s*([0-5]\\d)?\\s*(?:h|hs|min)?\\b";
const MEAL_NAMES = /^(cafe da manha|cafe|desjejum|pequeno almoco|colacao|lanche( da (manha|tarde|noite)| matinal| \d+| [ivx]+| [ab])?|almoco|jantar|janta|ceia|merenda|pre treino|pos treino|intra treino|antes de dormir|pre sono|refeicao( \d+| livre| pre treino| pos treino)?|\d+ ?[aªº]? refeicao|suplementacao|suplementos)$/;
const NOISE_RE = /p[aá]gina\s*\d+|^\d+\s*(\/|de)\s*\d+$|\S+@\S+\.\S+|https?:\/\/|www\.|\bcrn\s*-?\s*\d|\bcpf\b|telefone|whatsapp|^\(?\d{2}\)?\s*9?\d{4}-?\d{4}$|^(nome|paciente|cliente|data|data da consulta|idade|peso|altura|imc|objetivo|sexo|nascimento|assinatura)\s*:|uso exclusivo|confidencial|estritamente proibid|^plano alimentar\b|^prescri[cç][aã]o (diet[eé]tica|nutricional)|^card[aá]pio\s*$|^dieta\s*$/i;
const SEC_SUBS = /^(lista|tabela|grupos?|op[cç][oõ]es)?\s*(de\s+)?(substitui[cç](ões|oes|ão|ao)|equival[eê]ncias?|trocas)\b(?!\s*\d)/i;
const SEC_NOTES = /^(orienta[cç](ões|oes|ão|ao)|observa[cç](ões|oes|ão|ao)|obs\.?\s*gerais|recomenda[cç](ões|oes)|dicas?|importante|aten[cç][aã]o|lembre-se|evitar|evite)\b/i;
const SUMMARY_RE = /^(total|resumo|distribui[cç][aã]o|macronutrientes|valor energ[eé]tico|vet\b|calorias|energia|prote[ií]nas?|carboidratos?|lip[ií]deos?|lip[ií]dios?|gorduras?|fibras?)\b/i;
const TABLE_HEAD = /^(alimentos?|quantidade|qtd\.?|qtde\.?|medida( caseira)?|gramas?|peso|g|kcal|calorias|por[cç][aã]o|obs\.?|observa[cç][aã]o|ptn|cho|lip|prot\.?|carb\.?|gord\.?|refei[cç][aã]o|hor[aá]rio|op[cç][aã]o \d+)$/i;
const KCAL_CELL = /^~?\s*([\d.]*\d(?:,\d+)?)\s*(kcal|cal)$/i;
const KCAL_TAIL = /\s*[|\-–]?\s*~?\s*([\d.]*\d(?:,\d+)?)\s*kcal\s*$/i;
const kcalNum = s => num(String(s).replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
const cap = s => { s = s.trim(); if (s === s.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(s)) s = s.toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
function mealHeader(line) {
  if (line.length > 80) return null;
  let s = line.split(" | ").filter(c => !KCAL_CELL.test(c.trim()) && !/^(kcal|calorias)$/i.test(c.trim()) && !TABLE_HEAD.test(c.trim())).join(" ");
  const tm = s.match(new RegExp(TIME_SRC, "i"));
  const opt = s.match(/\b(op[cç][aã]o|alternativa|substitui[cç][aã]o|card[aá]pio)\s*(\d+|[ab])\b/i);
  let name = s.replace(new RegExp(TIME_SRC, "ig"), " ").replace(/\b[\d.,]+\s*kcal\b/ig, " ").replace(/\b(op[cç][aã]o|alternativa|substitui[cç][aã]o|card[aá]pio)\s*(\d+|[ab])\b/ig, " ")
    .replace(/\b(hor[aá]rio|aprox\.?|aproximadamente|às|as|kcal)\b/ig, " ").replace(/^[\s\d.)ºª-]*(?=[a-zà-ú])/i, m => /\d+\s*[ªaº]?\s*$/.test(m) && /refei/i.test(s) ? m : "").replace(/[()\[\]\-–—:|•*·_#=]+/g, " ").replace(/\s+/g, " ").trim();
  const k = norm(name).replace(/[-–]/g, " ").replace(/\s+/g, " ");
  if (!MEAL_NAMES.test(k)) return null;
  if (k === "cafe" && !tm && !/^caf[eé]\s*$/i.test(name)) return null;
  return { name: cap(name), time: tm ? `${pad(tm[1])}:${tm[2] || "00"}` : "", opt: opt ? cap(opt[0]) : "" };
}
function cleanFood(s) {
  return s.replace(/^[\s\-–—•*·▪◦●○■□➤>✓✔☐]+/, "").replace(/^\d{1,2}\s*[.)]\s+(?=[A-Za-zÀ-ú])/, "")
    .replace(/\s*,\s*varejo\b/i, "").replace(/\s*\.{3,}\s*/g, " ").replace(/\s+([,)])/g, "$1").replace(/[\s\-–:;,]+$/, "").replace(/\s+/g, " ").trim();
}
function parseItemLine(line, tag) {
  line = line.replace(/\s*\.{3,}\s*/g, " | ").replace(/\s{2,}/g, " ");
  let kcal = 0;
  const km = line.match(KCAL_TAIL); if (km && line.replace(KCAL_TAIL, "").trim()) { kcal = kcalNum(km[1]); line = line.replace(KCAL_TAIL, ""); }
  let cells = line.split(" | ").map(c => c.trim()).filter(Boolean).filter(c => { const k = c.match(KCAL_CELL); if (k) { kcal = kcal || kcalNum(k[1]); return false; } return !TABLE_HEAD.test(c); });
  if (!cells.length) return null;
  if (cells.length > 1) {
    const qtys = cells.filter(c => QTY_CELL.test(c)), foods = cells.filter(c => !QTY_CELL.test(c) && /[a-zà-ú]{2,}/i.test(c));
    if (foods.length) {
      let food = foods[0], qty = qtys.join(" · ");
      if (!qty) { const n = cells.find(c => /^\d+[.,]?\d*$/.test(c)); if (n && cells.indexOf(n) > cells.indexOf(food)) qty = n + " g"; }
      const inner = parseSingle(food);
      return { text: food, item: { qty: [inner.qty, qty].filter(Boolean).join(" · "), food: inner.food, obs: [foods.slice(1).join(" · "), tag].filter(Boolean).join(" · ") }, kcal, alts: inner.alts };
    }
    cells = [cells.join(" ")];
  }
  const one = parseSingle(cells[0]);
  return { text: cells[0], item: { qty: one.qty, food: one.food, obs: tag || "" }, kcal, alts: one.alts };
}
function parseSingle(t) {
  t = cleanFood(t);
  if (QTY_RE.test(t) || /\s+OU\s+/.test(t)) { const r = parseItemText(t, ""); if (r.item.qty || r.alts.length > 1) return { ...r.item, alts: r.alts }; }
  let m = t.match(QTY_START); if (m && /[a-zà-ú]{2,}/i.test(m[2])) return { qty: m[1].trim(), food: cleanFood(m[2]), alts: [] };
  m = t.match(QTY_END); if (m && /[a-zà-ú]{2,}/i.test(m[1])) return { qty: m[2].replace(/[()]/g, s => s).trim(), food: cleanFood(m[1]), alts: [] };
  m = t.match(/^(.+?)\s*\((\d+[.,]?\d*\s*(?:g|ml|gramas?))\)$/i); if (m) return { qty: m[2], food: cleanFood(m[1]), alts: [] };
  m = t.match(/^(\d+(?:[.,\/]\d+)?|½|¼|meia|meio|uma?|dois|duas|tr[eê]s)\s+(?!de\b)([a-zà-ú].*)$/i); if (m) return { qty: m[1], food: cleanFood(m[2]), alts: [] };
  m = t.match(/^(.+?)\s*[-–:]\s*([àa] vontade|livre|a gosto)$/i) || t.match(/^(.+?)\s+([àa] vontade|a gosto)$/i); if (m) return { qty: m[2], food: cleanFood(m[1]), alts: [] };
  return { qty: "", food: t, alts: [] };
}
function readTargets(line, t) {
  const n = norm(line);
  const g = re => { const m = n.match(re); return m ? kcalNum(m[1]) : null; };
  const kc = g(/([\d.]+(?:,\d+)?)\s*kcal/); if (kc && kc >= 800 && kc <= 6000 && /total|vet|valor energ|calorias|energia|dia\b|diari/.test(n)) t.kcal = kc;
  const p = g(/prote[a-z]*\D{0,12}?([\d.]+(?:,\d+)?)\s*g\b/); if (p && p < 500) t.protein_g = p;
  const c = g(/carboidrat[a-z]*\D{0,12}?([\d.]+(?:,\d+)?)\s*g\b/); if (c && c < 1000) t.carbs_g = c;
  const f = g(/(?:lipid|lipideo|gordur)[a-z]*\D{0,12}?([\d.]+(?:,\d+)?)\s*g\b/); if (f && f < 400) t.fat_g = f;
  const w = n.match(/agua\D{0,30}?(\d+(?:[.,]\d+)?)\s*(l|litros?|ml)\b/) || n.match(/(\d+(?:[.,]\d+)?)\s*(l|litros?|ml)\b[^.]{0,30}agua/);
  if (w) { let v = num(w[1].replace(",", ".")); if (/ml/.test(w[2])) v /= 1000; if (v >= 0.5 && v <= 8) t.water_l = v; }
}
function parsePlanText(text) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/[ \t]+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const meals = [], notes = [], groups = [], targets = {};
  let cur = null, pend = null, mode = "pre", lastNote = false, kcal = 0, grp = null;
  const flush = () => {
    if (!pend || !cur) { pend = null; return; }
    const r = parseItemLine(pend.text, cur.tag);
    if (r && r.item.food && /[a-zà-ú]{2,}/i.test(r.item.food)) {
      const kc = pend.kcal || r.kcal || 0; if (kc > 0) r.item.kcal = Math.round(kc * 10) / 10;
      cur.items.push(r.item);
      if (!cur.tag) kcal += pend.kcal || r.kcal || 0;
      if (r.alts && r.alts.length > 1) groups.push({ group: `${cur.name} — ${r.alts[0].food.split(/[,(]/)[0].trim()}`, base: [r.alts[0].qty, r.alts[0].food].filter(Boolean).join(" de "), options: r.alts });
      if (cur.tag) { const k = cur.name + "|" + cur.tag; let g = groups.find(x => x.key === k); const o = { qty: r.item.qty, food: r.item.food }; if (g) g.options.push(o); else groups.push({ key: k, group: `${cur.name} — ${cur.tag.toLowerCase()}`, base: cur.items.filter(i => !i.obs).map(itemText).join(" + "), options: [o] }); }
    }
    pend = null;
  };
  const isItemish = l => QTY_RE.test(l) || QTY_START.test(cleanFood(l)) || QTY_END.test(cleanFood(l)) || / \| /.test(l) || KCAL_TAIL.test(l) || /^[\-–—•*·▪◦●○■□➤>✓✔☐]/.test(l);
  for (const line of lines) {
    if (NOISE_RE.test(line)) continue;
    if (SUMMARY_RE.test(line) || /kcal\/dia|total do dia|total di[aá]rio/i.test(line)) { readTargets(line, targets); if (mode !== "subs") { flush(); continue; } }
    if (/[aá]gua/i.test(line)) readTargets(line, targets);
    const hd = mealHeader(line);
    if (hd) {
      flush(); lastNote = false; mode = "meal";
      const same = hd.opt && meals.find(m => norm(m.name) === norm(hd.name));
      if (same) { cur = same; cur.tag = /1$/.test(hd.opt) ? "" : hd.opt; if (hd.time && !cur.time) cur.time = hd.time; }
      else { cur = { name: hd.name, time: hd.time, items: [], tag: hd.opt && !/1$/.test(hd.opt) ? hd.opt : "" }; meals.push(cur); }
      continue;
    }
    if (mode === "meal" && /^(op[cç][aã]o|alternativa|substitui[cç][aã]o|ou)\s*(\d+|[ab])?\s*:?$/i.test(line)) { flush(); lastNote = false; const t = cap(line.replace(/:$/, "")); cur.tag = /^(op[cç][aã]o|alternativa)\s*1$/i.test(t) ? "" : (/^ou$/i.test(t) ? "Alternativa" : t); continue; }
    if (SEC_SUBS.test(line) && line.length < 60) { flush(); mode = "subs"; grp = null; lastNote = false; continue; }
    if (SEC_NOTES.test(line)) { flush(); mode = "notes"; const rest = line.replace(SEC_NOTES, "").replace(/^[\s:–-]+/, ""); if (rest) notes.push(rest); lastNote = true; continue; }
    if (mode === "pre") continue;
    if (mode === "notes") { if (lastNote && /^[a-zà-ú(]/.test(line) && notes.length) notes[notes.length - 1] += " " + line; else notes.push(line.replace(/^[\-–—•*·]\s*/, "")); lastNote = true; continue; }
    if (mode === "subs") {
      const parts = line.split(/\s+(?:=|equivale a|equivalem a|ou|OU|\|)\s+/).map(x => x.trim()).filter(Boolean);
      const items = parts.map(p => parseSingle(p)).filter(i => i.food && /[a-zà-ú]{2,}/i.test(i.food));
      if (!items.some(i => i.qty) && line.length <= 50 && items.length <= 1) { grp = { group: cap(cleanFood(line).replace(/:$/, "")), base: "", options: [] }; groups.push(grp); continue; }
      if (!grp) { grp = { group: "Substituições", base: "", options: [] }; groups.push(grp); }
      if (parts.length > 1 && !grp.options.length && !grp.base) { grp.base = [items[0].qty, items[0].food].filter(Boolean).join(" de "); }
      for (const i of items) grp.options.push({ qty: i.qty, food: i.food });
      continue;
    }
    // dentro de uma refeição
    if (/^(op[cç][aã]o|alternativa|substitui[cç][aã]o|ou)\s*(\d+|[ab])?\s*:?$/i.test(line)) { flush(); lastNote = false; const t = cap(line.replace(/:$/, "")); cur.tag = /^op[cç][aã]o\s*1$|^alternativa\s*1$/i.test(t) ? "" : (/^ou$/i.test(t) ? "Alternativa" : t); continue; }
    const kOnly = line.match(KCAL_CELL); if (kOnly) { if (pend) pend.kcal = kcalNum(kOnly[1]); continue; }
    if (line.split(" | ").every(c => TABLE_HEAD.test(c.trim()))) continue;
    const pendDone = pend && (/ \| /.test(pend.text) || QTY_END.test(cleanFood(pend.text)) || QTY_START.test(cleanFood(pend.text)) && !/\b(OU|ou)\b/.test(pend.text));
    const cont = pend && line.length < 140 && !/^[\-–—•*·▪◦●○■□➤>✓✔☐]/.test(line) && (/^\(/.test(line) || /^OU\b/.test(line) || /\b(OU|ou|de|com|e|\+)$/.test(pend.text) || (/^[a-zà-ú]/.test(line) && (!pendDone || !isItemish(line))));
    if (lastNote && /^[a-zà-ú(]/.test(line) && notes.length) { notes[notes.length - 1] += " " + line; continue; }
    if (cont) { pend.text += " " + line; continue; }
    if (!isItemish(line) && line.length > 90) { flush(); notes.push(line); lastNote = true; continue; }
    flush(); lastNote = false;
    const kt = line.match(KCAL_TAIL); pend = kt && line.replace(KCAL_TAIL, "").trim() ? { text: line.replace(KCAL_TAIL, ""), kcal: kcalNum(kt[1]) } : { text: line, kcal: 0 };
  }
  flush();
  for (const g of groups) delete g.key;
  if (!targets.kcal && kcal >= 800) targets.kcal = Math.round(kcal);
  return { meals: meals.filter(m => m.items.length), notes: notes.slice(0, 15).join("\n"), targets, substitutions: groups.filter(g => g.options.length) };
}
function parseSubsText(text) { const r = parsePlanText("Lista de substituições\n" + text); return r.substitutions; }
function planQuality(r) {
  const items = r.meals.flatMap(m => m.items), n = items.length;
  if (!r.meals.length || n < 2) return 0;
  const withQty = items.filter(i => i.qty).length / n;
  const shortFood = items.filter(i => i.food.length <= 70).length / n;
  const timed = r.meals.filter(m => m.time).length / r.meals.length;
  const crowded = r.meals.some(m => m.items.length > 30);
  return Math.max(0, 0.4 * withQty + 0.3 * shortFood + 0.15 * (r.meals.length >= 3 ? 1 : r.meals.length >= 2 ? 0.6 : 0.2) + 0.15 * timed - (crowded ? 0.35 : 0));
}
/* formato de texto editável: "# 07:00 Café da manhã" e "2 fatias · Pão integral · obs" */
function planToText(r) {
  return mealsSorted(r).map(m => `# ${m.time ? m.time + " " : ""}${m.name}\n` + (m.items || []).map(it => [it.qty || "—", it.food, it.obs].filter((x, i) => i < 2 || x).join(" · ")).join("\n")).join("\n\n");
}
function textToPlan(t) {
  const meals = []; let cur = null;
  for (const raw of t.split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    if (/^#/.test(l)) { const s = l.replace(/^#+\s*/, ""), tm = s.match(/^([01]?\d|2[0-3])[:h]([0-5]\d)?\s*/); cur = { id: uid(), time: tm ? `${pad(tm[1])}:${tm[2] || "00"}` : "", name: (tm ? s.slice(tm[0].length) : s).replace(/^[-–\s]+/, "").trim() || "Refeição", items: [] }; meals.push(cur); continue; }
    if (!cur) { cur = { id: uid(), time: "", name: "Refeição", items: [] }; meals.push(cur); }
    const p = l.split(/\s+·\s+/);
    cur.items.push(p.length > 1 ? { qty: p[0] === "—" ? "" : p[0], food: p[1], obs: p.slice(2).join(" · ") } : { ...splitQty(l), obs: "" });
  }
  return meals.filter(m => m.items.length);
}
async function runImport(kind, src) {
  state.job = { kind, stage: "busy", msg: "Lendo o arquivo…", name: src.name };
  state.tab = "dieta";
  if (kind === "subs") state.dietSub = "subs"; else if (state.dietSub === "subs") state.dietSub = "hoje";
  render(); window.scrollTo(0, 0);
  try {
    const ex = src.text != null ? { text: src.text } : await extractFile(src.file);
    if (ex.images && !(sampleFn && sampleImages)) throw new Error(ex.scanned ? "Este PDF é uma imagem escaneada (foto do papel), sem texto para ler. Peça ao nutricionista o PDF original, ou abra a versão online do app, que lê imagens com o Claude." : "Fotos só são lidas na versão online do app, com o Claude. Envie o PDF original do plano.");
    let result = null, viaAi = false;
    if (sampleFn) {
      state.job.msg = kind === "plan" ? "Organizando refeições e quantidades…" : "Organizando grupos de substituição…"; render();
      const prompt = (kind === "plan" ? PLAN_PROMPT : SUBS_PROMPT) + (ex.text ? `\n\nCONTEÚDO DO ARQUIVO (colunas separadas por " | "):\n<<<\n${ex.text.slice(0, 150000)}\n>>>` : "\n\nO conteúdo está nas imagens anexadas (páginas do arquivo).");
      try {
        const r = await sampleFn.json(prompt, ex.images ? { images: ex.images.slice(0, (sampleImages && sampleImages.maxCount) || 4) } : {});
        result = kind === "plan" ? normalizePlan(r) : { groups: normalizeGroups(r && r.groups), raw: ex.text || "" };
        if (kind === "subs" && !result.groups.length) result = null; else viaAi = true;
      } catch (e) {
        if (!ex.text) throw new Error(e && e.code === "not_granted" ? "Sem permissão para usar o Claude neste app. Envie o PDF original (com texto)." : "Não consegui ler as imagens. Tente de novo ou envie o PDF original.");
      }
    }
    if (kind === "subs") {
      if (!result) { const groups = parseSubsText(ex.text); result = { groups, raw: groups.length ? "" : ex.text.trim() }; }
      applySubs(result, src.name); return;
    }
    if (!result) { const parsed = parsePlanText(ex.text); if (!parsed.meals.length) throw new Error("Não encontrei refeições neste arquivo (café da manhã, almoço, jantar…). Confira se é o plano alimentar, ou use “Montar manualmente”."); result = normalizePlan(parsed); }
    const q = viaAi ? 1 : planQuality(result);
    if (q >= 0.72) applyPlan(result, src.name);
    else state.job = { kind, stage: "review", result, text: planToText(result), name: src.name, q };
  } catch (e) {
    state.job = { kind, stage: "error", msg: (e && e.message) || "Erro ao ler o arquivo." };
  }
  render(); window.scrollTo(0, 0);
}
function applyPlan(r, name) {
  const prev = { plan: clone(plan()), subs: clone(doc("subs")) };
  const p = { meals: r.meals, targets: r.targets || {}, notes: r.notes || "", source: name || "Plano alimentar", importedAt: Date.now() };
  put("docs", "plan", p);
  const nSubs = r.substitutions && r.substitutions.length;
  if (nSubs) put("docs", "subs", { groups: r.substitutions, raw: "", source: name || "", importedAt: Date.now() });
  const nItems = r.meals.reduce((s, m) => s + m.items.length, 0);
  state.job = { kind: "plan", stage: "done", prev, msg: `${r.meals.length} refeições e ${nItems} itens${nSubs ? ` · ${nSubs} grupos de substituição` : ""}`, name };
  state.dietSub = "hoje"; state.dietDate = today(); render(); window.scrollTo(0, 0);
}
function applySubs(r, name) {
  const prev = { subs: clone(doc("subs")) };
  put("docs", "subs", { groups: r.groups, raw: r.raw || "", source: name || "", importedAt: Date.now() });
  state.job = { kind: "subs", stage: "done", prev, msg: r.groups.length ? `${r.groups.length} grupos de substituição` : "lista salva como texto (use a busca)", name };
  render(); window.scrollTo(0, 0);
}
async function runAnalysis(from, to) {
  if (!sampleFn || !from || !to) return;
  state.analysis = { from, to, busy: true }; render();
  const p = plan(), subs = doc("subs");
  const ctx = { plano: p ? mealsSorted(p).map(m => ({ refeicao: m.name, horario: m.time, itens: (m.items || []).map(itemText) })) : null, metas: p ? p.targets : null, substituicoes: subs ? (subs.groups && subs.groups.length ? subs.groups : (subs.raw || "").slice(0, 20000)) : null };
  const prompt = `Você ajuda alguém a seguir o plano alimentar da nutricionista. A pessoa quer trocar "${from}" por "${to}".
Use a lista de substituições da própria nutricionista quando ela cobrir o caso; senão, calcule a quantidade equivalente pelos macronutrientes usando a tabela TACO.
Responda SOMENTE com JSON:
{"verdict":"Boa troca|Aceitável|Evitar","equivalent":"quantidade de ${to} que equivale (ex.: 150 g de batata-doce cozida)","comparison":[{"nutrient":"kcal","original":"128","substitute":"130"},{"nutrient":"Carboidrato (g)","original":"28","substitute":"30"},{"nutrient":"Proteína (g)","original":"2,5","substitute":"1,9"},{"nutrient":"Gordura (g)","original":"0,2","substitute":"0,1"},{"nutrient":"Fibras (g)","original":"1,6","substitute":"3,4"}],"explanation":"2-3 frases práticas em português","physiology":"1-2 frases sobre o efeito fisiológico relevante (índice glicêmico, saciedade, absorção, fibras), sem exagero"}
Valores da comparação para as quantidades da troca. Contexto do plano (JSON): ${JSON.stringify(ctx).slice(0, 60000)}`;
  try {
    const r = await sampleFn.json(prompt, { modelTier: "default" });
    const v = norm(r && r.verdict); const verdictKey = v.startsWith("boa") ? "boa" : v.startsWith("evit") ? "evitar" : "aceitavel";
    const res = { verdict: String(r.verdict || "Aceitável"), verdictKey, equivalent: String(r.equivalent || ""), comparison: (Array.isArray(r.comparison) ? r.comparison : []).slice(0, 8).map(c => ({ nutrient: String(c.nutrient || ""), original: String(c.original ?? ""), substitute: String(c.substitute ?? "") })), explanation: String(r.explanation || ""), physiology: String(r.physiology || ""), from, to, at: Date.now() };
    state.analysis = { from, to, result: res };
    const items = [res, ...(((doc("analyses") || {}).items) || [])].slice(0, 30);
    put("docs", "analyses", { items });
  } catch (e) {
    state.analysis = { from, to, error: e && e.code === "not_granted" ? "Sem permissão para usar o Claude neste app." : e && e.code === "rate_limited" ? "Muitas análises seguidas. Espere um pouco e tente de novo." : "Não foi possível analisar agora. Tente de novo." };
  }
  render();
}

/* ---------- eventos ---------- */
document.addEventListener("click", e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  const fn = A[el.dataset.a]; if (!fn) return;
  e.preventDefault(); fn(el, e);
});
document.addEventListener("submit", e => { e.preventDefault(); const f = e.target; const fn = FORMS[f.dataset.form]; if (fn) fn(f, new FormData(f)); });
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.backup && t.files && t.files[0]) { t.files[0].text().then(txt => { const f = document.createElement("form"); f.dataset.form = "restore"; const fd = new FormData(); fd.set("json", txt); FORMS.restore(f, fd); }); t.value = ""; return; }
  if (t.dataset.upload && t.files && t.files[0]) { const f = t.files[0]; runImport(t.dataset.upload, { file: f, name: f.name }); t.value = ""; return; }
  if (t.form && $("#sheet").contains(t)) updateConditional($("#sheet"));
  if (t.dataset.bind === "progEx") { state.progEx = t.value; render(); }
  if (t.dataset.calc) { const c = state.calc; c[t.dataset.calc] = t.value; if (t.dataset.calc === "a") { c.u = "g"; c.mode = "macro"; } const q = $("#c-q"); if (q) c.q = q.value; c.res = null; t.blur(); renderDeferred = false; render(); }
  if (t.dataset.goalNotes) { const g = S.goals[t.dataset.goalNotes]; if (g && g.notes !== t.value) put("goals", g.id, { ...clone(g), notes: t.value }); }
  if (t.dataset.dayNote) { const d = t.dataset.dayNote, dd = clone(dayDoc(d)); if (dd.note !== t.value) { dd.note = t.value; put("days", d, dd); } }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.set) { const d = getDraft(); if (!d) return; const [exId, i, k] = t.dataset.set.split(":"); const ex = d.exercises.find(x => x.id === exId); if (ex && ex.sets[+i]) { ex.sets[+i][k] = t.value.replace(",", "."); saveDraft(d); } return; }
  if (t.dataset.draft) { const d = getDraft(); if (!d) return; d[t.dataset.draft] = t.value; saveDraft(d); return; }
  if (t.dataset.bind === "subsQuery") { state.subsQuery = t.value; const pos = t.selectionStart; renderDeferred = false; render(); const n = $("#subsQuery"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } return; }
  if (t.dataset.filter) {
    const q = norm(t.value), list = $("#" + t.dataset.filter); let any = false;
    for (const b of list.children) { const show = !q || b.dataset.k.includes(q); b.hidden = !show; if (show && b.dataset.k === q) any = true; }
    const nb = $("#exNew"); nb.hidden = !q || any; nb.textContent = `+ Criar “${t.value.trim()}”`;
  }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#sheet").hidden) closeSheet(); });
function railOpen(on) { document.body.classList.toggle("rail-open", !!on); const t = $(".rail-toggle"); if (t) t.setAttribute("aria-expanded", on ? "true" : "false"); const sc = $(".rail-scrim"); if (sc) sc.hidden = !on; }
window.addEventListener("hashchange", () => { try { const h = location.hash.slice(1); if (h === "amanha") { state.tab = "agenda"; state.agSub = "amanha"; render(); } else if (TABS.includes(h) && h !== state.tab) { state.tab = h; render(); } } catch {} });

/* ---------- inicialização ---------- */
async function boot() {
  render();
  const use = window.claude && typeof window.claude.use === "function" ? n => window.claude.use(n).catch(() => null) : null;
  let db = null, user = null, id = null;
  if (use) { [db, user] = await Promise.all([use("db"), use("user")]); try { id = user ? await user.id() : null; } catch { id = null; } }
  if (db && id) {
    userKey = String(id).replace(/[^\w-]/g, "").slice(0, 60) || "u";
    try { await Cloud.init(db, id); store = Cloud; mode = "cloud"; }
    catch { Local.init(); store = Local; mode = "local"; }
  } else { Local.init(); store = Local; mode = "local"; }
  render();
  if (use) {
    sampleFn = await use("sample");
    if (sampleFn) { try { const l = await sampleFn.limits(); sampleImages = l && l.images ? l.images : null; } catch { sampleImages = null; } }
    if (state.tab === "dieta") render();
  }
}
