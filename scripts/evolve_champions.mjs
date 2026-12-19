/**
 * Evoluciona offline 3 criaturas campeonas reales (una por terreno: llano,
 * colinas, escalones) y las guarda en data/champions.json para que la demo web
 * abra inmediatamente con campeonas veloces listas para correr y desafiar.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EvolutionEngine } from '../src/evolution.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../data/champions.json');

const PLANS = [
  { terrainId: 'llano', templateId: 'cuadrupedo', gens: 28, seed: 42 },
  { terrainId: 'colinas', templateId: 'oruga', gens: 28, seed: 108 },
  { terrainId: 'escalones', templateId: 'saltador', gens: 28, seed: 256 },
];

const champions = {};
for (const plan of PLANS) {
  const t0 = Date.now();
  const eng = new EvolutionEngine({
    populationSize: 22,
    terrainId: plan.terrainId,
    templateId: plan.templateId,
    mutateBody: true,
    seed: plan.seed,
  });
  for (let g = 0; g < plan.gens; g++) {
    eng.evolveOneGeneration(8.0);
  }
  const last = eng.history[eng.history.length - 1];
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(
    `[${plan.terrainId}/${plan.templateId}] ${plan.gens} gen en ${elapsed}s | ` +
      `mejor=${eng.bestEver.fitness.toFixed(2)} m | media=${last.mean.toFixed(2)} m`
  );
  champions[plan.terrainId] = {
    terrainId: plan.terrainId,
    templateId: plan.templateId,
    generations: plan.gens,
    fitness: Number(eng.bestEver.fitness.toFixed(2)),
    genome: eng.bestEver.genome,
    history: eng.history,
  };
}

await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
const out = JSON.stringify({ generatedAt: new Date().toISOString(), champions });
await fs.writeFile(OUT_FILE, out, 'utf8');
console.log(`Guardado ${OUT_FILE} (${(out.length / 1024).toFixed(1)} KB)`);
