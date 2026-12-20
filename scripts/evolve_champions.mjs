/**
 * Evoluciona offline en paralelo (worker_threads) 9 campeonas 2D v4 + Arena Karl Sims + 3 campeonas 3D reales:
 *  - Velocidad en Pista Plana (llano)
 *  - Velocidad en Colinas Suaves (colinas)
 *  - Velocidad en Escalones (escalones)
 *  - Velocidad en Obstáculos / Vallas (obstaculos)
 *  - Natación en Estanque Acuático (estanque)
 *  - Triatlón Anfibio Tierra -> Agua -> Colina (triatlon)
 *  - Biomas Multimaterial Hielo · Trampolín · Barro (biomas)
 *  - Salto de Altura (salto_alto)
 *  - Salto de Longitud (salto_largo)
 *  - Arena Karl Sims (linajes Rojo y Azul coevolucionados cuerpo a cuerpo)
 *  - Laboratorio 3D: Cuadrúpedo 3D, Trípode 3D y Hexápodo 3D con equilibrio lateral real
 *
 * Guarda hitos históricos, especies MAP-Elites, Atlas 5×5, árbol filogenético y campeonas 3D en data/champions.json.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { EvolutionEngine, ArenaCoEvolution, roundGenome } from '../src/evolution.js';
import { EvolutionEngine3D, roundGenome3D } from '../src/physics3d.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_FILE = path.resolve(__dirname, '../data/champions.json');

const PLANS = [
  { kind: 'track', key: 'llano', terrainId: 'llano', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 34, durationSec: 8.0, seed: 42 },
  { kind: 'track', key: 'colinas', terrainId: 'colinas', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 36, durationSec: 8.0, seed: 314 },
  { kind: 'track', key: 'escalones', terrainId: 'escalones', taskId: 'velocidad', templateId: 'saltador', gens: 34, durationSec: 8.0, seed: 256 },
  { kind: 'track', key: 'obstaculos', terrainId: 'obstaculos', taskId: 'velocidad', templateId: 'saltador', gens: 34, durationSec: 8.0, seed: 512 },
  { kind: 'track', key: 'estanque', terrainId: 'estanque', taskId: 'velocidad', templateId: 'oruga', gens: 34, durationSec: 8.5, seed: 618 },
  { kind: 'track', key: 'triatlon', terrainId: 'triatlon', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 36, durationSec: 10.0, seed: 733 },
  { kind: 'track', key: 'biomas', terrainId: 'biomas', taskId: 'velocidad', templateId: 'cuadrupedo', gens: 34, durationSec: 9.0, seed: 2027 },
  { kind: 'track', key: 'salto_alto', terrainId: 'llano', taskId: 'salto_alto', templateId: 'saltador', gens: 30, durationSec: 7.5, seed: 808 },
  { kind: 'track', key: 'salto_largo', terrainId: 'llano', taskId: 'salto_largo', templateId: 'cuadrupedo', gens: 30, durationSec: 8.0, seed: 909 },
  { kind: 'arena', key: 'arena', rounds: 18, seed: 1994 },
  { kind: '3d', key: 'cuadrupedo3d', templateId: 'cuadrupedo3d', gens: 26, durationSec: 7.0, seed: 3001 },
  { kind: '3d', key: 'tripode3d', templateId: 'tripode3d', gens: 26, durationSec: 7.0, seed: 3002 },
  { kind: '3d', key: 'hexapodo3d', templateId: 'hexapodo3d', gens: 26, durationSec: 7.0, seed: 3003 },
];

function selectMilestones(snapshots, maxCount = 7) {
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

  if (plan.kind === 'arena') {
    const co = new ArenaCoEvolution({
      populationSize: 12,
      arenaMode: 'sumo',
      seed: plan.seed,
      mutateTopology: true,
    });
    let last = null;
    for (let r = 0; r < plan.rounds; r++) {
      co.arenaMode = r % 3 === 2 ? 'balon' : 'sumo';
      last = co.evolveOneRound(6.5);
    }
    const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
    parentPort.postMessage({
      kind: 'arena',
      elapsed,
      rounds: plan.rounds,
      scoreLeft: last.scoreLeft,
      scoreRight: last.scoreRight,
      arena: {
        rounds: plan.rounds,
        red: roundGenome(co.champLeft),
        blue: roundGenome(co.champRight),
      },
    });
  } else if (plan.kind === '3d') {
    const eng3d = new EvolutionEngine3D({
      populationSize: 20,
      templateId: plan.templateId,
      seed: plan.seed,
      mutateBody: true,
    });
    let last = null;
    for (let g = 0; g < plan.gens; g++) {
      last = eng3d.evolveOneGeneration(plan.durationSec);
    }
    const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
    parentPort.postMessage({
      kind: '3d',
      key: plan.key,
      elapsed,
      data: {
        key: plan.key,
        templateId: plan.templateId,
        generations: plan.gens,
        fitness: Number(eng3d.bestEver.fitness.toFixed(2)),
        distance: Number(eng3d.bestEver.distance.toFixed(2)),
        uprightness: eng3d.bestEver.uprightness,
        mean: last?.mean ?? 0,
        genome: roundGenome3D(eng3d.bestEver.genome),
      },
    });
  } else {
    const eng = new EvolutionEngine({
      populationSize: 22,
      terrainId: plan.terrainId,
      taskId: plan.taskId,
      templateId: plan.templateId,
      mutateBody: true,
      mutateTopology: true,
      seed: plan.seed,
    });
    for (let g = 0; g < plan.gens; g++) {
      eng.evolveOneGeneration(plan.durationSec);
    }
    const last = eng.history[eng.history.length - 1];
    const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
    parentPort.postMessage({
      kind: 'track',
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
        gait: eng.bestEver.gait || 'trote',
        genome: roundGenome(eng.bestEver.genome),
        history: eng.history,
        snapshots: selectMilestones(eng.snapshots, 7),
        niches: eng.niches,
        atlasGrid: eng.atlasGrid,
        phylogeny: eng.phylogeny.map((sp) => ({ ...sp, genome: roundGenome(sp.genome) })),
        lastBirth: eng.lastBirth,
      },
    });
  }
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
  const champions3d = {};
  let arena = null;
  for (const r of results) {
    if (r.kind === 'arena') {
      arena = r.arena;
      console.log(
        `[arena karl-sims] ${r.rounds} rondas en ${r.elapsed}s | ` +
          `rojo=${arena.red.nodes.length}m/${arena.red.links.filter((l) => l.isMuscle).length}M | ` +
          `azul=${arena.blue.nodes.length}m/${arena.blue.links.filter((l) => l.isMuscle).length}M`,
      );
      continue;
    }
    if (r.kind === '3d') {
      champions3d[r.key] = r.data;
      console.log(
        `[3D ${r.key}] ${r.data.generations} gen en ${r.elapsed}s | ` +
          `avance=${r.data.distance.toFixed(2)} m | fitness=${r.data.fitness.toFixed(2)} | ` +
          `estabilidad=${r.data.uprightness}%`,
      );
      continue;
    }
    const nichesCount = Object.keys(r.data.niches).length;
    const atlasCount = Object.keys(r.data.atlasGrid || {}).length;
    const phyloCount = r.data.phylogeny.length;
    console.log(
      `[${r.key}] ${r.data.generations} gen en ${r.elapsed}s | ` +
        `mejor=${r.data.fitness.toFixed(2)} m | media=${r.mean.toFixed(2)} m | ` +
        `marcha=${r.data.gait} | nichos=${nichesCount} | atlas=${atlasCount}/25 | linajes=${phyloCount}`,
    );
    champions[r.key] = r.data;
  }

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  const out = JSON.stringify({ version: 4, generatedAt: new Date().toISOString(), champions, arena, champions3d });
  await fs.writeFile(OUT_FILE, out, 'utf8');
  console.log(`Guardado ${OUT_FILE} (${(out.length / 1024).toFixed(1)} KB)`);
}
