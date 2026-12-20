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
  surfaceMaterialAt,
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
  mergeAtlasGrids,
  encodeGenomeToHash,
  decodeGenomeFromHash,
} from '../src/evolution.js';
import { EcosystemWorld, ecosystemGroundAt } from '../src/ecosystem.js';
import {
  CreatureBody3D,
  EvolutionEngine3D,
  TEMPLATES_3D,
  createGenome3DFromTemplate,
  extrude2DTo3D,
  evaluate3DFitness,
} from '../src/physics3d.js';
import { I18N } from '../src/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('física v4 terrestre, acuática, anfibia y Biomas con presión hidrostática y plasticidad Hebbiana es estable', () => {
  assert.equal(INPUT_SIZE, 14);
  assert.ok(Number.isFinite(waterLevelAt('estanque', 3.0)));
  assert.ok(Number.isFinite(waterLevelAt('triatlon', 10.0)));
  assert.equal(waterLevelAt('llano', 3.0), -Infinity);

  // Verificar zonas de materiales físicos en terreno Biomas
  assert.equal(surfaceMaterialAt('biomas', 2.0), 'normal');
  assert.equal(surfaceMaterialAt('biomas', 6.0), 'ice');
  assert.equal(surfaceMaterialAt('biomas', 12.0), 'trampoline');
  assert.equal(surfaceMaterialAt('biomas', 18.0), 'mud');

  for (const terrain of ['llano', 'colinas', 'escalones', 'obstaculos', 'estanque', 'triatlon', 'biomas']) {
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
        plasticity: true,
        hydrostatic: true,
      });
    }
    assert.equal(body.sensorRays.length, 3);
    assert.ok(body.gaitHistory.length > 30);
    assert.ok(body.restArea > 0.2, 'La envolvente hidrostática debe tener área positiva');
    const gait = body.classifyGait();
    assert.ok(['trote', 'galope', 'salto', 'natacion', 'oruga'].includes(gait));
    if (terrain === 'estanque') {
      assert.equal(gait, 'natacion');
    }
    for (const pt of body.nodes) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
      assert.ok(pt.y >= terrainHeightAt(terrain, pt.x) - 0.08);
    }
    const n = terrainNormalAt(terrain, 6.5);
    assert.ok(Math.abs(Math.hypot(n.nx, n.ny) - 1) < 1e-6);
  }

  // Verificar plasticidad Hebbiana en vida y su aceleración ante lesión muscular
  const g = createGenomeFromTemplate('cuadrupedo');
  const staticBody = new CreatureBody(g, 'llano');
  const plasticBody = new CreatureBody(g, 'llano');
  const injuredBody = new CreatureBody(g, 'llano');
  injuredBody.toggleMuscleAblation(0);
  for (let i = 0; i < 120; i++) {
    staticBody.step(1 / 60, { plasticity: false });
    plasticBody.step(1 / 60, { plasticity: true });
    injuredBody.step(1 / 60, { plasticity: true });
  }
  assert.equal(staticBody.plasticityNorm, 0);
  assert.ok(plasticBody.plasticityNorm > 0.01, 'La regla Hebbiana debería modificar deltaW2 durante la vida');
  assert.ok(injuredBody.plasticityNorm > plasticBody.plasticityNorm * 0.9, 'La lesión muscular debe activar adaptación Hebbiana');
  assert.equal(injuredBody.links[injuredBody.muscleIndices[0]].ablated, true);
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

test('mutación topológica, regla Hebbiana evolvible, Atlas 5×5 MAP-Elites y árbol filogenético son deterministas', () => {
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
    assert.ok(next.brain.hebb && Number.isFinite(next.brain.hebb.eta));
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
  assert.ok(child.brain.hebb);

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
      atlas: Object.keys(eng.atlasGrid).length,
      phylo: eng.phylogeny.length,
    };
  };
  const r1 = run();
  const r2 = run();
  assert.deepEqual(r1, r2);
  assert.ok(r1.best > 2.0);
  assert.equal(r1.snaps, 8);
  assert.ok(r1.niches >= 2);
  assert.ok(r1.atlas >= 3, 'El Atlas 5x5 MAP-Elites debería poblar múltiples celdas');
  assert.ok(r1.phylo >= 2, 'El árbol filogenético debería registrar ramificaciones evolutivas');
  assert.equal(Object.keys(TEMPLATES).length, 4);

  // Verificar fusión de cuadrículas Atlas entre islas paralelas
  const g1 = createGenomeFromTemplate('cuadrupedo');
  const merged = mergeAtlasGrids(
    { '2,1': { col: 2, row: 1, key: '2,1', fitness: 5.0, genome: g1 } },
    { '2,1': { col: 2, row: 1, key: '2,1', fitness: 9.2, genome: g1 }, '3,2': { col: 3, row: 2, key: '3,2', fitness: 7.4, genome: g1 } },
  );
  assert.equal(merged['2,1'].fitness, 9.2);
  assert.equal(merged['3,2'].fitness, 7.4);
});

test('Modo 5 Ecosistema Vivo simula metabolismo, alimentación, nacimientos mutados, muertes y Lotka-Volterra', () => {
  assert.ok(Number.isFinite(ecosystemGroundAt(0)));
  const eco = new EcosystemWorld({ seed: 2026 });
  const initial = eco.getCounts();
  assert.ok(initial.herbivores >= 4 && initial.predators >= 2 && initial.food >= 10);

  // Forzar un herbívoro con energía alta cerca del umbral para verificar reproducción con mutación
  const h0 = eco.organisms.find((o) => o.diet === 'herbivore');
  h0.energy = h0.reproThreshold + 5;
  // Forzar un organismo al borde de agotamiento para verificar reciclaje de nutrientes al morir
  const lastOrg = eco.organisms[eco.organisms.length - 1];
  lastOrg.energy = 0.05;

  for (let i = 0; i < 240; i++) {
    eco.step(1 / 60);
  }
  const after = eco.getCounts();
  assert.ok(after.births >= 1, 'Debería haberse producido al menos un nacimiento mutado');
  assert.ok(after.deaths >= 1, 'Debería haberse reciclado un organismo agotado');
  assert.ok(after.maxGen >= 2, 'La generación máxima del ecosistema debería avanzar a ≥2');
  assert.ok(eco.popHistory.length >= 5, 'Debería registrarse el historial Lotka-Volterra');
});

test('Modo 6 Física 3D real, extrusión bilateral 2D->3D, empuje lateral Z y evolución 3D funcionan', () => {
  assert.equal(Object.keys(TEMPLATES_3D).length, 3);

  for (const tpl of Object.keys(TEMPLATES_3D)) {
    const g3d = createGenome3DFromTemplate(tpl, new PRNG(505));
    const body = new CreatureBody3D(g3d);
    for (let i = 0; i < 120; i++) body.step(1 / 60);
    const com = body.centerOfMass();
    assert.ok(Number.isFinite(com.x) && Number.isFinite(com.y) && Number.isFinite(com.z));
    assert.ok(com.y > 0.1);
  }

  // Verificar empuje lateral Z
  const pushed = new CreatureBody3D(createGenome3DFromTemplate('cuadrupedo3d', new PRNG(1)));
  const vzBefore = pushed.centerOfMass().vz;
  pushed.applyLateralPush(5.0);
  assert.ok(pushed.centerOfMass().vz > vzBefore + 1.0);
  assert.ok(pushed.pushVisualTimer > 0.5);

  // Verificar extrusión bilateral 2D -> 3D
  const g2d = createGenomeFromTemplate('cuadrupedo', new PRNG(7));
  const extruded = extrude2DTo3D(g2d, new PRNG(7));
  assert.equal(extruded.nodes.length, g2d.nodes.length * 2);
  assert.ok(extruded.nodes.some((n) => n.z < 0) && extruded.nodes.some((n) => n.z > 0));
  const extBody = new CreatureBody3D(extruded);
  for (let i = 0; i < 90; i++) extBody.step(1 / 60);
  assert.ok(Number.isFinite(extBody.distance));

  // Verificar evolución 3D determinista
  const eng3d = new EvolutionEngine3D({ populationSize: 8, templateId: 'tripode3d', seed: 42 });
  for (let g = 0; g < 3; g++) eng3d.evolveOneGeneration(4.0);
  assert.equal(eng3d.generation, 3);
  assert.ok(Number.isFinite(eng3d.bestEver.fitness));
});

test('codificación y decodificación de URL #creature preserva anatomía, memoria recurrente y regla Hebbiana', () => {
  const g = createGenomeFromTemplate('bipedo', new PRNG(404));
  g.nodes[0].mass = 1.6;
  g.brain.wh[0] = 0.77;
  g.brain.hebb.eta = 0.44;
  const hash = encodeGenomeToHash(g);
  assert.ok(hash.length > 40 && !/[+/=]/.test(hash));
  const decoded = decodeGenomeFromHash(hash);
  assert.ok(decoded);
  assert.equal(decoded.nodes.length, g.nodes.length);
  assert.equal(decoded.nodes[0].mass, 1.6);
  assert.equal(decoded.brain.wh[0], 0.77);
  assert.equal(decoded.brain.hebb.eta, 0.44);
  assert.equal(decodeGenomeFromHash('!!!invalid!!!'), null);
});

test('champions.json v4 contiene las 9 campeonas 2D + Atlas 5x5 + Arena + 3 campeonas 3D y auditoría DOM/i18n', async () => {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, 'data/champions.json'), 'utf8'));
  assert.equal(data.version, 4);
  assert.ok(data.arena?.red && data.arena?.blue, 'Faltan campeonas coevolucionadas de Arena Karl Sims');
  assert.ok(data.champions3d, 'Faltan campeonas 3D en champions.json v4');

  const specs = [
    ['llano', 'llano', 'velocidad', 8.0, 8.0],
    ['colinas', 'colinas', 'velocidad', 8.0, 4.0],
    ['escalones', 'escalones', 'velocidad', 8.0, 4.0],
    ['obstaculos', 'obstaculos', 'velocidad', 8.0, 4.0],
    ['estanque', 'estanque', 'velocidad', 8.5, 2.5],
    ['triatlon', 'triatlon', 'velocidad', 10.0, 3.0],
    ['biomas', 'biomas', 'velocidad', 9.0, 4.0],
    ['salto_alto', 'llano', 'salto_alto', 7.5, 0.4],
    ['salto_largo', 'llano', 'salto_largo', 8.0, 1.2],
  ];
  for (const [key, terrain, task, dur, minScore] of specs) {
    const c = data.champions[key];
    assert.ok(c && c.genome, `Falta campeona para ${key}`);
    assert.ok(Array.isArray(c.phylogeny) && c.phylogeny.length >= 2, `Falta árbol filogenético en ${key}`);
    assert.ok(c.niches && Object.keys(c.niches).length >= 2, `Faltan nichos MAP-Elites en ${key}`);
    assert.ok(c.atlasGrid && Object.keys(c.atlasGrid).length >= 3, `Falta Atlas 5x5 en ${key}`);
    const verified = evaluateCreatureFitness(c.genome, terrain, dur, task);
    assert.ok(verified > minScore, `Campeona de ${key} debería superar ${minScore} (obtenido ${verified})`);
  }

  for (const key3d of ['cuadrupedo3d', 'tripode3d', 'hexapodo3d']) {
    const c3 = data.champions3d[key3d];
    assert.ok(c3 && c3.genome, `Falta campeona 3D para ${key3d}`);
    const res3 = evaluate3DFitness(c3.genome, 7.0);
    assert.ok(res3.distance > 2.5, `Campeona 3D ${key3d} debería avanzar >2.5m (obtenido ${res3.distance.toFixed(2)}m)`);
  }

  // Paridad exacta de claves ES y EN
  const esKeys = Object.keys(I18N.es).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(esKeys, enKeys, 'Las claves i18n en ES y EN deben coincidir exactamente');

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
