/* ---------- nutrição: estimativa de kcal e macros por item, refeição e dia ---------- */
TACO.push(
  { name: "Whey protein", cat: "prot", kcal: 400, p: 78, c: 8, g: 6.5, f: 0, unit: ["dosador", 30], src: "média de rótulos" },
  { name: "Biscoito de arroz", cat: "carb", kcal: 387, p: 8.2, c: 81.5, g: 2.8, f: 4.2, unit: ["unidade", 9], src: "média de rótulos" }
);
const TACO_ALIAS = [
  [/doce de leite|cereal|nescau|granola|misto quente|sanduiche|pizza|chocolate|bolo|biscoito recheado/, null],
  [/\bovos?\b|clara/, "Ovo de galinha cozido"], [/iogurte/, "Iogurte natural integral"], [/mussarela|mucarela|muçarela/, "Queijo mussarela"],
  [/queijo minas|minas frescal/, "Queijo minas frescal"], [/requeijao/, "Requeijão cremoso"], [/whey/, "Whey protein"],
  [/pao (de forma )?integral/, "Pão de forma integral"], [/pao de forma|pao forma|pao de sanduiche/, "Pão de forma tradicional"], [/pao frances|pao de sal|pao carioca|\bpao\b/, "Pão francês"],
  [/arroz integral/, "Arroz integral cozido"], [/biscoito de arroz|bolacha de arroz/, "Biscoito de arroz"], [/\barroz\b/, "Arroz branco cozido"],
  [/macarrao|espaguete|\bmassa\b|penne|talharim/, "Macarrão cozido"], [/batata[- ]doce/, "Batata-doce cozida"], [/batata/, "Batata inglesa cozida"],
  [/mandioca|aipim|macaxeira/, "Mandioca cozida"], [/cuscuz/, "Cuscuz de milho cozido"], [/aveia/, "Aveia em flocos"],
  [/feijao preto/, "Feijão preto cozido"], [/feijao/, "Feijão carioca cozido"], [/\bmel\b/, "Mel"],
  [/banana nanica|banana d.agua/, "Banana nanica"], [/banana/, "Banana prata"], [/\bmaca\b/, "Maçã Fuji"], [/mamao|papaia/, "Mamão papaia"], [/laranja/, "Laranja pera"],
  [/manga/, "Manga Tommy"], [/abacaxi/, "Abacaxi"], [/melancia/, "Melancia"], [/\buva/, "Uva Itália"], [/morango/, "Morango"], [/acai/, "Açaí (polpa congelada)"],
  [/coxa|sobrecoxa/, "Frango, coxa sem pele, cozida"], [/frango.*cozid|galinha.*cozid/, "Frango, peito sem pele, cozido"], [/frango|galinha/, "Frango, peito sem pele, grelhado"],
  [/patinho/, "Patinho sem gordura, grelhado"], [/file mignon|mignon/, "Filé mignon sem gordura, grelhado"], [/musculo/, "Músculo sem gordura, cozido"],
  [/coxao mole/, "Coxão mole sem gordura, cozido"], [/coxao duro|alcatra/, "Coxão duro sem gordura, cozido"], [/carne moida|acem|carne vermelha|\bcarne\b|bife/, "Carne moída (acém), cozida"],
  [/tilapia|\bpeixe|pescada|merluza/, "Tilápia grelhada"], [/atum/, "Atum em conserva (óleo)"], [/sardinha/, "Sardinha em conserva (óleo)"], [/\bovos?\b/, "Ovo de galinha cozido"],
  [/mussarela|mucarela|muçarela/, "Queijo mussarela"], [/queijo minas|minas frescal|\bminas\b/, "Queijo minas frescal"], [/requeijao/, "Requeijão cremoso"],
  [/iogurte/, "Iogurte natural integral"], [/\bleite\b/, "Leite integral"], [/azeite/, "Azeite de oliva"], [/amendoim/, "Amendoim torrado"],
  [/castanha/, "Castanha-do-pará"], [/abacate/, "Abacate"], [/whey/, "Whey protein"]
];
function tacoMatch(food) {
  const f = norm(String(food || "").split(/\s+ou\s+/i)[0]);
  for (const [re, name] of TACO_ALIAS) if (re.test(f)) return name ? tacoFind(name) : null;
  return null;
}
const UNIT_KEYS = [[/fatias?/, "fatia"], [/\bun\b|und|unid|unidades?/, "unidade"], [/dosador|scoop|medida/, "dosador"]];
function gramsFor(qty, t) {
  const q = norm(qty).replace(",", ".");
  let m = q.match(/(\d+(?:\.\d+)?)\s*(g|gr|grs|gramas?|ml)\b/); if (m) return num(m[1]);
  m = q.match(/^(\d+(?:[.\/]\d+)?|meia|meio|uma?|dois|duas|tres)\s*(.*)$/); if (!m || !t || !t.unit) return null;
  const n = { meia: .5, meio: .5, um: 1, uma: 1, dois: 2, duas: 2, tres: 3 }[m[1]] ?? (m[1].includes("/") ? m[1].split("/").reduce((a, b) => num(a) / num(b)) : num(m[1]));
  const rest = m[2] || "unidade";
  for (const [re, u] of UNIT_KEYS) if (re.test(rest) && u === t.unit[0]) return n * t.unit[1];
  if (!rest.trim() && t.unit[0] === "unidade") return n * t.unit[1];
  return null;
}
function itemNutri(it) {
  const t = tacoMatch(it.food), alt = String(it.food || "").split(/\s+OU\s+/)[0];
  const qty = it.qty || ((alt.match(/\(([^)]*\d[^)]*)\)/) || [])[1] || "");
  let g = t ? gramsFor(qty, t) : null, kcal = num(it.kcal) || null;
  if (t && !g && kcal) g = kcal / t.kcal * 100;
  if (!kcal && t && g) kcal = t.kcal * g / 100;
  if (!kcal) return null;
  const r = t && g ? { kcal, p: t.p * g / 100, c: t.c * g / 100, g: t.g * g / 100 } : { kcal, p: null, c: null, g: null };
  return r;
}
function mealNutri(m) {
  const base = (m.items || []).filter(it => !it.obs || !/op[cç][aã]o|substitui|alternativa/i.test(it.obs));
  const out = { kcal: 0, p: 0, c: 0, g: 0, known: 0, total: base.length, macroKnown: 0 };
  for (const it of base) { const n = itemNutri(it); if (!n) continue; out.known++; out.kcal += n.kcal; if (n.p != null) { out.macroKnown++; out.p += n.p; out.c += n.c; out.g += n.g; } }
  if (num(m.kcal)) out.kcal = num(m.kcal);
  for (const k of ["p", "c", "g"]) if (m[k] != null && m[k] !== "" && !isNaN(num(m[k]))) out[k] = num(m[k]);
  return out;
}
function planNutri(p) {
  const t = { kcal: 0, p: 0, c: 0, g: 0, known: 0, total: 0 };
  for (const m of (p && p.meals) || []) { const n = mealNutri(m); t.kcal += n.kcal; t.p += n.p; t.c += n.c; t.g += n.g; t.known += n.known; t.total += n.total; }
  return t;
}
function dayNutri(d) {
  const p = plan(), dd = dayDoc(d), t = { kcal: 0, p: 0, c: 0, g: 0, extras: 0 };
  for (const m of (p && p.meals) || []) { const st = dd.meals[m.id]; if (st !== "ok" && st !== "sub") continue; const n = mealNutri(m); t.kcal += n.kcal; t.p += n.p; t.c += n.c; t.g += n.g; }
  for (const x of dd.extras || []) { t.kcal += num(x.kcal); t.p += num(x.p); t.c += num(x.c); t.g += num(x.g); t.extras++; }
  return t;
}
function nutriTargets(p) {
  const tg = (p && p.targets) || {}, est = planNutri(p);
  return { kcal: num(tg.kcal) || (est.known ? Math.round(est.kcal) : 0), p: num(tg.protein_g) || Math.round(est.p) || 0, c: num(tg.carbs_g) || Math.round(est.c) || 0, g: num(tg.fat_g) || Math.round(est.g) || 0,
    fromPlan: { kcal: !!num(tg.kcal), p: !!num(tg.protein_g), c: !!num(tg.carbs_g), g: !!num(tg.fat_g) }, est };
}
function nutriPanel(d, p) {
  const n = dayNutri(d), T = nutriTargets(p), dd = dayDoc(d);
  const pct = T.kcal ? n.kcal / T.kcal : 0, left = T.kcal - n.kcal;
  const bar = (label, k, cls) => { const tg = T[k], v = n[k]; return `<div class="macro ${cls}"><div class="macro-top"><span>${label}</span><b class="num">${fmtNum(Math.round(v))}<small>${tg ? ` / ${fmtNum(tg)} g` : " g"}</small></b></div>${meter(tg ? v / tg : 0, `var(--m-${cls})`)}</div>`; };
  const wt = num(p.targets && p.targets.water_l) * 1000;
  return `<section class="energy">
    <div class="energy-main"><div><span class="eyebrow">Energia ${d === today() ? "hoje" : "no dia"}</span><div class="kcal"><b class="num">${fmtNum(Math.round(n.kcal))}</b><span>${T.kcal ? `de ${fmtNum(T.kcal)} kcal` : "kcal"}</span></div>
      <div class="small muted">${T.kcal ? (left >= 0 ? `Faltam <b>${fmtNum(Math.round(left))} kcal</b>` : `<b style="color:var(--bad)">${fmtNum(Math.round(-left))} kcal acima</b>`) + (T.fromPlan.kcal ? "" : " · meta pela soma do plano") : "Defina a meta em Plano › Metas"}</div></div>
      <div class="kring">${ringSvg(pct, "var(--green)", Math.round(pct * 100) + "%")}</div></div>
    ${meter(pct, pct > 1.05 ? "var(--bad)" : "var(--green)")}
    <div class="macros">${bar("Proteína", "p", "p")}${bar("Carbo", "c", "c")}${bar("Gordura", "g", "g")}</div>
    <div class="energy-foot"><div class="water"><span class="num">${fmtNum((dd.water || 0) / 1000)} L</span><span class="small muted">${wt ? "de " + fmtNum(wt / 1000) + " L" : "de água"}</span><button class="btn sm soft" style="--tone:var(--blue);--tone-soft:var(--blue-soft)" data-a="water" data-v="250">+250 ml</button><button class="btn sm ghost" data-a="water" data-v="-250" aria-label="Remover 250 ml">−</button></div>
      <button class="btn sm ghost" data-a="addExtra" data-d="${d}">+ Fora do plano</button></div>
    ${(dd.extras || []).length ? `<div class="extras">${dd.extras.map(x => `<span class="chip">${esc(x.name)} · ${fmtNum(Math.round(num(x.kcal)))} kcal <button class="x" data-a="delExtra" data-d="${d}" data-id="${x.id}" aria-label="Remover">×</button></span>`).join("")}</div>` : ""}
    <p class="small muted" style="margin:0">Conta as refeições marcadas como cumpridas ou substituídas. Valores ${T.est.known && T.est.known < T.est.total ? `estimados para ${T.est.known} de ${T.est.total} itens do plano` : "estimados"} pelas kcal do seu plano e pela tabela TACO.</p>
  </section>`;
}
function ringSvg(pct, color, label, size = 84) {
  const r = 34, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, pct));
  return `<svg viewBox="0 0 80 80" width="${size}" height="${size}" aria-hidden="true"><circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="8"/><circle cx="40" cy="40" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" transform="rotate(-90 40 40)"/><text x="40" y="46" text-anchor="middle" style="font-family:var(--f-display);font-size:19px;font-weight:700;fill:var(--ink)">${label}</text></svg>`;
}
const mealKcalChip = m => { const n = mealNutri(m); return n.kcal ? `<span class="kchip">≈ ${fmtNum(Math.round(n.kcal))} kcal${n.macroKnown ? ` · P ${Math.round(n.p)} · C ${Math.round(n.c)} · G ${Math.round(n.g)}` : ""}</span>` : ""; };

Object.assign(A, {
  addExtra(el) {
    const d = el.dataset.d;
    openSheet("Comi fora do plano", `<form data-form="extra" data-d="${d}"><label class="field"><span>Alimento</span><input id="x-name" name="name" list="tacoList" required placeholder="ex.: Banana prata, pizza, chocolate"></label>
      <datalist id="tacoList">${TACO.map(t => `<option value="${esc(t.name)}">`).join("")}</datalist>
      <label class="field"><span>Quantidade (g ou ml)</span><input id="x-g" name="g" inputmode="decimal" placeholder="Para alimentos da lista, calcula sozinho"></label>
      <div class="fields"><label class="field"><span>kcal</span><input id="x-k" name="kcal" inputmode="decimal" placeholder="auto"></label><label class="field"><span>Proteína (g)</span><input id="x-p" name="p" inputmode="decimal"></label><label class="field"><span>Carbo (g)</span><input id="x-c" name="c" inputmode="decimal"></label><label class="field"><span>Gordura (g)</span><input id="x-gg" name="gg" inputmode="decimal"></label></div>
      <button class="btn big" type="submit">Adicionar ao dia</button></form>`, "var(--green)");
  },
  delExtra(el) { const d = el.dataset.d, dd = clone(dayDoc(d)); dd.extras = (dd.extras || []).filter(x => x.id !== el.dataset.id); put("days", d, dd); }
});
Object.assign(FORMS, {
  extra(f, fd) {
    const d = f.dataset.d, name = String(fd.get("name") || "").trim(); if (!name) return;
    const t = tacoFind(name) || tacoMatch(name), g = num(fd.get("g"));
    let kcal = num(fd.get("kcal")), p = num(fd.get("p")), c = num(fd.get("c")), gg = num(fd.get("gg"));
    if (t && g) { kcal ||= t.kcal * g / 100; p ||= t.p * g / 100; c ||= t.c * g / 100; gg ||= t.g * g / 100; }
    if (!kcal) return toast("Informe as kcal, ou a quantidade de um alimento da lista.");
    const dd = clone(dayDoc(d)); dd.extras = [...(dd.extras || []), { id: uid(), name: name + (g ? ` (${fmtNum(g)} g)` : ""), kcal: Math.round(kcal), p: Math.round(p), c: Math.round(c), g: Math.round(gg) }];
    put("days", d, dd); closeSheet(); toast(`${Math.round(kcal)} kcal adicionadas`);
  }
});
