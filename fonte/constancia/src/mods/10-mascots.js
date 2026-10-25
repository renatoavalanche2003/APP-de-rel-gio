/* ---------- mascotes (desenhos originais) e recompensas ---------- */
// Pena: corujinha das metas · Bolota: ursinho do treino · Broto: abacate da dieta
const MASCOTS = {
  pena: { name: "Pena", area: "metas", tab: "metas", tone: "blue", label: "Metas", unit: ["dia com meta registrada", "dias com meta registrada"],
    A: { hx: 60, hy: 40, hw: 62, ey: 64, edx: 14, er: 12, ny: 98, nw: 58, by: 104, sh: [26, 94] } },
  bolota: { name: "Bolota", area: "treino", tab: "treino", tone: "red", label: "Treino", unit: ["dia treinado", "dias treinados"],
    A: { hx: 60, hy: 38, hw: 60, ey: 66, edx: 14, er: 7, ny: 100, nw: 56, by: 104, sh: [24, 96] } },
  broto: { name: "Broto", area: "dieta", tab: "dieta", tone: "green", label: "Dieta", unit: ["dia de dieta cumprida", "dias de dieta cumprida"],
    A: { hx: 60, hy: 26, hw: 40, ey: 66, edx: 11, er: 7, ny: 86, nw: 50, by: 100, sh: [30, 90] } }
};
const REWARDS = {
  pena: [[1, "oculos", "Óculos de leitura"], [3, "cachecol", "Cachecol"], [7, "fones", "Fones de foco"], [14, "capelo", "Capelo de formatura"], [30, "gravata", "Gravata-borboleta"], [60, "capa", "Capa de sábia"], [100, "coroa", "Coroa"]],
  bolota: [[1, "faixa", "Faixa de suor"], [3, "bone", "Boné"], [7, "medalha", "Medalha"], [14, "escuros", "Óculos escuros"], [30, "capa", "Capa de herói"], [60, "coroa", "Coroa"], [100, "aureola", "Auréola dourada"]],
  broto: [[1, "laco", "Laço"], [3, "chef", "Chapéu de chef"], [7, "gravata", "Gravata-borboleta"], [14, "escuros", "Óculos escuros"], [30, "cachecol", "Cachecol"], [60, "coroa", "Coroa"], [100, "aureola", "Auréola dourada"]]
};
const SLOT = { oculos: "face", escuros: "face", cachecol: "neck", gravata: "neck", medalha: "neck", capa: "back", fones: "head", capelo: "head", coroa: "head", aureola: "head", faixa: "head", bone: "head", laco: "head", chef: "head" };
const SLOT_NAME = { head: "Cabeça", face: "Rosto", neck: "Pescoço", back: "Costas" };

/* dias feitos por área */
let _days = { ver: -1 };
function areaDays() {
  if (_days.ver === ver) return _days;
  const metas = new Set(), treino = new Set(), dieta = new Set();
  for (const l of Object.values(S.logs)) if (num(l.amount) > 0) metas.add(l.date);
  for (const f of Object.values(S.focus || {})) if (num(f.minutes) >= 5) metas.add(f.date);
  for (const w of Object.values(S.workouts)) treino.add(w.date);
  for (const d of Object.keys(S.days)) { const x = dietDay(d); if (x && x.pct >= 0.8) dieta.add(d); }
  _days = { ver, metas, treino, dieta };
  return _days;
}
function runOf(set) {
  let d = today(); if (!set.has(d)) d = addDays(d, -1);
  let n = 0; while (set.has(d) && n < 3000) { n++; d = addDays(d, -1); }
  return n;
}
function mascotStats(key) {
  const m = MASCOTS[key], set = areaDays()[m.area], days = set.size, rw = REWARDS[key];
  const next = rw.find(r => r[0] > days);
  const prev = [...rw].reverse().find(r => r[0] <= days);
  return { days, run: runOf(set), next, unlocked: rw.filter(r => r[0] <= days).map(r => r[1]), prevAt: prev ? prev[0] : 0 };
}
function mascotMood(key) {
  const t = today();
  if (key === "pena") { const p = metasHoje(); return p == null ? (areaDays().metas.has(t) ? "feliz" : "sono") : p >= 1 ? "feliz" : p > 0 ? "ok" : "sono"; }
  if (key === "bolota") { if (workoutDays(t, t).size) return "feliz"; return workoutDays(addDays(t, -2), t).size ? "ok" : "sono"; }
  const d = dietDay(t); return !d ? "ok" : d.pct >= 0.8 ? "feliz" : d.pct > 0 ? "ok" : "sono";
}
const prefs = () => doc("prefs") || {};
function wardrobe(key) {
  const w = (prefs().wardrobe || {})[key] || {};
  const un = mascotStats(key).unlocked; const out = {};
  for (const [slot, item] of Object.entries(w)) if (item && un.includes(item)) out[slot] = item;
  return out;
}

/* ---- desenho ---- */
function mEyes(A, mood, c) {
  const L = A.hx - A.edx, R = A.hx + A.edx, y = A.ey;
  if (mood === "feliz") return [L, R].map(x => `<path d="M${x - 6} ${y + 2}q6 -8 12 0" fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round"/>`).join("");
  if (mood === "sono") return [L, R].map(x => `<path d="M${x - 6} ${y + 1}h12" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`).join("");
  return [L, R].map(x => `<circle cx="${x}" cy="${y}" r="4.6" fill="${c}"/><circle cx="${x + 1.6}" cy="${y - 1.8}" r="1.6" fill="#fff"/>`).join("");
}
function mMouth(x, y, mood, c) {
  if (mood === "feliz") return `<path d="M${x - 7} ${y}q7 9 14 0z" fill="${c}"/><path d="M${x - 3} ${y + 4}q3 2.5 6 0" fill="#F28B8B"/>`;
  if (mood === "sono") return `<ellipse cx="${x}" cy="${y + 2}" rx="3" ry="3.4" fill="${c}"/>`;
  return `<path d="M${x - 5} ${y}q5 5 10 0" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`;
}
const zz = (x, y) => `<g fill="var(--muted)" font-family="var(--f-display)" font-weight="700"><text x="${x}" y="${y}" font-size="14">z</text><text x="${x + 9}" y="${y - 10}" font-size="10">z</text></g>`;
const sparkle = (x, y, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -7 1.8 -1.8 7 0 1.8 1.8 0 7 -1.8 1.8 -7 0 -1.8 -1.8z" fill="#F5C542"/>`;

function drawPena(mood) {
  const ink = "#1C2B4A";
  let s = `<ellipse cx="60" cy="124" rx="30" ry="4.5" fill="rgba(20,26,33,.12)"/>`;
  s += `<path d="M34 46 38 24 52 38z M86 46 82 24 68 38z" fill="#2F6FD0"/>`;
  s += `<ellipse cx="60" cy="80" rx="38" ry="42" fill="#3B82E0"/>`;
  s += `<ellipse cx="24" cy="86" rx="9" ry="20" fill="#2F6FD0" transform="rotate(14 24 86)"/><ellipse cx="96" cy="86" rx="9" ry="20" fill="#2F6FD0" transform="rotate(-14 96 86)"/>`;
  s += `<ellipse cx="60" cy="96" rx="24" ry="22" fill="#DCE8FA"/>`;
  s += `<path d="M50 92q4 4 8 0M62 92q4 4 8 0M56 101q4 4 8 0" fill="none" stroke="#A9C3EE" stroke-width="2" stroke-linecap="round"/>`;
  s += `<circle cx="46" cy="64" r="13" fill="#fff"/><circle cx="74" cy="64" r="13" fill="#fff"/>`;
  if (mood === "feliz") s += [46, 74].map(x => `<path d="M${x - 7} ${66}q7 -9 14 0" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>`).join("");
  else if (mood === "sono") s += [46, 74].map(x => `<path d="M${x - 13} ${64}a13 13 0 0 1 26 0z" fill="#3B82E0"/><path d="M${x - 8} ${66}h16" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`).join("");
  else s += [46, 74].map(x => `<circle cx="${x}" cy="66" r="6" fill="${ink}"/><circle cx="${x + 2}" cy="63.5" r="2.2" fill="#fff"/>`).join("");
  s += `<path d="M55 76 60 84 65 76z" fill="#F29A38"/>`;
  s += `<ellipse cx="50" cy="122" rx="7" ry="3.6" fill="#F29A38"/><ellipse cx="70" cy="122" rx="7" ry="3.6" fill="#F29A38"/>`;
  if (mood === "feliz") s += `<ellipse cx="32" cy="76" rx="5" ry="3" fill="#F7A8B8" opacity=".8"/><ellipse cx="88" cy="76" rx="5" ry="3" fill="#F7A8B8" opacity=".8"/>`;
  return s;
}
function drawBolota(mood) {
  const ink = "#3A1C18";
  let s = `<ellipse cx="60" cy="124" rx="30" ry="4.5" fill="rgba(20,26,33,.12)"/>`;
  s += `<circle cx="34" cy="42" r="12" fill="#D9584C"/><circle cx="86" cy="42" r="12" fill="#D9584C"/><circle cx="34" cy="42" r="6.5" fill="#F4B3A6"/><circle cx="86" cy="42" r="6.5" fill="#F4B3A6"/>`;
  s += `<ellipse cx="60" cy="80" rx="40" ry="42" fill="#E8695C"/>`;
  s += `<ellipse cx="22" cy="96" rx="8" ry="13" fill="#D9584C" transform="rotate(20 22 96)"/><ellipse cx="98" cy="96" rx="8" ry="13" fill="#D9584C" transform="rotate(-20 98 96)"/>`;
  s += `<ellipse cx="60" cy="102" rx="22" ry="17" fill="#F7CDBF"/>`;
  s += `<ellipse cx="60" cy="81" rx="14" ry="10.5" fill="#F7D9CE"/><ellipse cx="60" cy="77" rx="4.6" ry="3.4" fill="${ink}"/>`;
  s += mEyes(MASCOTS.bolota.A, mood, ink) + mMouth(60, 84, mood, ink);
  s += `<ellipse cx="44" cy="121" rx="9" ry="4.5" fill="#D9584C"/><ellipse cx="76" cy="121" rx="9" ry="4.5" fill="#D9584C"/>`;
  if (mood !== "sono") s += `<ellipse cx="36" cy="80" rx="5" ry="3" fill="#F7A8B8" opacity=".9"/><ellipse cx="84" cy="80" rx="5" ry="3" fill="#F7A8B8" opacity=".9"/>`;
  return s;
}
function drawBroto(mood) {
  const ink = "#24361C";
  let s = `<ellipse cx="60" cy="124" rx="28" ry="4.5" fill="rgba(20,26,33,.12)"/>`;
  s += `<path d="M60 28c3-8 2-14-1-18" fill="none" stroke="#5B8A2E" stroke-width="3" stroke-linecap="round"/><path d="M59 14c-10-6-18-2-20 4 8 4 15 2 20-4z" fill="#7CC04F"/><path d="M61 16c8-8 17-6 20-1-7 5-14 5-20 1z" fill="#8ED05E"/>`;
  s += `<path d="M60 26C40 26 34 52 30 74c-4 26 10 48 30 48s34-22 30-48C86 52 80 26 60 26z" fill="#3F7D2E"/>`;
  s += `<path d="M60 32C45 32 40 54 37 74c-3 22 8 41 23 41s26-19 23-41C80 54 75 32 60 32z" fill="#D6EC9C"/>`;
  s += `<circle cx="60" cy="96" r="14" fill="#A3703E"/><circle cx="55" cy="91" r="4" fill="#C49364"/>`;
  s += mEyes(MASCOTS.broto.A, mood, ink) + mMouth(60, 76, mood, ink);
  s += `<ellipse cx="45" cy="74" rx="4.6" ry="2.8" fill="#F29BA8" opacity=".85"/><ellipse cx="75" cy="74" rx="4.6" ry="2.8" fill="#F29BA8" opacity=".85"/>`;
  s += `<ellipse cx="48" cy="122" rx="7" ry="3.6" fill="#3F7D2E"/><ellipse cx="72" cy="122" rx="7" ry="3.6" fill="#3F7D2E"/>`;
  return s;
}
/* acessórios: cada um devolve [atrás do corpo, na frente] */
function accSvg(item, A, key) {
  const { hx, hy, hw, ey, edx, er, ny, nw, by } = A;
  const L = hx - edx, R = hx + edx;
  switch (item) {
    case "oculos": { const r = er + 3; return ["", `<g fill="rgba(255,255,255,.18)" stroke="#2A2A2A" stroke-width="2.6"><circle cx="${L}" cy="${ey}" r="${r}"/><circle cx="${R}" cy="${ey}" r="${r}"/></g><path d="M${L + r} ${ey}q${R - L - 2 * r > 0 ? (R - L - 2 * r) / 2 : 1} -4 ${R - L - 2 * r} 0" fill="none" stroke="#2A2A2A" stroke-width="2.4"/>`]; }
    case "escuros": { const w = Math.max(14, er * 2 + 6), h = Math.max(10, er + 5); return ["", `<g fill="#14161A"><rect x="${L - w / 2}" y="${ey - h / 2}" width="${w}" height="${h}" rx="${h / 2.4}"/><rect x="${R - w / 2}" y="${ey - h / 2}" width="${w}" height="${h}" rx="${h / 2.4}"/></g><path d="M${L + w / 2} ${ey - 2}h${R - L - w}" stroke="#14161A" stroke-width="3"/><path d="M${L - w / 2 + 3} ${ey - h / 2 + 3}l5 0" stroke="#fff" stroke-width="2" opacity=".7" stroke-linecap="round"/><path d="M${R - w / 2 + 3} ${ey - h / 2 + 3}l5 0" stroke="#fff" stroke-width="2" opacity=".7" stroke-linecap="round"/>`]; }
    case "cachecol": { const c = key === "pena" ? "#F2A93B" : "#D64545", c2 = key === "pena" ? "#FFF3D6" : "#FFE1E1"; return ["", `<path d="M${hx - nw / 2} ${ny - 4}q${nw / 2} 12 ${nw} 0l-2 9q-${nw / 2 - 2} 12 -${nw - 4} 0z" fill="${c}"/><path d="M${hx + nw / 4} ${ny + 3}l6 24h-11l-3-22z" fill="${c}"/><path d="M${hx + nw / 4 + 1} ${ny + 14}h8M${hx + nw / 4 + 3} ${ny + 21}h8" stroke="${c2}" stroke-width="2.4"/><path d="M${hx - nw / 2 + 8} ${ny}q${nw / 2 - 8} 9 ${nw - 16} 0" fill="none" stroke="${c2}" stroke-width="2.4" stroke-dasharray="4 5"/>`]; }
    case "gravata": return ["", `<path d="M${hx} ${ny}l-13 -7v14z M${hx} ${ny}l13 -7v14z" fill="#7A3FC2"/><circle cx="${hx}" cy="${ny}" r="4" fill="#5B2A99"/>`];
    case "medalha": return ["", `<path d="M${hx - 12} ${ny - 8}l9 18M${hx + 12} ${ny - 8}l-9 18" stroke="#2F6FD0" stroke-width="5" stroke-linecap="round"/><circle cx="${hx}" cy="${ny + 16}" r="10" fill="#F5C542" stroke="#C99A1A" stroke-width="2.5"/><path d="M${hx} ${ny + 10}l1.8 4 4.2.5-3.1 2.9.8 4.2-3.7-2.1-3.7 2.1.8-4.2-3.1-2.9 4.2-.5z" fill="#FFF3C4"/>`];
    case "capa": { const [x1, x2] = A.sh, c = key === "pena" ? "#6A4BC4" : "#C2322B"; return [`<path d="M${x1 + 6} ${ny - 20}Q${hx} ${ny - 6} ${x2 - 6} ${ny - 20}L${x2 + 14} ${by + 20}Q${hx} ${by + 30} ${x1 - 14} ${by + 20}z" fill="${c}"/>`, `<circle cx="${x1 + 9}" cy="${ny - 17}" r="4" fill="#F5C542"/><circle cx="${x2 - 9}" cy="${ny - 17}" r="4" fill="#F5C542"/>`]; }
    case "fones": { const r = hw / 2 + 4; return ["", `<path d="M${hx - r} ${ey - 4}a${r} ${r + 6} 0 0 1 ${2 * r} 0" fill="none" stroke="#2A2A2A" stroke-width="5" stroke-linecap="round"/><rect x="${hx - r - 7}" y="${ey - 10}" width="13" height="20" rx="6" fill="#7A3FC2"/><rect x="${hx + r - 6}" y="${ey - 10}" width="13" height="20" rx="6" fill="#7A3FC2"/>`]; }
    case "capelo": return ["", `<path d="M${hx - 13} ${hy + 2}v-8h26v8q-13 6 -26 0z" fill="#1E2430"/><path d="M${hx} ${hy - 18}l30 10 -30 10 -30 -10z" fill="#2B3240"/><path d="M${hx} ${hy - 8}l18 6v12" fill="none" stroke="#F5C542" stroke-width="2"/><circle cx="${hx + 18}" cy="${hy + 12}" r="3" fill="#F5C542"/>`];
    case "coroa": return ["", `<path d="M${hx - 18} ${hy}l-2 -22 10 10 10 -16 10 16 10 -10 -2 22z" fill="#F5C542" stroke="#C99A1A" stroke-width="2" stroke-linejoin="round"/><circle cx="${hx}" cy="${hy - 6}" r="3" fill="#D64545"/><circle cx="${hx - 11}" cy="${hy - 4}" r="2.2" fill="#3B82E0"/><circle cx="${hx + 11}" cy="${hy - 4}" r="2.2" fill="#3B82E0"/>`];
    case "aureola": return ["", `<ellipse cx="${hx}" cy="${hy - 16}" rx="${hw / 2.2}" ry="6" fill="none" stroke="#F5C542" stroke-width="5"/><ellipse cx="${hx}" cy="${hy - 16}" rx="${hw / 2.2}" ry="6" fill="none" stroke="#FFF3C4" stroke-width="1.6"/>`];
    case "faixa": return ["", `<path d="M${hx - hw / 2 + 2} ${ey - 15}q${hw / 2 - 2} -9 ${hw - 4} 0v8q-${hw / 2 - 2} -9 -${hw - 4} 0z" fill="#fff"/><path d="M${hx - hw / 2 + 4} ${ey - 11}q${hw / 2 - 4} -9 ${hw - 8} 0" fill="none" stroke="#3B82E0" stroke-width="2.4"/><path d="M${hx + hw / 2 - 2} ${ey - 13}l10 -5 -2 8 8 3" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`];
    case "bone": return ["", `<path d="M${hx - 24} ${hy + 8}a24 22 0 0 1 48 0z" fill="#2F6FD0"/><path d="M${hx + 18} ${hy + 6}h22q4 0 0 5h-22z" fill="#1F4E9A"/><circle cx="${hx}" cy="${hy - 13}" r="3" fill="#1F4E9A"/><path d="M${hx - 8} ${hy - 4}h16" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`];
    case "laco": return ["", `<g transform="translate(${hx + 15} ${hy + 12}) rotate(-12)"><path d="M0 0l-15 -9v18z M0 0l15 -9v18z" fill="#E8508A"/><circle r="4.6" fill="#C2326E"/></g>`];
    case "chef": return ["", `<path d="M${hx - 16} ${hy + 6}v-10h32v10z" fill="#fff" stroke="#D9DEE5" stroke-width="1.6"/><path d="M${hx - 17} ${hy - 4}c-9 -2 -9 -18 3 -17 2 -9 15 -10 18 -2 6 -7 17 -2 14 7 10 1 8 14 -1 12z" fill="#fff" stroke="#D9DEE5" stroke-width="1.6"/>`];
    default: return ["", ""];
  }
}
function mascotSvg(key, { mood = "ok", wear = null, size = 110, silhouetteItem = null, cls = "" } = {}) {
  const m = MASCOTS[key], w = wear || {};
  const order = ["back", "neck", "face", "head"];
  let back = "", front = "";
  for (const slot of order) { const it = w[slot]; if (!it) continue; const [b, f] = accSvg(it, m.A, key); back += b; front += f; }
  const body = key === "pena" ? drawPena(mood) : key === "bolota" ? drawBolota(mood) : drawBroto(mood);
  const extra = mood === "sono" ? zz(92, 34) : mood === "feliz" ? sparkle(100, 30, 1) + sparkle(16, 46, .7) : "";
  return `<svg class="mascot ${cls}" viewBox="-6 -8 132 140" width="${size}" height="${Math.round(size * 140 / 132)}" role="img" aria-label="${m.name}, ${mood === "feliz" ? "feliz" : mood === "sono" ? "com sono" : "tranquilo"}">${back}${body}${front}${extra}</svg>`;
}
function itemPreview(item) {
  // acessório isolado, para a grade do guarda-roupa
  const A = { hx: 40, hy: 44, hw: 40, ey: 40, edx: 11, er: 7, ny: 34, nw: 44, by: 52, sh: [16, 64] };
  const [b, f] = accSvg(item, A, "x");
  return `<svg viewBox="0 0 80 80" width="54" height="54" aria-hidden="true">${b}${f}</svg>`;
}

/* ---- recompensas: novidades ---- */
function newUnlocks() {
  const seen = new Set(prefs().unlocked || []), out = [];
  for (const key of Object.keys(MASCOTS)) for (const it of mascotStats(key).unlocked) if (!seen.has(key + ":" + it)) out.push([key, it]);
  return out;
}
function rewardName(key, it) { const r = REWARDS[key].find(x => x[1] === it); return r ? r[2] : it; }
function unlockCard() {
  const nu = newUnlocks(); if (!nu.length) return "";
  const first = nu.slice(0, 3);
  return `<section class="unlock" style="--tone:var(--pink);--tone-soft:var(--pink-soft)"><div class="unlock-art">${mascotSvg(first[0][0], { mood: "feliz", wear: { ...wardrobe(first[0][0]), [SLOT[first[0][1]]]: first[0][1] }, size: 84 })}</div>
    <div class="grow"><span class="eyebrow">Nova recompensa${nu.length > 1 ? "s" : ""}</span><div class="unlock-t">${first.map(([k, it]) => `<b>${MASCOTS[k].name}</b> ganhou ${esc(rewardName(k, it).toLowerCase())}`).join("; ")}${nu.length > 3 ? ` e mais ${nu.length - 3}` : ""}.</div>
    <div class="row"><button class="btn sm" data-a="wearNew">Vestir</button><button class="btn sm ghost" data-a="tab" data-to="mascotes">Ver guarda-roupa</button></div></div></section>`;
}
Object.assign(A, {
  wearNew() {
    const nu = newUnlocks(), p = clone(prefs()); p.wardrobe ||= {}; p.unlocked = [...new Set([...(p.unlocked || []), ...nu.map(([k, it]) => k + ":" + it)])];
    for (const [k, it] of nu) { p.wardrobe[k] ||= {}; p.wardrobe[k][SLOT[it]] = it; }
    put("docs", "prefs", p); toast("Pronto! Veja na tela inicial.");
  },
  wear(el) {
    const k = el.dataset.k, it = el.dataset.it, slot = SLOT[it], p = clone(prefs()); p.wardrobe ||= {}; p.wardrobe[k] ||= {};
    p.wardrobe[k][slot] = p.wardrobe[k][slot] === it ? null : it;
    p.unlocked = [...new Set([...(p.unlocked || []), ...mascotStats(k).unlocked.map(x => k + ":" + x)])];
    put("docs", "prefs", p);
  },
  mascotPick(el) { state.mascot = el.dataset.k; render(); }
});

/* ---- tela Mascotes ---- */
VIEWS.mascotes = function viewMascotes() {
  const key = state.mascot && MASCOTS[state.mascot] ? state.mascot : "pena", m = MASCOTS[key], st = mascotStats(key), wear = wardrobe(key);
  let h = `<div class="sec-head"><h1 class="h-sec">Mascotes</h1></div>`;
  h += `<div class="seg" role="group">${Object.entries(MASCOTS).map(([k, x]) => `<button type="button" data-a="mascotPick" data-k="${k}" aria-pressed="${k === key}">${x.name}</button>`).join("")}</div>`;
  const nextTxt = st.next ? `Faltam <b>${st.next[0] - st.days}</b> ${st.next[0] - st.days === 1 ? "dia" : "dias"} para: ${esc(st.next[2].toLowerCase())}` : "Guarda-roupa completo!";
  const pct = st.next ? (st.days - st.prevAt) / (st.next[0] - st.prevAt) : 1;
  h += `<section class="stage" style="--tone:var(--${m.tone});--tone-soft:var(--${m.tone}-soft)"><div class="stage-art">${mascotSvg(key, { mood: mascotMood(key), wear, size: 180 })}</div>
    <div class="stage-info"><span class="eyebrow">${m.label}</span><h2 class="h-sec">${m.name}</h2>
    <div class="stats"><div class="stat"><b class="num">${st.days}</b><span>${st.days === 1 ? m.unit[0] : m.unit[1]}</span></div><div class="stat"><b class="num">${st.run}</b><span>seguidos agora</span></div><div class="stat"><b class="num">${st.unlocked.length}/${REWARDS[key].length}</b><span>roupas</span></div></div>
    <div class="small">${nextTxt}</div>${meter(pct, `var(--${m.tone})`)}</div></section>`;
  h += `<section class="sec"><span class="eyebrow">Guarda-roupa · toque para vestir ou tirar</span><div class="closet">`;
  for (const [n, it, label] of REWARDS[key]) {
    const on = n <= st.days, worn = wear[SLOT[it]] === it;
    h += on ? `<button class="item ${worn ? "worn" : ""}" data-a="wear" data-k="${key}" data-it="${it}" aria-pressed="${worn}">${itemPreview(it)}<b>${esc(label)}</b><small>${SLOT_NAME[SLOT[it]]}${worn ? " · vestindo" : ""}</small></button>`
      : `<div class="item locked">${itemPreview(it)}<b>${esc(label)}</b><small>${n} ${n === 1 ? "dia" : "dias"}</small></div>`;
  }
  h += `</div></section>`;
  h += `<p class="small muted" style="margin:0">Como contam os dias: <b>Pena</b> conta os dias em que você registrou alguma meta ou sessão de foco; <b>Bolota</b>, os dias com treino; <b>Broto</b>, os dias em que cumpriu 80% ou mais das refeições. Os dias não precisam ser seguidos.</p>`;
  return h;
};
