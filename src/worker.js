/**
 * Web Worker en segundo plano para Criaturas Evolutivas v4.
 * Ejecuta lotes de evolución 2D (Turbo +10/+50 gen y Pool Multi-Worker), entrenamiento de criatura esculpida,
 * coevolución competitiva Karl Sims en la Arena y evolución 3D real (`evolve3DBatch`) sin bloquear la UI.
 */

import { EvolutionEngine, ArenaCoEvolution, cloneGenome, roundGenome } from './evolution.js';
import { EvolutionEngine3D, roundGenome3D } from './physics3d.js';

let activeJobId = 0;

self.onmessage = (ev) => {
  const msg = ev.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'cancel') {
    activeJobId += 1;
    return;
  }

  if (msg.type === 'evolveBatch') {
    const jobId = ++activeJobId;
    const {
      requestId,
      mode,
      generations = 10,
      durationSec = 7.0,
      populationSize = 18,
      terrainId = 'llano',
      taskId = 'velocidad',
      mutateBody = true,
      mutateTopology = true,
      seed = 2026,
      baseGenome = null,
      initialGeneration = 0,
      initialHistory = [],
      initialSnapshots = [],
      initialNiches = {},
      initialAtlas = {},
      initialPhylogeny = null,
    } = msg;

    const eng = new EvolutionEngine({
      populationSize,
      terrainId,
      taskId,
      mutateBody,
      mutateTopology,
      seed,
      baseGenome,
      initialGeneration,
      initialHistory,
      initialSnapshots,
      initialNiches,
      initialAtlas,
      initialPhylogeny,
    });

    const stepChunk = (done) => {
      if (jobId !== activeJobId) return;
      if (done >= generations) {
        self.postMessage({
          type: 'done',
          requestId,
          mode,
          generation: eng.generation,
          bestEver: {
            genome: roundGenome(eng.bestEver.genome),
            fitness: eng.bestEver.fitness,
            efficiency: eng.bestEver.efficiency,
            metric: eng.bestEver.metric,
            gait: eng.bestEver.gait,
          },
          population: eng.population.slice(0, 8).map((p) => roundGenome(p.genome)),
          history: eng.history,
          snapshots: eng.snapshots,
          niches: eng.niches,
          atlasGrid: eng.atlasGrid,
          phylogeny: eng.phylogeny,
          lastBirth: eng.lastBirth,
        });
        return;
      }

      const histEntry = eng.evolveOneGeneration(durationSec);
      const nextDone = done + 1;
      self.postMessage({
        type: 'progress',
        requestId,
        mode,
        done: nextDone,
        total: generations,
        generation: eng.generation,
        histEntry,
        bestEver: {
          genome: cloneGenome(eng.bestEver.genome),
          fitness: eng.bestEver.fitness,
          efficiency: eng.bestEver.efficiency,
          metric: eng.bestEver.metric,
          gait: eng.bestEver.gait,
        },
        niches: eng.niches,
        atlasGrid: eng.atlasGrid,
        phylogeny: eng.phylogeny,
        lastBirth: eng.lastBirth,
      });

      setTimeout(() => stepChunk(nextDone), 0);
    };

    stepChunk(0);
    return;
  }

  if (msg.type === 'evolve3DBatch') {
    const jobId = ++activeJobId;
    const {
      requestId,
      generations = 10,
      durationSec = 6.2,
      populationSize = 16,
      templateId = 'cuadrupedo3d',
      seed = 2026,
      baseGenome = null,
      initialGeneration = 0,
      mutateBody = true,
    } = msg;

    const eng3d = new EvolutionEngine3D({
      populationSize,
      templateId,
      seed,
      baseGenome,
      initialGeneration,
      mutateBody,
    });

    const step3D = (done) => {
      if (jobId !== activeJobId) return;
      if (done >= generations) {
        self.postMessage({
          type: 'done3D',
          requestId,
          generation: eng3d.generation,
          bestEver: {
            genome: roundGenome3D(eng3d.bestEver.genome),
            fitness: Number(eng3d.bestEver.fitness.toFixed(2)),
            distance: Number(eng3d.bestEver.distance.toFixed(2)),
            uprightness: eng3d.bestEver.uprightness,
          },
        });
        return;
      }
      const entry = eng3d.evolveOneGeneration(durationSec);
      const nextDone = done + 1;
      self.postMessage({
        type: 'progress3D',
        requestId,
        done: nextDone,
        total: generations,
        generation: eng3d.generation,
        entry,
        bestEver: {
          genome: roundGenome3D(eng3d.bestEver.genome),
          fitness: Number(eng3d.bestEver.fitness.toFixed(2)),
          distance: Number(eng3d.bestEver.distance.toFixed(2)),
          uprightness: eng3d.bestEver.uprightness,
        },
      });
      setTimeout(() => step3D(nextDone), 0);
    };

    step3D(0);
    return;
  }

  if (msg.type === 'coEvolveArena') {
    const jobId = ++activeJobId;
    const {
      requestId,
      rounds = 12,
      durationSec = 6.2,
      populationSize = 10,
      arenaMode = 'sumo',
      seed = 2026,
      baseLeft = null,
      baseRight = null,
      mutateTopology = true,
    } = msg;

    const co = new ArenaCoEvolution({
      populationSize,
      arenaMode,
      seed,
      baseLeft,
      baseRight,
      mutateTopology,
    });

    const stepRound = (done) => {
      if (jobId !== activeJobId) return;
      if (done >= rounds) {
        self.postMessage({
          type: 'arenaDone',
          requestId,
          rounds,
          champLeft: roundGenome(co.champLeft),
          champRight: roundGenome(co.champRight),
        });
        return;
      }
      const res = co.evolveOneRound(durationSec);
      const nextDone = done + 1;
      self.postMessage({
        type: 'arenaProgress',
        requestId,
        done: nextDone,
        total: rounds,
        ...res,
      });
      setTimeout(() => stepRound(nextDone), 0);
    };

    stepRound(0);
  }
};
