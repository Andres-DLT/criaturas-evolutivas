/**
 * Motor de física 2D biomecánica para Criaturas Evolutivas v3:
 *  - Terrenos terrestres, acuáticos y anfibios (llano, colinas, escalones, obstaculos, estanque, triatlon)
 *  - Hidrodinámica 2D: empuje de Arquímedes + arrastre anisotrópico de aleta/remo perpendicular a cada enlace
 *  - Normales reales de superficie + colisión contra caras verticales de escalones y vallas
 *  - 14 sensores (incluyendo 3 rayos láser de visión + inmersión acuática + fatiga/objetivo Arena)
 *  - Memoria neuronal recurrente (Elman hidden state) + desfase por músculo + fatiga metabólica
 *  - Entorno vivo: gravedad configurable, viento, cajas dinámicas y "Mano de Dios" (agarre con cursor)
 *  - Diagrama biomecánico de pisadas (Hildebrand gait history) y clasificador automático de marcha
 *  - Arena Karl Sims con colisión física cuerpo a cuerpo entre 2 criaturas (Sumo, Rey de la Colina, Balón)
 */

export const GRAVITY = -19.5;
export const SUBSTEPS = 5;
export const INPUT_SIZE = 14;

export const INPUT_LABELS = {
  es: [
    'sin(ωt)',
    'cos(ωt)',
    'sin(2ωt)',
    'cos(2ωt)',
    'Inclin.',
    'Vel Y',
    'Pie tras.',
    'Pie del.',
    'Estiram.',
    'Láser +1m',
    'Láser +2.2m',
    'Láser +3.6m',
    'Agua',
    'Fatiga/Obj',
  ],
  en: [
    'sin(ωt)',
    'cos(ωt)',
    'sin(2ωt)',
    'cos(2ωt)',
    'Tilt',
    'Vel Y',
    'Rear foot',
    'Front foot',
    'Stretch',
    'Laser +1m',
    'Laser +2.2m',
    'Laser +3.6m',
    'Water',
    'Fatigue/Obj',
  ],
};

export const CHALLENGES = {
  velocidad: { id: 'velocidad', goal: 35, unit: 'm' },
  salto_alto: { id: 'salto_alto', goal: 2.6, unit: 'm' },
  salto_largo: { id: 'salto_largo', goal: 8.0, unit: 'm' },
};

/** Nivel de la superficie del agua en `x` (o `-Infinity` si no hay agua en esa coordenada). */
export function waterLevelAt(terrainId, x) {
  if (terrainId === 'estanque') {
    return 1.85;
  }
  if (terrainId === 'triatlon') {
    // Fosa acuática entre x = 5.0 m y x = 17.0 m; termina justo donde la orilla supera el nivel del agua
    if (x >= 5.0 && x <= 17.3) return 0.04;
    return -Infinity;
  }
  return -Infinity;
}

/** Material de la superficie en `x` ('normal' | 'ice' | 'trampoline' | 'mud'). */
export function surfaceMaterialAt(terrainId, x) {
  if (terrainId !== 'biomas') return 'normal';
  if (x < 4.0) return 'normal';
  const local = ((x - 4.0) % 18.0 + 18.0) % 18.0;
  if (local < 6.0) return 'ice';
  if (local < 11.0) return 'trampoline';
  return 'mud';
}

/** Altura del suelo/lecho en metros para la coordenada horizontal x. */
export function terrainHeightAt(terrainId, x, taskId = 'velocidad') {
  if (taskId === 'salto_largo' && terrainId === 'llano') {
    if (x >= 4.0 && x <= 7.2) {
      const t = (x - 4.0) / 3.2;
      return 0.65 * Math.sin(t * Math.PI * 0.5);
    }
    return 0;
  }

  if (terrainId === 'biomas') {
    if (x < 4.0) return 0;
    const local = ((x - 4.0) % 18.0 + 18.0) % 18.0;
    if (local >= 6.0 && local < 11.0) {
      // Plataforma elástica ligeramente elevada
      return 0.12 * Math.sin(((local - 6.0) / 5.0) * Math.PI);
    }
    if (local >= 11.0) {
      // Depresión suave de barro viscoso
      return -0.1 * Math.sin(((local - 11.0) / 7.0) * Math.PI);
    }
    return 0;
  }

  if (terrainId === 'estanque') {
    // Lecho marino suave con ligeras dunas bajo 1.85 m de agua
    return -0.25 + 0.08 * Math.sin(x * 0.55);
  }

  if (terrainId === 'triatlon') {
    // Tramo 1 (x < 5.2): tierra firme -> Tramo 2 (5.2..16.8): fosa de agua -> Tramo 3 (> 16.8): colinas
    if (x < 5.0) return 0;
    if (x >= 5.0 && x <= 17.0) {
      const u = (x - 5.0) / 12.0; // 0..1
      return -1.18 * Math.sin(u * Math.PI);
    }
    const t = x - 17.0;
    return 0.34 * Math.sin(t * 0.52) + 0.16 * Math.sin(t * 1.1);
  }

  if (terrainId === 'colinas') {
    if (x < 3) return 0;
    const t = x - 3;
    return 0.44 * Math.sin(t * 0.46) + 0.22 * Math.sin(t * 1.12);
  }
  if (terrainId === 'escalones') {
    if (x < 4) return 0;
    const step = Math.floor((x - 4) / 3.4);
    return Math.min(3.2, (step % 5) * 0.24);
  }
  if (terrainId === 'obstaculos') {
    if (x < 4.5) return 0;
    const period = 6.5;
    const local = (((x - 4.5) % period) + period) % period;
    const idx = Math.floor((x - 4.5) / period);
    const hurdleH = Math.min(0.68, 0.34 + idx * 0.06);
    if (local < 0.55) return hurdleH;
    if (local > 3.6 && local < 5.0) {
      return 0.16 * Math.sin(((local - 3.6) / 1.4) * Math.PI);
    }
    return 0;
  }
  return 0;
}

/** Envolvente convexa (índices en sentido antihorario) para presión hidrostática interna. */
function computeConvexHullIndices(nodes) {
  if (nodes.length < 3) return [];
  const pts = nodes.map((n, idx) => ({ x: n.x, y: n.y, idx })).sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper].map((p) => p.idx);
}

function polygonSignedArea(nodes, hullIndices) {
  let area = 0;
  const n = hullIndices.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[hullIndices[i]];
    const b = nodes[hullIndices[(i + 1) % n]];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/** Normal unitaria (nx, ny) de la superficie en x. */
export function terrainNormalAt(terrainId, x, taskId = 'velocidad') {
  if (terrainId === 'escalones' || terrainId === 'obstaculos') {
    const eps = 0.08;
    const hL = terrainHeightAt(terrainId, x - eps, taskId);
    const hR = terrainHeightAt(terrainId, x + eps, taskId);
    if (Math.abs(hR - hL) > 0.14) return { nx: 0, ny: 1 };
    const slope = (hR - hL) / (2 * eps);
    const inv = 1 / Math.hypot(slope, 1);
    return { nx: -slope * inv, ny: inv };
  }
  const eps = 0.06;
  const hL = terrainHeightAt(terrainId, x - eps, taskId);
  const hR = terrainHeightAt(terrainId, x + eps, taskId);
  const slope = (hR - hL) / (2 * eps);
  const inv = 1 / Math.hypot(slope, 1);
  return { nx: -slope * inv, ny: inv };
}

/** Instancia física viva de un genoma (cuerpo + red neuronal recurrente) lista para simular. */
export class CreatureBody {
  constructor(
    genome,
    terrainId = 'llano',
    { taskId = 'velocidad', passive = false, direction = 1, offsetX = 0, liftExtra = 0 } = {},
  ) {
    this.genome = genome;
    this.terrainId = terrainId;
    this.taskId = taskId;
    this.passive = passive;
    this.direction = direction >= 0 ? 1 : -1; // +1 derecha, -1 espejada hacia la izquierda (Arena)
    this.time = 0;

    const minY = Math.min(...genome.nodes.map((n) => n.y));
    const ground0 = terrainHeightAt(terrainId, offsetX, taskId);
    const water0 = waterLevelAt(terrainId, offsetX);
    // En estanque acuático, nacer flotando a media altura del agua
    const baseLift =
      terrainId === 'estanque' && Number.isFinite(water0)
        ? 0.65 - minY
        : ground0 + 0.24 + liftExtra - minY;

    this.nodes = genome.nodes.map((n) => {
      const mass = Math.max(0.45, Math.min(2.5, n.mass ?? 1.0));
      return {
        x: offsetX + n.x * this.direction,
        y: n.y + baseLift,
        vx: 0,
        vy: 0,
        mass,
        radius: 0.13 + Math.sqrt(mass) * 0.045,
        friction: Math.max(0.18, Math.min(0.98, n.friction ?? 0.9)),
        grounded: false,
        inWater: false,
        grx: 0,
        gry: 0,
      };
    });

    this.links = genome.links.map((lk) => {
      const a = this.nodes[lk.a];
      const b = this.nodes[lk.b];
      const restLen = Math.max(0.32, Math.hypot(b.x - a.x, b.y - a.y));
      return {
        a: lk.a,
        b: lk.b,
        isMuscle: Boolean(lk.isMuscle),
        restLen,
        targetLen: restLen,
        stiffness: lk.stiffness ?? (lk.isMuscle ? 265 : 440),
        damping: lk.isMuscle ? 11.5 : 17,
        amp: Math.max(0.14, Math.min(0.45, lk.amp ?? 0.34)),
        activation: 0,
        fatigue: 0,
        ablated: false,
      };
    });

    this.muscleIndices = [];
    this.links.forEach((lk, idx) => {
      if (lk.isMuscle) this.muscleIndices.push(idx);
    });

    // Ordenar nodos respecto a la dirección de avance (traseros vs delanteros)
    const dirSorted = this.nodes
      .map((n, i) => ({ i, proj: (n.x - offsetX) * this.direction }))
      .sort((u, v) => u.proj - v.proj);
    this.backIdx = dirSorted[0]?.i ?? 0;
    this.frontIdx = dirSorted[dirSorted.length - 1]?.i ?? 0;
    const midSplit = Math.max(1, Math.floor(dirSorted.length / 2));
    this.rearNodeIndices = dirSorted.slice(0, midSplit).map((e) => e.i);
    this.frontNodeIndices = dirSorted.slice(midSplit).map((e) => e.i);

    const initCom = this.centerOfMass();
    this.startX = initCom.x;
    this.startComY = initCom.y;
    this.maxX = this.startX;

    // Métricas olímpicas, rayos láser, fatiga e historial Hildebrand de pisadas
    this.peakHeight = 0;
    this.peakComGain = 0;
    this.maxAirborneSpan = 0;
    this.airborne = false;
    this.takeoffX = this.startX;
    this.energyUsed = 0;
    this.submergedRatio = 0;
    this.avgFatigue = 0;
    this.externalSensor = null; // usado en Arena para percibir balón/colina/rival

    this.comTrail = [];
    this.dustPuffs = [];
    this.splashPuffs = [];
    this.sensorRays = [];
    this.gaitHistory = []; // últimos ~130 muestras de apoyo/agua por nodo
    this.disabledMuscles = new Set();

    const H = genome.brain?.hiddenSize ?? 10;
    this._brainInputSize = genome.brain?.inputSize ?? INPUT_SIZE;
    this.lastInputs = new Float64Array(INPUT_SIZE);
    this.prevHidden = new Float64Array(H);
    this.lastHidden = new Float64Array(H);
    this.lastOutputs = new Float64Array(Math.max(1, this.muscleIndices.length));

    // Plasticidad Hebbiana en vida (pesos sinápticos adaptativos deltaW2)
    this.deltaW2 = new Float64Array(Math.max(1, this.muscleIndices.length) * H);
    this.plasticityNorm = 0;

    // Envolvente hidrostática (presión interna de cuerpo blando)
    this._hullIndices = computeConvexHullIndices(this.nodes);
    this.restArea = Math.abs(polygonSignedArea(this.nodes, this._hullIndices));
  }

  centerOfMass() {
    let sx = 0;
    let sy = 0;
    let svx = 0;
    let svy = 0;
    let sm = 0;
    for (const pt of this.nodes) {
      const m = pt.mass;
      sx += pt.x * m;
      sy += pt.y * m;
      svx += pt.vx * m;
      svy += pt.vy * m;
      sm += m;
    }
    const inv = 1 / Math.max(1e-6, sm);
    return { x: sx * inv, y: sy * inv, vx: svx * inv, vy: svy * inv };
  }

  /** Distancia neta recorrida en la dirección propia de avance. */
  get distance() {
    return (this.centerOfMass().x - this.startX) * this.direction;
  }

  /** Eficiencia energética (metros por unidad de energía muscular). */
  get efficiency() {
    return Math.max(0, this.distance) / Math.max(0.35, this.energyUsed);
  }

  /** Métrica principal según el desafío activo. */
  getChallengeMetric() {
    if (this.taskId === 'salto_alto') {
      return this.peakHeight + this.peakComGain * 0.45;
    }
    if (this.taskId === 'salto_largo') {
      return this.maxAirborneSpan + Math.max(0, this.distance) * 0.25;
    }
    return this.distance;
  }

  /** Activa o desactiva (lesiona/paraliza) un músculo en vivo. */
  toggleMuscleAblation(muscleSlot) {
    if (this.disabledMuscles.has(muscleSlot)) this.disabledMuscles.delete(muscleSlot);
    else this.disabledMuscles.add(muscleSlot);
  }

  /** Clasifica biomecánicamente el patrón de marcha reciente (Hildebrand gait analysis). */
  classifyGait() {
    if (this.submergedRatio > 0.38) return 'natacion';
    const hist = this.gaitHistory;
    if (hist.length < 18) return 'trote';

    let airborneFrames = 0;
    let rearSum = 0;
    let frontSum = 0;
    let altFrames = 0;
    let syncFrames = 0;

    for (const frame of hist) {
      let any = false;
      let rOn = false;
      let fOn = false;
      for (const idx of this.rearNodeIndices) {
        if (frame.contacts[idx] === 1) {
          rOn = true;
          any = true;
        }
      }
      for (const idx of this.frontNodeIndices) {
        if (frame.contacts[idx] === 1) {
          fOn = true;
          any = true;
        }
      }
      if (!any) airborneFrames++;
      if (rOn) rearSum++;
      if (fOn) frontSum++;
      if (rOn !== fOn) altFrames++;
      else if (rOn && fOn) syncFrames++;
    }

    const n = hist.length;
    const airFrac = airborneFrames / n;
    const duty = (rearSum + frontSum) / (2 * n);
    if (airFrac > 0.26) return 'salto';
    if (duty > 0.76 && altFrames / n < 0.25) return 'oruga';
    if (altFrames >= syncFrames * 0.85) return 'trote';
    return 'galope';
  }

  /** Evalúa la red neuronal con 14 sensores + memoria recurrente Elman + plasticidad Hebbiana en vida. */
  _evalBrain(dt = 1 / 60, customGroundFn = null, plasticityEnabled = true) {
    if (this.passive) {
      for (let o = 0; o < this.muscleIndices.length; o++) {
        const lk = this.links[this.muscleIndices[o]];
        lk.activation = 0;
        lk.ablated = false;
        lk.targetLen = lk.restLen;
        this.lastOutputs[o] = 0;
      }
      return;
    }

    const brain = this.genome.brain;
    const com = this.centerOfMass();
    let rearG = 0;
    for (const idx of this.rearNodeIndices) if (this.nodes[idx].grounded) rearG++;
    let frontG = 0;
    for (const idx of this.frontNodeIndices) if (this.nodes[idx].grounded) frontG++;

    let waterCount = 0;
    for (const pt of this.nodes) if (pt.inWater) waterCount++;
    this.submergedRatio = waterCount / Math.max(1, this.nodes.length);

    const backN = this.nodes[this.backIdx];
    const frontN = this.nodes[this.frontIdx];
    const tilt = Math.max(-1, Math.min(1, (frontN.y - backN.y) * 0.75));

    let avgStretch = 0;
    let fatSum = 0;
    if (this.muscleIndices.length) {
      for (const mi of this.muscleIndices) {
        const lk = this.links[mi];
        const a = this.nodes[lk.a];
        const b = this.nodes[lk.b];
        avgStretch += Math.hypot(b.x - a.x, b.y - a.y) / lk.restLen - 1;
        fatSum += lk.fatigue;
      }
      avgStretch /= this.muscleIndices.length;
      this.avgFatigue = fatSum / this.muscleIndices.length;
    }

    const groundAt = customGroundFn || ((wx) => terrainHeightAt(this.terrainId, wx, this.taskId));
    const d = this.direction;
    const hHere = groundAt(com.x);
    const x1 = com.x + 1.0 * d;
    const x2 = com.x + 2.2 * d;
    const x3 = com.x + 3.6 * d;
    const y1 = groundAt(x1);
    const y2 = groundAt(x2);
    const y3 = groundAt(x3);
    const h1 = y1 - hHere;
    const h2 = y2 - hHere;
    const h3 = y3 - hHere;

    const eyeX = frontN.x;
    const eyeY = Math.max(frontN.y, com.y + 0.15);
    this.sensorRays = [
      { x1: eyeX, y1: eyeY, x2: x1, y2: y1, delta: h1 },
      { x1: eyeX, y1: eyeY, x2: x2, y2: y2, delta: h2 },
      { x1: eyeX, y1: eyeY, x2: x3, y2: y3, delta: h3 },
    ];

    const phase = this.time * brain.freq;
    const inp = this.lastInputs;
    inp[0] = Math.sin(phase);
    inp[1] = Math.cos(phase);
    inp[2] = Math.sin(phase * 2);
    inp[3] = Math.cos(phase * 2);
    inp[4] = tilt;
    inp[5] = Math.tanh(com.vy * 0.35);
    inp[6] = rearG / Math.max(1, this.rearNodeIndices.length);
    inp[7] = frontG / Math.max(1, this.frontNodeIndices.length);
    inp[8] = Math.tanh(avgStretch * 3.0);
    inp[9] = Math.tanh(h1 * 1.5);
    inp[10] = Math.tanh(h2 * 1.5);
    inp[11] = Math.tanh(h3 * 1.5);
    inp[12] = this.submergedRatio;
    inp[13] = this.externalSensor !== null ? this.externalSensor : this.avgFatigue;

    const H = brain.hiddenSize;
    const I = Math.min(INPUT_SIZE, this._brainInputSize || INPUT_SIZE);
    for (let h = 0; h < H; h++) {
      let s = (brain.b1[h] ?? 0) + (brain.wh?.[h] ?? 0) * this.prevHidden[h];
      const off = h * I;
      for (let i = 0; i < I; i++) s += (brain.w1[off + i] ?? 0) * inp[i];
      this.lastHidden[h] = Math.tanh(s);
    }
    this.prevHidden.set(this.lastHidden);

    const O = this.muscleIndices.length;
    const hebb = brain.hebb || { eta: 0.28, a: 0.6, b: 0.1, c: -0.08 };
    const fwdSpeed = com.vx * d;
    // Modulación homeostática: acelera reaprendizaje al sufrir lesión muscular o baja velocidad
    const hebbMod =
      this.disabledMuscles.size > 0 ? 2.4 : fwdSpeed < 0.45 ? 1.5 : fwdSpeed > 2.6 ? 0.35 : 0.85;
    let dwAbsSum = 0;

    for (let o = 0; o < O; o++) {
      const lk = this.links[this.muscleIndices[o]];
      const off = o * H;
      if (this.disabledMuscles.has(o)) {
        this.lastOutputs[o] = 0;
        lk.activation = 0;
        lk.ablated = true;
        lk.fatigue = Math.max(0, lk.fatigue - 0.35 * dt);
        lk.targetLen = lk.restLen;
        continue;
      }
      lk.ablated = false;
      let s = brain.b2[o] ?? 0;
      for (let h = 0; h < H; h++) {
        const wEff = (brain.w2[off + h] ?? 0) + (plasticityEnabled ? this.deltaW2[off + h] : 0);
        s += wEff * this.lastHidden[h];
      }
      if (brain.phaseShift?.[o]) {
        s += 0.35 * Math.sin(phase + brain.phaseShift[o]);
      }
      const act = Math.tanh(s);
      this.lastOutputs[o] = act;

      // Regla Hebbiana local: refuerza sinapsis coordinadas durante la propia vida de la criatura
      if (plasticityEnabled && hebb.eta > 0.005) {
        const lr = hebb.eta * hebbMod * dt;
        for (let h = 0; h < H; h++) {
          const pre = this.lastHidden[h];
          const cur = this.deltaW2[off + h];
          const next = cur + lr * (hebb.a * pre * act + hebb.b * pre + hebb.c * act - 0.14 * cur);
          const clamped = Math.max(-1.35, Math.min(1.35, next));
          this.deltaW2[off + h] = clamped;
          dwAbsSum += Math.abs(clamped);
        }
      }

      const absAct = Math.abs(act);
      if (absAct > 0.8) {
        lk.fatigue = Math.min(1, lk.fatigue + (absAct - 0.72) * 0.28 * dt);
      } else {
        lk.fatigue = Math.max(0, lk.fatigue - (0.82 - absAct) * 0.32 * dt);
      }
      const effAmp = lk.amp * (1 - 0.36 * lk.fatigue);
      lk.activation = act;
      lk.targetLen = lk.restLen * (1 + effAmp * act);
      this.energyUsed += absAct * 0.0022 * effAmp * 3.0;
    }
    this.plasticityNorm = O * H > 0 ? dwAbsSum / (O * H) : 0;
  }

  /**
   * Avanza la física `dt` segundos.
   * `env`: { gravityScale = 1, windX = 0, grab = null, crates = null, customGroundFn = null, plasticity = true, hydrostatic = true }
   */
  step(dt = 1 / 60, env = null) {
    this.time += dt;
    const gravityScale = env?.gravityScale ?? 1.0;
    const windX = env?.windX ?? 0.0;
    const grab = env?.grab ?? null;
    const crates = env?.crates ?? null;
    const customGroundFn = env?.customGroundFn ?? null;
    const plasticityEnabled = env?.plasticity ?? true;
    const hydrostaticEnabled = env?.hydrostatic ?? true;

    this._evalBrain(dt, customGroundFn, plasticityEnabled);

    const subDt = dt / SUBSTEPS;
    const nodes = this.nodes;
    const links = this.links;

    const accGrx = new Float64Array(nodes.length);
    const accGry = new Float64Array(nodes.length);
    const wasGrounded = nodes.map((pt) => pt.grounded);
    const wasInWater = nodes.map((pt) => pt.inWater);

    for (let s = 0; s < SUBSTEPS; s++) {
      const fx = new Float64Array(nodes.length);
      const fy = new Float64Array(nodes.length);

      for (let i = 0; i < nodes.length; i++) {
        const pt = nodes[i];
        fy[i] = GRAVITY * gravityScale * pt.mass;

        // Hidrostática (Arquímedes) o viento aerodinámico
        const wY = customGroundFn ? -Infinity : waterLevelAt(this.terrainId, pt.x);
        if (pt.y - pt.radius < wY) {
          const sub = Math.max(0, Math.min(1, (wY - (pt.y - pt.radius)) / (2 * pt.radius)));
          // Flotabilidad ligeramente superior a 1g para nado neutro/suspendido + amortiguamiento viscoso
          fy[i] += Math.abs(GRAVITY) * 1.04 * sub * pt.mass;
          fx[i] += -2.6 * sub * pt.vx;
          fy[i] += -2.6 * sub * pt.vy;
          pt.inWater = sub > 0.25;
        } else {
          pt.inWater = false;
          if (windX !== 0) {
            fx[i] += windX * 1.45 - 0.12 * (pt.vx - windX);
          }
        }
      }

      // Mano de Dios (resorte suave hacia el cursor)
      if (grab && grab.nodeIdx >= 0 && grab.nodeIdx < nodes.length) {
        const gp = nodes[grab.nodeIdx];
        fx[grab.nodeIdx] += (grab.wx - gp.x) * 165 - gp.vx * 18;
        fy[grab.nodeIdx] += (grab.wy - gp.y) * 165 - gp.vy * 18;
      }

      // Fuerzas de resortes/músculos + propulsión hidrodinámica anisotrópica (efecto aleta/remo)
      for (const lk of links) {
        const a = nodes[lk.a];
        const b = nodes[lk.b];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1e-5;
        const nx = dx / dist;
        const ny = dy / dist;

        const stretch = dist - lk.targetLen;
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const relVel = rvx * nx + rvy * ny;
        const fMag = Math.max(-460, Math.min(460, lk.stiffness * stretch + lk.damping * relVel));

        fx[lk.a] += fMag * nx;
        fy[lk.a] += fMag * ny;
        fx[lk.b] -= fMag * nx;
        fy[lk.b] -= fMag * ny;

        // Si el segmento está en el agua, el arrastre perpendicular genera empuje de natación real
        if (!customGroundFn && (a.inWater || b.inWater)) {
          const perpX = -ny;
          const perpY = nx;
          const vmx = 0.5 * (a.vx + b.vx);
          const vmy = 0.5 * (a.vy + b.vy);
          const vPerp = vmx * perpX + vmy * perpY;
          const vTang = vmx * nx + vmy * ny;
          const dragPerp = Math.max(-95, Math.min(95, -18.5 * dist * vPerp * (0.45 + Math.abs(vPerp))));
          const dragTang = -1.2 * dist * vTang;
          const dfx = (dragPerp * perpX + dragTang * nx) * 0.5;
          const dfy = (dragPerp * perpY + dragTang * ny) * 0.5;
          fx[lk.a] += dfx;
          fy[lk.a] += dfy;
          fx[lk.b] += dfx;
          fy[lk.b] += dfy;
        }
      }

      // Colisión contra cajas dinámicas lanzadas en la pista
      if (crates?.length) {
        for (const cr of crates) {
          for (let i = 0; i < nodes.length; i++) {
            const pt = nodes[i];
            const dx = pt.x - cr.x;
            const dy = pt.y - cr.y;
            const minD = pt.radius + cr.r;
            const d = Math.hypot(dx, dy);
            if (d > 1e-5 && d < minD) {
              const ux = dx / d;
              const uy = dy / d;
              const pen = minD - d;
              pt.x += ux * pen * 0.65;
              pt.y += uy * pen * 0.65;
              cr.x -= ux * pen * 0.35;
              cr.y -= uy * pen * 0.35;
              const rvx = pt.vx - cr.vx;
              const rvy = pt.vy - cr.vy;
              const vn = rvx * ux + rvy * uy;
              if (vn < 0) {
                const imp = -1.25 * vn / (1 / pt.mass + 1 / cr.mass);
                pt.vx += (imp / pt.mass) * ux;
                pt.vy += (imp / pt.mass) * uy;
                cr.vx -= (imp / cr.mass) * ux;
                cr.vy -= (imp / cr.mass) * uy;
              }
            }
          }
        }
      }

      // Presión hidrostática interna (esqueleto hidrostático blando: conserva volumen y evita aplastarse)
      if (hydrostaticEnabled && this._hullIndices.length >= 3 && this.restArea > 0.12) {
        const curArea = polygonSignedArea(nodes, this._hullIndices);
        const relDeficit = Math.max(-0.4, Math.min(1.4, (this.restArea - curArea) / this.restArea));
        const pressure = relDeficit * 28.0;
        const m = this._hullIndices.length;
        for (let k = 0; k < m; k++) {
          const iA = this._hullIndices[k];
          const iB = this._hullIndices[(k + 1) % m];
          const a = nodes[iA];
          const b = nodes[iB];
          const ex = b.x - a.x;
          const ey = b.y - a.y;
          // Normal exterior para envolvente antihoraria: (ey, -ex)
          const fpx = pressure * ey * 0.5;
          const fpy = -pressure * ex * 0.5;
          fx[iA] += fpx;
          fy[iA] += fpy;
          fx[iB] += fpx;
          fy[iB] += fpy;
        }
      }

      // Integración simpléctica + colisión contra suelo, materiales (hielo/barro/trampolín) y caras verticales
      for (let i = 0; i < nodes.length; i++) {
        const pt = nodes[i];
        const prevX = pt.x;
        const prevY = pt.y;
        const invM = 1 / pt.mass;

        pt.vx = (pt.vx + fx[i] * invM * subDt) * 0.9965;
        pt.vy = (pt.vy + fy[i] * invM * subDt) * 0.9965;
        pt.vx = Math.max(-24, Math.min(24, pt.vx));
        pt.vy = Math.max(-24, Math.min(24, pt.vy));

        const nextX = prevX + pt.vx * subDt;
        const nextY = prevY + pt.vy * subDt;

        const gPrev = (customGroundFn ? customGroundFn(prevX) : terrainHeightAt(this.terrainId, prevX, this.taskId)) + pt.radius;
        const gNext = (customGroundFn ? customGroundFn(nextX) : terrainHeightAt(this.terrainId, nextX, this.taskId)) + pt.radius;

        if (
          !customGroundFn &&
          (this.terrainId === 'escalones' || this.terrainId === 'obstaculos') &&
          gNext - gPrev > 0.14 &&
          prevY < gNext - 0.08
        ) {
          pt.x = prevX;
          const oldVx = pt.vx;
          pt.vx = -pt.vx * 0.22;
          pt.y = Math.max(gPrev, nextY);
          accGrx[i] += ((pt.vx - oldVx) * pt.mass) / subDt;
          pt.grounded = pt.y <= gPrev + 0.01;
          continue;
        }

        pt.x = nextX;
        pt.y = nextY;

        if (pt.y <= gNext) {
          const oldVx = pt.vx;
          const oldVy = pt.vy;
          pt.y = gNext;
          let nx = 0;
          let ny = 1;
          if (customGroundFn) {
            const slope = (customGroundFn(pt.x + 0.06) - customGroundFn(pt.x - 0.06)) / 0.12;
            const inv = 1 / Math.hypot(slope, 1);
            nx = -slope * inv;
            ny = inv;
          } else {
            ({ nx, ny } = terrainNormalAt(this.terrainId, pt.x, this.taskId));
          }
          const tx = ny;
          const ty = -nx;

          const mat = customGroundFn ? 'normal' : surfaceMaterialAt(this.terrainId, pt.x);
          const vn = pt.vx * nx + pt.vy * ny;
          let vt = pt.vx * tx + pt.vy * ty;
          let newVn = vn < 0 ? -vn * (mat === 'trampoline' ? 0.86 : mat === 'mud' ? 0.01 : 0.07) : vn;
          if (mat === 'trampoline' && vn < -1.1) {
            newVn = Math.max(newVn, 5.4);
          }

          let grip = Math.max(0.18, Math.min(0.98, pt.friction)) * (pt.inWater ? 0.55 : 1.0);
          if (mat === 'ice') grip *= 0.08;
          else if (mat === 'mud') grip = Math.min(0.99, grip * 1.35);

          vt *= 1 - grip * (mat === 'mud' ? 0.68 : 0.44);

          pt.vx = newVn * nx + vt * tx;
          pt.vy = newVn * ny + vt * ty;
          accGrx[i] += ((pt.vx - oldVx) * pt.mass) / subDt;
          accGry[i] += ((pt.vy - oldVy) * pt.mass) / subDt;
          pt.grounded = true;
        } else {
          pt.grounded = false;
        }
      }
    }

    // Actualizar fuerzas de reacción, polvo, salpicaduras y registro Hildebrand
    let anyGrounded = false;
    let minClearance = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const pt = nodes[i];
      pt.grx = pt.grx * 0.65 + (accGrx[i] / SUBSTEPS) * 0.35;
      pt.gry = pt.gry * 0.65 + (accGry[i] / SUBSTEPS) * 0.35;
      if (pt.grounded) {
        anyGrounded = true;
        if (!wasGrounded[i] && !pt.inWater && Math.abs(pt.gry) > 12 && this.dustPuffs.length < 24) {
          this.dustPuffs.push({ x: pt.x, y: pt.y - pt.radius, life: 1.0, vx: -pt.vx * 0.15 });
        }
      }
      if (!customGroundFn && pt.inWater !== wasInWater[i] && Math.abs(pt.vy) > 1.2 && this.splashPuffs.length < 26) {
        const wY = waterLevelAt(this.terrainId, pt.x);
        if (Number.isFinite(wY)) {
          this.splashPuffs.push({ x: pt.x, y: wY, vx: pt.vx * 0.25, vy: Math.min(3.5, Math.abs(pt.vy) * 0.55), life: 1.0 });
        }
      }
      const gY = customGroundFn ? customGroundFn(pt.x) : terrainHeightAt(this.terrainId, pt.x, this.taskId);
      const clearance = pt.y - pt.radius - gY;
      if (clearance < minClearance) minClearance = clearance;
    }

    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      this.dustPuffs[i].life -= dt * 2.2;
      this.dustPuffs[i].x += this.dustPuffs[i].vx * dt;
      this.dustPuffs[i].y += 0.28 * dt;
      if (this.dustPuffs[i].life <= 0) this.dustPuffs.splice(i, 1);
    }
    for (let i = this.splashPuffs.length - 1; i >= 0; i--) {
      const sp = this.splashPuffs[i];
      sp.life -= dt * 2.0;
      sp.vy += GRAVITY * 0.35 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.life <= 0) this.splashPuffs.splice(i, 1);
    }

    const com = this.centerOfMass();
    const progX = (com.x - this.startX) * this.direction;
    if (this.startX + progX > this.maxX) this.maxX = this.startX + progX;

    if (minClearance > this.peakHeight) this.peakHeight = minClearance;
    const baseG = customGroundFn ? customGroundFn(com.x) : terrainHeightAt(this.terrainId, com.x, this.taskId);
    const comGain = com.y - baseG - this.startComY;
    if (comGain > this.peakComGain) this.peakComGain = comGain;

    if (!anyGrounded) {
      if (!this.airborne) {
        this.airborne = true;
        this.takeoffX = com.x;
      }
      const span = (com.x - this.takeoffX) * this.direction;
      if (span > this.maxAirborneSpan) this.maxAirborneSpan = span;
    } else {
      this.airborne = false;
    }

    // Muestrear estela y diagrama Hildebrand cada 2 frames
    if (Math.round(this.time * 60) % 2 === 0) {
      this.comTrail.push({ x: com.x, y: com.y });
      if (this.comTrail.length > 130) this.comTrail.shift();

      // 0 = aire, 1 = apoyo suelo, 2 = empuje en agua
      this.gaitHistory.push({
        t: this.time,
        contacts: nodes.map((pt) => (pt.grounded ? 1 : pt.inWater ? 2 : 0)),
      });
      if (this.gaitHistory.length > 120) this.gaitHistory.shift();
    }
  }
}

/** Paso físico para cajas dinámicas soltadas por el usuario sobre la pista. */
export function stepDynamicCrates(crates, terrainId, taskId, dt = 1 / 60, gravityScale = 1.0) {
  if (!crates?.length) return;
  for (const cr of crates) {
    cr.vy += GRAVITY * gravityScale * dt;
    const wY = waterLevelAt(terrainId, cr.x);
    if (cr.y - cr.r < wY) {
      const sub = Math.max(0, Math.min(1, (wY - (cr.y - cr.r)) / (2 * cr.r)));
      cr.vy += Math.abs(GRAVITY) * 1.15 * sub * dt;
      cr.vx *= 0.96;
      cr.vy *= 0.94;
    }
    cr.x += cr.vx * dt;
    cr.y += cr.vy * dt;
    const gY = terrainHeightAt(terrainId, cr.x, taskId) + cr.r;
    if (cr.y <= gY) {
      cr.y = gY;
      if (cr.vy < 0) cr.vy = -cr.vy * 0.18;
      cr.vx *= 0.88;
    }
  }
}

/**
 * Arena Karl Sims de coevolución competitiva con colisión física cuerpo a cuerpo:
 *  - 'sumo': plataforma elevada [-4.8m, +4.8m]; empujar al rival fuera del tatami
 *  - 'colina': colina central en x = 0; acumular dominio en la cima
 *  - 'balon': balón elástico central y porterías en x = -5.6m y x = +5.6m
 */
export class ArenaSimulation {
  constructor(genomeLeft, genomeRight, arenaMode = 'sumo') {
    this.arenaMode = arenaMode; // 'sumo' | 'colina' | 'balon'
    this.time = 0;
    this.winner = null; // null | 'left' | 'right' | 'draw'
    this.scoreLeft = 0;
    this.scoreRight = 0;
    this.sparks = [];

    const spawnOffset = arenaMode === 'balon' ? 2.4 : 2.0;
    this.groundFn = (x) => this.arenaHeightAt(x);

    this.left = new CreatureBody(genomeLeft, 'llano', {
      direction: 1,
      offsetX: -spawnOffset,
      liftExtra: this.arenaHeightAt(-spawnOffset),
    });
    this.right = new CreatureBody(genomeRight, 'llano', {
      direction: -1,
      offsetX: spawnOffset,
      liftExtra: this.arenaHeightAt(spawnOffset),
    });

    this.ball =
      arenaMode === 'balon'
        ? { x: 0, y: 1.35, vx: 0, vy: 0, r: 0.42, mass: 1.25 }
        : null;
  }

  arenaHeightAt(x) {
    if (this.arenaMode === 'sumo') {
      // Tatami elevado con foso en |x| > 4.8 m
      if (Math.abs(x) <= 4.8) return 0.55;
      return -1.4;
    }
    if (this.arenaMode === 'colina') {
      return 0.92 * Math.exp(-(x * x) / 5.2);
    }
    // Duelo de balón: cancha con paredes suaves fuera de +-6.2m
    if (Math.abs(x) > 6.2) return (Math.abs(x) - 6.2) * 1.4;
    return 0;
  }

  _resolveBodyCollision() {
    const aNodes = this.left.nodes;
    const bNodes = this.right.nodes;

    // 1. Colisión elástica nodo <-> nodo entre ambas criaturas
    for (const a of aNodes) {
      for (const b of bNodes) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minD = a.radius + b.radius + 0.05;
        const d = Math.hypot(dx, dy);
        if (d > 1e-5 && d < minD) {
          const ux = dx / d;
          const uy = dy / d;
          const pen = minD - d;
          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const invSum = invA + invB;
          a.x -= ux * pen * (invA / invSum);
          a.y -= uy * pen * (invA / invSum);
          b.x += ux * pen * (invB / invSum);
          b.y += uy * pen * (invB / invSum);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * ux + rvy * uy;
          if (vn < 0) {
            const j = (-1.32 * vn) / invSum;
            a.vx -= j * invA * ux;
            a.vy -= j * invA * uy;
            b.vx += j * invB * ux;
            b.vy += j * invB * uy;
            if (Math.abs(j) > 1.8 && this.sparks.length < 18) {
              this.sparks.push({ x: 0.5 * (a.x + b.x), y: 0.5 * (a.y + b.y), life: 1.0 });
            }
          }
        }
      }
    }

    // 2. Colisión nodo contra enlaces (huesos/músculos) del rival para evitar atravesarse
    const collideNodesVsLinks = (pts, otherBody) => {
      for (const p of pts) {
        for (const lk of otherBody.links) {
          const u = otherBody.nodes[lk.a];
          const v = otherBody.nodes[lk.b];
          const abx = v.x - u.x;
          const aby = v.y - u.y;
          const len2 = abx * abx + aby * aby || 1e-6;
          const t = Math.max(0.05, Math.min(0.95, ((p.x - u.x) * abx + (p.y - u.y) * aby) / len2));
          const cx = u.x + t * abx;
          const cy = u.y + t * aby;
          const dx = p.x - cx;
          const dy = p.y - cy;
          const minD = p.radius + 0.1;
          const d = Math.hypot(dx, dy);
          if (d > 1e-5 && d < minD) {
            const nx = dx / d;
            const ny = dy / d;
            const pen = minD - d;
            p.x += nx * pen * 0.55;
            p.y += ny * pen * 0.55;
            u.x -= nx * pen * 0.45 * (1 - t);
            u.y -= ny * pen * 0.45 * (1 - t);
            v.x -= nx * pen * 0.45 * t;
            v.y -= ny * pen * 0.45 * t;

            const segVx = u.vx * (1 - t) + v.vx * t;
            const segVy = u.vy * (1 - t) + v.vy * t;
            const vn = (p.vx - segVx) * nx + (p.vy - segVy) * ny;
            if (vn < 0) {
              const imp = -1.18 * vn * 0.5;
              p.vx += imp * nx;
              p.vy += imp * ny;
              u.vx -= imp * (1 - t) * nx;
              u.vy -= imp * (1 - t) * ny;
              v.vx -= imp * t * nx;
              v.vy -= imp * t * ny;
            }
          }
        }
      }
    };
    collideNodesVsLinks(aNodes, this.right);
    collideNodesVsLinks(bNodes, this.left);
  }

  _stepBall(dt) {
    if (!this.ball) return;
    const b = this.ball;
    b.vy += GRAVITY * dt;
    b.vx *= 0.997;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    const gY = this.arenaHeightAt(b.x) + b.r;
    if (b.y <= gY) {
      b.y = gY;
      const slope = (this.arenaHeightAt(b.x + 0.06) - this.arenaHeightAt(b.x - 0.06)) / 0.12;
      const inv = 1 / Math.hypot(slope, 1);
      const nx = -slope * inv;
      const ny = inv;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= 1.62 * vn * nx;
        b.vy -= 1.62 * vn * ny;
      }
      b.vx *= 0.985;
    }

    // Colisión balón <-> nodos de ambas criaturas
    for (const body of [this.left, this.right]) {
      for (const pt of body.nodes) {
        const dx = b.x - pt.x;
        const dy = b.y - pt.y;
        const minD = b.r + pt.radius;
        const d = Math.hypot(dx, dy);
        if (d > 1e-5 && d < minD) {
          const ux = dx / d;
          const uy = dy / d;
          const pen = minD - d;
          b.x += ux * pen * 0.62;
          b.y += uy * pen * 0.62;
          pt.x -= ux * pen * 0.38;
          pt.y -= uy * pen * 0.38;

          const rvx = b.vx - pt.vx;
          const rvy = b.vy - pt.vy;
          const vn = rvx * ux + rvy * uy;
          if (vn < 0) {
            const j = (-1.45 * vn) / (1 / b.mass + 1 / pt.mass);
            b.vx += (j / b.mass) * ux;
            b.vy += (j / b.mass) * uy;
            pt.vx -= (j / pt.mass) * ux;
            pt.vy -= (j / pt.mass) * uy;
          }
        }
      }
    }
  }

  step(dt = 1 / 60, grab = null) {
    if (this.winner) return;
    this.time += dt;

    const comL = this.left.centerOfMass();
    const comR = this.right.centerOfMass();
    const targetX =
      this.arenaMode === 'balon' && this.ball
        ? this.ball.x
        : this.arenaMode === 'colina'
          ? 0
          : comR.x;
    const targetXR =
      this.arenaMode === 'balon' && this.ball
        ? this.ball.x
        : this.arenaMode === 'colina'
          ? 0
          : comL.x;

    // Sensor #13: dirección relativa al objetivo en el marco propio de cada criatura
    this.left.externalSensor = Math.tanh((targetX - comL.x) * 0.45);
    this.right.externalSensor = Math.tanh((comR.x - targetXR) * 0.45);

    this.left.step(dt, {
      customGroundFn: this.groundFn,
      grab: grab?.side === 'left' ? grab : null,
    });
    this.right.step(dt, {
      customGroundFn: this.groundFn,
      grab: grab?.side === 'right' ? grab : null,
    });

    this._resolveBodyCollision();
    this._stepBall(dt);
    if (grab?.side === 'ball' && this.ball) {
      this.ball.vx += ((grab.wx - this.ball.x) * 90 - this.ball.vx * 10) * dt;
      this.ball.vy += ((grab.wy - this.ball.y) * 90 - this.ball.vy * 10) * dt;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      this.sparks[i].life -= dt * 3.0;
      if (this.sparks[i].life <= 0) this.sparks.splice(i, 1);
    }

    // Reglas de puntuación y victoria por modalidad Karl Sims
    const cL = this.left.centerOfMass();
    const cR = this.right.centerOfMass();
    if (this.arenaMode === 'sumo') {
      this.scoreLeft = Number(Math.abs(cR.x).toFixed(2));
      this.scoreRight = Number(Math.abs(cL.x).toFixed(2));
      const outL = Math.abs(cL.x) > 4.95 || cL.y < 0.05;
      const outR = Math.abs(cR.x) > 4.95 || cR.y < 0.05;
      if (outR && !outL) this.winner = 'left';
      else if (outL && !outR) this.winner = 'right';
      else if (this.time >= 12.0) {
        this.winner = Math.abs(cL.x) < Math.abs(cR.x) ? 'left' : 'right';
      }
    } else if (this.arenaMode === 'colina') {
      const dL = Math.abs(cL.x);
      const dR = Math.abs(cR.x);
      if (dL + 0.08 < dR) this.scoreLeft += dt * 10;
      else if (dR + 0.08 < dL) this.scoreRight += dt * 10;
      if (this.time >= 12.0) {
        this.winner = this.scoreLeft >= this.scoreRight ? 'left' : 'right';
      }
    } else if (this.arenaMode === 'balon' && this.ball) {
      // Cuánto empujó cada uno el balón hacia la portería rival (+5.4m vs -5.4m)
      this.scoreLeft = Number(Math.max(0, this.ball.x).toFixed(2));
      this.scoreRight = Number(Math.max(0, -this.ball.x).toFixed(2));
      if (this.ball.x >= 5.35) {
        this.scoreLeft = 5.4;
        this.winner = 'left';
      } else if (this.ball.x <= -5.35) {
        this.scoreRight = 5.4;
        this.winner = 'right';
      } else if (this.time >= 12.5) {
        this.winner = this.ball.x >= 0 ? 'left' : 'right';
      }
    }
  }
}

/** Evalúa un duelo determinista en la Arena Karl Sims para coevolución competitiva. */
export function evaluateArenaDuel(genomeA, genomeB, arenaMode = 'sumo', durationSec = 8.5) {
  const sim = new ArenaSimulation(genomeA, genomeB, arenaMode);
  const steps = Math.round(durationSec * 60);
  for (let i = 0; i < steps && !sim.winner; i++) sim.step(1 / 60);

  const cL = sim.left.centerOfMass();
  const cR = sim.right.centerOfMass();
  let fitA = 0;
  let fitB = 0;

  if (arenaMode === 'sumo') {
    const winBonus = sim.winner === 'left' ? 8 : sim.winner === 'right' ? -6 : 0;
    fitA = winBonus + (cL.x + 2.0) * 1.2 + Math.max(0, Math.abs(cR.x) - Math.abs(cL.x)) * 1.8;
    fitB = -winBonus + (2.0 - cR.x) * 1.2 + Math.max(0, Math.abs(cL.x) - Math.abs(cR.x)) * 1.8;
  } else if (arenaMode === 'colina') {
    fitA = sim.scoreLeft * 0.4 + (3.5 - Math.abs(cL.x)) * 1.5;
    fitB = sim.scoreRight * 0.4 + (3.5 - Math.abs(cR.x)) * 1.5;
  } else if (arenaMode === 'balon' && sim.ball) {
    const goalBonus = sim.winner === 'left' ? 10 : sim.winner === 'right' ? -8 : 0;
    fitA = goalBonus + sim.ball.x * 2.4 + Math.max(0, 3.0 - Math.abs(cL.x - sim.ball.x));
    fitB = -goalBonus - sim.ball.x * 2.4 + Math.max(0, 3.0 - Math.abs(cR.x - sim.ball.x));
  }
  return { fitnessA: Number(fitA.toFixed(4)), fitnessB: Number(fitB.toFixed(4)), winner: sim.winner };
}

/** Evalúa el fitness determinista de un genoma según terreno y desafío. */
export function evaluateCreatureFitness(genome, terrainId = 'llano', durationSec = 8.5, taskId = 'velocidad') {
  return evaluateCreatureMetrics(genome, terrainId, durationSec, taskId).fitness;
}

/** Calcula fitness, métrica, eficiencia y marcha predominante en una sola corrida. */
export function evaluateCreatureMetrics(genome, terrainId = 'llano', durationSec = 8.5, taskId = 'velocidad') {
  const body = new CreatureBody(genome, terrainId, { taskId });
  const steps = Math.round(durationSec * 60);
  for (let i = 0; i < steps; i++) body.step(1 / 60);

  let fitness;
  if (taskId === 'salto_alto') {
    fitness = Math.max(0, body.peakHeight * 1.85 + Math.max(0, body.peakComGain) * 0.9 - body.energyUsed * 0.008);
  } else if (taskId === 'salto_largo') {
    fitness = Math.max(0, body.maxAirborneSpan * 1.45 + Math.max(0, body.distance) * 0.22 - body.energyUsed * 0.01);
  } else {
    const dist = body.distance;
    const effBonus = dist > 3 ? Math.min(1.5, body.efficiency * 0.04) : 0;
    fitness = dist * 0.85 + (body.maxX - body.startX) * 0.15 + effBonus - body.energyUsed * 0.018;
  }

  return {
    fitness: Number(fitness.toFixed(4)),
    metric: Number(body.getChallengeMetric().toFixed(2)),
    efficiency: Number(body.efficiency.toFixed(2)),
    peakHeight: Number(body.peakHeight.toFixed(2)),
    maxAirborneSpan: Number(body.maxAirborneSpan.toFixed(2)),
    gait: body.classifyGait(),
  };
}
