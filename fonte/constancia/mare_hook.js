
/* Constância: publica um resumo das noites (mesma origem) para o app de metas ler */
function constanciaSync() {
  try {
    const list = loadSessions().filter(s => s.mode === 'night' && !s.example).map(statsOf).filter(n => n.tst >= 60)
      .map(n => ({ id: n.sess.id, start: n.sess.start, end: n.sess.end, tst: Math.round(n.tst), eff: Math.round(n.eff * 1000) / 1000, kss: n.sess.kss || null, latency: n.latency == null ? null : Math.round(n.latency), D: Math.round(n.D), R: Math.round(n.R), waso: Math.round(n.waso) }));
    localStorage.setItem('mare.summary.v1', JSON.stringify(list));
  } catch (e) {}
}
{ const orig = saveSession; saveSession = function (s) { orig(s); setTimeout(constanciaSync, 0); }; }
document.addEventListener('visibilitychange', () => { if (document.hidden) constanciaSync(); });
setTimeout(constanciaSync, 300);
