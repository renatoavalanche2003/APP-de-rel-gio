/* ---------- alertas: som, vibração, notificação do sistema, aviso na tela ---------- */
let AC = null;
function audioUnlock() { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch {} }
document.addEventListener("pointerdown", () => { if (AC && AC.state === "suspended") try { AC.resume(); } catch {} }, { passive: true });
function chime(kind = "fim") {
  try {
    if (!AC) return; const t0 = AC.currentTime + 0.02;
    const notes = kind === "pausa" ? [659.25, 523.25] : kind === "lembrete" ? [880, 1046.5, 880, 1046.5] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((fq, i) => {
      const o = AC.createOscillator(), g = AC.createGain(), t = t0 + i * 0.22;
      o.type = "sine"; o.frequency.value = fq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.55);
    });
  } catch {}
}
function buzz(p = [220, 120, 220]) { try { navigator.vibrate && navigator.vibrate(p); } catch {} }
const canNotify = () => { try { return "Notification" in window && Notification.permission === "granted"; } catch { return false; } };
function notify(title, body) {
  if (!canNotify()) return;
  const opts = { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: title + body };
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(r => { if (r) r.showNotification(title, opts); else new Notification(title, opts); }).catch(() => { try { new Notification(title, opts); } catch {} });
    else new Notification(title, opts);
  } catch {}
}
async function askNotify() {
  try {
    if (!("Notification" in window)) { toast("Este navegador não mostra notificações. Os avisos aparecem dentro do app."); return "unsupported"; }
    const r = await Notification.requestPermission();
    toast(r === "granted" ? "Notificações ativadas neste aparelho." : "Notificações não liberadas. Os avisos continuam aparecendo dentro do app.");
    render(); return r;
  } catch { toast("Notificações não liberadas aqui. Os avisos continuam aparecendo dentro do app."); return "denied"; }
}
const notifyState = () => { try { return "Notification" in window ? Notification.permission : "unsupported"; } catch { return "unsupported"; } };
function showAlert(title, body, tone = "var(--teal)", actions = "", ttl = 0) {
  const box = $("#alerts"); if (!box) return;
  const id = "al" + uid();
  box.insertAdjacentHTML("beforeend", `<div class="alert" id="${id}" style="--tone:${tone}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0"/></svg><div class="grow"><b>${esc(title)}</b>${body ? `<div class="small">${esc(body)}</div>` : ""}</div>${actions}<button class="btn sm" data-a="closeAlert" data-id="${id}">OK</button></div>`);
  if (ttl) setTimeout(() => document.getElementById(id)?.remove(), ttl);
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); }
    else if (!on && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch {}
}
Object.assign(A, {
  closeAlert(el) { document.getElementById(el.dataset.id)?.remove(); },
  askNotify() { askNotify(); }
});
/* salvar arquivo (.ics, backup): no Claude usa o recurso de download; fora dele, link direto */
async function saveTextFile(filename, text, mime) {
  try {
    const dl = window.claude && typeof window.claude.use === "function" ? await window.claude.use("downloads") : null;
    if (dl) { await dl.save({ filename, data: new Blob([text], { type: mime }) }); return true; }
  } catch (e) { if (e && e.code && e.code !== "cancelled" && e.code !== "declined") toast("Não foi possível baixar o arquivo aqui."); return false; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = filename;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return true;
}
