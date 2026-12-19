/**
 * Motor de neuroevolución v2 para Criaturas Evolutivas:
 *  - Mutación conjunta de cerebro (pesos, frecuencia) y cuerpo (geometría, masa, agarre, amplitud)
 *  - Mutación topológica real (añadir/quitar nodos, añadir enlaces, convertir hueso <-> músculo)
 *  - Cruce (crossover) de padres con compatibilidad topológica y reajuste limpio de pesos w2/b2
 *  - Archivo de diversidad MAP-Elites (4 nichos: Ligera, Equilibrada, Compleja, Eficiente)
 *  - Instantáneas históricas por generación (máquina del tiempo en la curva de fitness)
 *  - Serialización compacta a URL #hash y JSON para compartir criaturas
 */

import { INPUT_SIZE, evaluateCreatureMetrics } from './physics.js';

export { INPUT_SIZE };
export const HIDDEN_SIZE = 10;

export class PRNG {
  constructor(seed = 2026) {
    this.state = (seed >>> 0) || 1;
    this._spare = null;
  }
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  normal(std = 1) {
    if (this._spare !== null) {
      const v = this._spare;
      this._spare = null;
      return v * std;
    }
    let u = 0;
    while (u <= 1e-12) u = this.next();
    const r = Math.sqrt(-2 * Math.log(u));
    const th = 2 * Math.PI * this.next();
    this._spare = r * Math.sin(th);
    return r * Math.cos(th) * std;
  }
}

export const TEMPLATES = {
  cuadrupedo: {
    id: 'cuadrupedo',
    es: 'Cuadrúpedo',
    en: 'Quadruped',
    nodes: [
      { x: -1.1, y: 0.2, mass: 1.0, friction: 0.94 },
      { x: 0.0, y: 0.2, mass: 1.0, friction: 0.94 },
      { x: 1.1, y: 0.2, mass: 1.0, friction: 0.94 },
      { x: -0.75, y: 1.25, mass: 1.15, friction: 0.7 },
      { x: 0.75, y: 1.25, mass: 1.15, friction: 0.7 },
    ],
    links: [
      { a: 3, b: 4, isMuscle: false },
      { a: 0, b: 3, isMuscle: true },
      { a: 1, b: 3, isMuscle: true },
      { a: 1, b: 4, isMuscle: true },
      { a: 2, b: 4, isMuscle: true },
      { a: 0, b: 1, isMuscle: true },
      { a: 1, b: 2, isMuscle: true },
      { a: 0, b: 4, isMuscle: false },
      { a: 2, b: 3, isMuscle: false },
    ],
  },
  bipedo: {
    id: 'bipedo',
    es: 'Bípedo Zancudo',
    en: 'Biped Strider',
    nodes: [
      { x: -0.75, y: 0.2, mass: 1.05, friction: 0.95 },
      { x: 0.75, y: 0.2, mass: 1.05, friction: 0.95 },
      { x: -0.45, y: 1.35, mass: 1.1, friction: 0.7 },
      { x: 0.45, y: 1.35, mass: 1.1, friction: 0.7 },
      { x: 0.0, y: 2.05, mass: 0.9, friction: 0.65 },
    ],
    links: [
      { a: 2, b: 3, isMuscle: false },
      { a: 2, b: 4, isMuscle: false },
      { a: 3, b: 4, isMuscle: false },
      { a: 0, b: 2, isMuscle: true },
      { a: 1, b: 3, isMuscle: true },
      { a: 0, b: 3, isMuscle: true },
      { a: 1, b: 2, isMuscle: true },
      { a: 0, b: 1, isMuscle: true },
    ],
  },
  oruga: {
    id: 'oruga',
    es: 'Oruga Ondulante',
    en: 'Inchworm',
    nodes: [
      { x: -1.4, y: 0.2, mass: 0.95, friction: 0.96 },
      { x: -0.5, y: 0.2, mass: 1.0, friction: 0.92 },
      { x: 0.5, y: 0.2, mass: 1.0, friction: 0.92 },
      { x: 1.4, y: 0.2, mass: 0.95, friction: 0.96 },
      { x: -0.9, y: 1.05, mass: 1.0, friction: 0.7 },
      { x: 0.9, y: 1.05, mass: 1.0, friction: 0.7 },
    ],
    links: [
      { a: 0, b: 1, isMuscle: true },
      { a: 1, b: 2, isMuscle: true },
      { a: 2, b: 3, isMuscle: true },
      { a: 0, b: 4, isMuscle: false },
      { a: 1, b: 4, isMuscle: true },
      { a: 2, b: 5, isMuscle: true },
      { a: 3, b: 5, isMuscle: false },
      { a: 4, b: 5, isMuscle: true },
      { a: 1, b: 5, isMuscle: false },
      { a: 2, b: 4, isMuscle: false },
    ],
  },
  saltador: {
    id: 'saltador',
    es: 'Saltador',
    en: 'Hopper',
    nodes: [
      { x: -0.8, y: 0.2, mass: 0.95, friction: 0.96 },
      { x: 0.8, y: 0.2, mass: 0.95, friction: 0.96 },
      { x: 0.0, y: 1.45, mass: 1.15, friction: 0.7 },
      { x: 0.9, y: 1.15, mass: 0.85, friction: 0.7 },
    ],
    links: [
      { a: 0, b: 1, isMuscle: true },
      { a: 0, b: 2, isMuscle: true },
      { a: 1, b: 2, isMuscle: true },
      { a: 2, b: 3, isMuscle: false },
      { a: 1, b: 3, isMuscle: true },
      { a: 0, b: 3, isMuscle: true },
    ],
  },
};

export const NICHE_IDS = ['ligera', 'media', 'compleja', 'eficiente'];

export function createBrain(numMuscles, rng = new PRNG(2026)) {
  const outCount = Math.max(1, numMuscles);
  const w1 = Array.from({ length: HIDDEN_SIZE * INPUT_SIZE }, () => rng.normal(0.5));
  const b1 = Array.from({ length: HIDDEN_SIZE }, () => rng.normal(0.18));
  const w2 = Array.from({ length: outCount * HIDDEN_SIZE }, () => rng.normal(0.5));
  const b2 = Array.from({ length: outCount }, () => rng.normal(0.14));
  return {
    inputSize: INPUT_SIZE,
    hiddenSize: HIDDEN_SIZE,
    freq: 3.4 + rng.next() * 3.6,
    w1,
    b1,
    w2,
    b2,
  };
}

export function createGenomeFromTemplate(templateId, rng = new PRNG(2026)) {
  const tpl = TEMPLATES[templateId] || TEMPLATES.cuadrupedo;
  const nodes = tpl.nodes.map((n) => ({
    x: n.x,
    y: n.y,
    mass: n.mass ?? 1.0,
    friction: n.friction ?? 0.9,
  }));
  const links = tpl.links.map((l) => ({
    a: l.a,
    b: l.b,
    isMuscle: Boolean(l.isMuscle),
    stiffness: l.isMuscle ? 265 : 440,
    amp: 0.34,
  }));
  const muscleCount = links.filter((l) => l.isMuscle).length;
  return {
    templateId: tpl.id,
    nodes,
    links,
    brain: createBrain(muscleCount, rng),
  };
}

export function cloneGenome(g) {
  return {
    templateId: g.templateId || 'custom',
    nodes: g.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      mass: n.mass ?? 1.0,
      friction: n.friction ?? 0.9,
    })),
    links: g.links.map((l) => ({
      a: l.a,
      b: l.b,
      isMuscle: Boolean(l.isMuscle),
      stiffness: l.stiffness ?? (l.isMuscle ? 265 : 440),
      amp: l.amp ?? 0.34,
    })),
    brain: {
      inputSize: g.brain.inputSize ?? INPUT_SIZE,
      hiddenSize: g.brain.hiddenSize ?? HIDDEN_SIZE,
      freq: g.brain.freq,
      w1: [...g.brain.w1],
      b1: [...g.brain.b1],
      w2: [...g.brain.w2],
      b2: [...g.brain.b2],
    },
  };
}

/** Comprueba si el grafo de nodos y enlaces es conexo. */
export function isGraphConnected(numNodes, links) {
  if (numNodes <= 1) return true;
  const adj = Array.from({ length: numNodes }, () => []);
  for (const l of links) {
    if (l.a >= 0 && l.a < numNodes && l.b >= 0 && l.b < numNodes && l.a !== l.b) {
      adj[l.a].push(l.b);
      adj[l.b].push(l.a);
    }
  }
  const seen = new Set([0]);
  const q = [0];
  while (q.length) {
    const u = q.shift();
    for (const v of adj[u]) {
      if (!seen.has(v)) {
        seen.add(v);
        q.push(v);
      }
    }
  }
  return seen.size === numNodes;
}

/**
 * Garantiza que el genoma tenga grafo conexo, >= 1 músculo y dimensiones de cerebro exactas.
 */
export function ensureValidGenome(genome, rng = new PRNG(2026)) {
  const g = cloneGenome(genome);
  // Filtrar enlaces inválidos o duplicados
  const seenPairs = new Set();
  const cleanLinks = [];
  for (const l of g.links) {
    if (l.a === l.b || l.a < 0 || l.b < 0 || l.a >= g.nodes.length || l.b >= g.nodes.length) continue;
    const key = l.a < l.b ? `${l.a}:${l.b}` : `${l.b}:${l.a}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    cleanLinks.push(l);
  }
  g.links = cleanLinks;

  // Asegurar conectividad del grafo conectando componentes aisladas al nodo más cercano
  while (!isGraphConnected(g.nodes.length, g.links) && g.nodes.length > 1) {
    const adj = Array.from({ length: g.nodes.length }, () => []);
    for (const l of g.links) {
      adj[l.a].push(l.b);
      adj[l.b].push(l.a);
    }
    const seen = new Set([0]);
    const q = [0];
    while (q.length) {
      const u = q.shift();
      for (const v of adj[u]) if (!seen.has(v)) { seen.add(v); q.push(v); }
    }
    let bestU = 0;
    let bestV = 0;
    let bestD = Infinity;
    for (let v = 0; v < g.nodes.length; v++) {
      if (seen.has(v)) continue;
      for (const u of seen) {
        const d = Math.hypot(g.nodes[u].x - g.nodes[v].x, g.nodes[u].y - g.nodes[v].y);
        if (d < bestD) { bestD = d; bestU = u; bestV = v; }
      }
    }
    g.links.push({ a: bestU, b: bestV, isMuscle: false, stiffness: 440, amp: 0.34 });
  }

  // Asegurar al menos 1 músculo
  if (g.links.length > 0 && !g.links.some((l) => l.isMuscle)) {
    g.links[0].isMuscle = true;
    g.links[0].stiffness = 265;
  }

  // Reajustar tamaño del cerebro si varió inputSize o número de músculos
  const H = g.brain.hiddenSize || HIDDEN_SIZE;
  const I = INPUT_SIZE;
  if ((g.brain.inputSize ?? I) !== I || g.brain.w1.length !== H * I) {
    const oldI = g.brain.inputSize ?? Math.floor(g.brain.w1.length / H);
    const nextW1 = new Array(H * I).fill(0);
    for (let h = 0; h < H; h++) {
      for (let i = 0; i < I; i++) {
        nextW1[h * I + i] = i < oldI ? (g.brain.w1[h * oldI + i] ?? 0) : rng.normal(0.15);
      }
    }
    g.brain.inputSize = I;
    g.brain.w1 = nextW1;
  }
  if (g.brain.b1.length !== H) {
    g.brain.b1 = Array.from({ length: H }, (_, i) => g.brain.b1[i] ?? 0);
  }

  const mCount = Math.max(1, g.links.filter((l) => l.isMuscle).length);
  const neededW2 = mCount * H;
  if (g.brain.w2.length < neededW2) {
    while (g.brain.w2.length < neededW2) g.brain.w2.push(rng.normal(0.15));
  } else if (g.brain.w2.length > neededW2) {
    g.brain.w2.length = neededW2;
  }
  if (g.brain.b2.length < mCount) {
    while (g.brain.b2.length < mCount) g.brain.b2.push(rng.normal(0.05));
  } else if (g.brain.b2.length > mCount) {
    g.brain.b2.length = mCount;
  }

  return g;
}

/** Inserta o elimina limpiamente filas de salida en w2/b2 al mutar músculos. */
function insertMuscleWeights(brain, slotIdx, rng) {
  const H = brain.hiddenSize;
  const newRow = Array.from({ length: H }, () => rng.normal(0.18));
  brain.w2.splice(slotIdx * H, 0, ...newRow);
  brain.b2.splice(slotIdx, 0, rng.normal(0.06));
}

function removeMuscleWeights(brain, slotIdx) {
  const H = brain.hiddenSize;
  brain.w2.splice(slotIdx * H, H);
  brain.b2.splice(slotIdx, 1);
}

/** Cruce (crossover) entre dos padres: combina cerebro y, si son compatibles, morfología. */
export function crossoverGenomes(parentA, parentB, rng) {
  const child = cloneGenome(parentA);
  const H = child.brain.hiddenSize;
  const I = child.brain.inputSize;

  // Mezclar pesos de entrada -> oculta y frecuencia
  if (parentB.brain.w1.length === child.brain.w1.length) {
    for (let i = 0; i < child.brain.w1.length; i++) {
      if (rng.next() < 0.5) child.brain.w1[i] = parentB.brain.w1[i];
    }
    for (let h = 0; h < H; h++) {
      if (rng.next() < 0.5) child.brain.b1[h] = parentB.brain.b1[h];
    }
  }
  if (rng.next() < 0.5) {
    child.brain.freq = 0.5 * (child.brain.freq + parentB.brain.freq);
  }

  // Mezclar capa de salida en músculos solapados
  const minOut = Math.min(child.brain.b2.length, parentB.brain.b2.length);
  for (let o = 0; o < minOut; o++) {
    if (rng.next() < 0.5) {
      child.brain.b2[o] = parentB.brain.b2[o];
      for (let h = 0; h < H; h++) {
        child.brain.w2[o * H + h] = parentB.brain.w2[o * H + h];
      }
    }
  }

  // Si ambos tienen igual cantidad de nodos, interpolar ligeramente la geometría
  if (child.nodes.length === parentB.nodes.length) {
    for (let i = 0; i < child.nodes.length; i++) {
      if (rng.next() < 0.4) {
        const alpha = 0.35 + rng.next() * 0.3;
        child.nodes[i].x = child.nodes[i].x * alpha + parentB.nodes[i].x * (1 - alpha);
        child.nodes[i].y = child.nodes[i].y * alpha + parentB.nodes[i].y * (1 - alpha);
        child.nodes[i].mass = child.nodes[i].mass * alpha + (parentB.nodes[i].mass ?? 1) * (1 - alpha);
        child.nodes[i].friction = child.nodes[i].friction * alpha + (parentB.nodes[i].friction ?? 0.9) * (1 - alpha);
      }
    }
  }
  return ensureValidGenome(child, rng);
}

/**
 * Mutación conjunta de cerebro, cuerpo y (opcionalmente) topología estructural:
 *  - Añadir nodo (hasta 9 nodos) unido a los 2 más cercanos
 *  - Eliminar nodo no crítico (si quedan >= 4 nodos y grafo sigue conexo)
 *  - Convertir enlace hueso <-> músculo preservando pesos de los demás músculos
 *  - Añadir un nuevo enlace entre nodos desconectados
 */
export function mutateGenome(
  parent,
  rng,
  { mutateBody = true, mutateTopology = false, rate = 0.22, strength = 0.35 } = {},
) {
  const g = cloneGenome(parent);

  // 1. Mutar cerebro
  const mutArr = (arr) => {
    for (let i = 0; i < arr.length; i++) {
      if (rng.next() < rate) {
        arr[i] = Math.max(-4, Math.min(4, arr[i] + rng.normal(strength)));
      }
    }
  };
  mutArr(g.brain.w1);
  mutArr(g.brain.b1);
  mutArr(g.brain.w2);
  mutArr(g.brain.b2);
  if (rng.next() < 0.35) {
    g.brain.freq = Math.max(2.0, Math.min(9.5, g.brain.freq + rng.normal(0.52)));
  }

  // 2. Coevolucionar geometría, masa, agarre y amplitud muscular
  if (mutateBody) {
    for (const n of g.nodes) {
      if (rng.next() < 0.24) {
        n.x = Math.max(-1.85, Math.min(1.85, n.x + rng.normal(0.1)));
        n.y = Math.max(0.15, Math.min(2.35, n.y + rng.normal(0.1)));
      }
      if (rng.next() < 0.16) {
        n.friction = Math.max(0.25, Math.min(0.98, (n.friction ?? 0.9) + rng.normal(0.06)));
      }
      if (rng.next() < 0.16) {
        n.mass = Math.max(0.55, Math.min(2.1, (n.mass ?? 1.0) + rng.normal(0.14)));
      }
    }
    for (const l of g.links) {
      if (l.isMuscle && rng.next() < 0.22) {
        l.amp = Math.max(0.16, Math.min(0.44, (l.amp ?? 0.34) + rng.normal(0.04)));
      }
    }
  }

  // 3. Mutación topológica real (estructural)
  if (mutateBody && mutateTopology) {
    const roll = rng.next();
    if (roll < 0.11 && g.links.length > 0) {
      // Convertir hueso <-> músculo en un enlace al azar
      const li = Math.floor(rng.next() * g.links.length);
      const musclesBefore = g.links.slice(0, li).filter((l) => l.isMuscle).length;
      const totalMuscles = g.links.filter((l) => l.isMuscle).length;
      if (g.links[li].isMuscle && totalMuscles > 2) {
        g.links[li].isMuscle = false;
        g.links[li].stiffness = 440;
        removeMuscleWeights(g.brain, musclesBefore);
      } else if (!g.links[li].isMuscle && totalMuscles < 14) {
        g.links[li].isMuscle = true;
        g.links[li].stiffness = 265;
        insertMuscleWeights(g.brain, musclesBefore, rng);
      }
    } else if (roll < 0.19 && g.nodes.length < 9) {
      // Añadir un nuevo nodo y conectarlo a sus 2 vecinos más cercanos
      const anchor = g.nodes[Math.floor(rng.next() * g.nodes.length)];
      const nx = Math.max(-1.8, Math.min(1.8, anchor.x + rng.normal(0.75)));
      const ny = Math.max(0.18, Math.min(2.25, anchor.y + rng.normal(0.55)));
      const newIdx = g.nodes.length;
      g.nodes.push({ x: nx, y: ny, mass: 0.95, friction: ny < 0.5 ? 0.94 : 0.72 });

      const sorted = g.nodes
        .slice(0, newIdx)
        .map((n, i) => ({ i, d: Math.hypot(n.x - nx, n.y - ny) }))
        .sort((a, b) => a.d - b.d);

      for (let k = 0; k < Math.min(2, sorted.length); k++) {
        const makeMuscle = k === 0 && g.links.filter((l) => l.isMuscle).length < 14;
        g.links.push({
          a: sorted[k].i,
          b: newIdx,
          isMuscle: makeMuscle,
          stiffness: makeMuscle ? 265 : 440,
          amp: 0.3,
        });
        if (makeMuscle) {
          const slot = g.links.filter((l) => l.isMuscle).length - 1;
          insertMuscleWeights(g.brain, slot, rng);
        }
      }
      g.templateId = 'evolved';
    } else if (roll < 0.25 && g.nodes.length > 4) {
      // Quitar un nodo si la estructura restante sigue conexa y con >= 2 músculos
      const drop = Math.floor(rng.next() * g.nodes.length);
      const remLinks = g.links
        .filter((l) => l.a !== drop && l.b !== drop)
        .map((l) => ({
          ...l,
          a: l.a > drop ? l.a - 1 : l.a,
          b: l.b > drop ? l.b - 1 : l.b,
        }));
      if (remLinks.filter((l) => l.isMuscle).length >= 2 && isGraphConnected(g.nodes.length - 1, remLinks)) {
        // Remover pesos de los músculos eliminados (de atrás hacia adelante)
        let mIdx = 0;
        const dropSlots = [];
        for (const l of g.links) {
          if (l.isMuscle) {
            if (l.a === drop || l.b === drop) dropSlots.push(mIdx);
            mIdx++;
          }
        }
        for (let k = dropSlots.length - 1; k >= 0; k--) {
          removeMuscleWeights(g.brain, dropSlots[k]);
        }
        g.nodes.splice(drop, 1);
        g.links = remLinks;
        g.templateId = 'evolved';
      }
    } else if (roll < 0.31 && g.links.length < g.nodes.length * 3) {
      // Añadir un nuevo enlace entre dos nodos aún no conectados
      const a = Math.floor(rng.next() * g.nodes.length);
      const b = Math.floor(rng.next() * g.nodes.length);
      if (a !== b && !g.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) {
        const makeMuscle = rng.next() < 0.55 && g.links.filter((l) => l.isMuscle).length < 14;
        g.links.push({ a, b, isMuscle: makeMuscle, stiffness: makeMuscle ? 265 : 440, amp: 0.32 });
        if (makeMuscle) {
          const slot = g.links.filter((l) => l.isMuscle).length - 1;
          insertMuscleWeights(g.brain, slot, rng);
        }
      }
    }
  }

  return ensureValidGenome(g, rng);
}

/** Redondea números de un genoma a 3 decimales para almacenamiento/URL compactos. */
export function roundGenome(genome) {
  const r = (v) => Number(Number(v).toFixed(3));
  return {
    templateId: genome.templateId || 'custom',
    nodes: genome.nodes.map((n) => ({
      x: r(n.x),
      y: r(n.y),
      mass: r(n.mass ?? 1),
      friction: r(n.friction ?? 0.9),
    })),
    links: genome.links.map((l) => ({
      a: l.a,
      b: l.b,
      isMuscle: Boolean(l.isMuscle),
      stiffness: Math.round(l.stiffness ?? (l.isMuscle ? 265 : 440)),
      amp: r(l.amp ?? 0.34),
    })),
    brain: {
      inputSize: genome.brain.inputSize ?? INPUT_SIZE,
      hiddenSize: genome.brain.hiddenSize ?? HIDDEN_SIZE,
      freq: r(genome.brain.freq),
      w1: genome.brain.w1.map(r),
      b1: genome.brain.b1.map(r),
      w2: genome.brain.w2.map(r),
      b2: genome.brain.b2.map(r),
    },
  };
}

/** Codifica un genoma en una cadena Base64 URL-safe compacta para `#creature=...`. */
export function encodeGenomeToHash(genome) {
  const compact = roundGenome(genome);
  const json = JSON.stringify(compact);
  let b64;
  if (typeof Buffer !== 'undefined') {
    b64 = Buffer.from(json, 'utf8').toString('base64');
  } else {
    b64 = btoa(unescape(encodeURIComponent(json)));
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodifica un genoma desde Base64 URL-safe y valida estructura/cerebro. */
export function decodeGenomeFromHash(hashStr) {
  if (!hashStr || typeof hashStr !== 'string') return null;
  try {
    let b64 = hashStr.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    let json;
    if (typeof Buffer !== 'undefined') {
      json = Buffer.from(b64, 'base64').toString('utf8');
    } else {
      json = decodeURIComponent(escape(atob(b64)));
    }
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed?.nodes) || parsed.nodes.length < 3 || !Array.isArray(parsed?.links) || !parsed?.brain) {
      return null;
    }
    return ensureValidGenome(parsed, new PRNG(2026));
  } catch {
    return null;
  }
}

/** Clasifica un genoma en su nicho morfológico MAP-Elites. */
export function getMorphNicheId(genome) {
  const n = genome.nodes.length;
  if (n <= 4) return 'ligera';
  if (n <= 6) return 'media';
  return 'compleja';
}

/**
 * Población evolutiva determinista con:
 *  - Elitismo + selección por torneo + cruce (crossover) + mutación topológica
 *  - Archivo MAP-Elites de 4 nichos (ligera, media, compleja, eficiente)
 *  - Instantáneas por generación para línea del tiempo interactiva
 */
export class EvolutionEngine {
  constructor({
    populationSize = 24,
    terrainId = 'llano',
    taskId = 'velocidad',
    templateId = 'cuadrupedo',
    mutateBody = true,
    mutateTopology = true,
    seed = 2026,
    baseGenome = null,
    initialGeneration = 0,
    initialHistory = null,
    initialSnapshots = null,
    initialNiches = null,
  } = {}) {
    this.populationSize = populationSize;
    this.terrainId = terrainId;
    this.taskId = taskId;
    this.mutateBody = mutateBody;
    this.mutateTopology = mutateTopology;
    this.rng = new PRNG(seed);
    this.generation = initialGeneration;
    this.history = initialHistory ? [...initialHistory] : [];
    this.snapshots = initialSnapshots ? initialSnapshots.map((s) => ({ ...s, genome: cloneGenome(s.genome) })) : [];
    this.niches = {};
    if (initialNiches) {
      for (const [k, v] of Object.entries(initialNiches)) {
        if (v?.genome) this.niches[k] = { ...v, genome: cloneGenome(v.genome) };
      }
    }

    const tplKeys = Object.keys(TEMPLATES);
    this.population = [];
    for (let i = 0; i < populationSize; i++) {
      let g;
      if (baseGenome) {
        g =
          i === 0
            ? ensureValidGenome(baseGenome, this.rng)
            : mutateGenome(baseGenome, this.rng, {
                mutateBody,
                mutateTopology: mutateTopology && i > Math.floor(populationSize * 0.55),
                rate: 0.3,
                strength: 0.42,
              });
      } else {
        // Sembrar la mayoría con la plantilla elegida + diversidad en nichos si topología está activa
        const useTpl = mutateTopology && i >= Math.floor(populationSize * 0.72)
          ? tplKeys[i % tplKeys.length]
          : templateId;
        g = createGenomeFromTemplate(useTpl, this.rng);
      }
      this.population.push({ genome: g, fitness: 0, efficiency: 0, metric: 0 });
    }
    this.bestEver = { genome: cloneGenome(this.population[0].genome), fitness: -Infinity, efficiency: 0, metric: 0 };
    if (initialHistory?.length && baseGenome) {
      const topHist = initialHistory[initialHistory.length - 1].bestEver;
      this.bestEver = { genome: ensureValidGenome(baseGenome, this.rng), fitness: topHist, efficiency: 0, metric: topHist };
    }
  }

  _updateNiche(nicheId, ind, scoreField = 'fitness') {
    const cur = this.niches[nicheId];
    const val = ind[scoreField];
    if (!cur || val > cur[scoreField]) {
      this.niches[nicheId] = {
        nicheId,
        gen: this.generation,
        fitness: Number(ind.fitness.toFixed(2)),
        metric: Number((ind.metric ?? ind.fitness).toFixed(2)),
        efficiency: Number((ind.efficiency ?? 0).toFixed(2)),
        nodes: ind.genome.nodes.length,
        muscles: ind.genome.links.filter((l) => l.isMuscle).length,
        genome: roundGenome(ind.genome),
      };
    }
  }

  /** Evalúa la generación actual, actualiza MAP-Elites e historial, y crea la siguiente generación. */
  evolveOneGeneration(durationSec = 8.0) {
    let sum = 0;
    for (const ind of this.population) {
      const m = evaluateCreatureMetrics(ind.genome, this.terrainId, durationSec, this.taskId);
      ind.fitness = m.fitness;
      ind.efficiency = m.efficiency;
      ind.metric = m.metric;
      sum += ind.fitness;
    }
    this.population.sort((a, b) => b.fitness - a.fitness);

    this.generation += 1;

    const best = this.population[0];
    if (best.fitness > this.bestEver.fitness) {
      this.bestEver = {
        genome: cloneGenome(best.genome),
        fitness: best.fitness,
        efficiency: best.efficiency,
        metric: best.metric,
      };
    }

    // Actualizar archivo de nichos MAP-Elites
    for (const ind of this.population) {
      const morphKey = getMorphNicheId(ind.genome);
      this._updateNiche(morphKey, ind, 'fitness');
      if (ind.fitness > 2.2) {
        this._updateNiche('eficiente', ind, 'efficiency');
      }
    }

    const mean = sum / this.population.length;
    const histEntry = {
      gen: this.generation,
      best: Number(best.fitness.toFixed(2)),
      mean: Number(mean.toFixed(2)),
      bestEver: Number(this.bestEver.fitness.toFixed(2)),
      efficiency: Number(this.bestEver.efficiency.toFixed(2)),
    };
    this.history.push(histEntry);

    // Guardar instantánea histórica para la línea del tiempo interactiva
    this.snapshots.push({
      gen: this.generation,
      fitness: Number(best.fitness.toFixed(2)),
      bestEver: Number(this.bestEver.fitness.toFixed(2)),
      genome: roundGenome(best.genome),
    });
    if (this.snapshots.length > 90) {
      // Conservar primera, hitos espaciados y las últimas 40
      const head = this.snapshots.slice(0, 50).filter((_, i) => i % 2 === 0);
      this.snapshots = [...head, ...this.snapshots.slice(50)];
    }

    // Construir siguiente generación: elitismo top-3 + inyección de nichos + cruce + torneo + mutación
    const nextPop = [];
    const elites = Math.min(3, this.population.length);
    for (let i = 0; i < elites; i++) {
      nextPop.push({ genome: cloneGenome(this.population[i].genome), fitness: 0, efficiency: 0, metric: 0 });
    }

    // Preservar 1 representante mutado de un nicho morfológico distinto para sostener diversidad
    if (this.mutateBody && this.mutateTopology) {
      const nichePool = Object.values(this.niches);
      if (nichePool.length > 1 && nextPop.length < this.populationSize) {
        const pick = nichePool[this.generation % nichePool.length];
        nextPop.push({
          genome: mutateGenome(pick.genome, this.rng, {
            mutateBody: true,
            mutateTopology: true,
            rate: 0.24,
            strength: 0.34,
          }),
          fitness: 0,
          efficiency: 0,
          metric: 0,
        });
      }
    }

    const pickParent = () => {
      let winner = this.population[Math.floor(this.rng.next() * this.population.length)];
      for (let t = 0; t < 3; t++) {
        const cand = this.population[Math.floor(this.rng.next() * this.population.length)];
        if (cand.fitness > winner.fitness) winner = cand;
      }
      return winner.genome;
    };

    while (nextPop.length < this.populationSize) {
      const p1 = pickParent();
      let base = p1;
      if (this.rng.next() < 0.38) {
        const p2 = pickParent();
        base = crossoverGenomes(p1, p2, this.rng);
      }
      const child = mutateGenome(base, this.rng, {
        mutateBody: this.mutateBody,
        mutateTopology: this.mutateTopology,
        rate: 0.23,
        strength: 0.34,
      });
      nextPop.push({ genome: child, fitness: 0, efficiency: 0, metric: 0 });
    }

    this.population = nextPop;
    return histEntry;
  }
}
