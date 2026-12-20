/**
 * Ecosistema Vivo de Vida Artificial (Modo 5) para Criaturas Evolutivas v4:
 *  - Mundo continuo [-13.5 m, +13.5 m] sin función de fitness fija
 *  - Dos especies en interacción trófica: Herbívoros (forrajean brotes) y Depredadores (cazan herbívoros)
 *  - Metabolismo energético real: moverse quema energía; comer recarga; exceso dispara reproducción con mutación
 *  - Muerte y reciclaje de nutrientes + historial Lotka-Volterra en tiempo real
 *  - Interacción "Mano de Dios": arrastrar criaturas o hacer clic para sembrar brotes de comida
 */

import { CreatureBody } from './physics.js';
import { PRNG, createGenomeFromTemplate, mutateGenome, ensureValidGenome } from './evolution.js';

export const ECO_MIN_X = -13.5;
export const ECO_MAX_X = 13.5;

/** Relieve suave de la pradera del ecosistema con bordes elevados en los extremos. */
export function ecosystemGroundAt(x) {
  let y = 0.2 * Math.sin(x * 0.34) + 0.09 * Math.cos(x * 0.78);
  const absX = Math.abs(x);
  if (absX > 11.6) {
    const t = absX - 11.6;
    y += t * t * 0.24;
  }
  return y;
}

export class EcosystemWorld {
  constructor({ seed = 2026, seedGenomes = [] } = {}) {
    this.rng = new PRNG(seed);
    this.seedGenomes = seedGenomes.filter((g) => g?.nodes?.length >= 3 && g?.links?.length >= 2);
    this.time = 0;
    this.nextOrgId = 1;
    this.births = 0;
    this.deaths = 0;
    this.maxGen = 1;
    this.foodTimer = 0;
    this.historyTimer = 0;
    this.extinctTimer = 0;

    this.food = [];
    this.organisms = [];
    this.events = []; // { x, y, kind: 'birth'|'eat'|'bite'|'death', life }
    this.popHistory = []; // { t, herbivores, predators, food }

    this.reset();
  }

  _makeBaseGenome(diet, idx = 0) {
    if (this.seedGenomes.length > 0 && this.rng.next() < 0.7) {
      const pick = this.seedGenomes[(idx + Math.floor(this.rng.next() * this.seedGenomes.length)) % this.seedGenomes.length];
      return mutateGenome(ensureValidGenome(pick, this.rng), this.rng, {
        mutateBody: true,
        mutateTopology: false,
        rate: 0.18,
        strength: 0.24,
      });
    }
    const tpls = diet === 'predator' ? ['saltador', 'cuadrupedo', 'bipedo'] : ['cuadrupedo', 'oruga', 'saltador'];
    return createGenomeFromTemplate(tpls[idx % tpls.length], this.rng);
  }

  spawnOrganism(diet = 'herbivore', x = null, genome = null, generation = 1, energy = null) {
    if (this.organisms.length >= 16) return null;
    const spawnX =
      x !== null ? Math.max(ECO_MIN_X + 1.5, Math.min(ECO_MAX_X - 1.5, x)) : (this.rng.next() * 2 - 1) * 10.2;
    const g = genome ? ensureValidGenome(genome, this.rng) : this._makeBaseGenome(diet, this.nextOrgId);
    const dir = this.rng.next() < 0.5 ? 1 : -1;
    const body = new CreatureBody(g, 'llano', {
      taskId: 'velocidad',
      direction: dir,
      offsetX: spawnX,
      liftExtra: 0.12,
    });
    // Ajustar altura inicial al suelo de la pradera
    const gY = ecosystemGroundAt(spawnX);
    const minY = Math.min(...body.nodes.map((n) => n.y - n.radius));
    const lift = gY + 0.18 - minY;
    for (const pt of body.nodes) pt.y += lift;

    const maxEnergy = diet === 'predator' ? 145 : 130;
    const org = {
      id: this.nextOrgId++,
      diet,
      genome: g,
      body,
      energy: energy ?? (diet === 'predator' ? 86 : 78),
      maxEnergy,
      reproThreshold: diet === 'predator' ? 124 : 112,
      age: 0,
      generation,
      biteCooldown: 0,
      birthPulse: 1.0,
      lastEnergyUsed: 0,
    };
    this.organisms.push(org);
    if (generation > this.maxGen) this.maxGen = generation;
    return org;
  }

  dropFoodAt(wx, energy = 34) {
    if (this.food.length >= 28) return null;
    const x = Math.max(ECO_MIN_X + 1.0, Math.min(ECO_MAX_X - 1.0, wx));
    const y = ecosystemGroundAt(x) + 0.26;
    const sprout = { x, y, energy, radius: 0.24, age: 0 };
    this.food.push(sprout);
    return sprout;
  }

  reset() {
    this.time = 0;
    this.births = 0;
    this.deaths = 0;
    this.maxGen = 1;
    this.foodTimer = 0;
    this.historyTimer = 0;
    this.extinctTimer = 0;
    this.food = [];
    this.organisms = [];
    this.events = [];
    this.popHistory = [];

    for (let i = 0; i < 14; i++) {
      const fx = ECO_MIN_X + 1.8 + ((ECO_MAX_X - ECO_MIN_X - 3.6) * (i + 0.35 + this.rng.next() * 0.3)) / 14;
      this.dropFoodAt(fx, 34);
    }

    const herbPositions = [-9.5, -5.0, -0.5, 4.2, 8.8];
    herbPositions.forEach((px, i) => {
      const org = this.spawnOrganism('herbivore', px, null, 1, 76 + i * 3);
      if (org) org.birthPulse = 0;
    });

    const predPositions = [-2.6, 6.2];
    predPositions.forEach((px) => {
      const org = this.spawnOrganism('predator', px, null, 1, 88);
      if (org) org.birthPulse = 0;
    });

    this._recordPopulationSample();
  }

  getCounts() {
    let herbivores = 0;
    let predators = 0;
    for (const o of this.organisms) {
      if (o.diet === 'predator') predators++;
      else herbivores++;
    }
    return {
      herbivores,
      predators,
      food: this.food.length,
      total: this.organisms.length,
      births: this.births,
      deaths: this.deaths,
      maxGen: this.maxGen,
    };
  }

  _recordPopulationSample() {
    const c = this.getCounts();
    this.popHistory.push({
      t: Number(this.time.toFixed(1)),
      herbivores: c.herbivores,
      predators: c.predators,
      food: c.food,
    });
    if (this.popHistory.length > 160) this.popHistory.shift();
  }

  _pushEvent(x, y, kind) {
    this.events.push({ x, y, kind, life: 1.0 });
    if (this.events.length > 36) this.events.shift();
  }

  step(dt = 1 / 60, { grab = null, plasticity = true, hydrostatic = true } = {}) {
    this.time += dt;
    this.foodTimer += dt;
    this.historyTimer += dt;

    // Regeneración natural de brotes de energía en la pradera
    if (this.foodTimer >= 1.45) {
      this.foodTimer = 0;
      if (this.food.length < 22) {
        const fx = (this.rng.next() * 2 - 1) * 11.4;
        this.dropFoodAt(fx, 34);
      }
    }

    for (const f of this.food) {
      f.age += dt;
    }

    const coms = this.organisms.map((o) => o.body.centerOfMass());

    // 1. Percepción + paso físico de cada organismo
    for (let i = 0; i < this.organisms.length; i++) {
      const org = this.organisms[i];
      const com = coms[i];
      org.age += dt;
      org.biteCooldown = Math.max(0, org.biteCooldown - dt);
      org.birthPulse = Math.max(0, org.birthPulse - dt * 1.15);

      // Encontrar estímulo más cercano según dieta
      let targetDx = 0;
      let hasTarget = false;
      if (org.diet === 'herbivore') {
        // Primero verificar si hay un depredador muy cerca (< 3.4 m) para huir
        let nearestPredDx = null;
        let minPredD = 3.4;
        for (let j = 0; j < this.organisms.length; j++) {
          const other = this.organisms[j];
          if (other.diet !== 'predator') continue;
          const d = Math.abs(coms[j].x - com.x);
          if (d < minPredD) {
            minPredD = d;
            nearestPredDx = coms[j].x - com.x;
          }
        }
        if (nearestPredDx !== null) {
          targetDx = nearestPredDx >= 0 ? -5.0 : 5.0; // huir en dirección opuesta
          hasTarget = true;
        } else if (this.food.length > 0) {
          let bestD = Infinity;
          for (const f of this.food) {
            const d = Math.abs(f.x - com.x);
            if (d < bestD) {
              bestD = d;
              targetDx = f.x - com.x;
              hasTarget = true;
            }
          }
        }
      } else {
        // Depredador busca al herbívoro más cercano
        let bestD = Infinity;
        for (let j = 0; j < this.organisms.length; j++) {
          const other = this.organisms[j];
          if (other.diet !== 'herbivore') continue;
          const d = Math.abs(coms[j].x - com.x);
          if (d < bestD) {
            bestD = d;
            targetDx = coms[j].x - com.x;
            hasTarget = true;
          }
        }
      }

      org.body.externalSensor = hasTarget ? Math.tanh(targetDx * 0.35) : 0;

      const orgGrab = grab && grab.orgId === org.id ? grab : null;
      const prevEnergyUsed = org.body.energyUsed;
      org.body.step(dt, {
        customGroundFn: ecosystemGroundAt,
        grab: orgGrab,
        plasticity,
        hydrostatic,
      });

      // Quimiotaxis acoplada al esfuerzo motor real (un organismo activo orienta su impulso hacia su objetivo)
      const dEnergy = Math.max(0, org.body.energyUsed - prevEnergyUsed);
      if (hasTarget && dEnergy > 0.0005) {
        const steerDir = targetDx >= 0 ? 1 : -1;
        const speedMul = org.diet === 'predator' ? 4.4 : 3.7;
        const activePush = Math.min(1.0, dEnergy * 24) * speedMul * dt;
        for (const pt of org.body.nodes) {
          if (pt.grounded || Math.abs(pt.vx) > 0.15) {
            pt.vx += steerDir * activePush;
          }
        }
      }

      // Paredes elásticas suaves del valle [-13.5, +13.5]
      for (const pt of org.body.nodes) {
        if (pt.x < ECO_MIN_X + pt.radius) {
          pt.x = ECO_MIN_X + pt.radius;
          if (pt.vx < 0) pt.vx = -pt.vx * 0.55;
        } else if (pt.x > ECO_MAX_X - pt.radius) {
          pt.x = ECO_MAX_X - pt.radius;
          if (pt.vx > 0) pt.vx = -pt.vx * 0.55;
        }
      }

      // Costo metabólico basal + gasto muscular real
      const basal = org.diet === 'predator' ? 2.55 : 1.95;
      const motorCost = dEnergy * 24.0;
      org.energy -= (basal + motorCost) * dt;
    }

    // Recalcular COMs tras el paso físico
    const newComs = this.organisms.map((o) => o.body.centerOfMass());

    // 2. Forrajeo de herbívoros (comer brotes al contacto)
    for (let i = 0; i < this.organisms.length; i++) {
      const org = this.organisms[i];
      if (org.diet !== 'herbivore') continue;
      const com = newComs[i];
      for (let fi = this.food.length - 1; fi >= 0; fi--) {
        const f = this.food[fi];
        let touched = Math.hypot(com.x - f.x, com.y - f.y) < 1.05;
        if (!touched) {
          for (const pt of org.body.nodes) {
            if (Math.hypot(pt.x - f.x, pt.y - f.y) < pt.radius + f.radius + 0.25) {
              touched = true;
              break;
            }
          }
        }
        if (touched) {
          org.energy = Math.min(org.maxEnergy, org.energy + f.energy);
          this._pushEvent(f.x, f.y, 'eat');
          this.food.splice(fi, 1);
        }
      }
    }

    // 3. Caza (depredadores muerden a herbívoros al contacto)
    for (let i = 0; i < this.organisms.length; i++) {
      const pred = this.organisms[i];
      if (pred.diet !== 'predator' || pred.biteCooldown > 0) continue;
      const pCom = newComs[i];
      for (let j = 0; j < this.organisms.length; j++) {
        const prey = this.organisms[j];
        if (prey.diet !== 'herbivore' || prey.energy <= 0) continue;
        const hCom = newComs[j];
        if (Math.hypot(pCom.x - hCom.x, pCom.y - hCom.y) < 1.15) {
          const bite = Math.min(prey.energy, 38);
          prey.energy -= bite;
          pred.energy = Math.min(pred.maxEnergy, pred.energy + bite * 1.15);
          pred.biteCooldown = 1.65;
          const pushDir = hCom.x >= pCom.x ? 1 : -1;
          for (const pt of prey.body.nodes) {
            pt.vx += pushDir * 2.4;
            pt.vy += 1.4;
          }
          this._pushEvent(0.5 * (pCom.x + hCom.x), 0.5 * (pCom.y + hCom.y), 'bite');
          break;
        }
      }
    }

    // 4. Reproducción emergente con mutación topológica/cerebral
    const newborns = [];
    for (let i = 0; i < this.organisms.length; i++) {
      const org = this.organisms[i];
      if (org.energy >= org.reproThreshold && this.organisms.length + newborns.length < 16) {
        org.energy *= 0.52;
        const childGenome = mutateGenome(org.genome, this.rng, {
          mutateBody: true,
          mutateTopology: this.rng.next() < 0.45,
          rate: 0.24,
          strength: 0.32,
        });
        const com = newComs[i];
        const offset = (this.rng.next() < 0.5 ? -1 : 1) * 1.25;
        newborns.push({
          diet: org.diet,
          x: com.x + offset,
          genome: childGenome,
          generation: org.generation + 1,
          energy: org.energy * 0.92,
        });
      }
    }
    for (const nb of newborns) {
      const child = this.spawnOrganism(nb.diet, nb.x, nb.genome, nb.generation, nb.energy);
      if (child) {
        this.births += 1;
        const c = child.body.centerOfMass();
        this._pushEvent(c.x, c.y, 'birth');
      }
    }

    // 5. Muertes por agotamiento o senescencia -> devuelven nutrientes a la pradera
    for (let i = this.organisms.length - 1; i >= 0; i--) {
      const org = this.organisms[i];
      if (org.energy <= 0 || org.age > 115) {
        const c = org.body.centerOfMass();
        this.organisms.splice(i, 1);
        this.deaths += 1;
        this._pushEvent(c.x, c.y, 'death');
        this.dropFoodAt(c.x - 0.35, 30);
        this.dropFoodAt(c.x + 0.35, 30);
      }
    }

    // Inmigración natural suave si los herbívoros se extinguen completamente con comida abundante
    const counts = this.getCounts();
    if (counts.herbivores === 0 && this.food.length >= 6) {
      this.extinctTimer += dt;
      if (this.extinctTimer >= 3.5) {
        this.extinctTimer = 0;
        this.spawnOrganism('herbivore', -9.0 + this.rng.next() * 18.0, null, Math.max(1, this.maxGen), 80);
      }
    } else {
      this.extinctTimer = 0;
    }

    // Actualizar anillos visuales de eventos
    for (let i = this.events.length - 1; i >= 0; i--) {
      this.events[i].life -= dt * 1.4;
      if (this.events[i].life <= 0) this.events.splice(i, 1);
    }

    // Muestrear curva Lotka-Volterra cada 0.5 s
    if (this.historyTimer >= 0.5) {
      this.historyTimer = 0;
      this._recordPopulationSample();
    }
  }
}
