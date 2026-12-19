import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CreatureBody, evaluateCreatureFitness, terrainHeightAt } from '../src/physics.js';
import { EvolutionEngine, createGenomeFromTemplate, TEMPLATES } from '../src/evolution.js';
import { I18N } from '../src/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('física 2D es estable, finita y mantiene colisión con todos los terrenos', () => {
  for (const terrain of ['llano', 'colinas', 'escalones']) {
    const g = createGenomeFromTemplate('cuadrupedo');
    const body = new CreatureBody(g, terrain);
    for (let i = 0; i < 240; i++) body.step(1 / 60);
    for (const pt of body.nodes) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
      assert.ok(pt.y >= terrainHeightAt(terrain, pt.x) - 0.05);
    }
  }
});

test('neuroevolución es determinista y mejora el fitness generacional', () => {
  const run = () => {
    const eng = new EvolutionEngine({ populationSize: 12, terrainId: 'llano', templateId: 'cuadrupedo', seed: 99 });
    for (let g = 0; g < 6; g++) eng.evolveOneGeneration(4.5);
    return eng.bestEver.fitness;
  };
  const f1 = run();
  const f2 = run();
  assert.equal(f1, f2);
  assert.ok(f1 > 2.0, `La evolución debería producir avance positivo (obtenido ${f1})`);
  assert.equal(Object.keys(TEMPLATES).length, 4);
});

test('champions.json contiene campeonas veloces y auditoría DOM/i18n es consistente', async () => {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, 'data/champions.json'), 'utf8'));
  for (const terrain of ['llano', 'colinas', 'escalones']) {
    const c = data.champions[terrain];
    assert.ok(c && c.genome, `Falta campeona para ${terrain}`);
    const verified = evaluateCreatureFitness(c.genome, terrain, 8.0);
    assert.ok(verified > 5.0, `Campeona de ${terrain} debería avanzar >5m (obtenido ${verified})`);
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
