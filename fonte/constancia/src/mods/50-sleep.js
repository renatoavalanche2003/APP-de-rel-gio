/* ---------- Sono (integra o Maré) ---------- */
const MARE_URL = window.CONSTANCIA_MARE_URL || "https://renatoavalanche2003.github.io/APP-de-rel-gio/";
const MARE_INSIDE = !!window.CONSTANCIA_MARE_URL; // versão instalável: Maré mora dentro do app (mesma origem, mesmos dados)
const hmToMin = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const minToHm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };
function mareNights() {
  const list = lsGet("mare.summary.v1", []) || [];
  return list.filter(n => n && n.end && n.tst).map(n => ({ date: ymd(new Date(n.end)), minutes: num(n.tst), eff: n.eff != null ? num(n.eff) : null, kss: n.kss || null, bed: new Date(n.start).toTimeString().slice(0, 5), wake: new Date(n.end).toTimeString().slice(0, 5), deep: n.D != null ? num(n.D) : null, rem: n.R != null ? num(n.R) : null, latency: n.latency, src: "Maré", id: "mare-" + n.id }));
}
function sleepNights() {
  const by = {};
  for (const s of Object.values(S.sleep || {})) by[s.date] = { ...s, minutes: num(s.minutes), src: "manual" };
  for (const n of mareNights()) by[n.date] = n; // noite medida pelo Maré tem prioridade
  return Object.values(by).sort((a, b) => b.date.localeCompare(a.date));
}
function sleepBars(nights) {
  const days = []; for (let i = 6; i >= 0; i--) { const d = addDays(today(), -i); const n = nights.find(x => x.date === d); days.push({ d, v: n ? n.minutes / 60 : 0 }); }
  const W = 340, H = 150, L = 30, B = 22, T = 10, max = Math.max(9, ...days.map(x => x.v)), y = v => T + (H - T - B) * (1 - v / max), bw = (W - L) / 7;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Horas de sono nos últimos 7 dias">`;
  for (const v of [0, 4, 8]) s += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${v} h</text>`;
  s += `<line class="tgt" x1="${L}" x2="${W}" y1="${y(7)}" y2="${y(7)}"/><text x="${W - 2}" y="${y(7) - 4}" text-anchor="end">meta 7 h</text>`;
  days.forEach((p, i) => { const x = L + i * bw + 5; if (p.v) s += `<rect x="${x}" y="${y(p.v)}" width="${bw - 10}" height="${y(0) - y(p.v)}" rx="3" fill="${p.v >= 7 ? "var(--indigo)" : "var(--indigo)"}" opacity="${p.v >= 7 ? 1 : .55}"/>`; s += `<text x="${x + (bw - 10) / 2}" y="${H - 6}" text-anchor="middle">${DOW[parseYmd(p.d).getDay()]}</text>`; });
  return s + "</svg>";
}
VIEWS.sono = function viewSono() {
  const nights = sleepNights(), last = nights[0], wk = nights.filter(n => n.date > addDays(today(), -7));
  const avg = wk.length ? wk.reduce((s, n) => s + n.minutes, 0) / wk.length : 0;
  const beds = wk.map(n => n.bed).filter(Boolean).map(t => { let m = hmToMin(t); if (m < 720) m += 1440; return m; });
  const sd = beds.length > 1 ? Math.sqrt(beds.reduce((s, m) => s + (m - beds.reduce((a, b) => a + b, 0) / beds.length) ** 2, 0) / beds.length) : null;
  const wake = state.sleepWake || (lsGet("mare.settings.v1", {}) || {}).wakeBy || "06:30", lat = 15;
  let h = `<div class="sec-head"><h1 class="h-sec">Sono</h1><button class="btn ghost sm" data-a="logSleep">+ Registrar noite</button></div>`;
  h += `<section class="night"><div class="grow"><span class="eyebrow">Relógio do sono</span><div class="night-t">Maré</div><div class="small">Despertador de ciclo: mede o sono pelo movimento e pelo som e toca no sono leve, dentro da janela que você escolher.</div></div>
    <a class="btn big" href="${MARE_INSIDE ? "sono/" : MARE_URL}"${MARE_INSIDE ? "" : ' target="_blank" rel="noopener"'}>Abrir o Maré</a>
    ${MARE_INSIDE ? "" : `<p class="small" style="margin:0;opacity:.85">${IN_CLAUDE ? "Os sensores do celular não funcionam dentro do Claude, então o Maré abre em outra aba." : "O Maré abre em outra aba."} As noites dele aparecem aqui na versão instalável do Constância.</p>`}</section>`;
  h += `<div class="stats"><div class="stat"><b class="num">${last ? fmtMin(last.minutes) : "—"}</b><span>última noite${last && last.date !== today() ? " · " + fmtShort(last.date) : ""}</span></div><div class="stat"><b class="num">${avg ? fmtMin(avg) : "—"}</b><span>média 7 dias</span></div><div class="stat"><b class="num">${sd != null ? "±" + Math.round(sd) + " min" : last && last.eff != null ? Math.round(last.eff * 100) + "%" : "—"}</b><span>${sd != null ? "variação do horário de deitar" : "eficiência"}</span></div></div>`;
  h += `<div class="card" style="--tone:var(--indigo)">${sleepBars(nights)}</div>`;
  // calculadora de ciclos
  const wm = hmToMin(wake), now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
  h += `<section class="card" style="display:flex;flex-direction:column;gap:10px"><span class="eyebrow">Calculadora de ciclos</span>
    <div class="row"><label class="field grow"><span>Quero acordar às</span><input id="sleepWake" type="time" data-sleep-wake="1" value="${wake}"></label></div>
    <div class="cycles">${[6, 5, 4].map(c => `<div><b class="num">${minToHm(wm - c * 90 - lat)}</b><span>${c} ciclos · ${fmtMin(c * 90)}</span></div>`).join("")}</div>
    <div class="small muted">Deitando agora (${minToHm(nm)}), os fins de ciclo caem às ${[4, 5, 6].map(c => `<b>${minToHm(nm + lat + c * 90)}</b>`).join(", ")}. A conta usa ciclos de ~90 min e ${lat} min para pegar no sono; acordar no fim de um ciclo, em sono leve, dá menos inércia do que acordar no meio do sono profundo.</div></section>`;
  h += `<section class="sec"><span class="eyebrow">Noites</span>${nights.length ? `<div class="box hist">${nights.slice(0, 30).map(n => `<div class="hist-row"><b class="num">${fmtMin(n.minutes)}</b><div class="grow small"><b>${fmtDay(n.date)}</b>${n.bed ? ` · ${n.bed}–${n.wake}` : ""}<p>${n.src === "Maré" ? `Maré${n.eff != null ? ` · eficiência ${Math.round(n.eff * 100)}%` : ""}${n.deep != null ? ` · profundo ${fmtMin(n.deep)} · REM ${fmtMin(n.rem)}` : ""}${n.kss ? ` · sonolência ${n.kss}/9` : ""}` : `Registro manual${n.quality ? ` · qualidade ${n.quality}/5` : ""}${n.note ? " · " + esc(n.note) : ""}`}</p></div>${n.src === "manual" ? `<button class="x" data-a="delSleep" data-id="${n.id}" aria-label="Apagar">×</button>` : ""}</div>`).join("")}</div>` : `<div class="empty">Nenhuma noite ainda. Use o Maré à noite ou registre manualmente.</div>`}</section>`;
  return h;
};
Object.assign(A, {
  logSleep() {
    const y = today(), lastBed = (sleepNights()[0] || {}).bed || "23:30";
    openSheet("Registrar noite", `<form data-form="sleep"><div class="fields"><label class="field"><span>Acordei no dia</span><input id="sl-d" type="date" name="date" value="${y}" max="${y}"></label><label class="field"><span>Deitei às</span><input id="sl-b" type="time" name="bed" value="${lastBed}" required></label><label class="field"><span>Acordei às</span><input id="sl-w" type="time" name="wake" value="06:30" required></label><label class="field"><span>Levei para dormir (min)</span><input id="sl-l" name="lat" inputmode="numeric" value="15"></label></div>
      <div class="field"><span>Como acordou</span>${radios("quality", { 1: "Péssimo", 2: "Ruim", 3: "Ok", 4: "Bem", 5: "Ótimo" }, "3")}</div>
      <label class="field"><span>Nota</span><input id="sl-n" name="note" placeholder="plantão, cochilo, cafeína tarde…"></label><button class="btn big" type="submit">Salvar</button></form>`, "var(--indigo)");
  },
  delSleep(el) { if (!armed(el)) return; del("sleep", el.dataset.id); }
});
Object.assign(FORMS, {
  sleep(f, fd) {
    const bed = String(fd.get("bed")), wake = String(fd.get("wake")); let m = hmToMin(wake) - hmToMin(bed); if (m <= 0) m += 1440;
    m = Math.max(0, m - num(fd.get("lat")));
    const id = uid(); put("sleep", id, { id, date: fd.get("date") || today(), bed, wake, minutes: m, quality: num(fd.get("quality")) || null, note: String(fd.get("note") || "").trim() });
    closeSheet(); toast(`Noite registrada: ${fmtMin(m)} de sono`);
  }
});
document.addEventListener("change", e => { const t = e.target; if (t.dataset && t.dataset.sleepWake && t.value) { state.sleepWake = t.value; render(); } });
window.addEventListener("storage", e => { if (e.key && e.key.startsWith("mare.")) { ver++; scheduleRender(); } });
