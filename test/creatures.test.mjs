import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CreatureBody,
  ArenaSimulation,
  INPUT_SIZE,
  evaluateCreatureFitness,
  evaluateArenaDuel,
  stepDynamicCrates,
  terrainHeightAt,
  terrainNormalAt,
  waterLevelAt,
} from '../src/physics.js';
import {
  EvolutionEngine,
  ArenaCoEvolution,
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

test('física v3 terrestre, acuática y anfibia con 14 sensores, rayos láser, cajas, Mano de Dios y Hildebrand es estable', () => {
  assert.equal(INPUT_SIZE, 14);
  assert.ok(Number.isFinite(waterLevelAt('estanque', 3.0)));
  assert.ok(Number.isFinite(waterLevelAt('triatlon', 10.0)));
  assert.equal(waterLevelAt('llano', 3.0), -Infinity);

  for (const terrain of ['llano', 'colinas', 'escalones', 'obstaculos', 'estanque', 'triatlon']) {
    const g = createGenomeFromTemplate(terrain === 'estanque' ? 'oruga' : 'cuadrupedo');
    const body = new CreatureBody(g, terrain);
    const crates = [{ x: 1.5, y: 1.8, vx: 0, vy: 0, r: 0.32, mass: 2.0 }];
    for (let i = 0; i < 210; i++) {
      stepDynamicCrates(crates, terrain, 'velocidad', 1 / 60, 1.0);
      body.step(1 / 60, {
        gravityScale: i < 60 ? 0.38 : 1.0,
        windX: i < 60 ? -3.0 : 0,
        crates,
        grab: i < 20 ? { nodeIdx: 0, wx: 0.5, wy: 1.5 } : null,
      });
    }
    assert.equal(body.sensorRays.length, 3);
    assert.ok(body.gaitHistory.length > 30);
    const gait = body.classifyGait();
    assert.ok(['trote', 'galope', 'salto', 'natacion', 'oruga'].includes(gait));
    if (terrain === 'estanque') {
      assert.equal(gait, 'natacion');
    }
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
  assert.equal(ablatedBody.links[ablatedBody.muscleIndices[0]].ablated, true);
  assert.notEqual(normalBody.distance.toFixed(3), ablatedBody.distance.toFixed(3));
});

test('Arena Karl Sims resuelve colisiones cuerpo a cuerpo, balón y coevolución competitiva', () => {
  const gL = createGenomeFromTemplate('cuadrupedo', new PRNG(10));
  const gR = createGenomeFromTemplate('bipedo', new PRNG(20));

  for (const mode of ['sumo', 'colina', 'balon']) {
    const sim = new ArenaSimulation(gL, gR, mode);
    for (let i = 0; i < 240; i++) sim.step(1 / 60);
    const cL = sim.left.centerOfMass();
    const cR = sim.right.centerOfMass();
    assert.ok(Number.isFinite(cL.x) && Number.isFinite(cR.x));
    if (mode === 'balon') {
      assert.ok(sim.ball && Number.isFinite(sim.ball.x) && Number.isFinite(sim.ball.y));
    }
  }

  const duel1 = evaluateArenaDuel(gL, gR, 'sumo', 4.0);
  const duel2 = evaluateArenaDuel(gL, gR, 'sumo', 4.0);
  assert.deepEqual(duel1, duel2);

  const co = new ArenaCoEvolution({ populationSize: 6, arenaMode: 'sumo', seed: 77 });
  const roundRes = co.evolveOneRound(3.5);
  assert.equal(roundRes.round, 1);
  assert.ok(isGraphConnected(roundRes.champLeft.nodes.length, roundRes.champLeft.links));
  assert.ok(isGraphConnected(roundRes.champRight.nodes.length, roundRes.champRight.links));
});

test('mutación topológica, memoria recurrente, MAP-Elites y árbol filogenético son deterministas', () => {
  const rng = new PRNG(1234);
  let cur = createGenomeFromTemplate('cuadrupedo', rng);
  let sawTopologyChange = false;
  for (let i = 0; i < 40; i++) {
    const next = mutateGenome(cur, rng, { mutateBody: true, mutateTopology: true, rate: 0.3, strength: 0.35 });
    assert.ok(isGraphConnected(next.nodes.length, next.links));
    const mCount = next.links.filter((l) => l.isMuscle).length;
    assert.equal(next.brain.b2.length, mCount);
    assert.equal(next.brain.phaseShift.length, mCount);
    assert.equal(next.brain.wh.length, next.brain.hiddenSize);
    if (next.nodes.length !== cur.nodes.length || next.links.length !== cur.links.length) {
      sawTopologyChange = true;
    }
    cur = next;
  }
  assert.ok(sawTopologyChange, 'Debería observarse al menos un cambio topológico');

  const pA = createGenomeFromTemplate('cuadrupedo', new PRNG(11));
  const pB = createGenomeFromTemplate('oruga', new PRNG(22));
  const child = crossoverGenomes(pA, pB, new PRNG(33));
  assert.ok(isGraphConnected(child.nodes.length, child.links));
  assert.equal(child.brain.wh.length, child.brain.hiddenSize);

  const run = () => {
    const eng = new EvolutionEngine({
      populationSize: 14,
      terrainId: 'llano',
      templateId: 'cuadrupedo',
      mutateTopology: true,
      seed: 99,
    });
    for (let g = 0; g < 8; g++) eng.evolveOneGeneration(4.5);
    return {
      best: eng.bestEver.fitness,
      snaps: eng.snapshots.length,
      niches: Object.keys(eng.niches).length,
      phylo: eng.phylogeny.length,
    };
  };
  const r1 = run();
  const r2 = run();
  assert.deepEqual(r1, r2);
  assert.ok(r1.best > 2.0);
  assert.equal(r1.snaps, 8);
  assert.ok(r1.niches >= 2);
  assert.ok(r1.phylo >= 2, 'El árbol filogenético debería registrar ramificaciones evolutivas');
  assert.equal(Object.keys(TEMPLATES).length, 4);

  const engCheck = new EvolutionEngine({ populationSize: 10, terrainId: 'llano', seed: 55 });
  engCheck.evolveOneGeneration(3.5);
  assert.ok(engCheck.lastBirth?.parentA && engCheck.lastBirth?.child && Array.isArray(engCheck.lastBirth.tags));
});

test('codificación y decodificación de URL #creature preserva anatomía y memoria recurrente', () => {
  const g = createGenomeFromTemplate('bipedo', new PRNG(404));
  g.nodes[0].mass = 1.6;
  g.brain.wh[0] = 0.77;
  const hash = encodeGenomeToHash(g);
  assert.ok(hash.length > 40 && !/[+/=]/.test(hash));
  const decoded = decodeGenomeFromHash(hash);
  assert.ok(decoded);
  assert.equal(decoded.nodes.length, g.nodes.length);
  assert.equal(decoded.nodes[0].mass, 1.6);
  assert.equal(decoded.brain.wh[0], 0.77);
  assert.equal(decodeGenomeFromHash('!!!invalid!!!'), null);
});

test('champions.json v3 contiene las 8 campeonas + Arena Karl Sims, filogenia y auditoría DOM/i18n consistente', async () => {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, 'data/champions.json'), 'utf8'));
  assert.equal(data.version, 3);
  assert.ok(data.arena?.red && data.arena?.blue, 'Faltan campeonas coevolucionadas de Arena Karl Sims');

  const specs = [
    ['llano', 'llano', 'velocidad', 8.0, 8.0],
    ['colinas', 'colinas', 'velocidad', 8.0, 4.0],
    ['escalones', 'escalones', 'velocidad', 8.0, 4.0],
    ['obstaculos', 'obstaculos', 'velocidad', 8.0, 4.0],
    ['estanque', 'estanque', 'velocidad', 8.5, 2.5],
    ['triatlon', 'triatlon', 'velocidad', 10.0, 3.0],
    ['salto_alto', 'llano', 'salto_alto', 7.5, 0.4],
    ['salto_largo', 'llano', 'salto_largo', 8.0, 1.2],
  ];
  for (const [key, terrain, task, dur, minScore] of specs) {
    const c = data.champions[key];
    assert.ok(c && c.genome, `Falta campeona para ${key}`);
    assert.ok(Array.isArray(c.phylogeny) && c.phylogeny.length >= 2, `Falta árbol filogenético en ${key}`);
    assert.ok(c.niches && Object.keys(c.niches).length >= 2, `Faltan nichos MAP-Elites en ${key}`);
    const verified = evaluateCreatureFitness(c.genome, terrain, dur, task);
    assert.ok(verified > minScore, `Campeona de ${key} debería superar ${minScore} (obtenido ${verified})`);
  }

  const html = await fs.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = await fs.readFile(path.join(ROOT, 'src/app.js'), 'utf8');
  const htmlIds = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
  for (const [, refId] of appJs.matchAll(/\bid\('([^']+)'\)/g)) {
    assert.ok(htmlIds.has(refId), `ID faltante en index.html: ${refId}`);
  }
  for (const [, helpId] of html.matchAll(/data-help="([^"]+)"/g)) {
    assert.ok(htmlIds.has(helpId), `Drawer de ayuda faltante en index.html: ${helpId}`);
  }
  for (const [, key] of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(key in I18N.es && key in I18N.en, `Clave i18n faltante: ${key}`);
  }
});
