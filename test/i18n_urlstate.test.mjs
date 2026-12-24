import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { I18N, createTranslator } from '../src/i18n.js';
import { readUrlState, buildUrlState } from '../src/urlstate.js';

const ROOT_URL = new URL('../', import.meta.url);

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => Number.parseInt(clean.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function parseCssVars(cssBlock) {
  const vars = {};
  for (const [, name, val] of cssBlock.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[name] = val.trim();
  }
  return vars;
}

test('ES and EN have identical i18n keys', () => {
  const es = Object.keys(I18N.es);
  const en = new Set(Object.keys(I18N.en));
  assert.deepEqual(es.filter((k) => !en.has(k)), [], 'missing in EN');
  const ess = new Set(es);
  assert.deepEqual([...en].filter((k) => !ess.has(k)), [], 'missing in ES');
});

test('every data-i18n, data-i18n-aria, and static i18n.t() key exists in ES and EN', async () => {
  const html = await fs.readFile(new URL('index.html', ROOT_URL), 'utf8');
  const appJs = await fs.readFile(new URL('src/app.js', ROOT_URL), 'utf8');

  const htmlKeys = [
    ...Array.from(html.matchAll(/data-i18n="([^"]+)"/g), (m) => m[1]),
    ...Array.from(html.matchAll(/data-i18n-aria="([^"]+)"/g), (m) => m[1]),
  ];
  assert.ok(htmlKeys.length > 100, 'Expected full DOM i18n coverage');
  for (const k of htmlKeys) {
    assert.ok(k in I18N.es, `ES missing HTML key ${k}`);
    assert.ok(k in I18N.en, `EN missing HTML key ${k}`);
  }

  for (const [, k] of appJs.matchAll(/\.i18n\.t\(\s*'([^']+)'\s*\)/g)) {
    assert.ok(k in I18N.es, `ES missing app.js key ${k}`);
    assert.ok(k in I18N.en, `EN missing app.js key ${k}`);
  }
  for (const [, k] of appJs.matchAll(/_setStatus\(\s*'([^']+)'/g)) {
    assert.ok(k in I18N.es, `ES missing status key ${k}`);
    assert.ok(k in I18N.en, `EN missing status key ${k}`);
  }
});

test('EN strings are properly translated and language switch produces zero untranslated leaks', () => {
  const ALLOWED_IDENTICAL = new Set([
    'btnExplain',       // '?'
    'btnTurbo10',       // '+10 gen'
    'btnTurbo50',       // '+50 gen (Multi-Worker)'
    'btnEvolve3d',      // '+10 gen 3D'
    'speed1',           // '1× normal'
    'brainSensorState', // 'Sensor {name}: {v}'
  ]);
  const untranslated = Object.keys(I18N.es).filter(
    (k) => I18N.es[k] === I18N.en[k] && !ALLOWED_IDENTICAL.has(k),
  );
  assert.deepEqual(untranslated, [], `Untranslated identical ES/EN keys: ${untranslated.join(', ')}`);

  // Detect accidental Spanish punctuation/diacritics/words in EN strings
  const spanishLeakRe = /[¿¡ñáéíóúÁÉÍÓÚ]|\b(Músculo|Criatura|Generación|Campeona|Siguiente|Omitir|Portafolio|Terreno|Copiar)\b/;
  const leaked = Object.entries(I18N.en)
    .filter(([, v]) => spanishLeakRe.test(v))
    .map(([k]) => k);
  assert.deepEqual(leaked, [], `Spanish text leaked into EN keys: ${leaked.join(', ')}`);

  // Verify translator switches cleanly across tour, copy toast, and portfolio home link
  const tr = createTranslator('es');
  assert.equal(tr.t('btnCopyLink'), 'Copiar enlace');
  assert.equal(tr.t('pfHome'), '← Portafolio');
  assert.match(tr.t('tourTitle1'), /Qué ves/);
  assert.match(tr.t('tourTitle2'), /Por qué importa/);
  assert.match(tr.t('tourTitle3'), /Qué tocar ahora mismo/);

  tr.setLang('en');
  assert.equal(tr.t('btnCopyLink'), 'Copy link');
  assert.equal(tr.t('pfHome'), '← Portfolio');
  assert.match(tr.t('tourTitle1'), /What you see/);
  assert.match(tr.t('tourTitle2'), /Why it matters/);
  assert.match(tr.t('tourTitle3'), /What to try right now/);
});

test('URL state round-trips, validates bounds, supports optional mode/terrain, and preserves #creature isolation', () => {
  const q = buildUrlState({ view: 'lab', lesson: 2, seed: 7, lang: 'en' });
  assert.deepEqual(readUrlState(q), { view: 'lab', lesson: 2, seed: 7, lang: 'en' });

  const qFull = buildUrlState({ view: 'guided', lesson: 4, seed: 2026, lang: 'es', mode: 'arena', terrain: 'triatlon' });
  assert.deepEqual(readUrlState(qFull), { view: 'guided', lesson: 4, seed: 2026, lang: 'es', mode: 'arena', terrain: 'triatlon' });

  // Junk and out-of-range values are rejected
  assert.deepEqual(readUrlState('?view=x&lesson=99&seed=-1&lang=fr&mode=bogus&terrain=mars'), {});
  assert.deepEqual(readUrlState('?lesson=0&seed=abc'), {});

  // Hash fallback works for state params but ignores #creature=...
  assert.deepEqual(readUrlState('', '#view=lab&lang=en&lesson=3&seed=55'), { view: 'lab', lang: 'en', lesson: 2, seed: 55 });
  assert.deepEqual(readUrlState('', '#creature=abc123'), {});
});

test('DOM includes Copy link button, 3-step welcome tour with criaturas_tour_v1, and Portfolio home + 6 demos', async () => {
  const html = await fs.readFile(new URL('index.html', ROOT_URL), 'utf8');
  const appJs = await fs.readFile(new URL('src/app.js', ROOT_URL), 'utf8');

  // Share link button & toast
  assert.ok(html.includes('id="btn-copy-link"'), 'Missing #btn-copy-link');
  assert.ok(html.includes('id="copy-toast"'), 'Missing #copy-toast');
  assert.ok(appJs.includes('history.replaceState'), 'Missing history.replaceState sync');

  // 3-step welcome tour & localStorage key
  assert.ok(appJs.includes("const TOUR_KEY = 'criaturas_tour_v1'"), 'Expected localStorage key criaturas_tour_v1');
  assert.ok(appJs.includes("e.key === 'Escape'"), 'Expected Escape key handler for tour');
  for (const step of ['0', '1', '2']) {
    assert.ok(html.includes(`data-tour-step="${step}"`), `Missing tour step ${step}`);
  }

  // Portfolio strip home link + all 6 demo links
  const stripMatch = html.match(/<nav class="portfolio-strip"[\s\S]*?<\/nav>/);
  assert.ok(stripMatch, 'Missing .portfolio-strip nav');
  const strip = stripMatch[0];
  assert.ok(strip.includes('href="https://andres-dlt.github.io/"'), 'Missing portfolio home link');
  for (const slug of [
    'micro-gpt-cristal',
    'repo-metropolis',
    'radiance-sand',
    'vector-atlas-3d',
    'raft-chaos-lab',
    'criaturas-evolutivas',
  ]) {
    assert.ok(strip.includes(`https://andres-dlt.github.io/${slug}/`), `Missing demo link for ${slug}`);
  }
});

test('CSS passes mobile responsiveness (<=768px & <=480px), focus-visible, reduced-motion, and WCAG AA contrast', async () => {
  const css = await fs.readFile(new URL('css/styles.css', ROOT_URL), 'utf8');

  assert.match(css, /@media\s*\(max-width:\s*768px\)/, 'Missing <=768px responsive media query');
  assert.match(css, /@media\s*\(max-width:\s*480px\)/, 'Missing <=480px responsive media query');
  assert.match(css, /overflow-x:\s*(clip|hidden)/, 'Missing horizontal overflow protection');
  assert.match(css, /:focus-visible\b[\s\S]*?outline:/, 'Missing visible :focus-visible outline');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'Missing prefers-reduced-motion media query');

  // Verify WCAG AA (>= 4.5:1) contrast in both Light and Dark themes
  const lightBlock = css.match(/:root,\s*\[data-theme='light'\]\s*\{([\s\S]*?)\}/)?.[1];
  const darkBlock = css.match(/\[data-theme='dark'\]\s*\{([\s\S]*?)\}/)?.[1];
  assert.ok(lightBlock && darkBlock, 'Missing light/dark theme token blocks');

  for (const [themeName, block] of [['light', lightBlock], ['dark', darkBlock]]) {
    const v = parseCssVars(block);
    for (const bg of ['bg-canvas', 'bg-well', 'surface', 'surface-elevated']) {
      for (const fg of ['ink', 'ink-soft', 'ink-faint', 'cobalt', 'vermilion', 'teal', 'ochre']) {
        const ratio = contrastRatio(v[fg], v[bg]);
        assert.ok(ratio >= 4.5, `${themeName} contrast ${fg} (${v[fg]}) on ${bg} (${v[bg]}) is ${ratio.toFixed(2)} < 4.5`);
      }
    }
    const accentBtnRatio = contrastRatio('#ffffff', v['cobalt-solid']);
    assert.ok(accentBtnRatio >= 4.5, `${themeName} white on cobalt-solid (${v['cobalt-solid']}) is ${accentBtnRatio.toFixed(2)} < 4.5`);
  }
});

test('Open Graph & Twitter meta tags and 1200x630 assets/og.png are valid', async () => {
  const html = await fs.readFile(new URL('index.html', ROOT_URL), 'utf8');
  const ogImg = 'https://andres-dlt.github.io/criaturas-evolutivas/assets/og.png';

  for (const tag of [
    'property="og:type"',
    'property="og:title"',
    'property="og:description"',
    'property="og:url"',
    `property="og:image" content="${ogImg}"`,
    'property="og:image:width" content="1200"',
    'property="og:image:height" content="630"',
    'name="twitter:card" content="summary_large_image"',
    'name="twitter:title"',
    'name="twitter:description"',
    `name="twitter:image" content="${ogImg}"`,
  ]) {
    assert.ok(html.includes(tag), `Missing meta tag: ${tag}`);
  }

  const png = await fs.readFile(new URL('assets/og.png', ROOT_URL));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'assets/og.png must be a valid PNG');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(width, 1200, `Expected og.png width 1200, got ${width}`);
  assert.equal(height, 630, `Expected og.png height 630, got ${height}`);
});
