import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CreatureBody,
  INPUT_SIZE,
  evaluateCreatureFitness,
  terrainHeightAt,
  terrainNormalAt,
} from '../src/physics.js';
import {
  EvolutionEngine,
  TEMPLATES,
  PRNG,
  createGenomeFromTemplate,
  crossoverGenomes,
  mutateGenome,
  isGraphConnected,
  encodeGenomeToHash,
  decodeGenomeFromHash,
} from '../src/evolution.js';
import { I18N } from '../src/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('física 2D con normales, vallas, 12 sensores y ablación muscular es estable', () => {
  for (const terrain of ['llano', 'colinas', 'escalones', 'obstaculos']) {
    const g = createGenomeFromTemplate('cuadrupedo');
    const body = new CreatureBody(g, terrain);
    assert.equal(body.lastInputs.length, INPUT_SIZE);
    for (let i = 0; i < 240; i++) body.step(1 / 60);
    for (const pt of body.nodes) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
      assert.ok(pt.y >= terrainHeightAt(terrain, pt.x) - 0.06);
    }
    const n = terrainNormalAt(terrain, 6.5);
    assert.ok(Math.abs(Math.hypot(n.nx, n.ny) - 1) < 1e-6);
  }

  // Verificar cirugía / ablación de músculos en vivo
  const g = createGenomeFromTemplate('cuadrupedo');
  const normalBody = new CreatureBody(g, 'llano');
  const ablatedBody = new CreatureBody(g, 'llano');
  ablatedBody.toggleMuscleAblation(0);
  ablatedBody.toggleMuscleAblation(1);
  for (let i = 0; i < 90; i++) {
    normalBody.step(1 / 60);
    ablatedBody.step(1 / 60);
  }
  const m0 = ablatedBody.links[ablatedBody.muscleIndices[0]];
  assert.equal(m0.ablated, true);
  assert.equal(m0.activation, 0);
  assert.notEqual(normalBody.distance.toFixed(3), ablatedBody.distance.toFixed(3));
});

test('mutación topológica, cruce, conectividad y MAP-Elites funcionan determinísticamente', () => {
  const rng = new PRNG(1234);
  let cur = createGenomeFromTemplate('cuadrupedo', rng);
  let sawTopologyChange = false;
  for (let i = 0; i < 40; i++) {
    const next = mutateGenome(cur, rng, { mutateBody: true, mutateTopology: true, rate: 0.3, strength: 0.35 });
    assert.ok(isGraphConnected(next.nodes.length, next.links), 'El grafo mutado debe seguir conexo');
    const mCount = next.links.filter((l) => l.isMuscle).length;
    assert.ok(mCount >= 1);
    assert.equal(next.brain.b2.length, mCount);
    assert.equal(next.brain.w2.length, mCount * next.brain.hiddenSize);
    if (next.nodes.length !== cur.nodes.length || next.links.length !== cur.links.length) {
      sawTopologyChange = true;
    }
    cur = next;
  }
  assert.ok(sawTopologyChange, 'Debería observarse al menos un cambio topológico en 40 mutaciones');

  // Cruce entre dos morfologías distintas mantiene validez exacta
  const pA = createGenomeFromTemplate('cuadrupedo', new PRNG(11));
  const pB = createGenomeFromTemplate('oruga', new PRNG(22));
  const child = crossoverGenomes(pA, pB, new PRNG(33));
  assert.ok(isGraphConnected(child.nodes.length, child.links));
  assert.equal(child.brain.b2.length, child.links.filter((l) => l.isMuscle).length);

  // Determinismo + nichos + instantáneas históricas
  const run = () => {
    const eng = new EvolutionEngine({
      populationSize: 12,
      terrainId: 'llano',
      templateId: 'cuadrupedo',
      mutateTopology: true,
      seed: 99,
    });
    for (let g = 0; g < 6; g++) eng.evolveOneGeneration(4.5);
    return { best: eng.bestEver.fitness, snaps: eng.snapshots.length, niches: Object.keys(eng.niches).length };
  };
  const r1 = run();
  const r2 = run();
  assert.deepEqual(r1, r2);
  assert.ok(r1.best > 2.0, `La evolución debería producir avance positivo (obtenido ${r1.best})`);
  assert.equal(r1.snaps, 6);
  assert.ok(r1.niches >= 2, 'Deberían descubrirse múltiples nichos MAP-Elites');
  assert.equal(Object.keys(TEMPLATES).length, 4);
});

test('codificación y decodificación de URL #creature preserva anatomía y cerebro', () => {
  const g = createGenomeFromTemplate('bipedo', new PRNG(404));
  g.nodes[0].mass = 1.6;
  g.nodes[0].friction = 0.35;
  const hash = encodeGenomeToHash(g);
  assert.ok(hash.length > 40 && !/[+/=]/.test(hash), 'El hash debe ser Base64 URL-safe');
  const decoded = decodeGenomeFromHash(hash);
  assert.ok(decoded);
  assert.equal(decoded.nodes.length, g.nodes.length);
  assert.equal(decoded.links.length, g.links.length);
  assert.equal(decoded.nodes[0].mass, 1.6);
  assert.equal(decoded.nodes[0].friction, 0.35);
  assert.equal(decoded.brain.w2.length, g.brain.w2.length);
  assert.equal(decodeGenomeFromHash('!!!invalid!!!'), null);
});

test('champions.json v2 contiene las 6 campeonas, nichos, hitos y auditoría DOM/i18n consistente', async () => {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, 'data/champions.json'), 'utf8'));
  const specs = [
    ['llano', 'llano', 'velocidad', 8.0],
    ['colinas', 'colinas', 'velocidad', 4.0],
    ['escalones', 'escalones', 'velocidad', 4.0],
    ['obstaculos', 'obstaculos', 'velocidad', 4.0],
    ['salto_alto', 'llano', 'salto_alto', 0.4],
    ['salto_largo', 'llano', 'salto_largo', 1.2],
  ];
  for (const [key, terrain, task, minScore] of specs) {
    const c = data.champions[key];
    assert.ok(c && c.genome, `Falta campeona para ${key}`);
    assert.ok(Array.isArray(c.snapshots) && c.snapshots.length >= 4, `Faltan hitos históricos en ${key}`);
    assert.ok(c.niches && Object.keys(c.niches).length >= 2, `Faltan nichos MAP-Elites en ${key}`);
    const verified = evaluateCreatureFitness(c.genome, terrain, 8.0, task);
    assert.ok(verified > minScore, `Campeona de ${key} debería superar ${minScore} (obtenido ${verified})`);
  }

  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = await fs.readFile(path.join(ROOT, 'src/app.js'), 'utf8');
  const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  for (const [, refId] of appJs.matchAll(/\bid\('([^']+)'\)/g)) {
    assert.ok(htmlIds.has(refId), `ID faltante en index.html: ${refId}`);
  }
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(key in I18N.es && key in I18N.en, `Clave i18n faltante: ${key}`);
  }
});
