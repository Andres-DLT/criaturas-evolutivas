/**
 * Web Worker en segundo plano para Criaturas Evolutivas v2.
 * Ejecuta lotes de evolución (Turbo +10/+50 gen y entrenamiento de criatura esculpida)
 * sin congelar el hilo principal de renderizado a 60 FPS.
 */

import { EvolutionEngine, cloneGenome, roundGenome } from './evolution.js';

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
      mode, // 'turbo' | 'trainCustom'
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
          },
          population: eng.population.slice(0, 8).map((p) => roundGenome(p.genome)),
          history: eng.history,
          snapshots: eng.snapshots,
          niches: eng.niches,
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
        },
        niches: eng.niches,
      });

      // Ceder el bucle del worker brevemente para permitir cancelación instantánea
      setTimeout(() => stepChunk(nextDone), 0);
    };

    stepChunk(0);
  }
};
