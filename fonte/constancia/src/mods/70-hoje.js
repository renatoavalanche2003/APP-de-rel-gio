/* ---------- Hoje ---------- */
function mascotLine(key) {
  const t = today();
  if (key === "pena") { const gs = goalsActive(), mh = metasHoje(); return { big: mh == null ? "—" : Math.round(mh * 100) + "%", small: gs.length ? "metas de hoje" : "crie uma meta", pct: mh || 0 }; }
  if (key === "bolota") { const ws = weekStart(t), wd = workoutDays(ws, addDays(ws, 6)).size, wt = weekTarget(), d = getDraft(); return { big: `${wd}/${wt}`, small: d && !d.manual ? "treinando agora" : "treinos na semana", pct: wd / wt }; }
  const dd = dietDay(t), n = plan() ? dayNutri(t) : null, T = plan() ? nutriTargets(plan()) : null;
  return { big: dd ? `${dd.done}/${dd.total}` : "—", small: dd ? (T && T.kcal ? `${fmtNum(Math.round(n.kcal))} de ${fmtNum(T.kcal)} kcal` : "refeições") : "sem plano", pct: dd ? dd.pct : 0 };
}
const SAY = {
  pena: { feliz: "Metas de hoje batidas!", ok: "Bora fechar as metas?", sono: "Vamos começar o dia?" },
  bolota: { feliz: "Treino feito hoje!", ok: "Descanso também conta.", sono: "Bora mexer o corpo?" },
  broto: { feliz: "Dieta em dia!", ok: "Uma refeição de cada vez.", sono: "Marca a primeira refeição?" }
};
function tomorrowCard() {
  const d = addDays(today(), 1), occ = occurrences(d, d), tasks = pending().filter(n => n.due === d), hr = new Date().getHours();
  if (hr < 16 && !occ.length && !tasks.length) return "";
  const first = occ.find(o => o.ev.time);
  const parts = []; if (occ.length) parts.push(`${occ.length} ${occ.length === 1 ? "compromisso" : "compromissos"}`); if (tasks.length) parts.push(`${tasks.length} ${tasks.length === 1 ? "tarefa" : "tarefas"}`);
  return `<section class="tomorrow"><div class="grow"><span class="eyebrow">Amanhã · ${fmtDay(d)}</span><div><b>${parts.length ? parts.join(" · ") : "Nada planejado ainda"}</b>${first ? ` <span class="small muted">· começa às ${first.ev.time} (${esc(first.ev.title)})</span>` : ""}</div></div><button class="btn" data-a="planTomorrow">${parts.length ? "Abrir plano" : "Planejar amanhã"}</button></section>`;
}
VIEWS.hoje = function viewHoje() {
  const t = today(), gs = goalsActive(), draft = getDraft();
  const empty = !gs.length && !Object.keys(S.workouts).length && !plan() && !Object.keys(S.events || {}).length && !Object.keys(S.notes || {}).length;
  let L = unlockCard(), R = "";
  L += `<section class="crew" aria-label="Seus mascotes">${Object.keys(MASCOTS).map(k => {
    const m = MASCOTS[k], mood = mascotMood(k), ln = mascotLine(k);
    return `<button class="mate" data-a="tab" data-to="${m.tab}" style="--tone:var(--${m.tone});--tone-soft:var(--${m.tone}-soft)"><span class="say">${SAY[k][mood]}</span>${mascotSvg(k, { mood, wear: wardrobe(k), size: 96 })}<span class="mate-name">${m.name}</span><b class="num">${ln.big}</b><span class="small muted">${ln.small}</span>${meter(ln.pct, `var(--${m.tone})`)}</button>`;
  }).join("")}</section>`;
  if (empty) {
    L += `<section class="sec"><h2 class="h-sec">Comece por aqui</h2><div class="list">
      ${onb("var(--blue)", "1", "Crie uma meta", "Horas de estudo, questões, leitura ou qualquer coisa que dê para contar.", "newGoal", "Nova meta")}
      ${onb("var(--red)", "2", "Registre um treino", "Exercícios, séries e cargas, ou um cardio com tempo, distância e pace.", "startWorkout", "Começar treino")}
      ${onb("var(--green)", "3", "Envie seu plano alimentar", "Envie o PDF do nutricionista. As refeições viram um checklist diário com calorias.", "goDietUpload", "Enviar plano")}
    </div></section>`;
  }
  if (draft) L += `<section class="live" data-tab="treino"><div class="row"><div class="grow"><span class="eyebrow">${draft.manual ? "Registro em edição" : "Treino em andamento"}</span><div><b>${esc(draft.name)}</b></div></div>${draft.manual ? "" : `<b class="num clock" data-clock="workout" style="font-size:34px"></b>`}</div><button class="btn big" style="--tone:var(--red)" data-a="tab" data-to="treino">Continuar treino</button></section>`;
  const f = getF();
  if (sessionActive(f)) L += `<section class="live" style="border-top-color:var(--violet)"><div class="row"><div class="grow"><span class="eyebrow">Foco ${f.running ? "em andamento" : "pausado"}</span><div><b>${f.goalId && S.goals[f.goalId] ? esc(S.goals[f.goalId].name) : { pomo: "Pomodoro", crono: "Cronômetro", timer: "Temporizador" }[f.mode]}</b></div></div><b class="num clock" data-focus="mini" style="font-size:34px;color:var(--violet)">${focusDisplay(f).time}</b></div><button class="btn big" style="--tone:var(--violet)" data-a="tab" data-to="foco">Abrir foco</button></section>`;
  const todayOcc = occurrences(t, t);
  L += `<section class="sec" style="--tone:var(--teal);--tone-soft:var(--teal-soft)"><div class="sec-head"><h2 class="h-sec">Agenda</h2><span class="row"><button class="btn sm soft" data-a="newEvent" data-d="${t}">+ Adicionar</button><button class="link" data-a="tab" data-to="agenda">ver tudo</button></span></div>
    ${todayOcc.length ? `<div class="list">${todayOcc.map(o => occRow(o)).join("")}</div>` : `<div class="empty">Nada marcado para hoje.</div>`}</section>`;
  L += tomorrowCard();
  L += ptHojeCard();
  R += todoPanel("hoje");
  if (gs.length) {
    R += `<section class="sec"><div class="sec-head"><h2 class="h-sec">Metas</h2><button class="link" style="--tone:var(--blue)" data-a="tab" data-to="metas">ver todas</button></div><div class="box">`;
    for (const g of gs.slice(0, 8)) {
      const p = progress(g);
      R += `<div class="mini" style="${catStyle(g.cat)}"><i class="cat-dot"></i><div class="grow"><b>${esc(g.name)}</b><div class="small muted">${fmtAmt(g, p.amt)} de ${fmtAmt(g, p.target)} · ${PERIODS[g.period].toLowerCase()}</div>${meter(p.pct, p.met ? "var(--ok)" : "var(--tone)")}</div>${g.type === "tempo" ? `<button class="icon-btn" data-a="focusGoal" data-id="${g.id}" aria-label="Foco em ${esc(g.name)}">▶</button>` : ""}<button class="icon-btn" data-a="logGoal" data-id="${g.id}" aria-label="Registrar em ${esc(g.name)}">+</button></div>`;
    }
    R += `</div></section>`;
  }
  const p = plan();
  if (p && p.meals && p.meals.length) {
    const dd2 = dayDoc(t), ms = mealsSorted(p), hm = nowHM();
    const next = ms.find(m => !dd2.meals[m.id] && (m.time || "99") >= hm) || ms.find(m => !dd2.meals[m.id]);
    const n = dayNutri(t), T = nutriTargets(p);
    R += `<section class="sec"><div class="sec-head"><h2 class="h-sec">Dieta</h2><button class="link" style="--tone:var(--green)" data-a="tab" data-to="dieta">abrir</button></div>`;
    R += `<div class="kline"><b class="num">${fmtNum(Math.round(n.kcal))}</b><span>${T.kcal ? `de ${fmtNum(T.kcal)} kcal` : "kcal"}</span><span class="grow">${meter(T.kcal ? n.kcal / T.kcal : 0, "var(--green)")}</span><span class="small muted">P ${Math.round(n.p)}${T.p ? "/" + T.p : ""} · C ${Math.round(n.c)}${T.c ? "/" + T.c : ""} · G ${Math.round(n.g)}${T.g ? "/" + T.g : ""}</span></div>`;
    R += next ? `<div class="meal next" style="--tone:var(--green)"><div class="meal-head"><span class="meal-time">${esc(next.time || "—")}</span><span class="meal-name">Próxima: ${esc(next.name)}${mealKcalChip(next)}</span></div><ul class="items">${(next.items || []).slice(0, 6).map(it => `<li>${esc(itemText(it))}</li>`).join("")}</ul><div class="meal-act"><button class="btn sm ok" data-a="mealStatus" data-id="${next.id}" data-v="ok" data-d="${t}">Cumprida</button><button class="btn sm ghost" data-a="mealSub" data-id="${next.id}" data-d="${t}">Com substituição</button></div></div>`
      : `<div class="card">Todas as refeições de hoje foram marcadas.</div>`;
    R += `</section>`;
  }
  const ws = weekStart(t);
  R += `<section class="sec"><h2 class="h-sec">Semana</h2><div class="week">`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i), dt = parseYmd(d), ad = areaDays();
    R += `<div class="${d === t ? "today" : ""}"><span>${DOW[dt.getDay()]}</span><b>${dt.getDate()}</b><span class="pips"><i class="${ad.metas.has(d) ? "b" : ""}" title="metas"></i><i class="${ad.treino.has(d) ? "r" : ""}" title="treino"></i><i class="${ad.dieta.has(d) ? "g" : ""}" title="dieta"></i></span></div>`;
  }
  R += `</div><p class="small muted" style="margin:0">Azul: registrou meta · vermelho: treinou · verde: 80% da dieta ou mais. São os dias que contam para as roupas dos mascotes.</p></section>`;
  return `<div class="cols"><div class="col">${L}</div><div class="col">${R}</div></div>`;
};
