/* ---------- Computador: menu lateral fixo, atalhos de teclado ---------- */
const isWide = () => { try { return matchMedia("(min-width: 1000px)").matches; } catch { return false; } };
try { if (lsGet("constancia.railMini", false)) document.body.classList.add("rail-mini"); } catch {}
Object.assign(A, {
  railToggle() {
    if (isWide()) { const on = !document.body.classList.contains("rail-mini"); document.body.classList.toggle("rail-mini", on); lsSet("constancia.railMini", on); return; }
    railOpen(!document.body.classList.contains("rail-open"));
  },
  shortcuts() {
    const k = (a, b) => `<div class="kb"><kbd>${a}</kbd><span>${b}</span></div>`;
    openSheet("Atalhos de teclado", `<div class="kbs">${k("1 – 9", "Hoje, Metas, Foco, Treino, Dieta, Sono, Agenda, Notas, Progresso")}${k("N", "Nova nota ou tarefa")}${k("C", "Novo compromisso")}${k("A", "Planejar amanhã")}${k("T", "Registrar cardio")}${k("P", "Pacientes")}${k("/", "Buscar nas notas")}${k("Esc", "Fechar janela")}${k("Ctrl + Enter", "Salvar a nota que está digitando")}${k("?", "Mostrar esta lista")}</div><p class="small muted" style="margin:0">Os atalhos funcionam quando você não está digitando em um campo.</p>`, "var(--slate)");
  }
});
const KEY_TABS = ["hoje", "metas", "foco", "treino", "dieta", "sono", "agenda", "notas", "progresso"];
document.addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const t = e.target; if (t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
  if (!$("#sheet").hidden) return;
  const go = (tab, after) => { A.tab({ dataset: { to: tab } }); if (after) setTimeout(after, 30); };
  const k = e.key;
  if (/^[1-9]$/.test(k)) { e.preventDefault(); go(KEY_TABS[+k - 1]); return; }
  switch (k.toLowerCase()) {
    case "n": e.preventDefault(); go("notas", () => $("#qn-notas")?.focus()); break;
    case "c": e.preventDefault(); A.newEvent({ dataset: { d: state.tab === "agenda" && state.agSub === "amanha" ? planDay() : state.agDay || today() } }); break;
    case "a": e.preventDefault(); A.planTomorrow(); break;
    case "t": e.preventDefault(); A.logCardio({ dataset: {} }); break;
    case "p": e.preventDefault(); go("pacientes"); break;
    case "/": e.preventDefault(); go("notas", () => $("#noteQ")?.focus()); break;
    case "?": e.preventDefault(); A.shortcuts(); break;
  }
});
