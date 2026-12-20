/**
 * Motor de neuroevolución v3 para Criaturas Evolutivas:
 *  - Cerebro con 14 sensores, memoria recurrente Elman (`wh`) y desfase CPG por músculo (`phaseShift`)
 *  - Mutación topológica real (añadir/quitar nodos, nuevos enlaces, hueso <-> músculo) + cruce
 *  - Archivo de diversidad MAP-Elites (4 nichos: Compacta, Equilibrada, Articulada, Eco-Eficiente)
 *  - Árbol filogenético vivo (`phylogeny`) que rastrea especiación morfológica y linajes ancestrales
 *  - Motor de coevolución competitiva (`ArenaCoEvolution`) al estilo Karl Sims (carrera armamentista)
 *  - Serialización compacta a URL `#creature=...` y JSON compatible con v1/v2/v3
 */

import { INPUT_SIZE, evaluateCreatureMetrics, evaluateArenaDuel } from './physics.js';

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
    es: 'Oruga / Anguila',
    en: 'Inchworm / Eel',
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
export const ATLAS_SIZE = 5;

export function getAtlasCoords(genome, efficiency = 0) {
  const col = Math.max(0, Math.min(ATLAS_SIZE - 1, (genome?.nodes?.length ?? 5) - 3));
  const row = Math.max(0, Math.min(ATLAS_SIZE - 1, Math.floor(Math.max(0, efficiency) / 2.2)));
  return { col, row, key: `${col},${row}` };
}

export function mergeAtlasGrids(target = {}, incoming = {}) {
  const out = { ...target };
  if (!incoming || typeof incoming !== 'object') return out;
  for (const [k, cell] of Object.entries(incoming)) {
    if (!cell?.genome) continue;
    if (!out[k] || cell.fitness > out[k].fitness) {
      out[k] = { ...cell, genome: roundGenome(cell.genome) };
    }
  }
  return out;
}

export function morphSignature(genome) {
  const m = genome.links.filter((l) => l.isMuscle).length;
  return `${genome.nodes.length}m·${m}M`;
}

export function createBrain(numMuscles, rng = new PRNG(2026)) {
  const outCount = Math.max(1, numMuscles);
  const w1 = Array.from({ length: HIDDEN_SIZE * INPUT_SIZE }, () => rng.normal(0.5));
  const b1 = Array.from({ length: HIDDEN_SIZE }, () => rng.normal(0.18));
  const wh = Array.from({ length: HIDDEN_SIZE }, () => rng.normal(0.26));
  const w2 = Array.from({ length: outCount * HIDDEN_SIZE }, () => rng.normal(0.5));
  const b2 = Array.from({ length: outCount }, () => rng.normal(0.14));
  const phaseShift = Array.from({ length: outCount }, (_, i) =>
    Number(((i / outCount) * Math.PI * 1.5 + rng.normal(0.25)).toFixed(3)),
  );
  const hebb = {
    eta: Math.max(0.06, Math.min(0.65, 0.26 + rng.normal(0.1))),
    a: Math.max(-1.0, Math.min(1.2, 0.55 + rng.normal(0.25))),
    b: Math.max(-0.6, Math.min(0.6, 0.08 + rng.normal(0.15))),
    c: Math.max(-0.6, Math.min(0.6, -0.06 + rng.normal(0.15))),
  };
  return {
    inputSize: INPUT_SIZE,
    hiddenSize: HIDDEN_SIZE,
    freq: 3.4 + rng.next() * 3.6,
    w1,
    b1,
    wh,
    w2,
    b2,
    phaseShift,
    hebb,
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
    lineageId: 'sp-1',
    nodes,
    links,
    brain: createBrain(muscleCount, rng),
  };
}

export function cloneGenome(g) {
  const hb = g.brain.hebb || { eta: 0.28, a: 0.58, b: 0.08, c: -0.06 };
  return {
    templateId: g.templateId || 'custom',
    lineageId: g.lineageId || 'sp-1',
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
      wh: g.brain.wh ? [...g.brain.wh] : new Array(g.brain.hiddenSize ?? HIDDEN_SIZE).fill(0),
      w2: [...g.brain.w2],
      b2: [...g.brain.b2],
      phaseShift: g.brain.phaseShift ? [...g.brain.phaseShift] : new Array(g.brain.b2.length).fill(0),
      hebb: {
        eta: hb.eta ?? 0.28,
        a: hb.a ?? 0.58,
        b: hb.b ?? 0.08,
        c: hb.c ?? -0.06,
      },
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

/** Garantiza que el genoma tenga grafo conexo, >= 1 músculo y dimensiones recurrentes exactas. */
export function ensureValidGenome(genome, rng = new PRNG(2026)) {
  const g = cloneGenome(genome);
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
      for (const v of adj[u]) {
        if (!seen.has(v)) {
          seen.add(v);
          q.push(v);
        }
      }
    }
    let bestU = 0;
    let bestV = 0;
    let bestD = Infinity;
    for (let v = 0; v < g.nodes.length; v++) {
      if (seen.has(v)) continue;
      for (const u of seen) {
        const d = Math.hypot(g.nodes[u].x - g.nodes[v].x, g.nodes[u].y - g.nodes[v].y);
        if (d < bestD) {
          bestD = d;
          bestU = u;
          bestV = v;
        }
      }
    }
    g.links.push({ a: bestU, b: bestV, isMuscle: false, stiffness: 440, amp: 0.34 });
  }

  if (g.links.length > 0 && !g.links.some((l) => l.isMuscle)) {
    g.links[0].isMuscle = true;
    g.links[0].stiffness = 265;
  }

  const H = g.brain.hiddenSize || HIDDEN_SIZE;
  const I = INPUT_SIZE;
  if ((g.brain.inputSize ?? I) !== I || g.brain.w1.length !== H * I) {
    const oldI = g.brain.inputSize ?? Math.floor(g.brain.w1.length / H);
    const nextW1 = new Array(H * I).fill(0);
    for (let h = 0; h < H; h++) {
      for (let i = 0; i < I; i++) {
        nextW1[h * I + i] = i < oldI ? (g.brain.w1[h * oldI + i] ?? 0) : rng.normal(0.14);
      }
    }
    g.brain.inputSize = I;
    g.brain.w1 = nextW1;
  }
  if (g.brain.b1.length !== H) {
    g.brain.b1 = Array.from({ length: H }, (_, i) => g.brain.b1[i] ?? 0);
  }
  if (!Array.isArray(g.brain.wh) || g.brain.wh.length !== H) {
    g.brain.wh = Array.from({ length: H }, (_, i) => g.brain.wh?.[i] ?? 0);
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
  if (!Array.isArray(g.brain.phaseShift)) g.brain.phaseShift = [];
  if (g.brain.phaseShift.length < mCount) {
    while (g.brain.phaseShift.length < mCount) g.brain.phaseShift.push(rng.normal(0.4));
  } else if (g.brain.phaseShift.length > mCount) {
    g.brain.phaseShift.length = mCount;
  }
  if (!g.brain.hebb || typeof g.brain.hebb !== 'object') {
    g.brain.hebb = { eta: 0.28, a: 0.58, b: 0.08, c: -0.06 };
  }

  return g;
}

function insertMuscleWeights(brain, slotIdx, rng) {
  const H = brain.hiddenSize;
  const newRow = Array.from({ length: H }, () => rng.normal(0.18));
  brain.w2.splice(slotIdx * H, 0, ...newRow);
  brain.b2.splice(slotIdx, 0, rng.normal(0.06));
  brain.phaseShift.splice(slotIdx, 0, rng.normal(0.5));
}

function removeMuscleWeights(brain, slotIdx) {
  const H = brain.hiddenSize;
  brain.w2.splice(slotIdx * H, H);
  brain.b2.splice(slotIdx, 1);
  brain.phaseShift.splice(slotIdx, 1);
}

/** Cruce (crossover) entre dos padres preservando memoria recurrente, regla Hebbiana y linaje. */
export function crossoverGenomes(parentA, parentB, rng) {
  const child = cloneGenome(parentA);
  const H = child.brain.hiddenSize;

  if (parentB.brain.w1.length === child.brain.w1.length) {
    for (let i = 0; i < child.brain.w1.length; i++) {
      if (rng.next() < 0.5) child.brain.w1[i] = parentB.brain.w1[i];
    }
    for (let h = 0; h < H; h++) {
      if (rng.next() < 0.5) child.brain.b1[h] = parentB.brain.b1[h];
      if (rng.next() < 0.5 && parentB.brain.wh) child.brain.wh[h] = parentB.brain.wh[h];
    }
  }
  if (rng.next() < 0.5) {
    child.brain.freq = 0.5 * (child.brain.freq + parentB.brain.freq);
  }
  if (parentB.brain.hebb && rng.next() < 0.5) {
    child.brain.hebb.eta = 0.5 * (child.brain.hebb.eta + (parentB.brain.hebb.eta ?? 0.28));
    child.brain.hebb.a = 0.5 * (child.brain.hebb.a + (parentB.brain.hebb.a ?? 0.58));
    child.brain.hebb.b = 0.5 * (child.brain.hebb.b + (parentB.brain.hebb.b ?? 0.08));
    child.brain.hebb.c = 0.5 * (child.brain.hebb.c + (parentB.brain.hebb.c ?? -0.06));
  }

  const minOut = Math.min(child.brain.b2.length, parentB.brain.b2.length);
  for (let o = 0; o < minOut; o++) {
    if (rng.next() < 0.5) {
      child.brain.b2[o] = parentB.brain.b2[o];
      if (parentB.brain.phaseShift) child.brain.phaseShift[o] = parentB.brain.phaseShift[o] ?? 0;
      for (let h = 0; h < H; h++) {
        child.brain.w2[o * H + h] = parentB.brain.w2[o * H + h];
      }
    }
  }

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

/** Mutación conjunta de cerebro (pesos, memoria recurrente, plasticidad Hebbiana, desfase), cuerpo y topología. */
export function mutateGenome(
  parent,
  rng,
  { mutateBody = true, mutateTopology = false, rate = 0.22, strength = 0.35 } = {},
) {
  const g = cloneGenome(parent);

  const mutArr = (arr, limit = 4) => {
    for (let i = 0; i < arr.length; i++) {
      if (rng.next() < rate) {
        arr[i] = Math.max(-limit, Math.min(limit, arr[i] + rng.normal(strength)));
      }
    }
  };
  mutArr(g.brain.w1, 4);
  mutArr(g.brain.b1, 3);
  mutArr(g.brain.wh, 1.5);
  mutArr(g.brain.w2, 4);
  mutArr(g.brain.b2, 3);
  mutArr(g.brain.phaseShift, Math.PI * 2);

  if (rng.next() < 0.35) {
    g.brain.freq = Math.max(2.0, Math.min(9.5, g.brain.freq + rng.normal(0.52)));
  }
  if (rng.next() < 0.32 && g.brain.hebb) {
    g.brain.hebb.eta = Math.max(0.04, Math.min(0.75, g.brain.hebb.eta + rng.normal(0.07)));
    g.brain.hebb.a = Math.max(-1.2, Math.min(1.4, g.brain.hebb.a + rng.normal(0.16)));
    g.brain.hebb.b = Math.max(-0.8, Math.min(0.8, g.brain.hebb.b + rng.normal(0.1)));
    g.brain.hebb.c = Math.max(-0.8, Math.min(0.8, g.brain.hebb.c + rng.normal(0.1)));
  }

  if (mutateBody) {
    for (const n of g.nodes) {
      if (rng.next() < 0.24) {
        n.x = Math.max(-1.85, Math.min(1.85, n.x + rng.normal(0.1)));
        n.y = Math.max(0.15, Math.min(2.35, n.y + rng.normal(0.1)));
      }
      if (rng.next() < 0.16) {
        n.friction = Math.max(0.22, Math.min(0.98, (n.friction ?? 0.9) + rng.normal(0.06)));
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

  if (mutateBody && mutateTopology) {
    const roll = rng.next();
    if (roll < 0.11 && g.links.length > 0) {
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
      const drop = Math.floor(rng.next() * g.nodes.length);
      const remLinks = g.links
        .filter((l) => l.a !== drop && l.b !== drop)
        .map((l) => ({
          ...l,
          a: l.a > drop ? l.a - 1 : l.a,
          b: l.b > drop ? l.b - 1 : l.b,
        }));
      if (remLinks.filter((l) => l.isMuscle).length >= 2 && isGraphConnected(g.nodes.length - 1, remLinks)) {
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

/** Redondea números de un genoma a 3 decimales para almacenamiento y URL compactos. */
export function roundGenome(genome) {
  const r = (v) => Number(Number(v).toFixed(3));
  return {
    templateId: genome.templateId || 'custom',
    lineageId: genome.lineageId || 'sp-1',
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
      wh: (genome.brain.wh || new Array(HIDDEN_SIZE).fill(0)).map(r),
      w2: genome.brain.w2.map(r),
      b2: genome.brain.b2.map(r),
      phaseShift: (genome.brain.phaseShift || new Array(genome.brain.b2.length).fill(0)).map(r),
      hebb: genome.brain.hebb
        ? {
            eta: r(genome.brain.hebb.eta ?? 0.28),
            a: r(genome.brain.hebb.a ?? 0.58),
            b: r(genome.brain.hebb.b ?? 0.08),
            c: r(genome.brain.hebb.c ?? -0.06),
          }
        : { eta: 0.28, a: 0.58, b: 0.08, c: -0.06 },
    },
  };
}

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

export function getMorphNicheId(genome) {
  const n = genome.nodes.length;
  if (n <= 4) return 'ligera';
  if (n <= 6) return 'media';
  return 'compleja';
}

/** Resume de forma educativa y visual qué mutaciones ocurrieron entre un padre y su hijo. */
export function describeGenomeDiff(parent, child, didCrossover = false) {
  const tags = [];
  if (didCrossover) tags.push('crossover');
  const pNodes = parent.nodes.length;
  const cNodes = child.nodes.length;
  const pMusc = parent.links.filter((l) => l.isMuscle).length;
  const cMusc = child.links.filter((l) => l.isMuscle).length;
  const pLinks = parent.links.length;
  const cLinks = child.links.length;

  let changedNodeIdx = -1;
  let changedLinkIdx = -1;

  if (cNodes > pNodes) {
    tags.push('topo_add_node');
    changedNodeIdx = cNodes - 1;
    changedLinkIdx = cLinks - 1;
  } else if (cNodes < pNodes) {
    tags.push('topo_del_node');
  } else if (cMusc > pMusc) {
    tags.push('topo_add_muscle');
    for (let i = 0; i < cLinks; i++) {
      if (child.links[i].isMuscle && (!parent.links[i] || !parent.links[i].isMuscle)) {
        changedLinkIdx = i;
        break;
      }
    }
  } else if (cMusc < pMusc) {
    tags.push('topo_del_muscle');
  } else if (cLinks !== pLinks) {
    tags.push('topo_link');
    changedLinkIdx = cLinks - 1;
  }

  // Detectar cambio de geometría / masa / agarre
  let maxGeomDelta = 0;
  for (let i = 0; i < Math.min(pNodes, cNodes); i++) {
    const d = Math.hypot(child.nodes[i].x - parent.nodes[i].x, child.nodes[i].y - parent.nodes[i].y);
    if (d > maxGeomDelta) {
      maxGeomDelta = d;
      if (changedNodeIdx < 0 && d > 0.03) changedNodeIdx = i;
    }
  }
  if (maxGeomDelta > 0.03) tags.push('body');

  if (Math.abs((child.brain?.freq ?? 0) - (parent.brain?.freq ?? 0)) > 0.12) {
    tags.push('freq');
  }
  tags.push('brain');

  return { tags: tags.slice(0, 3), changedNodeIdx, changedLinkIdx };
}

/**
 * Población evolutiva determinista con:
 *  - Elitismo + selección por torneo + cruce + mutación topológica + memoria recurrente
 *  - Archivo MAP-Elites (ligera, media, compleja, eficiente)
 *  - Árbol Filogenético vivo (`phylogeny`) con ramificaciones de linaje clicables
 *  - Registro visual del último nacimiento (`lastBirth`: Padre A × Padre B -> Hijo mutado)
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
    initialAtlas = null,
    initialPhylogeny = null,
    initialLastBirth = null,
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
    this.lastBirth = initialLastBirth || null;
    this.niches = {};
    if (initialNiches) {
      for (const [k, v] of Object.entries(initialNiches)) {
        if (v?.genome) this.niches[k] = { ...v, genome: cloneGenome(v.genome) };
      }
    }
    this.atlasGrid = {};
    if (initialAtlas) {
      for (const [k, v] of Object.entries(initialAtlas)) {
        if (v?.genome) this.atlasGrid[k] = { ...v, genome: cloneGenome(v.genome) };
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
        const useTpl =
          mutateTopology && i >= Math.floor(populationSize * 0.72) ? tplKeys[i % tplKeys.length] : templateId;
        g = createGenomeFromTemplate(useTpl, this.rng);
      }
      this.population.push({ genome: g, fitness: 0, efficiency: 0, metric: 0, gait: 'trote' });
    }

    // Inicializar o restaurar árbol filogenético
    if (Array.isArray(initialPhylogeny) && initialPhylogeny.length > 0) {
      this.phylogeny = initialPhylogeny.map((sp) => ({ ...sp, genome: cloneGenome(sp.genome) }));
      const maxSeq = Math.max(
        1,
        ...this.phylogeny.map((sp) => Number(String(sp.id).replace(/\D+/g, '')) || 1),
      );
      this._speciesSeq = maxSeq;
    } else {
      const founder = this.population[0].genome;
      founder.lineageId = 'sp-1';
      this._speciesSeq = 1;
      this.phylogeny = [
        {
          id: 'sp-1',
          parentId: null,
          gen: initialGeneration,
          sig: morphSignature(founder),
          nodes: founder.nodes.length,
          muscles: founder.links.filter((l) => l.isMuscle).length,
          nicheId: getMorphNicheId(founder),
          gait: 'trote',
          fitness: 0,
          genome: roundGenome(founder),
        },
      ];
      for (const ind of this.population) ind.genome.lineageId = 'sp-1';
    }

    this.bestEver = {
      genome: cloneGenome(this.population[0].genome),
      fitness: -Infinity,
      efficiency: 0,
      metric: 0,
      gait: 'trote',
    };
    if (initialHistory?.length && baseGenome) {
      const topHist = initialHistory[initialHistory.length - 1].bestEver;
      this.bestEver = {
        genome: ensureValidGenome(baseGenome, this.rng),
        fitness: topHist,
        efficiency: 0,
        metric: topHist,
        gait: 'trote',
      };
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
        gait: ind.gait || 'trote',
        nodes: ind.genome.nodes.length,
        muscles: ind.genome.links.filter((l) => l.isMuscle).length,
        genome: roundGenome(ind.genome),
      };
    }
  }

  _updateAtlas(ind) {
    const { col, row, key } = getAtlasCoords(ind.genome, ind.efficiency);
    const cur = this.atlasGrid[key];
    if (!cur || ind.fitness > cur.fitness) {
      this.atlasGrid[key] = {
        col,
        row,
        key,
        gen: this.generation,
        fitness: Number(ind.fitness.toFixed(2)),
        metric: Number((ind.metric ?? ind.fitness).toFixed(2)),
        efficiency: Number((ind.efficiency ?? 0).toFixed(2)),
        gait: ind.gait || 'trote',
        nodes: ind.genome.nodes.length,
        muscles: ind.genome.links.filter((l) => l.isMuscle).length,
        genome: roundGenome(ind.genome),
      };
    }
  }

  _recordPhylogenyEvents(prevBestFitness) {
    const knownIds = new Set(this.phylogeny.map((s) => s.id));
    const knownSigs = new Set(this.phylogeny.map((s) => s.sig));

    // Actualizar fitness de la raíz si era 0 en Gen 1
    if (this.phylogeny.length === 1 && this.phylogeny[0].fitness === 0 && this.population[0]) {
      this.phylogeny[0].fitness = Number(this.population[0].fitness.toFixed(2));
      this.phylogeny[0].gait = this.population[0].gait;
      this.phylogeny[0].genome = roundGenome(this.population[0].genome);
    }

    // Revisar los mejores individuos en busca de ramificación morfológica o salto adaptativo
    const topSlice = this.population.slice(0, 6);
    for (const ind of topSlice) {
      const sig = morphSignature(ind.genome);
      const parentId = knownIds.has(ind.genome.lineageId) ? ind.genome.lineageId : this.phylogeny[0].id;
      const parentNode = this.phylogeny.find((s) => s.id === parentId) || this.phylogeny[0];

      const isNewMorph = !knownSigs.has(sig) && ind.fitness > Math.max(0.6, this.bestEver.fitness * 0.42);
      const isBreakthrough =
        ind === this.population[0] &&
        Number.isFinite(prevBestFitness) &&
        ind.fitness > Math.max(prevBestFitness + 1.8, prevBestFitness * 1.15) &&
        this.generation - parentNode.gen >= 4;

      if (isNewMorph || isBreakthrough) {
        if (this.phylogeny.length >= 13) {
          // Podar una hoja intermedia no ancestral ni campeona para mantener el árbol legible
          const parentRefs = new Set(this.phylogeny.map((s) => s.parentId).filter(Boolean));
          let pruneIdx = -1;
          let worstFit = Infinity;
          for (let i = 1; i < this.phylogeny.length; i++) {
            const cand = this.phylogeny[i];
            if (!parentRefs.has(cand.id) && cand.fitness < worstFit) {
              worstFit = cand.fitness;
              pruneIdx = i;
            }
          }
          if (pruneIdx > 0 && ind.fitness > worstFit) {
            knownIds.delete(this.phylogeny[pruneIdx].id);
            this.phylogeny.splice(pruneIdx, 1);
          } else if (this.phylogeny.length >= 13) {
            continue;
          }
        }

        const newId = `sp-${++this._speciesSeq}`;
        ind.genome.lineageId = newId;
        const entry = {
          id: newId,
          parentId: parentNode.id,
          gen: this.generation,
          sig,
          nodes: ind.genome.nodes.length,
          muscles: ind.genome.links.filter((l) => l.isMuscle).length,
          nicheId: getMorphNicheId(ind.genome),
          gait: ind.gait || 'trote',
          fitness: Number(ind.fitness.toFixed(2)),
          genome: roundGenome(ind.genome),
        };
        this.phylogeny.push(entry);
        knownIds.add(newId);
        knownSigs.add(sig);
      } else if (parentNode.sig === sig && ind.fitness > parentNode.fitness) {
        parentNode.fitness = Number(ind.fitness.toFixed(2));
        parentNode.gait = ind.gait || parentNode.gait;
        parentNode.genome = roundGenome(ind.genome);
      }
    }
  }

  /** Evalúa la generación actual, actualiza MAP-Elites + árbol filogenético y crea la siguiente generación. */
  evolveOneGeneration(durationSec = 8.0) {
    const prevBestFitness = this.bestEver.fitness;
    let sum = 0;
    for (const ind of this.population) {
      const m = evaluateCreatureMetrics(ind.genome, this.terrainId, durationSec, this.taskId);
      ind.fitness = m.fitness;
      ind.efficiency = m.efficiency;
      ind.metric = m.metric;
      ind.gait = m.gait;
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
        gait: best.gait,
      };
    }

    for (const ind of this.population) {
      const morphKey = getMorphNicheId(ind.genome);
      this._updateNiche(morphKey, ind, 'fitness');
      if (ind.fitness > 2.0) {
        this._updateNiche('eficiente', ind, 'efficiency');
      }
      this._updateAtlas(ind);
    }

    this._recordPhylogenyEvents(prevBestFitness);
    if (this.population[0].fitness >= this.bestEver.fitness) {
      this.bestEver.genome.lineageId = this.population[0].genome.lineageId;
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

    this.snapshots.push({
      gen: this.generation,
      fitness: Number(best.fitness.toFixed(2)),
      bestEver: Number(this.bestEver.fitness.toFixed(2)),
      genome: roundGenome(best.genome),
    });
    if (this.snapshots.length > 90) {
      const head = this.snapshots.slice(0, 50).filter((_, i) => i % 2 === 0);
      this.snapshots = [...head, ...this.snapshots.slice(50)];
    }

    const nextPop = [];
    const elites = Math.min(3, this.population.length);
    for (let i = 0; i < elites; i++) {
      nextPop.push({
        genome: cloneGenome(this.population[i].genome),
        fitness: 0,
        efficiency: 0,
        metric: 0,
        gait: 'trote',
      });
    }

    if (this.mutateBody && this.mutateTopology) {
      const atlasCells = Object.values(this.atlasGrid);
      const nichePool = atlasCells.length > 2 ? atlasCells : Object.values(this.niches);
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
          gait: 'trote',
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

    let recordedBirth = null;
    const pTopA = this.population[0];
    const pTopB = this.population[1] || this.population[0];

    while (nextPop.length < this.populationSize) {
      const isShowcaseBirth = !recordedBirth;
      const p1 = isShowcaseBirth ? pTopA.genome : pickParent();
      let base = p1;
      let didCross = false;
      if (isShowcaseBirth || this.rng.next() < 0.38) {
        const p2 = isShowcaseBirth ? pTopB.genome : pickParent();
        base = crossoverGenomes(p1, p2, this.rng);
        didCross = true;
      }
      const child = mutateGenome(base, this.rng, {
        mutateBody: this.mutateBody,
        mutateTopology: this.mutateTopology,
        rate: 0.23,
        strength: 0.34,
      });
      if (isShowcaseBirth) {
        const diff = describeGenomeDiff(pTopA.genome, child, didCross);
        recordedBirth = {
          gen: this.generation,
          parentA: roundGenome(pTopA.genome),
          fitA: Number(pTopA.fitness.toFixed(1)),
          parentB: roundGenome(pTopB.genome),
          fitB: Number(pTopB.fitness.toFixed(1)),
          child: roundGenome(child),
          tags: diff.tags,
          changedNodeIdx: diff.changedNodeIdx,
          changedLinkIdx: diff.changedLinkIdx,
        };
      }
      nextPop.push({ genome: child, fitness: 0, efficiency: 0, metric: 0, gait: 'trote' });
    }

    if (recordedBirth) this.lastBirth = recordedBirth;
    this.population = nextPop;
    return histEntry;
  }
}

/**
 * Motor de coevolución competitiva al estilo Karl Sims (1994):
 * Dos linajes rivales (Rojo vs. Azul) evolucionan simultáneamente enfrentándose
 * cuerpo a cuerpo en Sumo, Rey de la Colina o Duelo de Balón.
 */
export class ArenaCoEvolution {
  constructor({
    populationSize = 12,
    arenaMode = 'sumo',
    seed = 2026,
    baseLeft = null,
    baseRight = null,
    mutateTopology = true,
  } = {}) {
    this.populationSize = populationSize;
    this.arenaMode = arenaMode;
    this.mutateTopology = mutateTopology;
    this.rng = new PRNG(seed);
    this.round = 0;

    const mkPop = (base, defaultTpl) =>
      Array.from({ length: populationSize }, (_, i) => {
        const g = base
          ? i === 0
            ? ensureValidGenome(base, this.rng)
            : mutateGenome(base, this.rng, { mutateBody: true, mutateTopology, rate: 0.28, strength: 0.4 })
          : createGenomeFromTemplate(i % 2 === 0 ? defaultTpl : 'saltador', this.rng);
        return { genome: g, fitness: 0 };
      });

    this.popLeft = mkPop(baseLeft, 'cuadrupedo');
    this.popRight = mkPop(baseRight, 'bipedo');
    this.champLeft = cloneGenome(this.popLeft[0].genome);
    this.champRight = cloneGenome(this.popRight[0].genome);
  }

  evolveOneRound(durationSec = 6.5) {
    this.round += 1;
    // Evaluar cada candidato izquierdo contra campeona derecha + un rival aleatorio
    for (let i = 0; i < this.popLeft.length; i++) {
      const peerR = this.popRight[(i + this.round) % this.popRight.length].genome;
      const d1 = evaluateArenaDuel(this.popLeft[i].genome, this.champRight, this.arenaMode, durationSec);
      const d2 = evaluateArenaDuel(this.popLeft[i].genome, peerR, this.arenaMode, durationSec);
      this.popLeft[i].fitness = 0.6 * d1.fitnessA + 0.4 * d2.fitnessA;
    }
    this.popLeft.sort((a, b) => b.fitness - a.fitness);
    this.champLeft = cloneGenome(this.popLeft[0].genome);

    // Evaluar cada candidato derecho contra la nueva campeona izquierda + un rival aleatorio
    for (let i = 0; i < this.popRight.length; i++) {
      const peerL = this.popLeft[(i + this.round) % this.popLeft.length].genome;
      const d1 = evaluateArenaDuel(this.champLeft, this.popRight[i].genome, this.arenaMode, durationSec);
      const d2 = evaluateArenaDuel(peerL, this.popRight[i].genome, this.arenaMode, durationSec);
      this.popRight[i].fitness = 0.6 * d1.fitnessB + 0.4 * d2.fitnessB;
    }
    this.popRight.sort((a, b) => b.fitness - a.fitness);
    this.champRight = cloneGenome(this.popRight[0].genome);

    const breed = (pop) => {
      const next = [
        { genome: cloneGenome(pop[0].genome), fitness: 0 },
        { genome: cloneGenome(pop[1].genome), fitness: 0 },
      ];
      const pick = () => {
        const a = pop[Math.floor(this.rng.next() * pop.length)];
        const b = pop[Math.floor(this.rng.next() * pop.length)];
        return a.fitness >= b.fitness ? a.genome : b.genome;
      };
      while (next.length < this.populationSize) {
        let base = pick();
        if (this.rng.next() < 0.35) base = crossoverGenomes(base, pick(), this.rng);
        next.push({
          genome: mutateGenome(base, this.rng, {
            mutateBody: true,
            mutateTopology: this.mutateTopology,
            rate: 0.25,
            strength: 0.36,
          }),
          fitness: 0,
        });
      }
      return next;
    };

    const scoreL = Number(this.popLeft[0].fitness.toFixed(2));
    const scoreR = Number(this.popRight[0].fitness.toFixed(2));
    this.popLeft = breed(this.popLeft);
    this.popRight = breed(this.popRight);

    return {
      round: this.round,
      scoreLeft: scoreL,
      scoreRight: scoreR,
      champLeft: roundGenome(this.champLeft),
      champRight: roundGenome(this.champRight),
    };
  }
}
