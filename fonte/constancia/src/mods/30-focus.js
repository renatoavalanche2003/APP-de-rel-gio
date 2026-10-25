/* ---------- Foco: Pomodoro, cronômetro e temporizador ---------- */
const IN_CLAUDE = !!(window.claude && typeof window.claude.use === "function");
const FKEY = () => "constancia.focus." + userKey;
const F_DEF = { mode: "pomo", goalId: "", running: false, startAt: 0, acc: 0, phase: "foco", done: 0, focusMs: 0, cfg: { f: 25, s: 5, l: 15, n: 4, auto: true }, timerMin: 30, laps: [] };
function getF() { const raw = lsGet(FKEY(), {}) || {}; return { ...F_DEF, ...raw, cfg: { ...F_DEF.cfg, ...(raw.cfg || {}) }, laps: raw.laps || [] }; }
const setF = f => lsSet(FKEY(), f);
const fElapsed = f => (f.acc || 0) + (f.running ? Date.now() - f.startAt : 0);
const phaseLen = f => f.mode === "timer" ? f.timerMin * 60000 : f.mode === "pomo" ? (f.phase === "foco" ? f.cfg.f : f.phase === "longa" ? f.cfg.l : f.cfg.s) * 60000 : 0;
const focusRunning = () => getF().running;
function sessionMs(f) {
  if (f.mode === "crono") return f.focusMs + fElapsed(f);
  if (f.mode === "pomo") return f.focusMs + (f.phase === "foco" ? Math.min(fElapsed(f), phaseLen(f)) : 0);
  return f.focusMs + Math.min(fElapsed(f), phaseLen(f));
}
const sessionActive = f => f.running || f.focusMs > 0 || f.acc > 0 || f.done > 0;
const PHASE_NAME = { foco: "Foco", pausa: "Pausa curta", longa: "Pausa longa" };
function focusAdvance() {
  const f = getF(); if (!f.running || f.mode === "crono") return;
  let msg = null, kind = "fim", n = 0;
  while (f.running && n++ < 50) {
    const len = phaseLen(f), el = fElapsed(f); if (el < len) break;
    const endAt = f.startAt + (len - (f.acc || 0));
    if (f.mode === "timer") { f.focusMs += len; f.acc = len; f.running = false; msg = ["Tempo encerrado", `${f.timerMin} min concluídos.`]; break; }
    if (f.phase === "foco") { f.focusMs += len; f.done++; f.phase = f.done % f.cfg.n === 0 ? "longa" : "pausa"; msg = [`Bloco ${f.done} concluído`, `Hora da ${PHASE_NAME[f.phase].toLowerCase()} (${f.phase === "longa" ? f.cfg.l : f.cfg.s} min). Levante e olhe para longe da tela.`]; kind = "pausa"; }
    else { f.phase = "foco"; msg = ["Pausa encerrada", `Próximo bloco: ${f.cfg.f} min de foco.`]; kind = "fim"; }
    f.acc = 0; f.startAt = endAt;
    if (!f.cfg.auto) f.running = false;
  }
  setF(f);
  if (msg) { chime(kind); buzz(); notify(msg[0], msg[1]); showAlert(msg[0], msg[1], "var(--violet)", "", 12000); if (!f.running) keepAwake(false); scheduleRender(); }
}
function fTime(ms) { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + pad(m) : pad(m)) + ":" + pad(x); }
function focusDisplay(f) {
  if (f.mode === "crono") { const el = fElapsed(f); return { time: fTime(el), frac: (el % 3600000) / 3600000, sub: f.laps.length ? `${f.laps.length} ${f.laps.length > 1 ? "voltas" : "volta"}` : "cronômetro" }; }
  const len = phaseLen(f), el = Math.min(fElapsed(f), len);
  return { time: fTime(len - el), frac: len ? el / len : 0, sub: f.mode === "pomo" ? `${PHASE_NAME[f.phase]} · bloco ${f.phase === "foco" ? f.done + 1 : f.done} · ${f.cfg.n} até a pausa longa` : `temporizador de ${f.timerMin} min` };
}
TICKS.push(() => {
  focusAdvance();
  const el = $('[data-focus="clock"]'); if (!el) { const hc = $('[data-focus="mini"]'); if (hc) { const f = getF(); hc.textContent = focusDisplay(f).time; } return; }
  const f = getF(), d = focusDisplay(f);
  el.textContent = d.time;
  const ring = $('[data-focus="ring"]'); if (ring) ring.style.strokeDashoffset = String(ring.dataset.c * (1 - d.frac));
  const tot = $('[data-focus="total"]'); if (tot) tot.textContent = fmtMin(sessionMs(f) / 60000);
  const sub = $('[data-focus="sub"]'); if (sub) sub.textContent = d.sub;
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && userKey && getF().running) keepAwake(true); });
function focusToday() { return Object.values(S.focus || {}).filter(x => x.date === today()).sort((a, b) => (b.at || 0) - (a.at || 0)); }
function focusSaved(minutes, goalId) {
  const f = getF(), id = uid();
  put("focus", id, { id, date: today(), minutes: Math.round(num(minutes)), goalId: goalId || "", mode: f.mode, blocks: f.done || 0, at: Date.now() });
  setF({ ...F_DEF, mode: f.mode, cfg: f.cfg, timerMin: f.timerMin, goalId: f.goalId }); keepAwake(false);
}
VIEWS.foco = function viewFoco() {
  const f = getF(), d = focusDisplay(f), act = sessionActive(f);
  const tgoals = goalsActive().filter(g => g.type === "tempo");
  const R = 108, C = 2 * Math.PI * R;
  let h = `<div class="sec-head"><h1 class="h-sec">Foco</h1><button class="btn sm ghost" data-a="focusFull">Tela cheia</button></div>`;
  h += `<div class="seg" role="group">${[["pomo", "Pomodoro"], ["crono", "Cronômetro"], ["timer", "Temporizador"]].map(([k, l]) => `<button type="button" data-a="focusMode" data-v="${k}" aria-pressed="${f.mode === k}" ${act && f.mode !== k ? 'aria-disabled="true"' : ""}>${l}</button>`).join("")}</div>`;
  h += `<label class="field"><span>Contar para a meta</span><select id="focusGoal" data-focus-goal="1"><option value="">Sem meta (só registrar o foco)</option>${tgoals.map(g => `<option value="${g.id}" ${g.id === f.goalId ? "selected" : ""}>${esc(g.name)} · ${fmtAmt(g, progress(g).amt)} de ${fmtAmt(g, num(g.target))}</option>`).join("")}</select></label>`;
  const phaseTone = f.mode === "pomo" && f.phase !== "foco" ? "var(--teal)" : "var(--violet)";
  h += `<section class="focus-dial" style="--ft:${phaseTone}"><svg viewBox="0 0 260 260" class="dial" aria-hidden="true"><circle cx="130" cy="130" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="14"/><circle data-focus="ring" data-c="${C}" cx="130" cy="130" r="${R}" fill="none" stroke="var(--ft)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - d.frac)}" transform="rotate(-90 130 130)"/></svg>
    <div class="dial-in"><span class="pill">${f.mode === "pomo" ? PHASE_NAME[f.phase] : f.mode === "crono" ? "Cronômetro" : "Temporizador"}${f.running ? "" : act ? " · pausado" : ""}</span><b class="num dial-t" data-focus="clock">${d.time}</b><span class="small muted" data-focus="sub">${esc(d.sub)}</span>
    ${f.mode === "pomo" ? `<span class="dots">${Array.from({ length: f.cfg.n }, (_, i) => `<i class="${i < f.done % f.cfg.n || (f.done && f.done % f.cfg.n === 0 && f.phase === "longa") ? "on" : ""}"></i>`).join("")}</span>` : ""}</div></section>`;
  h += `<div class="focus-ctl">${f.running ? `<button class="btn big" data-a="focusPause">Pausar</button>` : `<button class="btn big" data-a="focusStart">${act ? (f.mode === "pomo" && f.acc === 0 ? `Iniciar ${PHASE_NAME[f.phase].toLowerCase()}` : "Retomar") : "Iniciar"}</button>`}
    <div class="row">${f.mode === "pomo" && act ? `<button class="btn ghost grow" data-a="focusSkip">Pular ${f.phase === "foco" ? "para a pausa" : "a pausa"}</button>` : ""}${f.mode === "crono" && f.running ? `<button class="btn ghost grow" data-a="focusLap">Volta</button>` : ""}${act ? `<button class="btn soft grow" data-a="focusFinish"><span>Salvar · <span data-focus="total">${fmtMin(sessionMs(f) / 60000)}</span></span></button>` : ""}${act ? `<button class="btn danger" data-a="focusReset">Zerar</button>` : ""}</div></div>`;
  if (f.mode === "timer" && !act) h += `<div class="row presets">${[5, 10, 15, 20, 25, 30, 45, 60, 90].map(m => `<button class="btn sm ${m === f.timerMin ? "" : "ghost"}" data-a="focusTimerMin" data-v="${m}">${m} min</button>`).join("")}<input class="search" id="focusMin" data-focus-min="1" inputmode="numeric" placeholder="outro" style="width:80px" aria-label="Minutos"></div>`;
  if (f.mode === "pomo") h += `<div class="card row small"><span class="grow">Foco <b>${f.cfg.f} min</b> · pausa <b>${f.cfg.s}</b> · longa <b>${f.cfg.l}</b> a cada ${f.cfg.n} blocos${f.cfg.auto ? " · emenda sozinho" : ""}</span><button class="btn sm ghost" data-a="focusCfg">Ajustar</button></div>`;
  if (f.mode === "crono" && f.laps.length) h += `<div class="box hist">${f.laps.map((l, i) => `<div class="hist-row"><b class="num">${i + 1}</b><span class="grow num">${fTime(l)}</span><span class="small muted">+${fTime(l - (f.laps[i - 1] || 0))}</span></div>`).reverse().join("")}</div>`;
  const ns = notifyState();
  if (!IN_CLAUDE && ns !== "granted" && ns !== "unsupported") h += `<div class="banner">Quer aviso do sistema quando um bloco terminar? <button class="btn sm" data-a="askNotify">Ativar notificações</button></div>`;
  const ft = focusToday(), tot = ft.reduce((s, x) => s + num(x.minutes), 0);
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">Hoje</span><span class="small"><b>${fmtMin(tot)}</b> de foco em ${ft.length} ${ft.length === 1 ? "sessão" : "sessões"}</span></div>${ft.length ? `<div class="box hist">${ft.map(x => `<div class="hist-row"><b class="num">${fmtMin(num(x.minutes))}</b><div class="grow small">${x.goalId && S.goals[x.goalId] ? esc(S.goals[x.goalId].name) : "Sem meta"}<p>${{ pomo: "Pomodoro", crono: "Cronômetro", timer: "Temporizador" }[x.mode] || ""}${x.blocks ? ` · ${x.blocks} blocos` : ""} · ${new Date(x.at).toTimeString().slice(0, 5)}</p></div><button class="x" data-a="delFocus" data-id="${x.id}" aria-label="Apagar sessão">×</button></div>`).join("")}</div>` : `<div class="empty">Nenhuma sessão hoje. Escolha a meta, o modo e toque em Iniciar.</div>`}</section>`;
  h += `<p class="small muted" style="margin:0">A tela fica ligada enquanto o tempo corre${IN_CLAUDE ? "" : " e o app avisa com som e vibração"}. Se você sair do app, o tempo continua contando e é conferido quando você voltar.</p>`;
  return h;
};
Object.assign(A, {
  focusMode(el) { const f = getF(); if (sessionActive(f) && f.mode !== el.dataset.v) return toast("Encerre ou zere a sessão atual antes de trocar o modo."); setF({ ...f, mode: el.dataset.v, phase: "foco" }); render(); },
  focusStart() { audioUnlock(); const f = getF(); if (f.mode === "timer" && f.acc >= phaseLen(f)) { f.acc = 0; f.focusMs = f.focusMs; } f.running = true; f.startAt = Date.now(); setF(f); keepAwake(true); render(); },
  focusPause() { const f = getF(); f.acc = fElapsed(f); f.running = false; setF(f); keepAwake(false); render(); },
  focusSkip() {
    const f = getF();
    if (f.phase === "foco") { f.focusMs += Math.min(fElapsed(f), phaseLen(f)); f.done++; f.phase = f.done % f.cfg.n === 0 ? "longa" : "pausa"; } else f.phase = "foco";
    f.acc = 0; f.startAt = Date.now(); setF(f); render();
  },
  focusLap() { const f = getF(); f.laps = [...f.laps, fElapsed(f)]; setF(f); render(); },
  focusReset(el) { if (!armed(el)) return; const f = getF(); setF({ ...F_DEF, mode: f.mode, cfg: f.cfg, timerMin: f.timerMin, goalId: f.goalId }); keepAwake(false); render(); },
  focusDiscard(el) { if (!armed(el)) return; const f = getF(); setF({ ...F_DEF, mode: f.mode, cfg: f.cfg, timerMin: f.timerMin, goalId: f.goalId }); keepAwake(false); closeSheet(); render(); },
  focusFinish() {
    const f = getF(), ms = sessionMs(f); if (f.running) { f.acc = fElapsed(f); f.running = false; setF(f); keepAwake(false); }
    const min = Math.round(ms / 60000);
    if (min < 1) return toast("Menos de 1 minuto de foco. Continue um pouco ou toque em Zerar.");
    const g = S.goals[f.goalId];
    if (g) { render(); openSheet(g.name, logForm(g, min), "var(--violet)"); }
    else { focusSaved(min, ""); toast(`${fmtMin(min)} de foco registrados`); }
  },
  focusGoal(el) { const f = getF(); if (!sessionActive(f)) f.goalId = el.dataset.id; setF(f); state.tab = "foco"; state.goalId = null; render(); window.scrollTo(0, 0); },
  focusTimerMin(el) { const f = getF(); if (sessionActive(f)) return; f.timerMin = num(el.dataset.v); setF(f); render(); },
  focusCfg() {
    const c = getF().cfg;
    openSheet("Ajustar Pomodoro", `<form data-form="focusCfg"><div class="fields"><label class="field"><span>Foco (min)</span><input id="fc-f" name="f" inputmode="numeric" value="${c.f}"></label><label class="field"><span>Pausa curta</span><input id="fc-s" name="s" inputmode="numeric" value="${c.s}"></label><label class="field"><span>Pausa longa</span><input id="fc-l" name="l" inputmode="numeric" value="${c.l}"></label><label class="field"><span>Blocos até a longa</span><input id="fc-n" name="n" inputmode="numeric" value="${c.n}"></label></div>
      <label class="row small"><input type="checkbox" id="fc-auto" name="auto" ${c.auto ? "checked" : ""}> Emendar a próxima fase sozinho</label>
      <div class="row">${[[25, 5, 15, 4], [50, 10, 20, 3], [90, 20, 30, 2]].map(([a, b, l, n]) => `<button class="btn sm ghost" type="button" data-a="focusPreset" data-v="${a},${b},${l},${n}">${a}/${b}</button>`).join("")}</div>
      <button class="btn big" type="submit">Salvar</button></form>`, "var(--violet)");
  },
  focusPreset(el) { const [a, b, l, n] = el.dataset.v.split(",").map(Number); const fm = $('form[data-form="focusCfg"]'); fm.f.value = a; fm.s.value = b; fm.l.value = l; fm.n.value = n; },
  focusFull() { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => toast("Tela cheia não disponível aqui.")); } catch { toast("Tela cheia não disponível aqui."); } },
  delFocus(el) { if (!armed(el)) return; del("focus", el.dataset.id); }
});
Object.assign(FORMS, {
  focusCfg(f, fd) {
    const F = getF(), cl = (v, a, b, d) => Math.max(a, Math.min(b, num(v) || d));
    F.cfg = { f: cl(fd.get("f"), 1, 180, 25), s: cl(fd.get("s"), 1, 60, 5), l: cl(fd.get("l"), 1, 90, 15), n: cl(fd.get("n"), 1, 12, 4), auto: !!fd.get("auto") };
    setF(F); closeSheet(); render();
  }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.focusGoal) { const f = getF(); f.goalId = t.value; setF(f); }
  if (t.dataset && t.dataset.focusMin) { const f = getF(); const v = num(t.value); if (v > 0 && !sessionActive(f)) { f.timerMin = Math.min(600, Math.round(v)); setF(f); render(); } }
});
