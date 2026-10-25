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
  const [y, m] = (state.agMonth || today().slice(0, 7)).split("-").map(Number), month = `${y}-${pad(m)}`;
  const sel = state.agDay || today();
  const first = new Date(y, m - 1, 1), start = addDays(ymd(first), -((first.getDay() + 6) % 7)), end = addDays(start, 41);
  const occ = occurrences(start, end), byDay = {};
  for (const o of occ) (byDay[o.date] ||= []).push(o);
  let h = `<div class="sec-head"><h1 class="h-sec">Agenda</h1><button class="btn" data-a="newEvent" data-d="${sel}">+ Compromisso</button></div>`;
  h += `<div class="row"><button class="icon-btn" data-a="agNav" data-v="-1" aria-label="Mês anterior">‹</button><h2 class="grow" style="text-align:center;font-family:var(--f-display);font-size:22px;text-transform:uppercase">${MES[m - 1]} ${y}</h2><button class="btn sm ghost" data-a="agToday">Hoje</button><button class="icon-btn" data-a="agNav" data-v="1" aria-label="Próximo mês">›</button></div>`;
  h += `<div class="cal agcal">${["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map(d => `<span class="h">${d}</span>`).join("")}`;
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i); if (i >= 35 && d.slice(0, 7) !== month) break;
    const list = byDay[d] || [];
    h += `<button class="${d.slice(0, 7) !== month ? "out" : ""} ${d === today() ? "today" : ""} ${d === sel ? "sel" : ""}" data-a="agDay" data-v="${d}" aria-label="${fmtDay(d)}${list.length ? ", " + list.length + " compromissos" : ""}"><span>${parseYmd(d).getDate()}</span><small class="evdots">${list.slice(0, 4).map(o => `<i style="background:var(--${o.ev.color || "teal"})"></i>`).join("")}</small></button>`;
  }
  h += `</div>`;
  const dayList = occurrences(sel, sel);
  h += `<section class="sec"><div class="sec-head"><span class="eyebrow">${sel === today() ? "Hoje · " : ""}${fmtDay(sel)}</span><button class="link" data-a="newEvent" data-d="${sel}">adicionar neste dia</button></div>${dayList.length ? `<div class="list">${dayList.map(o => occRow(o)).join("")}</div>` : `<div class="empty">Nada marcado neste dia.</div>`}</section>`;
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

/* ---------- Notas avulsas ---------- */
const NOTE_TONES = ["amber", "blue", "green", "pink", "violet", "slate"];
const notesSorted = () => Object.values(S.notes || {}).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
function noteBody(n, max = 12) {
  return (n.text || "").split("\n").slice(0, max).map((l, i) => {
    const m = l.match(/^\s*(?:[-*]\s*)?\[( |x|X)\]\s*(.*)$/);
    if (m) return `<button class="nchk ${m[1] !== " " ? "on" : ""}" data-a="noteTick" data-id="${n.id}" data-l="${i}" aria-pressed="${m[1] !== " "}"><i></i><span>${esc(m[2])}</span></button>`;
    return l.trim() ? `<p>${esc(l)}</p>` : `<p class="gap"></p>`;
  }).join("") + ((n.text || "").split("\n").length > max ? `<p class="muted">…</p>` : "");
}
function noteCard(n) {
  return `<article class="note-card" style="--tone:var(--${n.color || "amber"});--tone-soft:var(--${n.color || "amber"}-soft)">
    <div class="note-head">${n.title ? `<b>${esc(n.title)}</b>` : ""}<span class="grow"></span><button class="x pin ${n.pinned ? "on" : ""}" data-a="notePin" data-id="${n.id}" aria-pressed="${!!n.pinned}" aria-label="${n.pinned ? "Desafixar" : "Fixar"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/></svg></button></div>
    <div class="note-body">${noteBody(n)}</div>
    <button class="note-edit small muted" data-a="editNote" data-id="${n.id}">Editado ${fmtShort(ymd(new Date(n.updatedAt || Date.now())))} · editar</button></article>`;
}
function quickNote(where) {
  return `<form data-form="note" class="quick-note"><textarea id="qn-${where}" name="text" placeholder="Anotar algo… (use [ ] no início da linha para virar checklist)" rows="2"></textarea><button class="btn" type="submit">Salvar nota</button></form>`;
}
VIEWS.notas = function viewNotas() {
  const q = norm(state.noteQ || ""), all = notesSorted(), list = q ? all.filter(n => norm(n.title + " " + n.text).includes(q)) : all;
  let h = `<div class="sec-head"><h1 class="h-sec">Notas</h1></div>` + quickNote("notas");
  if (all.length > 3) h += `<input class="search" id="noteQ" data-bind-note="1" type="search" placeholder="Buscar nas notas…" value="${esc(state.noteQ || "")}">`;
  if (!all.length) return h + `<div class="empty"><b>Nenhuma nota ainda</b>Lembretes rápidos, listas de compras, ideias, pendências do plantão. Fixe as importantes e elas aparecem na tela Hoje.</div>`;
  const pinned = list.filter(n => n.pinned), rest = list.filter(n => !n.pinned);
  if (pinned.length) h += `<section class="sec"><span class="eyebrow">Fixadas</span><div class="notes">${pinned.map(noteCard).join("")}</div></section>`;
  if (rest.length) h += `<section class="sec">${pinned.length ? `<span class="eyebrow">Outras</span>` : ""}<div class="notes">${rest.map(noteCard).join("")}</div></section>`;
  if (!list.length) h += `<div class="empty">Nada encontrado para “${esc(state.noteQ)}”.</div>`;
  return h;
};
Object.assign(A, {
  notePin(el) { const n = clone(S.notes[el.dataset.id]); n.pinned = !n.pinned; put("notes", n.id, n); },
  noteTick(el) {
    const n = clone(S.notes[el.dataset.id]), lines = n.text.split("\n"), i = +el.dataset.l;
    lines[i] = lines[i].replace(/\[( |x|X)\]/, m => m === "[ ]" ? "[x]" : "[ ]"); n.text = lines.join("\n"); n.updatedAt = Date.now(); put("notes", n.id, n);
  },
  editNote(el) {
    const n = S.notes[el.dataset.id]; if (!n) return;
    openSheet("Nota", `<form data-form="noteEdit" data-id="${n.id}"><label class="field"><span>Título (opcional)</span><input id="n-t" name="title" value="${esc(n.title || "")}"></label>
      <label class="field"><span>Texto</span><textarea id="n-x" name="text" style="min-height:220px">${esc(n.text || "")}</textarea></label>
      <div class="field"><span>Cor</span><div class="swatches">${NOTE_TONES.map(t => `<label><input type="radio" name="color" value="${t}" ${t === (n.color || "amber") ? "checked" : ""}><i style="background:var(--${t})"></i></label>`).join("")}</div></div>
      <label class="row small"><input type="checkbox" id="n-p" name="pinned" ${n.pinned ? "checked" : ""}> Fixar (aparece na tela Hoje)</label>
      <button class="btn big" type="submit">Salvar</button><button class="btn danger" type="button" data-a="delNote" data-id="${n.id}">Excluir nota</button></form>`, `var(--${n.color || "amber"})`);
  },
  delNote(el) { if (!armed(el)) return; del("notes", el.dataset.id); closeSheet(); }
});
Object.assign(FORMS, {
  note(f, fd) {
    const text = String(fd.get("text") || "").trim(); if (!text) return;
    const lines = text.split("\n"), title = lines.length > 1 && lines[0].length <= 60 && !/^\s*(?:[-*]\s*)?\[/.test(lines[0]) ? lines[0] : "";
    const id = uid(); put("notes", id, { id, title, text: title ? lines.slice(1).join("\n").trim() : text, pinned: state.tab === "hoje", color: "amber", createdAt: Date.now(), updatedAt: Date.now() });
    f.reset(); toast(state.tab === "hoje" ? "Nota fixada na tela Hoje" : "Nota salva");
  },
  noteEdit(f, fd) {
    const n = clone(S.notes[f.dataset.id]); if (!n) return closeSheet();
    Object.assign(n, { title: String(fd.get("title") || "").trim(), text: String(fd.get("text") || ""), color: fd.get("color") || "amber", pinned: !!fd.get("pinned"), updatedAt: Date.now() });
    put("notes", n.id, n); closeSheet();
  }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset && t.dataset.bindNote) { state.noteQ = t.value; const pos = t.selectionStart; renderDeferred = false; render(); const n = $("#noteQ"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } }
});
