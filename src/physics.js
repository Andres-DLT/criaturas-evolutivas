/**
 * Motor de física 2D de masas, huesos rígidos y músculos actuados por red neuronal
 * para Criaturas Evolutivas (secuela biomecánica de carreteras-neuronales).
 *
 * Unidades: metros (x hacia la derecha, y hacia arriba, suelo base en y = 0).
 */

export const GRAVITY = -19.5;
export const SUBSTEPS = 4;

/** Altura del terreno en metros para la coordenada horizontal x. */
export function terrainHeightAt(terrainId, x) {
  if (terrainId === 'colinas') {
    if (x < 3) return 0;
    const t = x - 3;
    return 0.42 * Math.sin(t * 0.48) + 0.22 * Math.sin(t * 1.15);
  }
  if (terrainId === 'escalones') {
    if (x < 4) return 0;
    const step = Math.floor((x - 4) / 3.2);
    return Math.min(3.2, (step % 4) * 0.24);
  }
  return 0;
}

/** Instancia física viva de un genoma (cuerpo + red neuronal) lista para simular. */
export class CreatureBody {
  constructor(genome, terrainId = 'llano') {
    this.genome = genome;
    this.terrainId = terrainId;
    this.time = 0;

    // Alinear la parte inferior de la criatura justo sobre el suelo inicial
    const minY = Math.min(...genome.nodes.map((n) => n.y));
    const ground0 = terrainHeightAt(terrainId, 0);
    const lift = ground0 + 0.26 - minY;

    this.nodes = genome.nodes.map((n) => ({
      x: n.x,
      y: n.y + lift,
      vx: 0,
      vy: 0,
      radius: 0.16,
      friction: n.friction ?? 0.9,
      grounded: false,
    }));

    this.links = genome.links.map((lk) => {
      const a = this.nodes[lk.a];
      const b = this.nodes[lk.b];
      const restLen = Math.max(0.35, Math.hypot(b.x - a.x, b.y - a.y));
      return {
        a: lk.a,
        b: lk.b,
        isMuscle: Boolean(lk.isMuscle),
        restLen,
        targetLen: restLen,
        stiffness: lk.stiffness ?? (lk.isMuscle ? 260 : 420),
        damping: lk.isMuscle ? 11 : 16,
        amp: lk.amp ?? 0.34,
        activation: 0,
      };
    });

    this.muscleIndices = [];
    this.links.forEach((lk, idx) => {
      if (lk.isMuscle) this.muscleIndices.push(idx);
    });

    this.startX = this.centerOfMass().x;
    this.maxX = this.startX;
    this.lastInputs = new Float64Array(8);
    this.lastHidden = new Float64Array(genome.brain.hiddenSize);
    this.lastOutputs = new Float64Array(Math.max(1, this.muscleIndices.length));
    this.energyUsed = 0;
  }

  centerOfMass() {
    let sx = 0;
    let sy = 0;
    let svx = 0;
    let svy = 0;
    const n = Math.max(1, this.nodes.length);
    for (const pt of this.nodes) {
      sx += pt.x;
      sy += pt.y;
      svx += pt.vx;
      svy += pt.vy;
    }
    return { x: sx / n, y: sy / n, vx: svx / n, vy: svy / n };
  }

  /** Distancia neta recorrida hacia la derecha en metros. */
  get distance() {
    return this.centerOfMass().x - this.startX;
  }

  /** Evalúa la red neuronal proprioceptiva y actualiza la activación de cada músculo. */
  _evalBrain() {
    const brain = this.genome.brain;
    const com = this.centerOfMass();
    let groundedCount = 0;
    for (const pt of this.nodes) if (pt.grounded) groundedCount++;

    // Inclinación corporal (diferencia vertical entre nodos delanteros y traseros)
    const first = this.nodes[0];
    const last = this.nodes[this.nodes.length - 1];
    const tilt = Math.max(-1, Math.min(1, (last.y - first.y) * 0.8));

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

    const phase = this.time * brain.freq;
    const inp = this.lastInputs;
    inp[0] = Math.sin(phase);
    inp[1] = Math.cos(phase);
    inp[2] = Math.sin(phase * 2);
    inp[3] = Math.cos(phase * 2);
    inp[4] = tilt;
    inp[5] = Math.tanh(com.vy * 0.35);
    inp[6] = groundedCount / Math.max(1, this.nodes.length);
    inp[7] = Math.tanh(avgStretch * 3);

    const H = brain.hiddenSize;
    const I = inp.length;
    for (let h = 0; h < H; h++) {
      let s = brain.b1[h];
      const off = h * I;
      for (let i = 0; i < I; i++) s += brain.w1[off + i] * inp[i];
      this.lastHidden[h] = Math.tanh(s);
    }

    const O = this.muscleIndices.length;
    for (let o = 0; o < O; o++) {
      let s = brain.b2[o] ?? 0;
      const off = o * H;
      for (let h = 0; h < H; h++) s += (brain.w2[off + h] ?? 0) * this.lastHidden[h];
      const act = Math.tanh(s);
      this.lastOutputs[o] = act;
      const lk = this.links[this.muscleIndices[o]];
      lk.activation = act;
      lk.targetLen = lk.restLen * (1 + lk.amp * act);
      this.energyUsed += Math.abs(act) * 0.002;
    }
  }

  /** Avanza la física `dt` segundos (subdividido para estabilidad numérica). */
  step(dt = 1 / 60) {
    this.time += dt;
    this._evalBrain();

    const subDt = dt / SUBSTEPS;
    const nodes = this.nodes;
    const links = this.links;

    for (let s = 0; s < SUBSTEPS; s++) {
      const fx = new Float64Array(nodes.length);
      const fy = new Float64Array(nodes.length);

      for (let i = 0; i < nodes.length; i++) {
        fy[i] = GRAVITY;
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
        const fMag = Math.max(-420, Math.min(420, lk.stiffness * stretch + lk.damping * relVel));

        fx[lk.a] += fMag * nx;
        fy[lk.a] += fMag * ny;
        fx[lk.b] -= fMag * nx;
        fy[lk.b] -= fMag * ny;
      }

      // Integración Euler simpléctica + colisión y fricción contra el terreno
      for (let i = 0; i < nodes.length; i++) {
        const pt = nodes[i];
        pt.vx = (pt.vx + fx[i] * subDt) * 0.996;
        pt.vy = (pt.vy + fy[i] * subDt) * 0.996;
        // Límite de seguridad de velocidad
        pt.vx = Math.max(-24, Math.min(24, pt.vx));
        pt.vy = Math.max(-24, Math.min(24, pt.vy));
        pt.x += pt.vx * subDt;
        pt.y += pt.vy * subDt;

        const groundY = terrainHeightAt(this.terrainId, pt.x) + pt.radius;
        if (pt.y <= groundY) {
          pt.y = groundY;
          if (pt.vy < 0) pt.vy = -pt.vy * 0.08;
          // Fricción de agarre direccional realista para tracción locomotora
          const grip = Math.max(0.55, Math.min(0.96, pt.friction));
          pt.vx *= 1 - grip * 0.42;
          pt.grounded = true;
        } else {
          pt.grounded = false;
        }
      }
    }

    const cx = this.centerOfMass().x;
    if (cx > this.maxX) this.maxX = cx;
  }
}

/** Evalúa el fitness determinista de un genoma durante `durationSec` segundos. */
export function evaluateCreatureFitness(genome, terrainId = 'llano', durationSec = 9.0) {
  const body = new CreatureBody(genome, terrainId);
  const steps = Math.round(durationSec * 60);
  for (let i = 0; i < steps; i++) body.step(1 / 60);
  const dist = body.distance;
  // Bonificar distancia neta + avance máximo, penalizar ligeramente gasto energético extremo
  return Number((dist * 0.85 + (body.maxX - body.startX) * 0.15 - body.energyUsed * 0.02).toFixed(4));
}
