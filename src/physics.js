/**
 * Motor de física 2D de masas, huesos rígidos y músculos actuados por red neuronal
 * para Criaturas Evolutivas v2 (secuela biomecánica de carreteras-neuronales).
 *
 * Incluye:
 *  - Normales reales de superficie + colisión contra caras verticales de escalones y vallas
 *  - Masa y agarre (fricción) configurables por nodo
 *  - 12 sensores propioceptivos y de terreno hacia adelante (+1.0m, +2.2m, +3.6m)
 *  - Vectores de fuerza de reacción en el suelo, traza del centro de masa y eficiencia energética
 *  - Cirugía / ablación de músculos en vivo (caja de cristal)
 *  - 4 terrenos (llano, colinas, escalones, obstáculos) y 3 desafíos (velocidad, salto_alto, salto_largo)
 */

export const GRAVITY = -19.5;
export const SUBSTEPS = 5;
export const INPUT_SIZE = 12;

export const INPUT_LABELS = {
  es: ['sin(ωt)', 'cos(ωt)', 'sin(2ωt)', 'cos(2ωt)', 'Inclin.', 'Vel Y', 'Pie tras.', 'Pie del.', 'Estiram.', 'Suelo +1m', 'Suelo +2m', 'Suelo +3.6m'],
  en: ['sin(ωt)', 'cos(ωt)', 'sin(2ωt)', 'cos(2ωt)', 'Tilt', 'Vel Y', 'Rear foot', 'Front foot', 'Stretch', 'Ground +1m', 'Ground +2m', 'Ground +3.6m'],
};

export const CHALLENGES = {
  velocidad: { id: 'velocidad', goal: 35, unit: 'm' },
  salto_alto: { id: 'salto_alto', goal: 2.6, unit: 'm' },
  salto_largo: { id: 'salto_largo', goal: 8.0, unit: 'm' },
};

/** Altura del terreno en metros para la coordenada horizontal x. */
export function terrainHeightAt(terrainId, x, taskId = 'velocidad') {
  // En salto de longitud sobre pista plana añadimos una rampa de despegue suave entre 4 m y 7 m
  if (taskId === 'salto_largo' && terrainId === 'llano') {
    if (x >= 4.0 && x <= 7.2) {
      const t = (x - 4.0) / 3.2;
      return 0.65 * Math.sin(t * Math.PI * 0.5);
    }
    return 0;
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
    // Vallas repetidas cada 6.5 m (ancho 0.55 m, altura creciente) + pequeñas lomas
    const period = 6.5;
    const local = ((x - 4.5) % period + period) % period;
    const idx = Math.floor((x - 4.5) / period);
    const hurdleH = Math.min(0.68, 0.34 + idx * 0.06);
    if (local < 0.55) return hurdleH;
    // Pequeña rampa intermedia para tomar impulso
    if (local > 3.6 && local < 5.0) {
      return 0.16 * Math.sin(((local - 3.6) / 1.4) * Math.PI);
    }
    return 0;
  }
  return 0;
}

/** Normal unitaria (nx, ny) de la superficie en x (para colisión y tracción en pendientes). */
export function terrainNormalAt(terrainId, x, taskId = 'velocidad') {
  if (terrainId === 'escalones' || terrainId === 'obstaculos') {
    // Superficies principalmente horizontales salvo el borde vertical (resuelto aparte)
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

/** Instancia física viva de un genoma (cuerpo + red neuronal) lista para simular. */
export class CreatureBody {
  constructor(genome, terrainId = 'llano', { taskId = 'velocidad', passive = false } = {}) {
    this.genome = genome;
    this.terrainId = terrainId;
    this.taskId = taskId;
    this.passive = passive;
    this.time = 0;

    // Alinear la parte inferior de la criatura justo sobre el suelo inicial
    const minY = Math.min(...genome.nodes.map((n) => n.y));
    const ground0 = terrainHeightAt(terrainId, 0, taskId);
    const lift = ground0 + 0.24 - minY;

    this.nodes = genome.nodes.map((n) => {
      const mass = Math.max(0.45, Math.min(2.5, n.mass ?? 1.0));
      return {
        x: n.x,
        y: n.y + lift,
        vx: 0,
        vy: 0,
        mass,
        radius: 0.13 + Math.sqrt(mass) * 0.045,
        friction: Math.max(0.18, Math.min(0.98, n.friction ?? 0.9)),
        grounded: false,
        grx: 0, // vector de fuerza de reacción horizontal en el suelo
        gry: 0, // vector de fuerza de reacción vertical en el suelo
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
        ablated: false,
      };
    });

    this.muscleIndices = [];
    this.links.forEach((lk, idx) => {
      if (lk.isMuscle) this.muscleIndices.push(idx);
    });

    // Índices ordenados de atrás hacia adelante para propiocepción izquierda/derecha
    const xSorted = this.nodes.map((n, i) => ({ i, x: n.x })).sort((u, v) => u.x - v.x);
    this.backIdx = xSorted[0]?.i ?? 0;
    this.frontIdx = xSorted[xSorted.length - 1]?.i ?? 0;
    const midSplit = Math.max(1, Math.floor(xSorted.length / 2));
    this.rearNodeIndices = xSorted.slice(0, midSplit).map((e) => e.i);
    this.frontNodeIndices = xSorted.slice(midSplit).map((e) => e.i);

    const initCom = this.centerOfMass();
    this.startX = initCom.x;
    this.startComY = initCom.y;
    this.maxX = this.startX;

    // Métricas olímpicas y de visualización
    this.peakHeight = 0; // altura máxima de despegue del nodo más bajo sobre el terreno
    this.peakComGain = 0; // ganancia vertical máxima del centro de masa
    this.maxAirborneSpan = 0; // salto horizontal máximo sin tocar suelo
    this.airborne = false;
    this.takeoffX = this.startX;
    this.energyUsed = 0;
    this.comTrail = [];
    this.dustPuffs = [];
    this.disabledMuscles = new Set();

    const brainIn = genome.brain?.inputSize ?? INPUT_SIZE;
    this.lastInputs = new Float64Array(INPUT_SIZE);
    this._brainInputSize = brainIn;
    this.lastHidden = new Float64Array(genome.brain?.hiddenSize ?? 10);
    this.lastOutputs = new Float64Array(Math.max(1, this.muscleIndices.length));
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

  /** Distancia neta recorrida hacia la derecha en metros. */
  get distance() {
    return this.centerOfMass().x - this.startX;
  }

  /** Eficiencia energética (metros por unidad de energía muscular). */
  get efficiency() {
    return Math.max(0, this.distance) / Math.max(0.35, this.energyUsed);
  }

  /** Métrica principal según el desafío activo (velocidad / salto_alto / salto_largo). */
  getChallengeMetric() {
    if (this.taskId === 'salto_alto') {
      // Combina despegar todos los pies del suelo + elevación del centro de masa
      return this.peakHeight + this.peakComGain * 0.45;
    }
    if (this.taskId === 'salto_largo') {
      return this.maxAirborneSpan + Math.max(0, this.distance) * 0.25;
    }
    return this.distance;
  }

  /** Activa o desactiva (lesiona/paraliza) un músculo en vivo por índice de salida neuronal. */
  toggleMuscleAblation(muscleSlot) {
    if (this.disabledMuscles.has(muscleSlot)) this.disabledMuscles.delete(muscleSlot);
    else this.disabledMuscles.add(muscleSlot);
  }

  /** Evalúa la red neuronal proprioceptiva + sensores de terreno y actualiza músculos. */
  _evalBrain() {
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

    const backN = this.nodes[this.backIdx];
    const frontN = this.nodes[this.frontIdx];
    const tilt = Math.max(-1, Math.min(1, (frontN.y - backN.y) * 0.75));

    let avgStretch = 0;
    if (this.muscleIndices.length) {
      for (const mi of this.muscleIndices) {
        const lk = this.links[mi];
        const a = this.nodes[lk.a];
        const b = this.nodes[lk.b];
        avgStretch += Math.hypot(b.x - a.x, b.y - a.y) / lk.restLen - 1;
      }
      avgStretch /= this.muscleIndices.length;
    }

    // Sensores de terreno por delante del centro de masa (+1.0m, +2.2m, +3.6m)
    const hHere = terrainHeightAt(this.terrainId, com.x, this.taskId);
    const h1 = terrainHeightAt(this.terrainId, com.x + 1.0, this.taskId) - hHere;
    const h2 = terrainHeightAt(this.terrainId, com.x + 2.2, this.taskId) - hHere;
    const h3 = terrainHeightAt(this.terrainId, com.x + 3.6, this.taskId) - hHere;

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

    const H = brain.hiddenSize;
    const I = Math.min(INPUT_SIZE, this._brainInputSize || INPUT_SIZE);
    for (let h = 0; h < H; h++) {
      let s = brain.b1[h] ?? 0;
      const off = h * I;
      for (let i = 0; i < I; i++) s += (brain.w1[off + i] ?? 0) * inp[i];
      this.lastHidden[h] = Math.tanh(s);
    }

    const O = this.muscleIndices.length;
    for (let o = 0; o < O; o++) {
      const lk = this.links[this.muscleIndices[o]];
      if (this.disabledMuscles.has(o)) {
        this.lastOutputs[o] = 0;
        lk.activation = 0;
        lk.ablated = true;
        lk.targetLen = lk.restLen;
        continue;
      }
      lk.ablated = false;
      let s = brain.b2[o] ?? 0;
      const off = o * H;
      for (let h = 0; h < H; h++) s += (brain.w2[off + h] ?? 0) * this.lastHidden[h];
      const act = Math.tanh(s);
      this.lastOutputs[o] = act;
      lk.activation = act;
      lk.targetLen = lk.restLen * (1 + lk.amp * act);
      this.energyUsed += Math.abs(act) * 0.0022 * lk.amp * 3.0;
    }
  }

  /** Avanza la física `dt` segundos (subdividido para estabilidad numérica). */
  step(dt = 1 / 60) {
    this.time += dt;
    this._evalBrain();

    const subDt = dt / SUBSTEPS;
    const nodes = this.nodes;
    const links = this.links;

    // Acumuladores de fuerza de reacción promedio en este frame (para vectores visuales)
    const accGrx = new Float64Array(nodes.length);
    const accGry = new Float64Array(nodes.length);
    const wasGrounded = nodes.map((pt) => pt.grounded);

    for (let s = 0; s < SUBSTEPS; s++) {
      const fx = new Float64Array(nodes.length);
      const fy = new Float64Array(nodes.length);

      for (let i = 0; i < nodes.length; i++) {
        fy[i] = GRAVITY * nodes[i].mass;
      }

      // Fuerzas de resortes y músculos (Ley de Hooke + amortiguamiento viscoso)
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
      }

      // Integración simpléctica + colisión con normal de superficie y caras verticales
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

        // Colisión contra pared vertical en escalones / vallas (evita teletransporte)
        const prevGroundY = terrainHeightAt(this.terrainId, prevX, this.taskId) + pt.radius;
        const nextGroundY = terrainHeightAt(this.terrainId, nextX, this.taskId) + pt.radius;
        if (
          (this.terrainId === 'escalones' || this.terrainId === 'obstaculos') &&
          nextGroundY - prevGroundY > 0.14 &&
          prevY < nextGroundY - 0.08
        ) {
          // Choque frontal contra el escalón o valla
          pt.x = prevX;
          const oldVx = pt.vx;
          pt.vx = -pt.vx * 0.22;
          pt.y = Math.max(prevGroundY, nextY);
          accGrx[i] += ((pt.vx - oldVx) * pt.mass) / subDt;
          pt.grounded = pt.y <= prevGroundY + 0.01;
          continue;
        }

        pt.x = nextX;
        pt.y = nextY;

        if (pt.y <= nextGroundY) {
          const oldVx = pt.vx;
          const oldVy = pt.vy;
          pt.y = nextGroundY;
          const { nx, ny } = terrainNormalAt(this.terrainId, pt.x, this.taskId);
          // Tangente unitaria paralela a la pendiente (hacia la derecha)
          const tx = ny;
          const ty = -nx;

          const vn = pt.vx * nx + pt.vy * ny;
          let vt = pt.vx * tx + pt.vy * ty;
          const newVn = vn < 0 ? -vn * 0.07 : vn;

          // Fricción tangencial proporcional al agarre del nodo
          const grip = Math.max(0.18, Math.min(0.98, pt.friction));
          vt *= 1 - grip * 0.44;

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

    // Guardar fuerza de reacción suavizada + generar polvo sutil en aterrizajes
    let anyGrounded = false;
    let minClearance = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const pt = nodes[i];
      pt.grx = pt.grx * 0.65 + (accGrx[i] / SUBSTEPS) * 0.35;
      pt.gry = pt.gry * 0.65 + (accGry[i] / SUBSTEPS) * 0.35;
      if (pt.grounded) {
        anyGrounded = true;
        if (!wasGrounded[i] && Math.abs(pt.gry) > 12 && this.dustPuffs.length < 24) {
          this.dustPuffs.push({ x: pt.x, y: pt.y - pt.radius, life: 1.0, vx: -pt.vx * 0.15 });
        }
      }
      const clearance = pt.y - pt.radius - terrainHeightAt(this.terrainId, pt.x, this.taskId);
      if (clearance < minClearance) minClearance = clearance;
    }

    // Actualizar partículas de polvo
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      this.dustPuffs[i].life -= dt * 2.2;
      this.dustPuffs[i].x += this.dustPuffs[i].vx * dt;
      this.dustPuffs[i].y += 0.28 * dt;
      if (this.dustPuffs[i].life <= 0) this.dustPuffs.splice(i, 1);
    }

    const com = this.centerOfMass();
    if (com.x > this.maxX) this.maxX = com.x;

    // Métricas de salto (altura y longitud en vuelo)
    if (minClearance > this.peakHeight) this.peakHeight = minClearance;
    const comGain = com.y - terrainHeightAt(this.terrainId, com.x, this.taskId) - this.startComY;
    if (comGain > this.peakComGain) this.peakComGain = comGain;

    if (!anyGrounded) {
      if (!this.airborne) {
        this.airborne = true;
        this.takeoffX = com.x;
      }
      const span = com.x - this.takeoffX;
      if (span > this.maxAirborneSpan) this.maxAirborneSpan = span;
    } else {
      this.airborne = false;
    }

    // Estela del centro de masa (muestreada cada ~3 frames)
    if (Math.round(this.time * 60) % 3 === 0) {
      this.comTrail.push({ x: com.x, y: com.y });
      if (this.comTrail.length > 130) this.comTrail.shift();
    }
  }
}

/** Evalúa el fitness determinista de un genoma según terreno y desafío. */
export function evaluateCreatureFitness(genome, terrainId = 'llano', durationSec = 8.5, taskId = 'velocidad') {
  const body = new CreatureBody(genome, terrainId, { taskId });
  const steps = Math.round(durationSec * 60);
  for (let i = 0; i < steps; i++) body.step(1 / 60);

  if (taskId === 'salto_alto') {
    const score = body.peakHeight * 1.85 + Math.max(0, body.peakComGain) * 0.9 - body.energyUsed * 0.008;
    return Number(Math.max(0, score).toFixed(4));
  }
  if (taskId === 'salto_largo') {
    const score = body.maxAirborneSpan * 1.45 + Math.max(0, body.distance) * 0.22 - body.energyUsed * 0.01;
    return Number(Math.max(0, score).toFixed(4));
  }

  const dist = body.distance;
  // Velocidad: bonifica avance neto, pico de distancia y ligeramente eficiencia
  const effBonus = dist > 3 ? Math.min(1.5, body.efficiency * 0.04) : 0;
  return Number((dist * 0.85 + (body.maxX - body.startX) * 0.15 + effBonus - body.energyUsed * 0.018).toFixed(4));
}

/** Calcula tanto fitness como eficiencia en una sola corrida (usado para MAP-Elites). */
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
  };
}
