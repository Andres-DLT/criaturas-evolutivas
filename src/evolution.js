/**
 * Motor de neuroevolución conjunta de cuerpo (morfología) y cerebro (red neuronal)
 * para Criaturas Evolutivas, más 4 arquetipos biomecánicos editables.
 */

import { evaluateCreatureFitness } from './physics.js';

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

export const INPUT_SIZE = 8;
export const HIDDEN_SIZE = 10;

export const TEMPLATES = {
  cuadrupedo: {
    id: 'cuadrupedo',
    es: 'Cuadrúpedo',
    en: 'Quadruped',
    nodes: [
      { x: -1.1, y: 0.2, friction: 0.94 }, // pie trasero
      { x: 0.0, y: 0.2, friction: 0.94 },  // pie central
      { x: 1.1, y: 0.2, friction: 0.94 },  // pie delantero
      { x: -0.75, y: 1.25, friction: 0.7 }, // cadera
      { x: 0.75, y: 1.25, friction: 0.7 },  // hombro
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
      { x: -0.75, y: 0.2, friction: 0.95 },
      { x: 0.75, y: 0.2, friction: 0.95 },
      { x: -0.45, y: 1.35, friction: 0.7 },
      { x: 0.45, y: 1.35, friction: 0.7 },
      { x: 0.0, y: 2.05, friction: 0.65 },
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
      { x: -1.4, y: 0.2, friction: 0.95 },
      { x: -0.5, y: 0.2, friction: 0.95 },
      { x: 0.5, y: 0.2, friction: 0.95 },
      { x: 1.4, y: 0.2, friction: 0.95 },
      { x: -0.9, y: 1.05, friction: 0.7 },
      { x: 0.9, y: 1.05, friction: 0.7 },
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
      { x: -0.8, y: 0.2, friction: 0.95 },
      { x: 0.8, y: 0.2, friction: 0.95 },
      { x: 0.0, y: 1.45, friction: 0.7 },
      { x: 0.9, y: 1.15, friction: 0.7 },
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

export function createBrain(numMuscles, rng) {
  const outCount = Math.max(1, numMuscles);
  const w1 = Array.from({ length: HIDDEN_SIZE * INPUT_SIZE }, () => rng.normal(0.55));
  const b1 = Array.from({ length: HIDDEN_SIZE }, () => rng.normal(0.2));
  const w2 = Array.from({ length: outCount * HIDDEN_SIZE }, () => rng.normal(0.55));
  const b2 = Array.from({ length: outCount }, () => rng.normal(0.15));
  return {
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
  const nodes = tpl.nodes.map((n) => ({ ...n }));
  const links = tpl.links.map((l) => ({
    a: l.a,
    b: l.b,
    isMuscle: Boolean(l.isMuscle),
    stiffness: l.isMuscle ? 260 : 420,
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
    nodes: g.nodes.map((n) => ({ ...n })),
    links: g.links.map((l) => ({ ...l })),
    brain: {
      hiddenSize: g.brain.hiddenSize,
      freq: g.brain.freq,
      w1: [...g.brain.w1],
      b1: [...g.brain.b1],
      w2: [...g.brain.w2],
      b2: [...g.brain.b2],
    },
  };
}

/** Mutación conjunta de cerebro (pesos y frecuencia) y cuerpo (geometría/fricción/amplitud). */
export function mutateGenome(parent, rng, { mutateBody = true, rate = 0.22, strength = 0.35 } = {}) {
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
    g.brain.freq = Math.max(2.0, Math.min(9.0, g.brain.freq + rng.normal(0.55)));
  }

  // 2. Coevolucionar morfología corporal (manteniendo geometría estable y conectada)
  if (mutateBody) {
    for (const n of g.nodes) {
      if (rng.next() < 0.25) {
        n.x = Math.max(-1.8, Math.min(1.8, n.x + rng.normal(0.11)));
        n.y = Math.max(0.15, Math.min(2.3, n.y + rng.normal(0.11)));
      }
      if (rng.next() < 0.15) {
        n.friction = Math.max(0.55, Math.min(0.98, (n.friction ?? 0.9) + rng.normal(0.06)));
      }
    }
    for (const l of g.links) {
      if (l.isMuscle && rng.next() < 0.2) {
        l.amp = Math.max(0.18, Math.min(0.42, (l.amp ?? 0.34) + rng.normal(0.04)));
      }
    }
  }
  return g;
}

/**
 * Población evolutiva determinista con elitismo, selección por torneo y curva de fitness.
 */
export class EvolutionEngine {
  constructor({
    populationSize = 24,
    terrainId = 'llano',
    templateId = 'cuadrupedo',
    mutateBody = true,
    seed = 2026,
    baseGenome = null,
  } = {}) {
    this.populationSize = populationSize;
    this.terrainId = terrainId;
    this.mutateBody = mutateBody;
    this.rng = new PRNG(seed);
    this.generation = 0;
    this.history = [];

    this.population = [];
    for (let i = 0; i < populationSize; i++) {
      const g = baseGenome
        ? i === 0
          ? cloneGenome(baseGenome)
          : mutateGenome(baseGenome, this.rng, { mutateBody, rate: 0.32, strength: 0.45 })
        : createGenomeFromTemplate(templateId, this.rng);
      this.population.push({ genome: g, fitness: 0 });
    }
    this.bestEver = { genome: cloneGenome(this.population[0].genome), fitness: -Infinity };
  }

  /** Evalúa la generación actual, registra métricas y produce la siguiente generación. */
  evolveOneGeneration(durationSec = 8.0) {
    let sum = 0;
    for (const ind of this.population) {
      ind.fitness = evaluateCreatureFitness(ind.genome, this.terrainId, durationSec);
      sum += ind.fitness;
    }
    this.population.sort((a, b) => b.fitness - a.fitness);

    const best = this.population[0];
    if (best.fitness > this.bestEver.fitness) {
      this.bestEver = { genome: cloneGenome(best.genome), fitness: best.fitness };
    }

    this.generation += 1;
    const mean = sum / this.population.length;
    this.history.push({
      gen: this.generation,
      best: Number(best.fitness.toFixed(2)),
      mean: Number(mean.toFixed(2)),
      bestEver: Number(this.bestEver.fitness.toFixed(2)),
    });

    // Construir siguiente generación: elitismo top-3 + torneo + mutación
    const nextPop = [];
    const elites = Math.min(3, this.population.length);
    for (let i = 0; i < elites; i++) {
      nextPop.push({ genome: cloneGenome(this.population[i].genome), fitness: 0 });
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
      const parent = pickParent();
      const child = mutateGenome(parent, this.rng, {
        mutateBody: this.mutateBody,
        rate: 0.24,
        strength: 0.36,
      });
      nextPop.push({ genome: child, fitness: 0 });
    }

    this.population = nextPop;
    return this.history[this.history.length - 1];
  }
}
