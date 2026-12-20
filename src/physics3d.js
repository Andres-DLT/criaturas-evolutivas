/**
 * Motor de física y neuroevolución 3D real (Modo 6 — Laboratorio 3D) para Criaturas Evolutivas v4:
 *  - Masas, huesos rígidos y músculos activos en 3 dimensiones (x, y, z) con equilibrio lateral real (pitch y roll)
 *  - 12 sensores propioceptivos 3D (CPG 2 armónicos, pitch, roll, vel Y, deriva Z, apoyo 4 cuadrantes)
 *  - 3 arquetipos 3D triangulados (Cuadrúpedo 3D, Trípode 3D, Hexápodo 3D)
 *  - Extrusión automática bilateral de cualquier criatura esculpida en 2D -> 3D con arriostramiento lateral
 *  - Perturbación lateral real (`applyLateralPush`) y motor evolutivo 3D (`EvolutionEngine3D`) sin dependencias DOM
 */

import { PRNG } from './evolution.js';

export const GRAVITY_3D = -19.5;
export const SUBSTEPS_3D = 5;
export const INPUT_SIZE_3D = 12;
export const HIDDEN_SIZE_3D = 10;

export const TEMPLATES_3D = {
  cuadrupedo3d: {
    id: 'cuadrupedo3d',
    es: 'Cuadrúpedo 3D',
    en: '3D Quadruped',
    nodes: [
      // 0..3: 4 patas en el suelo (trasera-izq, trasera-der, delantera-izq, delantera-der)
      { x: -0.95, y: 0.22, z: -0.62, mass: 1.0, friction: 0.94 },
      { x: -0.95, y: 0.22, z: 0.62, mass: 1.0, friction: 0.94 },
      { x: 0.95, y: 0.22, z: -0.62, mass: 1.0, friction: 0.94 },
      { x: 0.95, y: 0.22, z: 0.62, mass: 1.0, friction: 0.94 },
      // 4..7: bastidor superior en caja prismática para estabilidad lateral
      { x: -0.68, y: 1.12, z: -0.46, mass: 1.1, friction: 0.7 },
      { x: -0.68, y: 1.12, z: 0.46, mass: 1.1, friction: 0.7 },
      { x: 0.68, y: 1.12, z: -0.46, mass: 1.1, friction: 0.7 },
      { x: 0.68, y: 1.12, z: 0.46, mass: 1.1, friction: 0.7 },
    ],
    links: [
      // Bastidor rígido superior + diagonales en cruz
      { a: 4, b: 5, isMuscle: false },
      { a: 6, b: 7, isMuscle: false },
      { a: 4, b: 6, isMuscle: false },
      { a: 5, b: 7, isMuscle: false },
      { a: 4, b: 7, isMuscle: false },
      { a: 5, b: 6, isMuscle: false },
      // Estabilizadores transversales en patas (evitan colapso en Z)
      { a: 0, b: 5, isMuscle: false },
      { a: 1, b: 4, isMuscle: false },
      { a: 2, b: 7, isMuscle: false },
      { a: 3, b: 6, isMuscle: false },
      // Músculos motores de las 4 patas (extensión vertical + zancada anteroposterior)
      { a: 0, b: 4, isMuscle: true },
      { a: 1, b: 5, isMuscle: true },
      { a: 2, b: 6, isMuscle: true },
      { a: 3, b: 7, isMuscle: true },
      { a: 0, b: 6, isMuscle: true },
      { a: 1, b: 7, isMuscle: true },
      { a: 2, b: 4, isMuscle: true },
      { a: 3, b: 5, isMuscle: true },
      { a: 0, b: 2, isMuscle: true },
      { a: 1, b: 3, isMuscle: true },
    ],
  },
  tripode3d: {
    id: 'tripode3d',
    es: 'Trípode 3D',
    en: '3D Tripod',
    nodes: [
      // 3 pies en triángulo equilátero amplio
      { x: 1.05, y: 0.22, z: 0.0, mass: 1.05, friction: 0.95 },
      { x: -0.78, y: 0.22, z: -0.84, mass: 1.05, friction: 0.95 },
      { x: -0.78, y: 0.22, z: 0.84, mass: 1.05, friction: 0.95 },
      // Corona triangular superior
      { x: 0.52, y: 1.26, z: 0.0, mass: 1.1, friction: 0.7 },
      { x: -0.42, y: 1.26, z: -0.48, mass: 1.1, friction: 0.7 },
      { x: -0.42, y: 1.26, z: 0.48, mass: 1.1, friction: 0.7 },
    ],
    links: [
      // Corona superior rígida
      { a: 3, b: 4, isMuscle: false },
      { a: 4, b: 5, isMuscle: false },
      { a: 5, b: 3, isMuscle: false },
      // Soportes de columna y tirantes cruzados musculares
      { a: 0, b: 3, isMuscle: true },
      { a: 1, b: 4, isMuscle: true },
      { a: 2, b: 5, isMuscle: true },
      { a: 0, b: 4, isMuscle: true },
      { a: 0, b: 5, isMuscle: true },
      { a: 1, b: 3, isMuscle: true },
      { a: 2, b: 3, isMuscle: true },
      { a: 1, b: 5, isMuscle: false },
      { a: 2, b: 4, isMuscle: false },
      // Músculos entre pies
      { a: 0, b: 1, isMuscle: true },
      { a: 0, b: 2, isMuscle: true },
      { a: 1, b: 2, isMuscle: false },
    ],
  },
  hexapodo3d: {
    id: 'hexapodo3d',
    es: 'Hexápodo 3D',
    en: '3D Hexapod',
    nodes: [
      // 6 patas: trasera (0,1), media (2,3), delantera (4,5)
      { x: -1.15, y: 0.22, z: -0.76, mass: 0.9, friction: 0.94 },
      { x: -1.15, y: 0.22, z: 0.76, mass: 0.9, friction: 0.94 },
      { x: 0.0, y: 0.22, z: -0.84, mass: 0.9, friction: 0.94 },
      { x: 0.0, y: 0.22, z: 0.84, mass: 0.9, friction: 0.94 },
      { x: 1.15, y: 0.22, z: -0.76, mass: 0.9, friction: 0.94 },
      { x: 1.15, y: 0.22, z: 0.76, mass: 0.9, friction: 0.94 },
      // 3 nodos de tórax dorsal (6, 7, 8)
      { x: -0.78, y: 0.96, z: 0.0, mass: 1.15, friction: 0.7 },
      { x: 0.0, y: 1.08, z: 0.0, mass: 1.2, friction: 0.7 },
      { x: 0.78, y: 0.96, z: 0.0, mass: 1.15, friction: 0.7 },
    ],
    links: [
      // Columna dorsal rígida
      { a: 6, b: 7, isMuscle: false },
      { a: 7, b: 8, isMuscle: false },
      { a: 6, b: 8, isMuscle: false },
      // Estabilizadores laterales entre pares de patas
      { a: 0, b: 1, isMuscle: false },
      { a: 2, b: 3, isMuscle: false },
      { a: 4, b: 5, isMuscle: false },
      // Músculos de soporte de cada pata al tórax
      { a: 0, b: 6, isMuscle: true },
      { a: 1, b: 6, isMuscle: true },
      { a: 2, b: 7, isMuscle: true },
      { a: 3, b: 7, isMuscle: true },
      { a: 4, b: 8, isMuscle: true },
      { a: 5, b: 8, isMuscle: true },
      // Músculos diagonales propulsores (trípode alterno de insecto)
      { a: 0, b: 7, isMuscle: true },
      { a: 1, b: 7, isMuscle: true },
      { a: 2, b: 8, isMuscle: true },
      { a: 3, b: 8, isMuscle: true },
      { a: 2, b: 6, isMuscle: false },
      { a: 3, b: 6, isMuscle: false },
      { a: 4, b: 7, isMuscle: true },
      { a: 5, b: 7, isMuscle: true },
    ],
  },
};

export function createBrain3D(numMuscles, rng = new PRNG(2026)) {
  const outCount = Math.max(1, numMuscles);
  return {
    inputSize: INPUT_SIZE_3D,
    hiddenSize: HIDDEN_SIZE_3D,
    freq: 3.6 + rng.next() * 3.2,
    w1: Array.from({ length: HIDDEN_SIZE_3D * INPUT_SIZE_3D }, () => rng.normal(0.48)),
    b1: Array.from({ length: HIDDEN_SIZE_3D }, () => rng.normal(0.16)),
    wh: Array.from({ length: HIDDEN_SIZE_3D }, () => rng.normal(0.24)),
    w2: Array.from({ length: outCount * HIDDEN_SIZE_3D }, () => rng.normal(0.48)),
    b2: Array.from({ length: outCount }, () => rng.normal(0.12)),
    phaseShift: Array.from({ length: outCount }, (_, i) =>
      Number(((i / outCount) * Math.PI * 1.5 + rng.normal(0.22)).toFixed(3)),
    ),
  };
}

export function createGenome3DFromTemplate(templateId = 'cuadrupedo3d', rng = new PRNG(2026)) {
  const tpl = TEMPLATES_3D[templateId] || TEMPLATES_3D.cuadrupedo3d;
  const nodes = tpl.nodes.map((n) => ({
    x: n.x,
    y: n.y,
    z: n.z,
    mass: n.mass ?? 1.0,
    friction: n.friction ?? 0.9,
  }));
  const links = tpl.links.map((l) => ({
    a: l.a,
    b: l.b,
    isMuscle: Boolean(l.isMuscle),
    stiffness: l.isMuscle ? 290 : 480,
    amp: 0.3,
  }));
  const mCount = links.filter((l) => l.isMuscle).length;
  return {
    templateId: tpl.id,
    is3D: true,
    nodes,
    links,
    brain: createBrain3D(mCount, rng),
  };
}

export function cloneGenome3D(g) {
  return {
    templateId: g.templateId || 'custom3d',
    is3D: true,
    nodes: g.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      z: n.z ?? 0,
      mass: n.mass ?? 1.0,
      friction: n.friction ?? 0.9,
    })),
    links: g.links.map((l) => ({
      a: l.a,
      b: l.b,
      isMuscle: Boolean(l.isMuscle),
      stiffness: l.stiffness ?? (l.isMuscle ? 290 : 480),
      amp: l.amp ?? 0.3,
    })),
    brain: {
      inputSize: g.brain.inputSize ?? INPUT_SIZE_3D,
      hiddenSize: g.brain.hiddenSize ?? HIDDEN_SIZE_3D,
      freq: g.brain.freq,
      w1: [...g.brain.w1],
      b1: [...g.brain.b1],
      wh: g.brain.wh ? [...g.brain.wh] : new Array(HIDDEN_SIZE_3D).fill(0),
      w2: [...g.brain.w2],
      b2: [...g.brain.b2],
      phaseShift: g.brain.phaseShift ? [...g.brain.phaseShift] : new Array(g.brain.b2.length).fill(0),
    },
  };
}

export function roundGenome3D(g) {
  const r = (v) => Number(Number(v).toFixed(3));
  return {
    templateId: g.templateId || 'custom3d',
    is3D: true,
    nodes: g.nodes.map((n) => ({
      x: r(n.x),
      y: r(n.y),
      z: r(n.z ?? 0),
      mass: r(n.mass ?? 1),
      friction: r(n.friction ?? 0.9),
    })),
    links: g.links.map((l) => ({
      a: l.a,
      b: l.b,
      isMuscle: Boolean(l.isMuscle),
      stiffness: Math.round(l.stiffness ?? (l.isMuscle ? 290 : 480)),
      amp: r(l.amp ?? 0.3),
    })),
    brain: {
      inputSize: g.brain.inputSize ?? INPUT_SIZE_3D,
      hiddenSize: g.brain.hiddenSize ?? HIDDEN_SIZE_3D,
      freq: r(g.brain.freq),
      w1: g.brain.w1.map(r),
      b1: g.brain.b1.map(r),
      wh: (g.brain.wh || new Array(HIDDEN_SIZE_3D).fill(0)).map(r),
      w2: g.brain.w2.map(r),
      b2: g.brain.b2.map(r),
      phaseShift: (g.brain.phaseShift || new Array(g.brain.b2.length).fill(0)).map(r),
    },
  };
}

/**
 * Extruye bilateralmente cualquier criatura 2D (del Escultor o del Modo 1) en un organismo 3D
 * con 2 planos simétricos (z = ±0.52 m), travesaños rígidos y arriostramiento diagonal X para que
 * mantenga estabilidad lateral real en 3D.
 */
export function extrude2DTo3D(genome2d, rng = new PRNG(2026)) {
  if (!genome2d?.nodes?.length || genome2d.nodes.length < 3) {
    return createGenome3DFromTemplate('cuadrupedo3d', rng);
  }
  const halfWidth = 0.54;
  const nodes = [];
  for (const n of genome2d.nodes) {
    nodes.push({ x: n.x, y: n.y, z: -halfWidth, mass: n.mass ?? 1.0, friction: n.friction ?? 0.9 });
    nodes.push({ x: n.x, y: n.y, z: halfWidth, mass: n.mass ?? 1.0, friction: n.friction ?? 0.9 });
  }

  const links = [];
  const seen = new Set();
  const addLink = (a, b, isMuscle, stiffness, amp = 0.3) => {
    if (a === b) return;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({
      a,
      b,
      isMuscle: Boolean(isMuscle),
      stiffness: stiffness ?? (isMuscle ? 290 : 480),
      amp,
    });
  };

  // Travesaños transversales rígidos entre nodo izquierdo (2i) y derecho (2i+1)
  for (let i = 0; i < genome2d.nodes.length; i++) {
    addLink(2 * i, 2 * i + 1, false, 520, 0.25);
  }

  // Replicar enlaces 2D en ambos flancos + diagonales cruzadas en huesos/enlaces clave para rigidez lateral
  for (const lk of genome2d.links) {
    const aL = 2 * lk.a;
    const aR = 2 * lk.a + 1;
    const bL = 2 * lk.b;
    const bR = 2 * lk.b + 1;
    const amp = Math.min(0.36, lk.amp ?? 0.32);
    addLink(aL, bL, lk.isMuscle, lk.isMuscle ? 290 : 480, amp);
    addLink(aR, bR, lk.isMuscle, lk.isMuscle ? 290 : 480, amp);
    // Arriostramiento diagonal rígido en todos los huesos (y un tirante cruzado en enlaces no-base)
    if (!lk.isMuscle) {
      addLink(aL, bR, false, 460, 0.25);
      addLink(aR, bL, false, 460, 0.25);
    }
  }

  // Garantizar al menos 2 tirantes diagonales cruzados para que el prisma nunca colapse en tijera lateral
  if (genome2d.links.length > 0) {
    const first = genome2d.links[0];
    addLink(2 * first.a, 2 * first.b + 1, false, 440, 0.25);
    addLink(2 * first.a + 1, 2 * first.b, false, 440, 0.25);
  }

  const mCount = Math.max(1, links.filter((l) => l.isMuscle).length);
  const brain = createBrain3D(mCount, rng);
  if (Number.isFinite(genome2d.brain?.freq)) {
    brain.freq = Math.max(2.2, Math.min(8.8, genome2d.brain.freq));
  }
  return {
    templateId: 'extruded2d',
    is3D: true,
    nodes,
    links,
    brain,
  };
}

export function mutateGenome3D(parent, rng, { rate = 0.24, strength = 0.35, mutateBody = true } = {}) {
  const g = cloneGenome3D(parent);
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

  if (rng.next() < 0.34) {
    g.brain.freq = Math.max(2.2, Math.min(9.0, g.brain.freq + rng.normal(0.45)));
  }

  if (mutateBody) {
    for (const n of g.nodes) {
      if (rng.next() < 0.16) {
        n.x = Math.max(-1.6, Math.min(1.6, n.x + rng.normal(0.06)));
        n.y = Math.max(0.18, Math.min(1.9, n.y + rng.normal(0.06)));
        n.z = Math.max(-1.2, Math.min(1.2, n.z + rng.normal(0.05)));
      }
    }
    for (const l of g.links) {
      if (l.isMuscle && rng.next() < 0.2) {
        l.amp = Math.max(0.16, Math.min(0.4, (l.amp ?? 0.3) + rng.normal(0.035)));
      }
    }
  }
  return g;
}

export function crossoverGenomes3D(parentA, parentB, rng) {
  const child = cloneGenome3D(parentA);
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
  if (rng.next() < 0.5) child.brain.freq = 0.5 * (child.brain.freq + parentB.brain.freq);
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
  return child;
}

/** Instancia física 3D viva lista para simular y renderizar con Three.js. */
export class CreatureBody3D {
  constructor(genome) {
    this.genome = genome;
    this.time = 0;

    const minY = Math.min(...genome.nodes.map((n) => n.y));
    const lift = 0.24 - minY;

    this.nodes = genome.nodes.map((n) => {
      const mass = Math.max(0.5, Math.min(2.2, n.mass ?? 1.0));
      return {
        x: n.x,
        y: n.y + lift,
        z: n.z ?? 0,
        vx: 0,
        vy: 0,
        vz: 0,
        mass,
        radius: 0.13 + Math.sqrt(mass) * 0.04,
        friction: Math.max(0.25, Math.min(0.98, n.friction ?? 0.9)),
        grounded: false,
      };
    });

    this.links = genome.links.map((lk) => {
      const a = this.nodes[lk.a];
      const b = this.nodes[lk.b];
      const restLen = Math.max(0.3, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
      return {
        a: lk.a,
        b: lk.b,
        isMuscle: Boolean(lk.isMuscle),
        restLen,
        targetLen: restLen,
        stiffness: lk.stiffness ?? (lk.isMuscle ? 290 : 480),
        damping: lk.isMuscle ? 12.5 : 18.5,
        amp: Math.max(0.14, Math.min(0.42, lk.amp ?? 0.3)),
        activation: 0,
      };
    });

    this.muscleIndices = [];
    this.links.forEach((lk, idx) => {
      if (lk.isMuscle) this.muscleIndices.push(idx);
    });

    // Particiones sensoriales (traseros/delanteros en X, izquierda/derecha en Z, superiores para estabilidad)
    const xs = this.nodes.map((n, i) => ({ i, v: n.x })).sort((a, b) => a.v - b.v);
    const zs = this.nodes.map((n, i) => ({ i, v: n.z })).sort((a, b) => a.v - b.v);
    const ys = this.nodes.map((n, i) => ({ i, v: n.y })).sort((a, b) => b.v - a.v);
    const mid = Math.max(1, Math.floor(this.nodes.length / 2));

    this.rearIndices = xs.slice(0, mid).map((e) => e.i);
    this.frontIndices = xs.slice(mid).map((e) => e.i);
    this.leftIndices = zs.slice(0, mid).map((e) => e.i);
    this.rightIndices = zs.slice(mid).map((e) => e.i);
    this.topIndices = ys.slice(0, Math.max(1, Math.floor(this.nodes.length / 2))).map((e) => e.i);

    const initCom = this.centerOfMass();
    this.startX = initCom.x;
    this.startComY = initCom.y;
    this.initialTopY = this._meanY(this.topIndices);
    this.energyUsed = 0;
    this.pitchDeg = 0;
    this.rollDeg = 0;
    this.uprightness = 100;
    this.collapseFrames = 0;
    this.pushVisualTimer = 0;
    this.lastPushDir = 1;
    this.comTrail = [];

    const H = genome.brain?.hiddenSize ?? HIDDEN_SIZE_3D;
    this.lastInputs = new Float64Array(INPUT_SIZE_3D);
    this.prevHidden = new Float64Array(H);
    this.lastHidden = new Float64Array(H);
    this.lastOutputs = new Float64Array(Math.max(1, this.muscleIndices.length));
  }

  _meanY(indices) {
    let s = 0;
    for (const i of indices) s += this.nodes[i].y;
    return s / Math.max(1, indices.length);
  }

  centerOfMass() {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let svx = 0;
    let svy = 0;
    let svz = 0;
    let sm = 0;
    for (const pt of this.nodes) {
      const m = pt.mass;
      sx += pt.x * m;
      sy += pt.y * m;
      sz += pt.z * m;
      svx += pt.vx * m;
      svy += pt.vy * m;
      svz += pt.vz * m;
      sm += m;
    }
    const inv = 1 / Math.max(1e-6, sm);
    return { x: sx * inv, y: sy * inv, z: sz * inv, vx: svx * inv, vy: svy * inv, vz: svz * inv };
  }

  get distance() {
    return this.centerOfMass().x - this.startX;
  }

  get lateralDrift() {
    return this.centerOfMass().z;
  }

  /** Aplica un empujón lateral real en el eje Z para probar el equilibrio y la recuperación 3D. */
  applyLateralPush(impulseZ = 4.2) {
    const dir = impulseZ >= 0 ? 1 : -1;
    this.lastPushDir = dir;
    this.pushVisualTimer = 0.85;
    for (const i of this.topIndices) {
      this.nodes[i].vz += impulseZ;
      this.nodes[i].vy += 0.65;
    }
  }

  _evalBrain() {
    const brain = this.genome.brain;
    const com = this.centerOfMass();

    const fracG = (idxs) => {
      let c = 0;
      for (const i of idxs) if (this.nodes[i].grounded) c++;
      return c / Math.max(1, idxs.length);
    };

    const frontY = this._meanY(this.frontIndices);
    const rearY = this._meanY(this.rearIndices);
    const leftY = this._meanY(this.leftIndices);
    const rightY = this._meanY(this.rightIndices);

    const pitch = Math.max(-1, Math.min(1, (frontY - rearY) * 0.9));
    const roll = Math.max(-1, Math.min(1, (rightY - leftY) * 0.95));
    this.pitchDeg = Math.asin(Math.max(-0.98, Math.min(0.98, pitch))) * (180 / Math.PI);
    this.rollDeg = Math.asin(Math.max(-0.98, Math.min(0.98, roll))) * (180 / Math.PI);

    const topY = this._meanY(this.topIndices);
    const heightRatio = Math.max(0, Math.min(1.15, topY / Math.max(0.4, this.initialTopY)));
    const rollPen = Math.min(1, Math.abs(this.rollDeg) / 55);
    this.uprightness = Math.round(Math.max(0, Math.min(100, heightRatio * (1 - 0.55 * rollPen) * 100)));
    if (heightRatio < 0.45) this.collapseFrames += 1;

    const phase = this.time * brain.freq;
    const inp = this.lastInputs;
    inp[0] = Math.sin(phase);
    inp[1] = Math.cos(phase);
    inp[2] = Math.sin(phase * 2);
    inp[3] = Math.cos(phase * 2);
    inp[4] = pitch;
    inp[5] = roll;
    inp[6] = Math.tanh(com.vy * 0.35);
    inp[7] = Math.tanh(com.vz * 0.45);
    inp[8] = fracG(this.rearIndices);
    inp[9] = fracG(this.frontIndices);
    inp[10] = fracG(this.leftIndices);
    inp[11] = fracG(this.rightIndices);

    const H = brain.hiddenSize;
    const I = INPUT_SIZE_3D;
    for (let h = 0; h < H; h++) {
      let s = (brain.b1[h] ?? 0) + (brain.wh?.[h] ?? 0) * this.prevHidden[h];
      const off = h * I;
      for (let i = 0; i < I; i++) s += (brain.w1[off + i] ?? 0) * inp[i];
      this.lastHidden[h] = Math.tanh(s);
    }
    this.prevHidden.set(this.lastHidden);

    const O = this.muscleIndices.length;
    for (let o = 0; o < O; o++) {
      const lk = this.links[this.muscleIndices[o]];
      const off = o * H;
      let s = brain.b2[o] ?? 0;
      for (let h = 0; h < H; h++) s += (brain.w2[off + h] ?? 0) * this.lastHidden[h];
      if (brain.phaseShift?.[o]) s += 0.34 * Math.sin(phase + brain.phaseShift[o]);
      const act = Math.tanh(s);
      this.lastOutputs[o] = act;
      lk.activation = act;
      lk.targetLen = lk.restLen * (1 + lk.amp * act);
      this.energyUsed += Math.abs(act) * 0.002 * lk.amp * 3.0;
    }
  }

  step(dt = 1 / 60, { gravityScale = 1.0 } = {}) {
    this.time += dt;
    this.pushVisualTimer = Math.max(0, this.pushVisualTimer - dt);
    this._evalBrain();

    const subDt = dt / SUBSTEPS_3D;
    const nodes = this.nodes;
    const links = this.links;

    for (let s = 0; s < SUBSTEPS_3D; s++) {
      const fx = new Float64Array(nodes.length);
      const fy = new Float64Array(nodes.length);
      const fz = new Float64Array(nodes.length);

      for (let i = 0; i < nodes.length; i++) {
        fy[i] = GRAVITY_3D * gravityScale * nodes[i].mass;
      }

      for (const lk of links) {
        const a = nodes[lk.a];
        const b = nodes[lk.b];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz) || 1e-5;
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;

        const stretch = dist - lk.targetLen;
        const relVel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        const fMag = Math.max(-500, Math.min(500, lk.stiffness * stretch + lk.damping * relVel));

        fx[lk.a] += fMag * nx;
        fy[lk.a] += fMag * ny;
        fz[lk.a] += fMag * nz;
        fx[lk.b] -= fMag * nx;
        fy[lk.b] -= fMag * ny;
        fz[lk.b] -= fMag * nz;
      }

      for (let i = 0; i < nodes.length; i++) {
        const pt = nodes[i];
        const invM = 1 / pt.mass;
        pt.vx = Math.max(-22, Math.min(22, (pt.vx + fx[i] * invM * subDt) * 0.9965));
        pt.vy = Math.max(-22, Math.min(22, (pt.vy + fy[i] * invM * subDt) * 0.9965));
        pt.vz = Math.max(-22, Math.min(22, (pt.vz + fz[i] * invM * subDt) * 0.9965));

        pt.x += pt.vx * subDt;
        pt.y += pt.vy * subDt;
        pt.z += pt.vz * subDt;

        const floorY = pt.radius;
        if (pt.y <= floorY) {
          pt.y = floorY;
          if (pt.vy < 0) pt.vy = -pt.vy * 0.06;
          const damp = 1 - pt.friction * 0.45;
          pt.vx *= damp;
          pt.vz *= damp;
          pt.grounded = true;
        } else {
          pt.grounded = false;
        }
      }
    }

    if (Math.floor(this.time * 24) !== Math.floor((this.time - dt) * 24)) {
      const c = this.centerOfMass();
      this.comTrail.push({ x: c.x, y: c.y, z: c.z });
      if (this.comTrail.length > 140) this.comTrail.shift();
    }
  }
}

/** Evalúa un genoma 3D premiando avance en +X y estabilidad lateral/vertical (sin volcar). */
export function evaluate3DFitness(genome3d, durationSec = 7.2) {
  const body = new CreatureBody3D(genome3d);
  const steps = Math.round(durationSec * 60);
  let rollAbsSum = 0;
  for (let i = 0; i < steps; i++) {
    body.step(1 / 60);
    rollAbsSum += Math.abs(body.rollDeg);
  }
  const dist = body.distance;
  const driftPen = Math.abs(body.lateralDrift) * 0.42;
  const avgRoll = rollAbsSum / Math.max(1, steps);
  const rollPen = Math.max(0, avgRoll - 14) * 0.08;
  const collapsePen = (body.collapseFrames / Math.max(1, steps)) * 4.5;
  const fitness = dist - driftPen - rollPen - collapsePen;
  return {
    fitness: Number.isFinite(fitness) ? fitness : -10,
    distance: Number.isFinite(dist) ? dist : 0,
    uprightness: body.uprightness,
    lateralDrift: body.lateralDrift,
  };
}

/** Optimizador evolutivo 3D determinista para entrenar cualquier arquetipo o criatura extruida en 3D. */
export class EvolutionEngine3D {
  constructor({
    populationSize = 18,
    templateId = 'cuadrupedo3d',
    seed = 2026,
    baseGenome = null,
    initialGeneration = 0,
    mutateBody = true,
  } = {}) {
    this.populationSize = populationSize;
    this.templateId = templateId;
    this.mutateBody = mutateBody;
    this.rng = new PRNG(seed);
    this.generation = initialGeneration;

    this.population = Array.from({ length: populationSize }, (_, i) => {
      const g = baseGenome
        ? i === 0
          ? cloneGenome3D(baseGenome)
          : mutateGenome3D(baseGenome, this.rng, { rate: 0.28, strength: 0.38, mutateBody })
        : createGenome3DFromTemplate(templateId, this.rng);
      return { genome: g, fitness: -Infinity, distance: 0, uprightness: 100 };
    });

    this.bestEver = {
      genome: cloneGenome3D(this.population[0].genome),
      fitness: -Infinity,
      distance: 0,
      uprightness: 100,
    };
  }

  evolveOneGeneration(durationSec = 6.5) {
    let sum = 0;
    for (const ind of this.population) {
      const m = evaluate3DFitness(ind.genome, durationSec);
      ind.fitness = m.fitness;
      ind.distance = m.distance;
      ind.uprightness = m.uprightness;
      sum += ind.fitness;
    }
    this.population.sort((a, b) => b.fitness - a.fitness);
    this.generation += 1;

    const best = this.population[0];
    if (best.fitness > this.bestEver.fitness) {
      this.bestEver = {
        genome: cloneGenome3D(best.genome),
        fitness: best.fitness,
        distance: best.distance,
        uprightness: best.uprightness,
      };
    }

    const nextPop = [];
    const elites = Math.min(3, this.population.length);
    for (let i = 0; i < elites; i++) {
      nextPop.push({ genome: cloneGenome3D(this.population[i].genome), fitness: 0, distance: 0, uprightness: 100 });
    }
    const pick = () => {
      let w = this.population[Math.floor(this.rng.next() * this.population.length)];
      for (let t = 0; t < 2; t++) {
        const c = this.population[Math.floor(this.rng.next() * this.population.length)];
        if (c.fitness > w.fitness) w = c;
      }
      return w.genome;
    };
    while (nextPop.length < this.populationSize) {
      let base = pick();
      if (this.rng.next() < 0.38) base = crossoverGenomes3D(base, pick(), this.rng);
      nextPop.push({
        genome: mutateGenome3D(base, this.rng, { rate: 0.24, strength: 0.34, mutateBody: this.mutateBody }),
        fitness: 0,
        distance: 0,
        uprightness: 100,
      });
    }
    this.population = nextPop;

    return {
      gen: this.generation,
      best: Number(best.fitness.toFixed(2)),
      mean: Number((sum / this.population.length).toFixed(2)),
      bestEver: Number(this.bestEver.fitness.toFixed(2)),
      distance: Number(this.bestEver.distance.toFixed(2)),
      uprightness: this.bestEver.uprightness,
    };
  }
}
