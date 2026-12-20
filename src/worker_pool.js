/**
 * Pool multi-hilo de Islas Evolutivas en paralelo (Island Model GA) para Criaturas Evolutivas v4.
 * Distribuye subpoblaciones independientes entre hasta 4 Web Workers ES-module y fusiona
 * sus élites, nichos MAP-Elites, cuadrícula Atlas 5×5 y filogenia al terminar.
 */

import { mergeAtlasGrids, roundGenome } from './evolution.js';

export function getParallelCoreCount() {
  if (typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)) {
    return Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency)));
  }
  return 2;
}

function mergeNiches(target = {}, incoming = {}) {
  const out = { ...target };
  if (!incoming || typeof incoming !== 'object') return out;
  for (const [k, v] of Object.entries(incoming)) {
    if (!v?.genome) continue;
    const scoreField = k === 'eficiente' ? 'efficiency' : 'fitness';
    if (!out[k] || (v[scoreField] ?? 0) > (out[k][scoreField] ?? -Infinity)) {
      out[k] = v;
    }
  }
  return out;
}

export class ParallelIslandPool {
  constructor(workerUrl = new URL('./worker.js', import.meta.url)) {
    this.workerUrl = workerUrl;
    this.workers = [];
    this.jobId = 0;
  }

  _ensureWorkers(count) {
    while (this.workers.length < count) {
      this.workers.push(new Worker(this.workerUrl, { type: 'module' }));
    }
    return this.workers.slice(0, count);
  }

  cancel() {
    this.jobId += 1;
    for (const w of this.workers) {
      try {
        w.postMessage({ type: 'cancel' });
      } catch {
        // Ignorar si el worker ya se cerró
      }
    }
  }

  dispose() {
    this.cancel();
    for (const w of this.workers) {
      try {
        w.terminate();
      } catch {
        // Ignorar
      }
    }
    this.workers = [];
  }

  /**
   * Ejecuta un lote evolutivo distribuido en `islandCount` islas paralelas.
   * Devuelve el número real de islas lanzadas.
   */
  runIslands(payload, { onProgress, onDone, onError } = {}) {
    const myJob = ++this.jobId;
    const requestedIslands = payload.islands ?? (payload.generations >= 20 ? getParallelCoreCount() : 1);
    const islandCount = Math.max(1, Math.min(4, requestedIslands));

    let pool;
    try {
      pool = this._ensureWorkers(islandCount);
    } catch (err) {
      onError?.(err);
      return 0;
    }

    const donePerIsland = new Array(islandCount).fill(0);
    const finishedResults = new Array(islandCount).fill(null);
    let completedCount = 0;

    let mergedBest = null;
    let mergedNiches = { ...(payload.initialNiches || {}) };
    let mergedAtlas = { ...(payload.initialAtlas || {}) };
    let latestBirth = null;
    let failed = false;

    const subPopSize =
      islandCount > 1
        ? Math.max(10, Math.round((payload.populationSize || 18) * 0.72))
        : (payload.populationSize || 18);

    pool.forEach((worker, idx) => {
      const reqId = `job-${myJob}-isl-${idx}`;
      worker.onmessage = (ev) => {
        if (myJob !== this.jobId || failed) return;
        const msg = ev.data;
        if (!msg || msg.requestId !== reqId) return;

        if (msg.type === 'progress') {
          donePerIsland[idx] = msg.done || 0;
          if (msg.niches) mergedNiches = mergeNiches(mergedNiches, msg.niches);
          if (msg.atlasGrid) mergedAtlas = mergeAtlasGrids(mergedAtlas, msg.atlasGrid);
          if (msg.bestEver && (!mergedBest || msg.bestEver.fitness > mergedBest.fitness)) {
            mergedBest = msg.bestEver;
          }
          if (msg.lastBirth) latestBirth = msg.lastBirth;

          const totalDone = donePerIsland.reduce((a, b) => a + b, 0);
          const totalTarget = (payload.generations || 10) * islandCount;
          const avgDone = Math.min(payload.generations, Math.round(totalDone / islandCount));

          onProgress?.({
            done: avgDone,
            total: payload.generations,
            ratio: totalTarget > 0 ? totalDone / totalTarget : 0,
            islandCount,
            generation: (payload.initialGeneration || 0) + avgDone,
            bestEver: mergedBest || msg.bestEver,
            niches: mergedNiches,
            atlasGrid: mergedAtlas,
            phylogeny: msg.phylogeny,
            lastBirth: latestBirth,
            histEntry: msg.histEntry,
          });
          return;
        }

        if (msg.type === 'done') {
          finishedResults[idx] = msg;
          donePerIsland[idx] = payload.generations;
          if (msg.niches) mergedNiches = mergeNiches(mergedNiches, msg.niches);
          if (msg.atlasGrid) mergedAtlas = mergeAtlasGrids(mergedAtlas, msg.atlasGrid);
          if (msg.bestEver && (!mergedBest || msg.bestEver.fitness > mergedBest.fitness)) {
            mergedBest = msg.bestEver;
          }
          if (msg.lastBirth) latestBirth = msg.lastBirth;
          completedCount += 1;

          if (completedCount === islandCount) {
            // Elegir la isla ganadora como columna vertebral de historial, snapshots y filogenia
            let winner = finishedResults[0];
            for (const res of finishedResults) {
              if (res?.bestEver && (!winner?.bestEver || res.bestEver.fitness > winner.bestEver.fitness)) {
                winner = res;
              }
            }
            // Combinar élites de todas las islas para una población final más rica
            const combinedPop = [];
            for (const res of finishedResults) {
              if (Array.isArray(res?.population)) {
                for (const g of res.population.slice(0, 3)) combinedPop.push(g);
              }
            }
            if (mergedBest?.genome) {
              combinedPop.unshift(roundGenome(mergedBest.genome));
            }

            onDone?.({
              ...winner,
              islandCount,
              bestEver: mergedBest || winner.bestEver,
              niches: mergedNiches,
              atlasGrid: mergedAtlas,
              population: combinedPop.slice(0, 10),
              lastBirth: latestBirth || winner.lastBirth,
            });
          }
        }
      };

      worker.onerror = (err) => {
        if (myJob !== this.jobId || failed) return;
        failed = true;
        this.cancel();
        onError?.(err);
      };

      worker.postMessage({
        type: 'evolveBatch',
        ...payload,
        requestId: reqId,
        populationSize: subPopSize,
        seed: (payload.seed || 2026) + idx * 9973,
      });
    });

    return islandCount;
  }
}
