/**
 * Evoluciona offline en paralelo (worker_threads) 6 campeonas v2 reales:
 *  - Velocidad en Pista Plana (llano)
 *  - Velocidad en Colinas Suaves (colinas)
 *  - Velocidad en Escalones con colisión de pared vertical (escalones)
 *  - Velocidad en Obstáculos / Vallas (obstaculos)
 *  - Salto de Altura (salto_alto)
 *  - Salto de Longitud (salto_largo)
 *
 * Guarda además hitos históricos (máquina del tiempo) y especies MAP-Elites en data/champions.json.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { EvolutionEngine, roundGenome } from '../src/evolution.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_FILE = path.resolve(__dirname, '../data/champions.json');

const PLANS = [
  { key: 'llano', terrainId: 'llano', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 34, seed: 42 },
  { key: 'colinas', terrainId: 'colinas', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 38, seed: 314 },
  { key: 'escalones', terrainId: 'escalones', taskId: 'velocidad', templateId: 'saltador', gens: 36, seed: 256 },
  { key: 'obstaculos', terrainId: 'obstaculos', taskId: 'velocidad', templateId: 'saltador', gens: 36, seed: 512 },
  { key: 'salto_alto', terrainId: 'llano', taskId: 'salto_alto', templateId: 'saltador', gens: 32, seed: 808 },
  { key: 'salto_largo', terrainId: 'llano', taskId: 'salto_largo', templateId: 'cuadrupedo', gens: 32, seed: 909 },
];

function selectMilestones(snapshots, maxCount = 8) {
  if (snapshots.length <= maxCount) return snapshots;
  const out = [];
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.round((i / (maxCount - 1)) * (snapshots.length - 1));
    const snap = snapshots[idx];
    if (!out.length || out[out.length - 1].gen !== snap.gen) out.push(snap);
  }
  return out;
}

if (!isMainThread) {
  const plan = workerData;
  const t0 = Date.now();
  const eng = new EvolutionEngine({
    populationSize: 24,
    terrainId: plan.terrainId,
    taskId: plan.taskId,
    templateId: plan.templateId,
    mutateBody: true,
    mutateTopology: true,
    seed: plan.seed,
  });
  for (let g = 0; g < plan.gens; g++) {
    eng.evolveOneGeneration(8.0);
  }
  const last = eng.history[eng.history.length - 1];
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  parentPort.postMessage({
    key: plan.key,
    elapsed,
    mean: last.mean,
    data: {
      key: plan.key,
      terrainId: plan.terrainId,
      taskId: plan.taskId,
      templateId: plan.templateId,
      generations: plan.gens,
      fitness: Number(eng.bestEver.fitness.toFixed(2)),
      metric: Number((eng.bestEver.metric ?? eng.bestEver.fitness).toFixed(2)),
      efficiency: Number((eng.bestEver.efficiency ?? 0).toFixed(2)),
      genome: roundGenome(eng.bestEver.genome),
      history: eng.history,
      snapshots: selectMilestones(eng.snapshots, 8),
      niches: eng.niches,
    },
  });
} else {
  const results = await Promise.all(
    PLANS.map(
      (plan) =>
        new Promise((resolve, reject) => {
          const w = new Worker(__filename, { workerData: plan });
          w.on('message', resolve);
          w.on('error', reject);
          w.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Worker ${plan.key} exited with ${code}`));
          });
        }),
    ),
  );

  const champions = {};
  for (const r of results) {
    const nichesCount = Object.keys(r.data.niches).length;
    console.log(
      `[${r.key}] ${r.data.generations} gen en ${r.elapsed}s | ` +
        `mejor=${r.data.fitness.toFixed(2)} m | media=${r.mean.toFixed(2)} m | ` +
        `eff=${r.data.efficiency.toFixed(1)} m/J | nichos=${nichesCount} | ` +
        `morf=${r.data.genome.nodes.length}m/${r.data.genome.links.filter((l) => l.isMuscle).length}M`,
    );
    champions[r.key] = r.data;
  }

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  const out = JSON.stringify({ version: 2, generatedAt: new Date().toISOString(), champions });
  await fs.writeFile(OUT_FILE, out, 'utf8');
  console.log(`Guardado ${OUT_FILE} (${(out.length / 1024).toFixed(1)} KB)`);
}
