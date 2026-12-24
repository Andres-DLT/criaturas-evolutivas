const VALID_VIEWS = new Set(['guided', 'lab']);
const VALID_LANGS = new Set(['es', 'en']);
const VALID_MODES = new Set(['evolve', 'editor', 'race', 'arena', 'ecosystem', 'lab3d']);
const VALID_TERRAINS = new Set(['llano', 'colinas', 'escalones', 'obstaculos', 'estanque', 'triatlon', 'biomas']);

function parseParams(params) {
  const out = {};
  const v = params.get('view');
  if (VALID_VIEWS.has(v)) out.view = v;

  const lg = params.get('lang');
  if (VALID_LANGS.has(lg)) out.lang = lg;

  const rawLesson = params.get('lesson');
  if (rawLesson != null && /^\d+$/.test(rawLesson)) {
    const l = Number.parseInt(rawLesson, 10);
    if (Number.isInteger(l) && l >= 1 && l <= 6) out.lesson = l - 1;
  }

  const rawSeed = params.get('seed');
  if (rawSeed != null && /^\d+$/.test(rawSeed)) {
    const sd = Number.parseInt(rawSeed, 10);
    if (Number.isSafeInteger(sd) && sd >= 0 && sd <= 999999999) out.seed = sd;
  }

  const mode = params.get('mode');
  if (VALID_MODES.has(mode)) out.mode = mode;

  const terrain = params.get('terrain');
  if (VALID_TERRAINS.has(terrain)) out.terrain = terrain;

  return out;
}

export function readUrlState(search = '', hash = '') {
  const fromQuery = parseParams(new URLSearchParams(search || ''));
  // Fallback: if no query params were provided, allow non-creature hash params (e.g. #view=lab&lang=en)
  if (Object.keys(fromQuery).length === 0 && hash && hash.startsWith('#') && !hash.startsWith('#creature=')) {
    const hashParams = parseParams(new URLSearchParams(hash.slice(1)));
    if (Object.keys(hashParams).length > 0) return hashParams;
  }
  return fromQuery;
}

export function buildUrlState({ view = 'guided', lang = 'es', lesson = 0, seed = null, mode = null, terrain = null } = {}) {
  const q = new URLSearchParams();
  q.set('view', VALID_VIEWS.has(view) ? view : 'guided');
  q.set('lang', VALID_LANGS.has(lang) ? lang : 'es');
  const clampedLesson = Number.isInteger(lesson) ? Math.max(0, Math.min(5, lesson)) : 0;
  q.set('lesson', String(clampedLesson + 1));
  if (seed != null && Number.isSafeInteger(seed) && seed >= 0) {
    q.set('seed', String(seed));
  }
  if (mode && mode !== 'evolve' && VALID_MODES.has(mode)) {
    q.set('mode', mode);
  }
  if (terrain && terrain !== 'llano' && VALID_TERRAINS.has(terrain)) {
    q.set('terrain', terrain);
  }
  return '?' + q.toString();
}
