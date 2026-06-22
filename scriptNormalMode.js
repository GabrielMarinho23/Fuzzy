/* ============================================================
   MOTOR FUZZY — ESTOQUE DE SEGURANÇA LOCAL
   (mesma matemática do artigo de Sá & Wen, 2019: trapézios,
   17 regras, agregação por máximo, defuzzificação por centroide)

   A diferença deste arquivo para uma versão "técnica" é a
   camada de tradução: cada entrada numérica vira uma frase em
   português comum, e a saída numérica (delta) vira uma
   recomendação de compra com explicação em linguagem simples.
   ============================================================ */

/* ---------- 1. Função de pertinência trapezoidal ---------- */
function trapezoid(x, a, b, c, d) {
  if (x < a || x > d) return 0;
  if (x >= b && x <= c) return 1;
  if (x < b) return (x - a) / (b - a); // se a===b, este ramo nunca é alcançado (x>=b cobre x===a===b)
  return (d - x) / (d - c); // se c===d, este ramo nunca é alcançado
}

/* ---------- 2. Conjuntos linguísticos (parâmetros do artigo) ---------- */

const LINEAR_SETS = {
  MuitoBaixo: [0, 0, 20, 30],
  Baixo:      [10, 20, 30, 40],
  Neutro:     [20, 40, 60, 80],
  Alto:       [70, 80, 90, 100],
  MuitoAlto:  [70, 80, 100, 100],
};

const ANGULAR_SETS = {
  MuitoBaixo: [-1.570, -1.570, -0.392, -0.196],
  Baixo:      [-0.392, -0.196, -0.098, 0],
  Neutro:     [-0.196, 0, 0, 0.196],
  Alto:       [0, 0.098, 0.196, 0.392],
  MuitoAlto:  [0.196, 0.392, 1.570, 1.570],
};

const OUTPUT_SETS = {
  MuitoBaixo: [-1.000, -1.000, -0.800, -0.600],
  Baixo:      [-0.800, -0.600, -0.400, -0.400],
  Neutro:     [-0.600, -0.400, 0.400, 0.600],
  Alto:        [0.400, 0.600, 0.800, 0.800],
  MuitoAlto:   [0.600, 0.800, 1.000, 1.000],
};

const CATS = ["MuitoBaixo", "Baixo", "Neutro", "Alto", "MuitoAlto"];

function fuzzify(x, sets) {
  const out = {};
  for (const cat of CATS) {
    const [a, b, c, d] = sets[cat];
    out[cat] = trapezoid(x, a, b, c, d);
  }
  return out;
}

/* ---------- 3. Base de regras (Tabela 1 do artigo) ---------- */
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

/* ---------- 4. Motor de inferência completo ---------- */

function runFuzzyEngine(inputs) {
  const membership = {
    desvio:   fuzzify(inputs.desvio,   LINEAR_SETS),
    validade: fuzzify(inputs.validade, LINEAR_SETS),
    custo:    fuzzify(inputs.custo,    LINEAR_SETS),
    alpha:    fuzzify(inputs.alpha,    ANGULAR_SETS),
  };

  const ruleResults = RULES.map(r => ({ ...r, strength: membership[r.v][r.cat] }));

  const aggregated = {};
  for (const cat of CATS) aggregated[cat] = 0;
  for (const r of ruleResults) {
    if (r.strength > aggregated[r.then]) aggregated[r.then] = r.strength;
  }

  const STEPS = 400;
  const min = -1, max = 1;
  let numerator = 0, denominator = 0;
  for (let i = 0; i <= STEPS; i++) {
    const x = min + (i / STEPS) * (max - min);
    let height = 0;
    for (const cat of CATS) {
      const [a, b, c, d] = OUTPUT_SETS[cat];
      const clipped = Math.min(trapezoid(x, a, b, c, d), aggregated[cat]);
      if (clipped > height) height = clipped;
    }
    numerator += x * height;
    denominator += height;
  }
  const delta = denominator > 0 ? numerator / denominator : 0;

  return { membership, ruleResults, delta };
}

/* ============================================================
   5. TRADUÇÃO PARA LINGUAGEM HUMANA
   ============================================================ */

// pega a categoria dominante (maior grau de pertinência) de uma variável.
// Em caso de empate total em zero (ex: valor cravado exatamente na borda
// do universo de discurso), cai em "Neutro" por ser a leitura mais segura.
function dominantCategory(membershipObj) {
  let best = "Neutro", bestVal = 0;
  for (const cat of CATS) {
    if (membershipObj[cat] > bestVal) { bestVal = membershipObj[cat]; best = cat; }
  }
  return best;
}

const ALPHA_PHRASES = {
  MuitoBaixo: "Está caindo bastante",
  Baixo:      "Está caindo um pouco",
  Neutro:     "Está estável",
  Alto:       "Está subindo um pouco",
  MuitoAlto:  "Está subindo bastante",
};

const DESVIO_PHRASES = {
  MuitoBaixo: "Bem previsível",
  Baixo:      "Varia pouco",
  Neutro:     "Varia de forma moderada",
  Alto:       "Varia bastante",
  MuitoAlto:  "É muito imprevisível",
};

const VALIDADE_PHRASES = {
  MuitoBaixo: "Vence muito rápido",
  Baixo:      "Vence relativamente rápido",
  Neutro:     "Tem prazo de validade médio",
  Alto:       "Dura bastante tempo",
  MuitoAlto:  "Praticamente não vence",
};

const CUSTO_PHRASES = {
  MuitoBaixo: "É um item bem barato",
  Baixo:      "É um item barato",
  Neutro:     "Tem preço médio",
  Alto:       "É um item caro",
  MuitoAlto:  "É um item bem caro",
};

function updateLiveLabel(elId, phraseMap, membershipObj, colorMap) {
  const el = document.getElementById(elId);
  const cat = dominantCategory(membershipObj);
  el.textContent = phraseMap[cat];
  el.style.color = colorMap[cat];
}

const TEXT_COLORS = {
  MuitoBaixo: "var(--moss)",
  Baixo:      "var(--moss)",
  Neutro:     "var(--ink)",
  Alto:       "var(--rust)",
  MuitoAlto:  "var(--rust)",
};

/* ---------- explicação narrativa do resultado ---------- */

function buildWhyText(inputs, membership, delta) {
  // cada fator carrega: a força (grau de pertinência), o texto, e a
  // direção em que ele empurra a recomendação (+1 = comprar mais, -1 = comprar menos)
  const factors = [];

  const alphaCat = dominantCategory(membership.alpha);
  if (alphaCat === "MuitoAlto" || alphaCat === "Alto") {
    factors.push({ weight: membership.alpha[alphaCat], dir: 1, text: "a procura por esse item está em alta, o que pede mais estoque" });
  } else if (alphaCat === "MuitoBaixo" || alphaCat === "Baixo") {
    factors.push({ weight: membership.alpha[alphaCat], dir: -1, text: "a procura por esse item está caindo, o que pede menos estoque" });
  }

  const desvioCat = dominantCategory(membership.desvio);
  if (desvioCat === "Alto" || desvioCat === "MuitoAlto") {
    factors.push({ weight: membership.desvio[desvioCat], dir: 1, text: "esse item é imprevisível, o que pede uma reserva extra de segurança" });
  }

  const validadeCat = dominantCategory(membership.validade);
  if (validadeCat === "MuitoBaixo" || validadeCat === "Baixo") {
    factors.push({ weight: membership.validade[validadeCat], dir: -1, text: "esse item vence rápido, o que pede menos estoque acumulado" });
  } else if (validadeCat === "Alto" || validadeCat === "MuitoAlto") {
    factors.push({ weight: membership.validade[validadeCat], dir: 1, text: "esse item dura bastante, o que permite manter um estoque maior" });
  }

  const custoCat = dominantCategory(membership.custo);
  if (custoCat === "Alto" || custoCat === "MuitoAlto") {
    factors.push({ weight: membership.custo[custoCat], dir: -1, text: "esse item é caro, o que pede cautela para não empatar dinheiro" });
  } else if (custoCat === "MuitoBaixo" || custoCat === "Baixo") {
    factors.push({ weight: membership.custo[custoCat], dir: 1, text: "esse item é barato, o que permite comprar mais sem pesar no caixa" });
  }

  factors.sort((a, b) => b.weight - a.weight);

  const pullingUp = factors.filter(f => f.dir > 0 && f.weight > 0.15);
  const pullingDown = factors.filter(f => f.dir < 0 && f.weight > 0.15);

  // caso 1: nenhum fator relevante de qualquer lado -> realmente neutro
  if (factors.length === 0 || (pullingUp.length === 0 && pullingDown.length === 0)) {
    return "Com as respostas atuais, nenhum fator pesa muito para um lado ou outro — por isso a sugestão é manter sua média de sempre.";
  }

  // caso 2: empate entre forças opostas fortes -> explicar o conflito,
  // em vez de simplesmente dizer "está tudo em equilíbrio".
  // Usamos um limiar baixo (em unidades de delta, que vai de -1 a 1)
  // porque só queremos cair aqui quando o resultado final realmente
  // não tomou um rumo claro de compra.
  if (pullingUp.length > 0 && pullingDown.length > 0 && Math.abs(delta) < 0.025) {
    const up = pullingUp[0].text;
    const down = pullingDown[0].text;
    return `Aqui há fatores puxando para lados opostos: ${up}, mas ao mesmo tempo ${down}. Como as duas forças praticamente se equilibram, a recomendação final acaba ficando bem próxima da sua média normal.`;
  }

  // caso 3: delta relevante -> explicar na direção que ele de fato tomou,
  // citando o fator que mais pesou nessa direção e, se houver, o fator
  // contrário que freou o ajuste
  const sameDir = delta > 0 ? pullingUp : pullingDown;
  const oppDir = delta > 0 ? pullingDown : pullingUp;

  let intro = delta > 0 ? "A recomendação é comprar mais que o normal porque " : "A recomendação é comprar menos que o normal porque ";

  if (sameDir.length === 0) {
    return "Com as respostas atuais, nenhum fator pesa muito para um lado ou outro — por isso a sugestão é manter sua média de sempre.";
  }

  let text = intro + sameDir[0].text;
  if (sameDir.length > 1) {
    text += ", e também porque " + sameDir[1].text;
  }
  if (oppDir.length > 0) {
    text += `. Isso é puxado um pouco para trás porque ${oppDir[0].text}, mas não o suficiente para mudar a direção da recomendação`;
  }
  return text + ".";
}

/* ============================================================
   6. ORQUESTRAÇÃO
   ============================================================ */

function readInputs() {
  return {
    media:    parseFloat(document.getElementById("slider-media").value),
    alpha:    parseFloat(document.getElementById("slider-alpha").value),
    desvio:   parseFloat(document.getElementById("slider-desvio").value),
    validade: parseFloat(document.getElementById("slider-validade").value),
    custo:    parseFloat(document.getElementById("slider-custo").value),
  };
}

function updateAll() {
  const inputs = readInputs();

  // valor cru da média (esse aqui é só um número direto, sem fuzzy)
  document.getElementById("value-media").innerHTML = `${inputs.media.toLocaleString("pt-BR")} <span>un/semana</span>`;

  const result = runFuzzyEngine(inputs);

  // textos vivos das perguntas 2 a 5
  updateLiveLabel("label-alpha", ALPHA_PHRASES, result.membership.alpha, TEXT_COLORS);
  updateLiveLabel("label-desvio", DESVIO_PHRASES, result.membership.desvio, TEXT_COLORS);
  updateLiveLabel("label-validade", VALIDADE_PHRASES, result.membership.validade, TEXT_COLORS);
  updateLiveLabel("label-custo", CUSTO_PHRASES, result.membership.custo, TEXT_COLORS);

  // resultado final
  const delta = Math.abs(result.delta) < 0.0005 ? 0 : result.delta;
  const finalStock = Math.max(0, Math.round(inputs.media + (inputs.media * delta)));
  const diffUnits = finalStock - Math.round(inputs.media);
  const diffPct = inputs.media > 0 ? (delta * 100) : 0;

  document.getElementById("final-value").textContent = finalStock.toLocaleString("pt-BR");
  document.getElementById("compare-media").textContent = `${Math.round(inputs.media).toLocaleString("pt-BR")} un`;

  const diffEl = document.getElementById("compare-diff");
  const heroEl = document.getElementById("final-value");
  if (Math.abs(diffUnits) < 1) {
    diffEl.textContent = "sem alteração";
    diffEl.style.color = "var(--ink)";
    heroEl.style.color = "var(--paper)";
  } else if (diffUnits > 0) {
    diffEl.textContent = `+${diffUnits.toLocaleString("pt-BR")} un (${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(0)}%)`;
    diffEl.style.color = "#e08a5e";
    heroEl.style.color = "#e8a87c";
  } else {
    diffEl.textContent = `${diffUnits.toLocaleString("pt-BR")} un (${diffPct.toFixed(0)}%)`;
    diffEl.style.color = "#9fc28e";
    heroEl.style.color = "#a8cf97";
  }

  // barra visual: -1 a 1 mapeado em 0% a 100%, com o "fill" desenhando
  // do centro (média) até a posição do delta
  const centerPct = 50;
  const deltaPct = centerPct + (delta * 50); // delta em [-1,1] -> [0,100]
  const fillEl = document.getElementById("result-bar-fill");
  const leftEdge = Math.min(centerPct, deltaPct);
  const width = Math.abs(deltaPct - centerPct);
  fillEl.style.left = `${leftEdge}%`;
  fillEl.style.width = `${Math.max(width, 0.3)}%`;
  fillEl.style.background = delta > 0.02 ? "var(--rust)" : (delta < -0.02 ? "var(--moss)" : "var(--ink)");

  // explicação narrativa
  document.getElementById("result-why-text").textContent = buildWhyText(inputs, result.membership, delta);
}

/* ---------- listeners ---------- */
["media", "alpha", "desvio", "validade", "custo"].forEach(name => {
  document.getElementById(`slider-${name}`).addEventListener("input", updateAll);
});

document.getElementById("toggle-explainer").addEventListener("click", function () {
  const body = document.getElementById("explainer-body");
  const expanded = this.getAttribute("aria-expanded") === "true";
  this.setAttribute("aria-expanded", String(!expanded));
  body.hidden = expanded;
});

updateAll();
