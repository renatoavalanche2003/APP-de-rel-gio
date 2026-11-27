/* ---------- Agenda ---------- */
const REPEAT = { none: "Não repete", daily: "Todo dia", weekdays: "Dias úteis (seg–sex)", weekly: "Toda semana", monthly: "Todo mês" };
const REMIND = { "": "Sem lembrete", "0": "Na hora", "5": "5 min antes", "15": "15 min antes", "30": "30 min antes", "60": "1 h antes", "120": "2 h antes", "1440": "1 dia antes" };
const EV_TONES = ["teal", "blue", "violet", "red", "amber", "green", "pink", "slate"];
function occursOn(ev, d) {
  if (d < ev.date || (ev.until && d > ev.until)) return false;
  const r = ev.repeat || "none"; if (r === "none") return d === ev.date;
  if (r === "daily") return true;
  const a = parseYmd(ev.date), b = parseYmd(d);
  if (r === "weekdays") { const w = b.getDay(); return w >= 1 && w <= 5; }
  if (r === "weekly") return a.getDay() === b.getDay();
  if (r === "monthly") return a.getDate() === b.getDate();
  return false;
}
function occurrences(from, to) {
  const out = [];
  for (const ev of Object.values(S.events || {})) for (let d = from; d <= to; d = addDays(d, 1)) if (occursOn(ev, d)) out.push({ ev, date: d, done: !!(ev.done && ev.done[d]) });
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.ev.time || "").localeCompare(y.ev.time || "") || x.ev.title.localeCompare(y.ev.title, "pt"));
}
const evWhen = o => o.ev.time ? o.ev.time + (o.ev.end ? "–" + o.ev.end : "") : "dia todo";
function occRow(o, showDate) {
  const past = o.date === today() && o.ev.time && (o.ev.end || o.ev.time) < nowHM();
  return `<div class="ev ${o.done ? "done" : ""} ${past ? "past" : ""}" style="--tone:var(--${o.ev.color || "teal"})"><button class="ev-check" data-a="evDone" data-id="${o.ev.id}" data-d="${o.date}" aria-pressed="${o.done}" aria-label="Marcar como feito">✓</button>
    <button class="ev-main" data-a="editEvent" data-id="${o.ev.id}" data-d="${o.date}"><span class="ev-time num">${showDate ? fmtShort(o.date) + " · " : ""}${evWhen(o)}</span><b>${esc(o.ev.title)}</b>${o.ev.notes ? `<span class="small muted">${esc(o.ev.notes.split("\n")[0].slice(0, 90))}</span>` : ""}
    <span class="ev-meta small muted">${o.ev.repeat && o.ev.repeat !== "none" ? REPEAT[o.ev.repeat] : ""}${o.ev.remind !== "" && o.ev.remind != null ? `${o.ev.repeat && o.ev.repeat !== "none" ? " · " : ""}lembrete ${REMIND[String(o.ev.remind)].toLowerCase()}` : ""}</span></button></div>`;
}
VIEWS.agenda = function viewAgenda() {
  const sub = state.agSub || "cal";
  let top = `<div class="sec-head"><h1 class="h-sec">Agenda</h1><button class="btn" data-a="newEvent" data-d="${sub === "amanha" ? planDay() : state.agDay || today()}">+ Compromisso</button></div>`;
  top += seg("ag", { cal: "Calendário", amanha: "Planejar amanhã" }, sub, "agSub");
  const main = sub === "amanha" ? viewPlanner() : viewAgendaCal();
  const side = sub === "amanha" ? plannerSide() : todoPanel("agenda");
  return top + `<div class="split"><div class="split-main">${main}</div><aside class="split-side" aria-label="Para fazer">${side}</aside></div>`;
};
function viewAgendaCal() {
  const [y, m] = (state.agMonth || today().slice(0, 7)).split("-").map(Number), month = `${y}-${pad(m)}`;
  const sel = state.agDay || today();
  const first = new Date(y, m - 1, 1), start = addDays(ymd(first), -((first.getDay() + 6) % 7)), end = addDays(start, 41);
  const occ = occurrences(start, end), byDay = {};
  for (const o of occ) (byDay[o.date] ||= []).push(o);
  let h = `<div class="row"><button class="icon-btn" data-a="agNav" data-v="-1" aria-label="Mês anterior">‹</button><h2 class="grow" style="text-align:center;font-family:var(--f-display);font-size:22px;text-transform:uppercase">${MES[m - 1]} ${y}</h2><button class="btn sm ghost" data-a="agToday">Hoje</button><button class="icon-btn" data-a="agNav" data-v="1" aria-label="Próximo mês">›</button></div>`;
  h += `<div class="cal agcal">${["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(d => `<span class="h">${d}</span>`).join("")}`;
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i); if (i >= 35 && d.slice(0, 7) !== month) break;
    const list = byDay[d] || [];
    const nt = pending().filter(n => n.due === d).length;
    h += `<button class="${d.slice(0, 7) !== month ? "out" : ""} ${d === today() ? "today" : ""} ${d === sel ? "sel" : ""}" data-a="agDay" data-v="${d}" aria-label="${fmtDay(d)}${list.length ? ", " + list.length + " compromissos" : ""}${nt ? ", " + nt + " tarefas" : ""}"><span>${parseYmd(d).getDate()}</span><small class="evdots">${list.slice(0, 4).map(o => `<i style="background:var(--${o.ev.color || "teal"})"></i>`).join("")}${nt ? `<i class="sq"></i>` : ""}</small></button>`;
  }
  h += `</div>`;
  const dayList = occurrences(sel, sel), dayTasks = notesAll().filter(n => n.due === sel).sort(byUrgency);
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">${sel === today() ? "Hoje · " : sel === addDays(today(), 1) ? "Amanhã · " : ""}${fmtDay(sel)}</span><button class="link" data-a="newEvent" data-d="${sel}">adicionar neste dia</button></div>${dayList.length ? `<div class="list">${dayList.map(o => occRow(o)).join("")}</div>` : `<div class="empty">Nada marcado neste dia.</div>`}
    ${dayTasks.length ? `<div class="small muted">Tarefas com prazo neste dia</div><div class="todos">${dayTasks.map(n => todoRow(n)).join("")}</div>` : ""}</section>`;
  const up = occurrences(addDays(sel, 1), addDays(sel, 7));
  if (up.length) h += `<section class="sec"><span class="eyebrow">Próximos 7 dias</span><div class="list">${up.slice(0, 14).map(o => occRow(o, true)).join("")}</div></section>`;
  const ns = notifyState();
  h += `<section class="card small" style="display:flex;flex-direction:column;gap:8px"><b>Lembretes</b>
    <span>Com o app aberto, o lembrete aparece na tela com som${ns === "granted" ? " e como notificação do sistema" : ""}. Para ser avisado com o app fechado, toque em <b>Adicionar ao Google Agenda</b> dentro de um compromisso${IN_CLAUDE ? "" : " ou baixe o arquivo .ics para o calendário do celular"}.</span>
    ${!IN_CLAUDE && ns !== "granted" && ns !== "unsupported" ? `<button class="btn sm" data-a="askNotify">Ativar notificações neste aparelho</button>` : ""}
    ${!IN_CLAUDE && Object.keys(S.events || {}).length ? `<button class="btn sm ghost" data-a="icsAll">Baixar agenda inteira (.ics)</button>` : ""}</section>`;
  return h;
};
function eventForm(ev, date) {
  ev = ev || { title: "", date: date || today(), time: "", end: "", repeat: "none", until: "", remind: "15", notes: "", color: "teal" };
  const allDay = !ev.time;
  return `<form data-form="event" data-id="${ev.id || ""}">
    <label class="field"><span>Título</span><input id="e-t" name="title" required maxlength="120" value="${esc(ev.title)}" placeholder="ex.: Plantão UPA, aula de cardiologia, consulta"></label>
    <div class="fields"><label class="field"><span>Data</span><input id="e-d" type="date" name="date" value="${esc(ev.date)}" required></label><label class="field"><span>Início</span><input id="e-h" type="time" name="time" value="${esc(ev.time || "")}"></label><label class="field"><span>Fim</span><input id="e-e" type="time" name="end" value="${esc(ev.end || "")}"></label></div>
    <p class="small muted" style="margin:-4px 0 0">Sem horário de início, vira um compromisso de dia todo${allDay ? "" : ""}.</p>
    <div class="fields"><label class="field"><span>Repetir</span><select id="e-r" name="repeat">${Object.entries(REPEAT).map(([k, l]) => `<option value="${k}" ${k === (ev.repeat || "none") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="field" data-show-if="repeat=daily|weekdays|weekly|monthly"><span>Até (opcional)</span><input id="e-u" type="date" name="until" value="${esc(ev.until || "")}"></label>
    <label class="field"><span>Lembrete</span><select id="e-m" name="remind">${Object.entries(REMIND).map(([k, l]) => `<option value="${k}" ${String(ev.remind ?? "") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div class="field"><span>Cor</span><div class="swatches">${EV_TONES.map(t => `<label><input type="radio" name="color" value="${t}" ${t === (ev.color || "teal") ? "checked" : ""}><i style="background:var(--${t})" aria-label="${t}"></i></label>`).join("")}</div></div>
    <label class="field"><span>Anotações</span><textarea id="e-n" name="notes" placeholder="Local, o que levar, link…">${esc(ev.notes || "")}</textarea></label>
    <button class="btn big" type="submit">${ev.id ? "Salvar" : "Adicionar"}</button>
    ${ev.id ? `<div class="row"><a class="btn ghost grow" href="${gcalLink(ev)}" target="_blank" rel="noopener">Adicionar ao Google Agenda</a>${IN_CLAUDE ? "" : `<button class="btn ghost grow" type="button" data-a="icsOne" data-id="${ev.id}">Baixar .ics</button>`}</div><button class="btn danger" type="button" data-a="delEvent" data-id="${ev.id}">Excluir compromisso</button>` : ""}
  </form>`;
}
const icsDate = (d, t) => d.replace(/-/g, "") + (t ? "T" + t.replace(":", "") + "00" : "");
function evEnd(ev) { if (ev.end && ev.end > ev.time) return ev.end; const [h, m] = ev.time.split(":").map(Number); const t = h * 60 + m + 60; return t >= 1440 ? "23:59" : pad(Math.floor(t / 60)) + ":" + pad(t % 60); }
function rrule(ev) {
  const r = { daily: "FREQ=DAILY", weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", weekly: "FREQ=WEEKLY", monthly: "FREQ=MONTHLY" }[ev.repeat || "none"];
  return r ? r + (ev.until ? ";UNTIL=" + icsDate(ev.until) + "T235959" : "") : "";
}
function gcalLink(ev) {
  const dates = ev.time ? `${icsDate(ev.date, ev.time)}/${icsDate(ev.date, evEnd(ev))}` : `${icsDate(ev.date)}/${icsDate(addDays(ev.date, 1))}`;
  const q = new URLSearchParams({ action: "TEMPLATE", text: ev.title, dates, details: ev.notes || "", ctz: (Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Manaus") });
  const rr = rrule(ev); if (rr) q.set("recur", "RRULE:" + rr);
  return "https://calendar.google.com/calendar/render?" + q.toString();
}
function icsFor(list) {
  const e = s => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Constancia//Agenda//PT", "CALSCALE:GREGORIAN"];
  for (const ev of list) {
    out.push("BEGIN:VEVENT", "UID:" + ev.id + "@constancia", "DTSTAMP:" + stamp, "SUMMARY:" + e(ev.title));
    if (ev.time) out.push("DTSTART:" + icsDate(ev.date, ev.time), "DTEND:" + icsDate(ev.date, evEnd(ev)));
    else out.push("DTSTART;VALUE=DATE:" + icsDate(ev.date), "DTEND;VALUE=DATE:" + icsDate(addDays(ev.date, 1)));
    const rr = rrule(ev); if (rr) out.push("RRULE:" + rr);
    if (ev.notes) out.push("DESCRIPTION:" + e(ev.notes));
    if (ev.remind !== "" && ev.remind != null) out.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(ev.title), "TRIGGER:-PT" + num(ev.remind) + "M", "END:VALARM");
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR"); return out.join("\r\n");
}
/* lembretes com o app aberto */
const FIRED_KEY = () => "constancia.fired." + userKey;
let lastRemCheck = 0;
TICKS.push(() => {
  const now = Date.now(); if (now - lastRemCheck < 15000 || !userKey) return; lastRemCheck = now;
  const fired = lsGet(FIRED_KEY(), {}) || {}; let changed = false;
  for (const o of occurrences(addDays(today(), -1), addDays(today(), 1))) {
    if (o.done || o.ev.remind === "" || o.ev.remind == null) continue;
    const [hh, mm] = (o.ev.time || "08:00").split(":").map(Number), at = parseYmd(o.date); at.setHours(hh, mm, 0, 0);
    const remAt = at.getTime() - num(o.ev.remind) * 60000, key = o.ev.id + "|" + o.date + "|" + o.ev.remind;
    if (now >= remAt && now - remAt < 6 * 3600000 && !fired[key]) {
      fired[key] = now; changed = true;
      const body = `${o.date === today() ? "Hoje" : fmtDay(o.date)}${o.ev.time ? " às " + o.ev.time : ""}${o.ev.notes ? " · " + o.ev.notes.split("\n")[0] : ""}`;
      chime("lembrete"); buzz([300, 150, 300, 150, 300]); notify(o.ev.title, body); showAlert(o.ev.title, body, `var(--${o.ev.color || "teal"})`);
    }
  }
  if (changed) { for (const k of Object.keys(fired)) if (now - fired[k] > 3 * 864e5) delete fired[k]; lsSet(FIRED_KEY(), fired); }
});
Object.assign(A, {
  agNav(el) { const [y, m] = (state.agMonth || today().slice(0, 7)).split("-").map(Number); state.agMonth = ymd(new Date(y, m - 1 + +el.dataset.v, 1)).slice(0, 7); render(); },
  agToday() { state.agMonth = today().slice(0, 7); state.agDay = today(); render(); },
  agDay(el) { state.agDay = el.dataset.v; state.agMonth = el.dataset.v.slice(0, 7); render(); },
  newEvent(el) { audioUnlock(); openSheet("Novo compromisso", eventForm(null, el.dataset.d || state.agDay || today()), "var(--teal)"); },
  editEvent(el) { const ev = S.events[el.dataset.id]; if (ev) openSheet("Compromisso", eventForm(ev), `var(--${ev.color || "teal"})`); },
  delEvent(el) { if (!armed(el)) return; del("events", el.dataset.id); closeSheet(); toast("Compromisso excluído"); },
  evDone(el) { const ev = clone(S.events[el.dataset.id]); if (!ev) return; ev.done ||= {}; if (ev.done[el.dataset.d]) delete ev.done[el.dataset.d]; else ev.done[el.dataset.d] = true; put("events", ev.id, ev); },
  icsOne(el) { const ev = S.events[el.dataset.id]; if (ev) saveTextFile(norm(ev.title).replace(/[^a-z0-9]+/g, "-").slice(0, 40) + ".ics", icsFor([ev]), "text/calendar"); },
  icsAll() { saveTextFile("agenda-constancia.ics", icsFor(Object.values(S.events)), "text/calendar"); }
});
Object.assign(FORMS, {
  event(f, fd) {
    const id = f.dataset.id || uid(), old = S.events[id] || {}, title = String(fd.get("title") || "").trim();
    if (!title) return toast("Dê um título ao compromisso.");
    const time = String(fd.get("time") || ""), end = time ? String(fd.get("end") || "") : "";
    put("events", id, { ...clone(old), id, title, date: fd.get("date") || today(), time, end, repeat: fd.get("repeat") || "none", until: fd.get("until") || "", remind: String(fd.get("remind") ?? ""), notes: String(fd.get("notes") || ""), color: fd.get("color") || "teal", done: old.done || {}, createdAt: old.createdAt || Date.now() });
    state.agDay = fd.get("date") || today(); state.agMonth = state.agDay.slice(0, 7);
    closeSheet(); toast(f.dataset.id ? "Compromisso salvo" : "Compromisso adicionado");
  }
});


/* ---------- Planejar o dia seguinte ---------- */
function planDay() { const d = state.planDay; return d && d > today() ? d : addDays(today(), 1); }
const hmMin = t => { const [h, m] = String(t || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const minHm = m => { m = Math.max(0, Math.min(1439, Math.round(m))); return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };
function planSuggestions() {
  const out = [];
  for (const g of goalsActive().filter(g => g.type === "tempo")) {
    const per = g.period === "dia" ? num(g.target) : g.period === "semana" ? Math.max(30, Math.round(num(g.target) / 6 / 15) * 15) : 60;
    out.push({ t: g.name, c: catTone(g.cat), min: Math.min(240, per || 60), k: "meta" });
  }
  for (const t of Object.values(S.templates)) out.push({ t: "Treino · " + t.name, c: "red", min: 60, k: "treino" });
  if (!Object.keys(S.templates).length) out.push({ t: "Treino", c: "red", min: 60, k: "treino" });
  out.push({ t: "Cardio", c: "blue", min: 30, k: "treino" });
  const seen = new Set(out.map(x => norm(x.t)));
  for (const ev of Object.values(S.events || {}).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))) { if (seen.has(norm(ev.title))) continue; seen.add(norm(ev.title)); out.push({ t: ev.title, c: ev.color || "teal", min: ev.time && ev.end ? hmMin(ev.end) - hmMin(ev.time) : 60, k: "rec" }); if (out.length > 14) break; }
  return out;
}
function viewPlanner() {
  const d = planDay(), occ = occurrences(d, d), timed = occ.filter(o => o.ev.time), allDay = occ.filter(o => !o.ev.time);
  const iv = timed.filter(o => o.ev.end && o.ev.end > o.ev.time).map(o => [hmMin(o.ev.time), hmMin(o.ev.end)]).sort((a, b) => a[0] - b[0]);
  let planned = 0, cur = null; for (const [a, b] of iv) { if (!cur || a > cur[1]) { if (cur) planned += cur[1] - cur[0]; cur = [a, b]; } else cur[1] = Math.max(cur[1], b); } if (cur) planned += cur[1] - cur[0];
  const ntasks = pending().filter(n => n.due === d).length;
  const isTom = d === addDays(today(), 1);
  let h = `<div class="row"><button class="icon-btn" data-a="planNav" data-v="-1" aria-label="Dia anterior" ${isTom ? "disabled" : ""}>‹</button><div class="grow" style="text-align:center"><span class="eyebrow">${isTom ? "Amanhã" : "Planejando"}</span><h2 style="font-family:var(--f-display);font-size:24px;text-transform:uppercase">${fmtDay(d)}</h2></div><button class="icon-btn" data-a="planNav" data-v="1" aria-label="Próximo dia">›</button></div>`;
  h += `<div class="stats"><div class="stat"><b class="num">${occ.length}</b><span>${occ.length === 1 ? "compromisso" : "compromissos"}</span></div><div class="stat"><b class="num">${planned ? fmtMin(planned) : "—"}</b><span>de horário ocupado</span></div><div class="stat"><b class="num">${timed.length ? timed[0].ev.time : "—"}</b><span>primeiro horário</span></div></div>`;
  const sg = planSuggestions();
  h += `<form data-form="planQuick" class="plan-quick card" data-keep="pq-t"><div class="pq-row"><label class="field"><span>Início</span><input id="pq-s" type="time" name="time" value="${esc(state.pqTime || "")}"></label><label class="field"><span>Fim</span><input id="pq-e" type="time" name="end"></label><label class="field grow"><span>O que vai fazer</span><input id="pq-t" name="title" list="pqList" placeholder="ex.: Estudar cardiologia, academia, plantão" autocomplete="off" required></label></div>
    <datalist id="pqList">${sg.map(x => `<option value="${esc(x.t)}">`).join("")}</datalist><input type="hidden" name="color" value="${esc(state.pqColor || "teal")}">
    <div class="pq-row"><label class="field"><span>Lembrete</span><select id="pq-r" name="remind">${Object.entries(REMIND).map(([k, l]) => `<option value="${k}" ${k === "15" ? "selected" : ""}>${l}</option>`).join("")}</select></label><span class="grow"></span><button class="btn" type="submit">Adicionar ao dia</button></div>
    ${sg.length ? `<div class="chips sm">${sg.slice(0, 12).map((x, i) => `<button type="button" class="chipbtn" data-a="pqSug" data-i="${i}" style="--c:var(--${x.c});--c-soft:var(--${x.c}-soft)">${esc(x.t)}</button>`).join("")}</div>` : ""}</form>`;
  const today1 = occurrences(today(), today()).filter(o => (o.ev.repeat || "none") === "none" && !occ.some(x => norm(x.ev.title) === norm(o.ev.title) && x.ev.time === o.ev.time));
  if (isTom && today1.length) h += `<button class="btn ghost" data-a="copyToday">Copiar ${today1.length === 1 ? "o compromisso" : `os ${today1.length} compromissos`} de hoje para amanhã</button>`;
  // linha do tempo
  const hs = timed.map(o => +o.ev.time.slice(0, 2)), from = Math.min(6, ...hs), to = Math.max(23, ...hs);
  h += `<section class="timeline">${allDay.length ? `<div class="tl-row allday"><span class="tl-h">dia todo</span><div class="tl-items">${allDay.map(o => tlItem(o)).join("")}</div></div>` : ""}`;
  for (let hr = from; hr <= to; hr++) {
    const items = timed.filter(o => +o.ev.time.slice(0, 2) === hr);
    const busy = timed.some(o => o.ev.end && hmMin(o.ev.time) < hr * 60 && hmMin(o.ev.end) > hr * 60 && +o.ev.time.slice(0, 2) !== hr);
    h += `<div class="tl-row ${busy ? "busy" : ""}"><span class="tl-h num">${pad(hr)}:00</span><div class="tl-items">${items.map(o => tlItem(o)).join("")}${items.length ? "" : `<button class="tl-add" data-a="planAt" data-h="${pad(hr)}:00" aria-label="Adicionar às ${pad(hr)}:00">${busy ? "" : "+"}</button>`}</div></div>`;
  }
  h += `</section>`;
  return h;
}
function tlItem(o) {
  return `<button class="tl-item" style="--tone:var(--${o.ev.color || "teal"});--tone-soft:var(--${o.ev.color || "teal"}-soft)" data-a="editEvent" data-id="${o.ev.id}" data-d="${o.date}"><b>${esc(o.ev.title)}</b><span class="small">${evWhen(o)}${o.ev.repeat && o.ev.repeat !== "none" ? " · " + REPEAT[o.ev.repeat].toLowerCase() : ""}${o.ev.remind !== "" && o.ev.remind != null ? " · lembrete" : ""}</span></button>`;
}
function plannerSide() {
  const d = planDay(), t = today(), isTom = d === addDays(t, 1);
  const forDay = notesAll().filter(n => n.due === d).sort(byUrgency);
  const carry = pending().filter(n => n.due !== d && ((n.due && n.due <= t) || (!n.due && nPrio(n) >= 2))).sort(byUrgency).slice(0, 15);
  return `<section class="todo-panel" style="--tone:var(--amber);--tone-soft:var(--amber-soft)"><div class="sec-head"><h2 class="h-sec">Tarefas ${isTom ? "de amanhã" : "do dia"}</h2></div>
    ${quickTask("plan", d === addDays(t, 1) ? "amanha" : d)}
    ${forDay.length ? `<div class="todos">${forDay.map(n => todoRow(n)).join("")}</div>` : `<div class="empty small">Nenhuma tarefa com prazo ${isTom ? "amanhã" : "neste dia"}.</div>`}
    ${carry.length ? `<div class="todo-g">Trazer para ${isTom ? "amanhã" : fmtShort(d)}</div><div class="todos">${carry.map(n => todoRow(n, `<button class="btn sm ghost mv" data-a="toDay" data-id="${n.id}" data-d="${d}" aria-label="Mover para ${isTom ? "amanhã" : fmtShort(d)}">→ ${isTom ? "amanhã" : fmtShort(d).split(" ")[0]}</button>`)).join("")}</div><p class="small muted" style="margin:0">Atrasadas, de hoje e de prioridade alta ou média sem prazo.</p>` : ""}</section>`;
}
Object.assign(A, {
  agSub(el) { state.agSub = el.dataset.v; if (el.dataset.v === "amanha") state.planDay = null; render(); },
  planNav(el) { const n = addDays(planDay(), +el.dataset.v); state.planDay = n > today() ? n : null; render(); },
  planAt(el) { state.pqTime = el.dataset.h; const s = $("#pq-s"); if (s) { s.value = el.dataset.h; const e = $("#pq-e"); if (e) e.value = ""; } const t = $("#pq-t"); if (t) { t.scrollIntoView({ block: "center", behavior: "smooth" }); t.focus(); } },
  pqSug(el) {
    const x = planSuggestions()[+el.dataset.i]; if (!x) return; const f = $('form[data-form="planQuick"]'); if (!f) return;
    const E = f.elements; E.title.value = x.t; E.color.value = x.c; state.pqColor = x.c;
    if (E.time.value && x.min) E.end.value = minHm(hmMin(E.time.value) + x.min);
    if (!E.time.value) E.time.focus(); else E.title.focus();
  },
  copyToday(el) {
    const d = addDays(today(), 1); let n = 0;
    for (const o of occurrences(today(), today())) { if ((o.ev.repeat || "none") !== "none") continue; if (occurrences(d, d).some(x => norm(x.ev.title) === norm(o.ev.title) && x.ev.time === o.ev.time)) continue; const id = uid(); put("events", id, { ...clone(o.ev), id, date: d, done: {}, createdAt: Date.now() }); n++; }
    toast(n ? `${n} compromissos copiados para amanhã` : "Os compromissos de hoje já estão em amanhã.");
  },
  planTomorrow() { state.tab = "agenda"; state.agSub = "amanha"; state.planDay = null; try { history.replaceState(null, "", "#amanha"); } catch {} render(); window.scrollTo(0, 0); }
});
Object.assign(FORMS, {
  planQuick(f, fd) {
    const title = String(fd.get("title") || "").trim(); if (!title) return;
    const time = String(fd.get("time") || ""), end = time ? String(fd.get("end") || "") : "", d = planDay(), id = uid();
    put("events", id, { id, title, date: d, time, end: end && end > time ? end : "", repeat: "none", until: "", remind: time ? String(fd.get("remind") ?? "") : "", notes: "", color: fd.get("color") || "teal", done: {}, createdAt: Date.now() });
    state.pqTime = end && end > time ? end : ""; state.pqColor = "teal";
    renderKeep("pq-t"); toast(`Adicionado ${time ? "às " + time : "(dia todo)"}`);
  }
});
