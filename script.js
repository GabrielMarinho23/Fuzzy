/* ============================================================
   MOTOR FUZZY — ESTOQUE DE SEGURANÇA LOCAL
   Implementação fiel ao artigo de Sá & Wen (2019):
     - 4 entradas fuzzificadas: desvio_padrao, alpha_demanda,
       validade, custo (0–100, exceto alpha em radianos)
     - 5 categorias linguísticas por variável (Likert 1932)
     - 17 regras (Tabela 1 do artigo)
     - agregação por máximo (Mamdani)
     - defuzzificação por centroide
   ============================================================ */

/* ---------- 1. Funções de pertinência trapezoidal ---------- */
// trapézio (a,b,c,d): sobe de a→b, plateau b→c, desce c→d
function trapezoid(x, a, b, c, d) {
  if (x <= a || x >= d) return 0;
  if (x >= b && x <= c) return 1;
  if (x > a && x < b) return (x - a) / (b - a);
  if (x > c && x < d) return (d - x) / (d - c);
  return 0;
}

/* ---------- 2. Conjuntos linguísticos do artigo ---------- */

// Variáveis lineares 0–100 (desvio_padrao, validade, custo) — Figura 1
const LINEAR_SETS = {
  MuitoBaixo: [0, 0, 20, 30],
  Baixo:      [10, 20, 30, 40],
  Neutro:     [20, 40, 60, 80],
  Alto:       [70, 80, 90, 100],
  MuitoAlto:  [70, 80, 100, 100],
};
// nota: o artigo lista os 5 conjuntos com sobreposição ampla,
// preservando a intenção de transição suave entre fronteiras.

// Variável angular alpha_demanda (-pi/2 a pi/2) — Figura 2
const ANGULAR_SETS = {
  MuitoBaixo: [-1.570, -1.570, -0.392, -0.196],
  Baixo:      [-0.392, -0.196, -0.098, 0],
  Neutro:     [-0.196, 0, 0, 0.196],
  Alto:       [0, 0.098, 0.196, 0.392],
  MuitoAlto:  [0.196, 0.392, 1.570, 1.570],
};

// Variável de saída Estoque (-1 a 1) — item 4.1.4 Resultados
const OUTPUT_SETS = {
  MuitoBaixo: [-1.000, -1.000, -0.800, -0.600],
  Baixo:      [-0.800, -0.600, -0.400, -0.400],
  Neutro:     [-0.600, -0.400, 0.400, 0.600],
  Alto:        [0.400, 0.600, 0.800, 0.800],
  MuitoAlto:   [0.600, 0.800, 1.000, 1.000],
};

const CATS = ["MuitoBaixo", "Baixo", "Neutro", "Alto", "MuitoAlto"];
const CAT_LABELS = {
  MuitoBaixo: "Muito Baixo",
  Baixo: "Baixo",
  Neutro: "Neutro",
  Alto: "Alto",
  MuitoAlto: "Muito Alto",
};
const CAT_COLORS = {
  MuitoBaixo: "var(--c-mb)",
  Baixo: "var(--c-b)",
  Neutro: "var(--c-n)",
  Alto: "var(--c-a)",
  MuitoAlto: "var(--c-ma)",
};

function fuzzify(x, sets) {
  const out = {};
  for (const cat of CATS) {
    const [a, b, c, d] = sets[cat];
    out[cat] = trapezoid(x, a, b, c, d);
  }
  return out;
}

/* ---------- 3. Base de regras (Tabela 1 do artigo) ---------- */
// cada regra: { id, var, cat, then, label }
const RULES = [
  { id: 1,  v: "desvio",   cat: "Alto",       then: "Alto" },
  { id: 2,  v: "desvio",   cat: "MuitoAlto",  then: "MuitoAlto" },
  { id: 3,  v: "alpha",    cat: "MuitoBaixo", then: "MuitoBaixo" },
  { id: 4,  v: "alpha",    cat: "Baixo",      then: "Baixo" },
  { id: 5,  v: "alpha",    cat: "Neutro",     then: "Neutro" },
  { id: 6,  v: "alpha",    cat: "Alto",       then: "Alto" },
  { id: 7,  v: "alpha",    cat: "MuitoAlto",  then: "MuitoAlto" },
  { id: 8,  v: "validade", cat: "MuitoBaixo", then: "MuitoBaixo" },
  { id: 9,  v: "validade", cat: "Baixo",      then: "Baixo" },
  { id: 10, v: "validade", cat: "Neutro",     then: "Neutro" },
  { id: 11, v: "validade", cat: "Alto",       then: "Alto" },
  { id: 12, v: "validade", cat: "MuitoAlto",  then: "MuitoAlto" },
  { id: 13, v: "custo",    cat: "MuitoBaixo", then: "MuitoAlto" },
  { id: 14, v: "custo",    cat: "Baixo",      then: "Baixo" },
  { id: 15, v: "custo",    cat: "Neutro",     then: "Neutro" },
  { id: 16, v: "custo",    cat: "Alto",       then: "Baixo" },
  { id: 17, v: "custo",    cat: "MuitoAlto",  then: "MuitoBaixo" },
];

const VAR_LABELS = {
  desvio: "desvio_padrao",
  alpha: "alpha_demanda",
  validade: "validade",
  custo: "custo",
};

/* ---------- 4. Motor de inferência completo ---------- */

function runFuzzyEngine(inputs) {
  // 4.1 fuzzificação de cada entrada
  const membership = {
    desvio:   fuzzify(inputs.desvio,   LINEAR_SETS),
    validade: fuzzify(inputs.validade, LINEAR_SETS),
    custo:    fuzzify(inputs.custo,    LINEAR_SETS),
    alpha:    fuzzify(inputs.alpha,    ANGULAR_SETS),
  };

  // 4.2 avaliação das regras (força = grau de pertinência da condição)
  const ruleResults = RULES.map(r => {
    const strength = membership[r.v][r.cat];
    return { ...r, strength };
  });

  // 4.3 agregação por máximo: para cada categoria de saída,
  // guarda a maior força entre todas as regras que apontam pra ela
  const aggregated = {};
  for (const cat of CATS) aggregated[cat] = 0;
  for (const r of ruleResults) {
    if (r.strength > aggregated[r.then]) aggregated[r.then] = r.strength;
  }

  // 4.4 defuzzificação por centroide (integração numérica discreta)
  const STEPS = 400;
  const min = -1, max = 1;
  let numerator = 0, denominator = 0;
  const curve = []; // para desenhar o gráfico agregado
  for (let i = 0; i <= STEPS; i++) {
    const x = min + (i / STEPS) * (max - min);
    // altura da curva agregada nesse ponto x = máximo entre
    // todas as pertinências de saída, truncadas (clipped) pela
    // força de cada categoria ativa
    let height = 0;
    for (const cat of CATS) {
      const [a, b, c, d] = OUTPUT_SETS[cat];
      const raw = trapezoid(x, a, b, c, d);
      const clipped = Math.min(raw, aggregated[cat]);
      if (clipped > height) height = clipped;
    }
    curve.push({ x, y: height });
    numerator += x * height;
    denominator += height;
  }
  const delta = denominator > 0 ? numerator / denominator : 0;

  return { membership, ruleResults, aggregated, curve, delta };
}

/* ============================================================
   5. CAMADA DE RENDERIZAÇÃO (SVG + DOM)
   ============================================================ */

const VIEW_W = 600, VIEW_H = 160;
const PAD = 6;

function plotPathForSet(setDef, color, domainMin, domainMax) {
  const [a, b, c, d] = setDef;
  const sx = v => PAD + ((v - domainMin) / (domainMax - domainMin)) * (VIEW_W - PAD * 2);
  const sy = m => (VIEW_H - 26) - m * (VIEW_H - 40);
  const pts = [
    [Math.max(a, domainMin), 0],
    [b, 1],
    [c, 1],
    [Math.min(d, domainMax), 0],
  ];
  const d_attr = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join(" ");
  return `<path d="${d_attr}" fill="none" stroke="${color}" stroke-width="1.6" opacity="0.85" />`;
}

function renderMembershipGraph(svgId, sets, domainMin, domainMax, value, membershipResult) {
  const svg = document.getElementById(svgId);
  let paths = "";
  for (const cat of CATS) {
    paths += plotPathForSet(sets[cat], CAT_COLORS[cat], domainMin, domainMax);
  }

  // linha vertical do valor atual
  const sx = v => PAD + ((v - domainMin) / (domainMax - domainMin)) * (VIEW_W - PAD * 2);
  const xPix = sx(value);
  const cursorLine = `<line x1="${xPix}" y1="0" x2="${xPix}" y2="${VIEW_H - 26}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="3,3" opacity="0.55"/>`;

  // baseline
  const baseline = `<line x1="${PAD}" y1="${VIEW_H - 26}" x2="${VIEW_W - PAD}" y2="${VIEW_H - 26}" stroke="var(--line)" stroke-width="1"/>`;

  // eixo labels (min / max / value)
  const labelMin = `<text x="${PAD}" y="${VIEW_H - 8}" font-family="IBM Plex Mono" font-size="10" fill="var(--ink-soft)">${formatAxis(domainMin)}</text>`;
  const labelMax = `<text x="${VIEW_W - PAD}" y="${VIEW_H - 8}" font-family="IBM Plex Mono" font-size="10" fill="var(--ink-soft)" text-anchor="end">${formatAxis(domainMax)}</text>`;

  svg.innerHTML = baseline + paths + cursorLine + labelMin + labelMax;
}

function formatAxis(v) {
  if (Math.abs(v) > 3) return v.toFixed(0);
  return v.toFixed(2);
}

function renderReadout(elId, membershipResult) {
  const el = document.getElementById(elId);
  el.innerHTML = CATS.map(cat => {
    const m = membershipResult[cat];
    const active = m > 0.01;
    const bg = active ? CAT_COLORS[cat] : "transparent";
    return `<span class="${active ? "active" : ""}" style="${active ? `background:${bg};` : ""}">${CAT_LABELS[cat]} ${m.toFixed(2)}</span>`;
  }).join("");
}

function renderRulesTable(ruleResults) {
  const body = document.getElementById("rules-body");
  body.innerHTML = ruleResults.map(r => {
    const active = r.strength > 0.01;
    const pct = Math.round(r.strength * 100);
    return `
      <tr class="${active ? "rule-active" : ""}">
        <td class="rule-num">${r.id}</td>
        <td class="rule-text">SE <b>${VAR_LABELS[r.v]}</b> é ${CAT_LABELS[r.cat]} ENTÃO Estoque é <b>${CAT_LABELS[r.then]}</b></td>
        <td class="rule-strength-wrap">
          <div class="rule-strength-bar"><div class="rule-strength-fill" style="width:${pct}%"></div></div>
          <span class="rule-strength-num">${r.strength.toFixed(2)}</span>
        </td>
      </tr>`;
  }).join("");
}

function renderOutputGraph(curve, aggregated, delta) {
  const svg = document.getElementById("graph-output");
  const W = 600, H = 200, PADX = 10, PADY = 14, BASE = H - 30;
  const sx = x => PADX + ((x + 1) / 2) * (W - PADX * 2);
  const sy = y => BASE - y * (H - 60);

  // área preenchida da curva agregada
  let pathD = `M ${sx(-1)} ${BASE} `;
  curve.forEach(p => { pathD += `L ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)} `; });
  pathD += `L ${sx(1)} ${BASE} Z`;

  // contornos de cada categoria (referência, fininhos)
  let refLines = "";
  for (const cat of CATS) {
    refLines += plotOutputRef(OUTPUT_SETS[cat], CAT_COLORS[cat], sx, BASE, H);
  }

  const baseline = `<line x1="${PADX}" y1="${BASE}" x2="${W - PADX}" y2="${BASE}" stroke="var(--line)" stroke-width="1"/>`;

  // linha do centroide
  const cx = sx(delta);
  const centroidLine = `<line x1="${cx}" y1="${PADY}" x2="${cx}" y2="${BASE}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="4,3"/>`;
  const centroidLabel = `<text x="${cx}" y="${PADY - 2}" font-family="IBM Plex Mono" font-size="11" fill="var(--amber)" text-anchor="middle">δ=${delta.toFixed(3)}</text>`;

  const labelMin = `<text x="${PADX}" y="${H - 6}" font-family="IBM Plex Mono" font-size="10" fill="var(--ink-soft)">-1.0</text>`;
  const labelZero = `<text x="${sx(0)}" y="${H - 6}" font-family="IBM Plex Mono" font-size="10" fill="var(--ink-soft)" text-anchor="middle">0.0</text>`;
  const labelMax = `<text x="${W - PADX}" y="${H - 6}" font-family="IBM Plex Mono" font-size="10" fill="var(--ink-soft)" text-anchor="end">1.0</text>`;

  svg.innerHTML = `
    <path d="${pathD}" fill="var(--amber)" opacity="0.28" stroke="var(--amber)" stroke-width="1.4"/>
    ${refLines}
    ${baseline}
    ${centroidLine}
    ${centroidLabel}
    ${labelMin}${labelZero}${labelMax}
  `;
}

function plotOutputRef(setDef, color, sx, BASE, H) {
  const [a, b, c, d] = setDef;
  const sy = m => BASE - m * (H - 60);
  const pts = [[a, 0], [b, 1], [c, 1], [d, 0]];
  const d_attr = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`).join(" ");
  return `<path d="${d_attr}" fill="none" stroke="${color}" stroke-width="1" opacity="0.4"/>`;
}

function deltaLabel(delta) {
  if (delta <= -0.6) return "Muito Baixo";
  if (delta <= -0.2) return "Baixo";
  if (delta < 0.2) return "Neutro";
  if (delta < 0.6) return "Alto";
  return "Muito Alto";
}

function renderDial(delta) {
  const svg = document.getElementById("dial");
  const cx = 120, cy = 130, r = 95;
  const angleFor = v => Math.PI - ((v + 1) / 2) * Math.PI; // -1 -> pi(esquerda), 1 -> 0(direita)

  // arco de fundo dividido em 5 zonas coloridas
  let zones = "";
  const bounds = [-1, -0.6, -0.2, 0.2, 0.6, 1];
  const zoneColors = [CAT_COLORS.MuitoBaixo, CAT_COLORS.Baixo, CAT_COLORS.Neutro, CAT_COLORS.Alto, CAT_COLORS.MuitoAlto];
  for (let i = 0; i < 5; i++) {
    const a0 = angleFor(bounds[i]);
    const a1 = angleFor(bounds[i + 1]);
    const x0 = cx + r * Math.cos(a0), y0 = cy - r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy - r * Math.sin(a1);
    zones += `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 0 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${zoneColors[i]}" stroke-width="14" opacity="0.55"/>`;
  }

  // agulha
  const na = angleFor(delta);
  const needleLen = r - 14;
  const nx = cx + needleLen * Math.cos(na);
  const ny = cy - needleLen * Math.sin(na);
  const needle = `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round"/>`;
  const hub = `<circle cx="${cx}" cy="${cy}" r="5" fill="var(--ink)"/>`;

  // ticks
  let ticks = "";
  bounds.forEach(b => {
    const a = angleFor(b);
    const x1 = cx + (r + 4) * Math.cos(a), y1 = cy - (r + 4) * Math.sin(a);
    const x2 = cx + (r + 12) * Math.cos(a), y2 = cy - (r + 12) * Math.sin(a);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--ink-soft)" stroke-width="1"/>`;
  });

  svg.innerHTML = zones + ticks + needle + hub;
}

/* ============================================================
   6. ORQUESTRAÇÃO — leitura de sliders e atualização da tela
   ============================================================ */

function readInputs() {
  return {
    desvio:   parseFloat(document.getElementById("slider-desvio").value),
    alpha:    parseFloat(document.getElementById("slider-alpha").value),
    validade: parseFloat(document.getElementById("slider-validade").value),
    custo:    parseFloat(document.getElementById("slider-custo").value),
    media:    parseFloat(document.getElementById("slider-media").value),
  };
}

function updateAll() {
  const inputs = readInputs();

  document.getElementById("value-desvio").textContent = inputs.desvio.toFixed(1);
  document.getElementById("value-alpha").textContent = inputs.alpha.toFixed(3);
  document.getElementById("value-validade").textContent = inputs.validade.toFixed(1);
  document.getElementById("value-custo").textContent = inputs.custo.toFixed(1);
  document.getElementById("value-media").textContent = inputs.media.toFixed(0);

  const result = runFuzzyEngine(inputs);

  // gráficos de pertinência de entrada
  renderMembershipGraph("graph-desvio", LINEAR_SETS, 0, 100, inputs.desvio, result.membership.desvio);
  renderMembershipGraph("graph-validade", LINEAR_SETS, 0, 100, inputs.validade, result.membership.validade);
  renderMembershipGraph("graph-custo", LINEAR_SETS, 0, 100, inputs.custo, result.membership.custo);
  renderMembershipGraph("graph-alpha", ANGULAR_SETS, -1.570796, 1.570796, inputs.alpha, result.membership.alpha);

  renderReadout("readout-desvio", result.membership.desvio);
  renderReadout("readout-validade", result.membership.validade);
  renderReadout("readout-custo", result.membership.custo);
  renderReadout("readout-alpha", result.membership.alpha);

  renderRulesTable(result.ruleResults);
  renderOutputGraph(result.curve, result.aggregated, result.delta);
  renderDial(result.delta);

  const deltaRounded = Math.abs(result.delta) < 0.0005 ? 0 : result.delta;
  document.getElementById("delta-value").textContent = (deltaRounded >= 0 ? "+" : "") + deltaRounded.toFixed(3);
  document.getElementById("delta-label").textContent = deltaLabel(result.delta);

  const finalStock = inputs.media + (inputs.media * result.delta);
  document.getElementById("final-value").textContent = Math.round(finalStock).toLocaleString("pt-BR");

  document.getElementById("equation-breakdown").innerHTML = `
    Média = <b>${inputs.media.toFixed(0)}</b><br>
    δ = <b>${result.delta.toFixed(3)}</b><br>
    Média × δ = <b>${(inputs.media * result.delta).toFixed(1)}</b><br>
    Estoque = <b>${finalStock.toFixed(1)}</b>
  `;

  // top regras ativas para o trace
  const top = result.ruleResults
    .filter(r => r.strength > 0.01)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 4);
  const traceList = document.getElementById("trace-list");
  if (top.length === 0) {
    traceList.innerHTML = `<li>Nenhuma regra disparada com força relevante.</li>`;
  } else {
    traceList.innerHTML = top.map(r =>
      `<li><span>Regra ${r.id} — ${VAR_LABELS[r.v]} ${CAT_LABELS[r.cat]}</span><b>${r.strength.toFixed(2)}</b></li>`
    ).join("");
  }
}

/* ---------- listeners ---------- */
["desvio", "alpha", "validade", "custo", "media"].forEach(name => {
  document.getElementById(`slider-${name}`).addEventListener("input", updateAll);
});

document.getElementById("toggle-explainer").addEventListener("click", function () {
  const body = document.getElementById("explainer-body");
  const expanded = this.getAttribute("aria-expanded") === "true";
  this.setAttribute("aria-expanded", String(!expanded));
  body.hidden = expanded;
});

updateAll();