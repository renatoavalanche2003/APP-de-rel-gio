/* ---------- Notas e tarefas: prioridade, prazo, etiqueta, concluir ---------- */
const NOTE_TONES = ["amber", "blue", "green", "pink", "violet", "slate"];
const PRIO = { 3: { l: "Alta", t: "red" }, 2: { l: "Média", t: "amber" }, 1: { l: "Baixa", t: "blue" }, 0: { l: "Sem prioridade", t: "slate" } };
const nPrio = n => Math.max(0, Math.min(3, Math.round(num(n && n.prio))));
const notesAll = () => Object.values(S.notes || {});
const notesSorted = () => notesAll().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
const pending = () => notesAll().filter(n => !n.done);
const CHK_RE = /^\s*(?:[-*]\s*)?\[( |x|X)\]/;
const firstLine = n => (n.text || "").split("\n").find(x => x.trim()) || "";
const headIsBody = n => !n.title && !CHK_RE.test(firstLine(n)); // sem título: a 1ª linha vira o título
function noteHeadline(n) { if (n.title) return n.title; const l = (n.text || "").split("\n").find(x => x.trim()) || ""; return l.replace(/^\s*(?:[-*]\s*)?\[( |x|X)\]\s*/, ""); }
function dueInfo(n) {
  if (!n.due) return null;
  const t = today(), d = n.due, k = Math.round((parseYmd(d) - parseYmd(t)) / 864e5);
  if (k < 0 && !n.done) return { cls: "late", l: k === -1 ? "atrasada · ontem" : `atrasada · ${-k} dias` };
  if (k === 0) return { cls: "today", l: "hoje" };
  if (k === 1) return { cls: "soon", l: "amanhã" };
  if (k > 1 && k < 7) return { cls: "", l: DOW_LONG[parseYmd(d).getDay()] };
  return { cls: k < 0 ? "" : "", l: fmtShort(d) };
}
function checkProgress(n) { const ls = (n.text || "").split("\n").map(l => l.match(/^\s*(?:[-*]\s*)?\[( |x|X)\]/)).filter(Boolean); return ls.length ? { done: ls.filter(m => m[1] !== " ").length, total: ls.length } : null; }
const prioRank = n => nPrio(n) * 10 + (n.due && n.due < today() ? 5 : n.due === today() ? 3 : 0);
const byUrgency = (a, b) => (a.due && a.due <= today() ? 0 : 1) - (b.due && b.due <= today() ? 0 : 1) || nPrio(b) - nPrio(a) || (a.due || "9999").localeCompare(b.due || "9999") || (b.updatedAt || 0) - (a.updatedAt || 0);
function allTags() { const s = new Map(); for (const n of notesAll()) if (n.tag) s.set(norm(n.tag), n.tag); return [...s.values()].sort((a, b) => a.localeCompare(b, "pt")); }

/* atalhos ao digitar: !!! alta · !! média · ! baixa · #etiqueta · @hoje · @amanhã · @25/12 · @sexta */
function parseQuick(raw) {
  let text = " " + raw + " ", prio = null, due = null, tag = null;
  const take = re => { const m = text.match(re); if (m) text = text.replace(m[0], " "); return m; };
  let m;
  if ((m = take(/\s(!!!|!alta|!urgente)(?=\s)/i))) prio = 3; else if ((m = take(/\s(!!|!m[eé]dia)(?=\s)/i))) prio = 2; else if ((m = take(/\s(!|!baixa)(?=\s)/i))) prio = 1;
  if ((m = take(/\s#([\p{L}\p{N}_-]{1,30})(?=\s)/u))) tag = m[1];
  if ((m = take(/\s@(hoje|amanh[ãa]|depois de amanh[ãa]|seg|ter|qua|qui|sex|s[áa]b|dom|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)(?=\s)/i))) {
    const v = norm(m[1]), t = today();
    if (v === "hoje") due = t; else if (v.startsWith("amanh")) due = addDays(t, 1); else if (v.startsWith("depois")) due = addDays(t, 2);
    else if (/^\d/.test(v)) { const [d, mo, y] = v.split("/").map(Number); let yy = y ? (y < 100 ? 2000 + y : y) : parseYmd(t).getFullYear(); let cand = `${yy}-${pad(mo)}-${pad(d)}`; if (!y && (parseYmd(t) - parseYmd(cand)) / 864e5 > 60) cand = `${yy + 1}-${pad(mo)}-${pad(d)}`; due = cand; }
    else { const idx = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"].indexOf(v.slice(0, 3)); if (idx >= 0) { let d = addDays(t, 1); while (parseYmd(d).getDay() !== idx) d = addDays(d, 1); due = d; } }
  }
  return { text: text.replace(/[ \t]{2,}/g, " ").replace(/ ?\n ?/g, "\n").trim(), prio, due, tag };
}
function dueFromField(v, date) { if (date) return date; if (v === "hoje") return today(); if (v === "amanha") return addDays(today(), 1); return /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : ""; }

/* ---- peças visuais ---- */
const prioChip = n => nPrio(n) ? `<span class="pchip" style="--p:var(--${PRIO[nPrio(n)].t})">${PRIO[nPrio(n)].l}</span>` : "";
const dueChip = n => { const d = dueInfo(n); return d ? `<span class="dchip ${d.cls}">${esc(d.l)}</span>` : ""; };
const tagChip = n => n.tag ? `<button class="tchip" data-a="noteTag" data-v="${esc(n.tag)}">#${esc(n.tag)}</button>` : "";
function noteBody(n, max = 12) {
  const lines = (n.text || "").split("\n"); let skipFirst = headIsBody(n);
  return lines.slice(0, max).map((l, i) => {
    if (skipFirst && l.trim()) { skipFirst = false; return ""; }
    const m = l.match(/^\s*(?:[-*]\s*)?\[( |x|X)\]\s*(.*)$/);
    if (m) return `<button class="nchk ${m[1] !== " " ? "on" : ""}" data-a="noteTick" data-id="${n.id}" data-l="${i}" aria-pressed="${m[1] !== " "}"><i></i><span>${esc(m[2])}</span></button>`;
    return l.trim() ? `<p>${esc(l)}</p>` : `<p class="gap"></p>`;
  }).join("") + (lines.length > max ? `<p class="muted">…</p>` : "");
}
function noteCard(n) {
  const p = nPrio(n), cp = checkProgress(n), body = noteBody(n);
  return `<article class="note-card ${n.done ? "done" : ""}" style="--tone:var(--${n.color || "amber"});--tone-soft:var(--${n.color || "amber"}-soft);--p:var(--${PRIO[p].t})" data-prio="${p}">
    <div class="note-head"><button class="ncheck" data-a="noteDone" data-id="${n.id}" aria-pressed="${!!n.done}" aria-label="${n.done ? "Reabrir" : "Concluir"}"></button><b class="grow">${n.title || headIsBody(n) ? esc(noteHeadline(n)) : ""}</b><button class="x pin ${n.pinned ? "on" : ""}" data-a="notePin" data-id="${n.id}" aria-pressed="${!!n.pinned}" aria-label="${n.pinned ? "Desafixar" : "Fixar"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/></svg></button></div>
    ${body.replace(/<p class="gap"><\/p>/g, "").trim() ? `<div class="note-body">${body}</div>` : ""}
    <div class="note-meta">${prioChip(n)}${dueChip(n)}${tagChip(n)}${cp ? `<span class="cchip">${cp.done}/${cp.total}</span>` : ""}<span class="grow"></span><button class="note-edit" data-a="editNote" data-id="${n.id}">Editar</button></div></article>`;
}
function todoRow(n, extra = "") {
  const p = nPrio(n), cp = checkProgress(n);
  return `<div class="todo ${n.done ? "done" : ""}" style="--p:var(--${PRIO[p].t})" data-prio="${p}"><button class="ncheck" data-a="noteDone" data-id="${n.id}" aria-pressed="${!!n.done}" aria-label="${n.done ? "Reabrir" : "Concluir"}"></button>
    <button class="todo-main" data-a="editNote" data-id="${n.id}"><span class="todo-t">${esc(noteHeadline(n)) || "(sem texto)"}</span><span class="todo-m">${prioChip(n)}${dueChip(n)}${n.tag ? `<span class="tchip">#${esc(n.tag)}</span>` : ""}${cp ? `<span class="cchip">${cp.done}/${cp.total}</span>` : ""}</span></button>${extra}</div>`;
}
const prioRadios = (name, cur, id) => `<div class="prio-pick" role="radiogroup" aria-label="Prioridade">${[3, 2, 1, 0].map(k => `<label style="--p:var(--${PRIO[k].t})"><input type="radio" name="${name}" value="${k}" ${k === cur ? "checked" : ""} id="${id}-${k}"><span>${k ? PRIO[k].l : "Sem"}</span></label>`).join("")}</div>`;
const dueRadios = (cur, id) => `<div class="due-pick" role="radiogroup" aria-label="Prazo">${[["", "Sem prazo"], ["hoje", "Hoje"], ["amanha", "Amanhã"]].map(([v, l]) => `<label><input type="radio" name="due" value="${v}" ${v === cur ? "checked" : ""} id="${id}-d${v || "x"}"><span>${l}</span></label>`).join("")}<input type="date" name="dueDate" id="${id}-dd" aria-label="Outra data"></div>`;
function quickNote(where, opts = {}) {
  const id = "qn-" + where;
  return `<form data-form="note" class="quick-note" data-keep="${id}"><textarea id="${id}" name="text" placeholder="Nova nota ou tarefa… (linhas com [ ] viram checklist)" rows="2"></textarea>
    <div class="qn-opts">${prioRadios("prio", opts.prio ?? 0, id)}${dueRadios(opts.due ?? "", id)}<input class="search tag-in" name="tag" list="tagList" placeholder="#etiqueta" id="${id}-tag" aria-label="Etiqueta"><button class="btn" type="submit">Salvar</button></div>
    <datalist id="tagList">${allTags().map(t => `<option value="${esc(t)}">`).join("")}</datalist>
    <p class="small muted hint">Atalhos ao digitar: <b>!!!</b> alta · <b>!!</b> média · <b>!</b> baixa · <b>#etiqueta</b> · <b>@hoje</b> · <b>@amanhã</b> · <b>@sexta</b> · <b>@25/12</b></p></form>`;
}
function quickTask(where, dueDefault = "") {
  const id = "qt-" + where;
  return `<form data-form="note" class="quick-task" data-keep="${id}"><input id="${id}" name="text" class="search" placeholder="Adicionar tarefa…  (!!! #etiqueta @sexta)" autocomplete="off">
    <select name="prio" id="${id}-p" aria-label="Prioridade">${[0, 1, 2, 3].map(k => `<option value="${k}">${k ? PRIO[k].l : "Prioridade"}</option>`).join("")}</select>
    <select name="due" id="${id}-d" aria-label="Prazo"><option value="" ${!dueDefault ? "selected" : ""}>Sem prazo</option><option value="hoje" ${dueDefault === "hoje" ? "selected" : ""}>Hoje</option><option value="amanha" ${dueDefault === "amanha" ? "selected" : ""}>Amanhã</option>${/^\d{4}/.test(dueDefault) ? `<option value="${dueDefault}" selected>${fmtShort(dueDefault)}</option>` : ""}</select>
    <button class="btn" type="submit" aria-label="Adicionar tarefa">+</button></form>`;
}
/* painel compacto de tarefas (Agenda, Hoje, Planejar amanhã) */
function todoPanel(where) {
  const f = (state.todoF ||= { [where]: "tudo" })[where] || "tudo", t = today();
  let list = pending();
  if (f === "hoje") list = list.filter(n => n.due && n.due <= t);
  else if (f === "alta") list = list.filter(n => nPrio(n) === 3);
  else if (f === "semana") list = list.filter(n => n.due && n.due <= addDays(t, 7));
  list.sort(byUrgency);
  const late = list.filter(n => n.due && n.due < t), rest = list.filter(n => !(n.due && n.due < t));
  const doneToday = notesAll().filter(n => n.done && n.doneAt && ymd(new Date(n.doneAt)) === t);
  const counts = { tudo: pending().length, hoje: pending().filter(n => n.due && n.due <= t).length, semana: pending().filter(n => n.due && n.due <= addDays(t, 7)).length, alta: pending().filter(n => nPrio(n) === 3).length };
  return `<section class="todo-panel" style="--tone:var(--amber);--tone-soft:var(--amber-soft)"><div class="sec-head"><h2 class="h-sec">Para fazer</h2><button class="link" data-a="tab" data-to="notas">todas as notas</button></div>
    ${quickTask(where, where === "hoje" ? "hoje" : "")}
    <div class="chips sm">${[["tudo", "Tudo"], ["hoje", "Até hoje"], ["semana", "7 dias"], ["alta", "Alta"]].map(([k, l]) => `<button class="chipbtn" data-a="todoFilter" data-w="${where}" data-v="${k}" aria-pressed="${k === f}" style="--c:var(--amber);--c-soft:var(--amber-soft)">${l} <small>${counts[k]}</small></button>`).join("")}</div>
    ${list.length ? `<div class="todos">${late.length ? `<div class="todo-g late">Atrasadas</div>${late.map(n => todoRow(n)).join("")}${rest.length ? `<div class="todo-g">Demais</div>` : ""}` : ""}${rest.slice(0, 40).map(n => todoRow(n)).join("")}</div>` : `<div class="empty small">${f === "tudo" ? "Nada pendente. Use o campo acima para anotar o que precisa fazer." : "Nada aqui."}</div>`}
    ${doneToday.length ? `<details class="done-today"><summary class="small muted">Concluídas hoje (${doneToday.length})</summary><div class="todos">${doneToday.map(n => todoRow(n)).join("")}</div></details>` : ""}</section>`;
}

/* ---- tela Notas ---- */
VIEWS.notas = function viewNotas() {
  const F = (state.notesF ||= { show: "pend", sort: "prio", tag: "", q: "" });
  const q = norm(F.q), all = notesAll();
  let list = all.filter(n => F.show === "all" ? true : F.show === "done" ? n.done : !n.done);
  if (F.tag) list = list.filter(n => norm(n.tag) === norm(F.tag));
  if (q) list = list.filter(n => norm(`${n.title} ${n.text} ${n.tag}`).includes(q));
  let h = `<div class="sec-head"><h1 class="h-sec">Notas</h1><span class="small muted">${pending().length} pendentes · ${all.filter(n => n.done).length} concluídas</span></div>` + quickNote("notas");
  const tags = allTags();
  h += `<div class="notes-bar">${seg("s", { pend: "Pendentes", done: "Concluídas", all: "Todas" }, F.show, "notesShow")}
    <label class="field inline"><span>Ordenar</span><select id="notesSort" data-notes="sort"><option value="prio" ${F.sort === "prio" ? "selected" : ""}>Prioridade</option><option value="due" ${F.sort === "due" ? "selected" : ""}>Prazo</option><option value="recent" ${F.sort === "recent" ? "selected" : ""}>Recentes</option></select></label>
    <input class="search" id="noteQ" data-bind-note="1" type="search" placeholder="Buscar…" value="${esc(F.q)}" aria-label="Buscar nas notas"></div>`;
  if (tags.length) h += `<div class="chips sm">${["", ...tags].map(t => `<button class="chipbtn" data-a="noteTag" data-v="${esc(t)}" aria-pressed="${norm(t) === norm(F.tag)}" style="--c:var(--amber);--c-soft:var(--amber-soft)">${t ? "#" + esc(t) : "Todas as etiquetas"}</button>`).join("")}</div>`;
  if (!all.length) return h + `<div class="empty"><b>Nenhuma nota ainda</b>Pendências do plantão, lista de compras, ideias, coisas para estudar. Dê prioridade e prazo às tarefas: as atrasadas e as de hoje aparecem na tela Hoje e ao lado da Agenda.</div>`;
  if (!list.length) return h + `<div class="empty">Nada encontrado${F.q ? ` para “${esc(F.q)}”` : ""}.</div>`;
  const groups = [];
  if (F.show === "done") groups.push(["Concluídas", list.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))]);
  else if (F.sort === "recent") groups.push(["", list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))]);
  else {
    const pins = list.filter(n => n.pinned && !n.done), rest = list.filter(n => !(n.pinned && !n.done));
    if (pins.length) groups.push(["Fixadas", pins.sort(byUrgency)]);
    if (F.sort === "prio") for (const k of [3, 2, 1, 0]) groups.push([k ? `Prioridade ${PRIO[k].l.toLowerCase()}` : "Sem prioridade", rest.filter(n => nPrio(n) === k).sort(byUrgency), PRIO[k].t]);
    else {
      const t = today(), w = addDays(t, 7);
      const g = [["Atrasadas", n => n.due && n.due < t && !n.done, "red"], ["Hoje", n => n.due === t, "amber"], ["Amanhã", n => n.due === addDays(t, 1), "blue"], ["Próximos 7 dias", n => n.due > addDays(t, 1) && n.due <= w], ["Mais tarde", n => n.due > w || (n.done && n.due && n.due < t)], ["Sem prazo", n => !n.due]];
      for (const [l, fn, tone] of g) groups.push([l, rest.filter(fn).sort((a, b) => (a.due || "").localeCompare(b.due || "") || nPrio(b) - nPrio(a)), tone]);
    }
  }
  for (const [label, items, tone] of groups) if (items.length) h += `<section class="sec">${label ? `<span class="eyebrow" ${tone ? `style="color:var(--${tone})"` : ""}>${label} · ${items.length}</span>` : ""}<div class="notes">${items.map(noteCard).join("")}</div></section>`;
  if (F.show === "done") h += `<button class="btn danger" data-a="clearDone">Apagar todas as concluídas</button>`;
  return h;
};
function noteForm(n) {
  return `<form data-form="noteEdit" data-id="${n.id}"><label class="field"><span>Título (opcional)</span><input id="n-t" name="title" value="${esc(n.title || "")}"></label>
    <label class="field"><span>Texto</span><textarea id="n-x" name="text" style="min-height:180px">${esc(n.text || "")}</textarea></label>
    <div class="field"><span>Prioridade</span>${prioRadios("prio", nPrio(n), "ne")}</div>
    <div class="fields"><label class="field"><span>Prazo</span><input id="n-due" type="date" name="dueDate" value="${esc(n.due || "")}"></label><label class="field"><span>Etiqueta</span><input id="n-tag" name="tag" list="tagList2" value="${esc(n.tag || "")}" placeholder="plantão, estudo, casa…"></label></div>
    <div class="row"><button class="btn sm ghost" type="button" data-a="setDue" data-v="hoje">Hoje</button><button class="btn sm ghost" type="button" data-a="setDue" data-v="amanha">Amanhã</button><button class="btn sm ghost" type="button" data-a="setDue" data-v="semana">Próx. semana</button><button class="btn sm ghost" type="button" data-a="setDue" data-v="">Sem prazo</button></div>
    <datalist id="tagList2">${allTags().map(t => `<option value="${esc(t)}">`).join("")}</datalist>
    <div class="field"><span>Cor</span><div class="swatches">${NOTE_TONES.map(t => `<label><input type="radio" name="color" value="${t}" ${t === (n.color || "amber") ? "checked" : ""}><i style="background:var(--${t})"></i></label>`).join("")}</div></div>
    <div class="row small"><label class="row"><input type="checkbox" id="n-p" name="pinned" ${n.pinned ? "checked" : ""}> Fixar no topo</label><label class="row"><input type="checkbox" id="n-d" name="done" ${n.done ? "checked" : ""}> Concluída</label></div>
    <button class="btn big" type="submit">Salvar</button><button class="btn danger" type="button" data-a="delNote" data-id="${n.id}">Excluir nota</button></form>`;
}
function renderKeep(id) { renderDeferred = false; render(); const el = id && document.getElementById(id); if (el) { el.focus(); } }
Object.assign(A, {
  notePin(el) { const n = clone(S.notes[el.dataset.id]); n.pinned = !n.pinned; put("notes", n.id, n); },
  noteDone(el) { const n = clone(S.notes[el.dataset.id]); if (!n) return; n.done = !n.done; n.doneAt = n.done ? Date.now() : null; n.updatedAt = Date.now(); put("notes", n.id, n); if (n.done) toast("Concluída"); },
  noteTick(el) {
    const n = clone(S.notes[el.dataset.id]), lines = n.text.split("\n"), i = +el.dataset.l;
    lines[i] = lines[i].replace(/\[( |x|X)\]/, m => m === "[ ]" ? "[x]" : "[ ]"); n.text = lines.join("\n"); n.updatedAt = Date.now(); put("notes", n.id, n);
  },
  noteTag(el) { if (state.tab !== "notas") { state.tab = "notas"; } const F = (state.notesF ||= { show: "pend", sort: "prio", tag: "", q: "" }); F.tag = norm(F.tag) === norm(el.dataset.v) ? "" : el.dataset.v; render(); },
  notesShow(el) { (state.notesF ||= { show: "pend", sort: "prio", tag: "", q: "" }).show = el.dataset.v; render(); },
  todoFilter(el) { (state.todoF ||= {})[el.dataset.w] = el.dataset.v; render(); },
  editNote(el) { const n = S.notes[el.dataset.id]; if (n) openSheet("Nota", noteForm(n), `var(--${n.color || "amber"})`); },
  setDue(el) { const f = $('form[data-form="noteEdit"]'); if (!f) return; const v = el.dataset.v; f.dueDate.value = v === "hoje" ? today() : v === "amanha" ? addDays(today(), 1) : v === "semana" ? addDays(weekStart(today()), 7) : ""; },
  delNote(el) { if (!armed(el)) return; del("notes", el.dataset.id); closeSheet(); },
  clearDone(el) { if (!armed(el)) return; for (const n of notesAll()) if (n.done) store.del("notes", n.id); scheduleRender(); toast("Concluídas apagadas"); },
  toDay(el) { const n = clone(S.notes[el.dataset.id]); if (!n) return; n.due = el.dataset.d; n.updatedAt = Date.now(); put("notes", n.id, n); toast(`Movida para ${el.dataset.d === addDays(today(), 1) ? "amanhã" : fmtShort(el.dataset.d)}`); }
});
Object.assign(FORMS, {
  note(f, fd) {
    const raw = String(fd.get("text") || "").trim(); if (!raw) return;
    const q = parseQuick(raw);
    const prio = q.prio ?? num(fd.get("prio")), due = q.due ?? dueFromField(String(fd.get("due") || ""), String(fd.get("dueDate") || "")), tag = q.tag || String(fd.get("tag") || "").replace(/^#/, "").trim();
    const lines = q.text.split("\n"), title = lines.length > 1 && lines[0].length <= 60 && !/^\s*(?:[-*]\s*)?\[/.test(lines[0]) ? lines[0] : "";
    const id = uid(); put("notes", id, { id, title, text: title ? lines.slice(1).join("\n").trim() : q.text, prio, due, tag, done: false, pinned: false, color: "amber", createdAt: Date.now(), updatedAt: Date.now() });
    f.reset(); renderKeep(f.dataset.keep);
    toast(`Salva${prio ? " · prioridade " + PRIO[prio].l.toLowerCase() : ""}${due ? " · " + (dueInfo({ due }) || {}).l : ""}${tag ? " · #" + tag : ""}`);
  },
  noteEdit(f, fd) {
    const n = clone(S.notes[f.dataset.id]); if (!n) return closeSheet();
    const done = !!fd.get("done");
    Object.assign(n, { title: String(fd.get("title") || "").trim(), text: String(fd.get("text") || ""), color: fd.get("color") || "amber", pinned: !!fd.get("pinned"), prio: num(fd.get("prio")), due: String(fd.get("dueDate") || ""), tag: String(fd.get("tag") || "").replace(/^#/, "").trim(), doneAt: done ? (n.done ? n.doneAt : Date.now()) : null, done, updatedAt: Date.now() });
    put("notes", n.id, n); closeSheet();
  }
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset && t.dataset.bindNote) { (state.notesF ||= { show: "pend", sort: "prio", tag: "", q: "" }).q = t.value; const pos = t.selectionStart; renderDeferred = false; render(); const n = $("#noteQ"); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } }
});
document.addEventListener("change", e => { const t = e.target; if (t.dataset && t.dataset.notes) { (state.notesF ||= { show: "pend", sort: "prio", tag: "", q: "" })[t.dataset.notes] = t.value; render(); } });
/* Enter salva a tarefa (Shift+Enter quebra linha na nota) */
document.addEventListener("keydown", e => {
  const t = e.target;
  if (e.key === "Enter" && !e.shiftKey && t.tagName === "TEXTAREA" && t.closest && t.closest("form.quick-note") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); t.form.requestSubmit(); }
});
