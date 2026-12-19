/**
 * Controlador principal de Criaturas Evolutivas v2:
 *  - Modo 1: Evolución en vivo + Web Worker (+10/+50 gen) + galería MAP-Elites +
 *            cerebro caja de cristal (hover/ablación de músculos) + línea del tiempo en curva de fitness
 *  - Modo 2: Editor interactivo (rejilla, simetría, deshacer/rehacer, inspector masa/agarre/amplitud,
 *            prueba de gravedad en vivo, compartir por URL #creature y exportar/importar JSON)
 *  - Modo 3: Duelo contra la Campeona (velocidad, salto de altura, salto de longitud) +
 *            entrenamiento progresivo en vivo (+25 gen en Worker) con revancha inmediata
 */

import { CreatureBody, INPUT_LABELS, CHALLENGES } from './physics.js';
import {
  EvolutionEngine,
  NICHE_IDS,
  createGenomeFromTemplate,
  cloneGenome,
  roundGenome,
  ensureValidGenome,
  encodeGenomeToHash,
  decodeGenomeFromHash,
  PRNG,
} from './evolution.js';
import { drawTrackScene, drawBrainActivations, drawFitnessChart } from './renderer.js';
import { CreatureEditor } from './editor.js';
import { createTranslator } from './i18n.js';

const NICHE_I18N = {
  ligera: 'nicheLigera',
  media: 'nicheMedia',
  compleja: 'nicheCompleja',
  eficiente: 'nicheEficiente',
};

class CriaturasApp {
  constructor() {
    this.i18n = createTranslator('es');
    this.theme = 'light';
    this.mode = 'evolve'; // 'evolve' | 'editor' | 'race'
    this.terrainId = 'llano';
    this.taskId = 'velocidad';
    this.speedMult = 1;
    this.isPaused = false;
    this.mutateTopology = true;
    this.showVectors = true;

    this.championsData = null;
    this.engine = null;
    this.liveBodies = [];
    this.simTimer = 0;
    this.cameraX = 0;

    // Caja de cristal: inspección neuronal, ablación, máquina del tiempo y especie activa
    this.brainLayout = null;
    this.brainHover = null; // null | { layer: 'input'|'output', index: number }
    this.fitnessLayout = null;
    this.inspectedGen = null; // null = generación actual; número = archivo histórico
    this.activeNicheId = null;

    // Criatura personalizada + carrera + entrenamiento en Worker
    this.customGenome = createGenomeFromTemplate('cuadrupedo', new PRNG(77));
    this.raceBodies = [];
    this.raceWinner = null; // null | 'champ' | 'yours'
    this.raceTimer = 0;
    this.statusState = { key: 'statusPopFresh', vars: {} };

    this.worker = null;
    this.workerBusy = false;
    this._workerReqId = 0;
    this._fallbackCancel = false;
    this._initWorker();

    this._cacheDom();
    this.editor = new CreatureEditor(this.el.editorCanvas, {
      onChange: () => this._updateEditorStats(),
      onSelect: (info) => this._renderPieceInspector(info),
    });
    this._bindEvents();
    this._bootstrap();
  }

  _initWorker() {
    try {
      if (typeof Worker !== 'undefined') {
        this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        this.worker.onerror = () => {
          this.worker = null;
        };
      }
    } catch {
      this.worker = null;
    }
  }

  _fmtUnit(n, k1, kN) {
    return `${n} ${this.i18n.t(n === 1 ? k1 : kN)}`;
  }

  _setStatus(key, vars = {}) {
    this.statusState = { key, vars };
    let msg = this.i18n.t(key);
    for (const [k, v] of Object.entries(vars)) msg = msg.replace(`{${k}}`, String(v));
    this.el.mStatus.textContent = msg;
  }

  _updateMorphReadout(genomeOverride = null) {
    const g0 = genomeOverride || this.engine?.bestEver?.genome;
    if (!g0) return;
    const muscles = g0.links.filter((l) => l.isMuscle).length;
    this.el.mMorph.textContent = `${this._fmtUnit(g0.nodes.length, 'unitMass1', 'unitMassN')} · ${this._fmtUnit(muscles, 'unitMuscle1', 'unitMuscleN')}`;
  }

  _championKey() {
    return this.taskId === 'velocidad' ? this.terrainId : this.taskId;
  }

  _cacheDom() {
    const id = (x) => document.getElementById(x);
    this.el = {
      terrainSelect: id('terrain-select'),
      taskSelect: id('task-select'),
      btnLang: id('btn-lang'),
      btnTheme: id('btn-theme'),
      mGen: id('metric-gen'),
      mBest: id('metric-best'),
      mSpeed: id('metric-speed'),
      mEff: id('metric-eff'),
      mMorph: id('metric-morph'),
      mStatus: id('metric-status'),

      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      modePanels: Array.from(document.querySelectorAll('.mode-panel')),

      evolveCanvas: id('evolve-canvas'),
      brainCanvas: id('brain-canvas'),
      brainReadout: id('brain-readout'),
      btnRestoreMuscles: id('btn-restore-muscles'),
      fitnessCanvas: id('fitness-canvas'),
      timelineReadout: id('timeline-readout'),
      btnBackLatest: id('btn-back-latest'),
      nichesGrid: id('niches-grid'),

      btnPause: id('btn-pause'),
      speedSelect: id('speed-select'),
      btnTurbo10: id('btn-turbo-10'),
      btnTurbo50: id('btn-turbo-50'),
      btnLoadChamp: id('btn-load-champ'),
      btnResetPop: id('btn-reset-pop'),
      chkTopology: id('chk-topology'),
      chkVectors: id('chk-vectors'),
      workerProgressWrap: id('worker-progress-wrap'),
      workerProgressText: id('worker-progress-text'),
      workerProgressFill: id('worker-progress-fill'),
      btnCancelWorker: id('btn-cancel-worker'),

      editorCanvas: id('editor-canvas'),
      editorStats: id('editor-stats'),
      toolBtns: Array.from(document.querySelectorAll('.tool-btn')),
      tplBtns: Array.from(document.querySelectorAll('.tpl-btn')),
      btnUndo: id('btn-undo'),
      btnRedo: id('btn-redo'),
      chkSnap: id('chk-snap'),
      chkSym: id('chk-sym'),
      btnGravityTest: id('btn-gravity-test'),
      btnImportLeader: id('btn-import-leader'),
      btnShareUrl: id('btn-share-url'),
      btnExportJson: id('btn-export-json'),
      btnImportJson: id('btn-import-json'),
      fileImportJson: id('file-import-json'),
      inspEmpty: id('insp-empty'),
      inspNodeControls: id('insp-node-controls'),
      inspLinkControls: id('insp-link-controls'),
      inspMass: id('insp-mass'),
      inspMassVal: id('insp-mass-val'),
      inspFriction: id('insp-friction'),
      inspFrictionVal: id('insp-friction-val'),
      inspAmp: id('insp-amp'),
      inspAmpVal: id('insp-amp-val'),
      inspToggleMuscle: id('insp-toggle-muscle'),
      btnTrainCustom: id('btn-train-custom'),
      btnRaceNow: id('btn-race-now'),

      raceCanvas: id('race-canvas'),
      raceScoreboard: id('race-scoreboard'),
      raceProgressWrap: id('race-progress-wrap'),
      raceProgressText: id('race-progress-text'),
      raceProgressFill: id('race-progress-fill'),
      btnCancelRaceTrain: id('btn-cancel-race-train'),
      btnRematch: id('btn-rematch'),
      btnTrainMore: id('btn-train-more'),
      btnBackSculpt: id('btn-back-sculpt'),
      btnShareRace: id('btn-share-race'),
    };
  }

  _bindEvents() {
    this.el.terrainSelect.addEventListener('change', () => {
      this._cancelWorker();
      this.terrainId = this.el.terrainSelect.value;
      this.loadChampionForCurrent();
      if (this.mode === 'race') this.startRace();
    });
    this.el.taskSelect.addEventListener('change', () => {
      this._cancelWorker();
      this.taskId = this.el.taskSelect.value;
      if (this.taskId !== 'velocidad') {
        this.terrainId = 'llano';
        this.el.terrainSelect.value = 'llano';
      }
      this.loadChampionForCurrent();
      if (this.mode === 'race') this.startRace();
    });

    this.el.btnLang.addEventListener('click', () => this.setLanguage(this.i18n.lang === 'es' ? 'en' : 'es'));
    this.el.btnTheme.addEventListener('click', () => this.setTheme(this.theme === 'light' ? 'dark' : 'light'));

    this.el.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => this.switchMode(btn.dataset.mode));
    });

    // Modo 1
    this.el.btnPause.addEventListener('click', () => {
      this.isPaused = !this.isPaused;
      this.el.btnPause.textContent = this.isPaused ? this.i18n.t('btnResume') : this.i18n.t('btnPause');
    });
    this.el.speedSelect.addEventListener('change', () => {
      this.speedMult = Number(this.el.speedSelect.value);
    });
    this.el.chkTopology.addEventListener('change', () => {
      this.mutateTopology = this.el.chkTopology.checked;
      if (this.engine) this.engine.mutateTopology = this.mutateTopology;
    });
    this.el.chkVectors.addEventListener('change', () => {
      this.showVectors = this.el.chkVectors.checked;
    });
    this.el.btnTurbo10.addEventListener('click', () => this.runTurboGenerations(10));
    this.el.btnTurbo50.addEventListener('click', () => this.runTurboGenerations(50));
    this.el.btnLoadChamp.addEventListener('click', () => {
      this._cancelWorker();
      this.loadChampionForCurrent();
    });
    this.el.btnResetPop.addEventListener('click', () => {
      this._cancelWorker();
      this.resetFreshPopulation();
    });
    this.el.btnCancelWorker.addEventListener('click', () => this._cancelWorker());
    this.el.btnCancelRaceTrain.addEventListener('click', () => this._cancelWorker());

    // Interacción caja de cristal en cerebro
    this.el.brainCanvas.addEventListener('pointermove', (ev) => this._onBrainPointer(ev, false));
    this.el.brainCanvas.addEventListener('pointerleave', () => {
      this.brainHover = null;
      this._updateBrainReadout();
    });
    this.el.brainCanvas.addEventListener('click', (ev) => this._onBrainPointer(ev, true));
    this.el.btnRestoreMuscles.addEventListener('click', () => {
      for (const b of this.liveBodies) b.disabledMuscles.clear();
      this.el.btnRestoreMuscles.hidden = true;
      this._updateBrainReadout();
    });

    // Máquina del tiempo en curva de fitness
    this.el.fitnessCanvas.addEventListener('click', (ev) => this._onFitnessChartClick(ev));
    this.el.btnBackLatest.addEventListener('click', () => this._exitArchiveMode());

    // Modo 2: Editor
    this.el.toolBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editor.tool = btn.dataset.tool;
        this.el.toolBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
    this.el.tplBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = createGenomeFromTemplate(btn.dataset.tpl, new PRNG(Date.now() & 0xffff));
        this.editor.loadGenome(g, { recordHistory: true });
        this._syncGravityButton();
      });
    });
    this.el.btnUndo.addEventListener('click', () => this.editor.undo());
    this.el.btnRedo.addEventListener('click', () => this.editor.redo());
    this.el.chkSnap.addEventListener('change', () => {
      this.editor.snapGrid = this.el.chkSnap.checked;
    });
    this.el.chkSym.addEventListener('change', () => {
      this.editor.symmetry = this.el.chkSym.checked;
      this.editor.draw();
    });
    this.el.btnGravityTest.addEventListener('click', () => {
      if (this.editor.testingGravity) {
        this.editor.stopGravityTest();
      } else {
        this.editor.startGravityTest(this.i18n.t('gravityLabel'));
      }
      this._syncGravityButton();
    });
    this.el.btnImportLeader.addEventListener('click', () => {
      const g = this.liveBodies[0]?.genome || this.engine?.bestEver?.genome;
      if (g) {
        this.editor.loadGenome(g, { recordHistory: true });
        this._syncGravityButton();
      }
    });

    // Inspector de pieza seleccionada
    this.el.inspMass.addEventListener('input', () => {
      const v = Number(this.el.inspMass.value);
      this.el.inspMassVal.textContent = v.toFixed(1);
      this.editor.updateSelected({ mass: v });
    });
    this.el.inspFriction.addEventListener('input', () => {
      const v = Number(this.el.inspFriction.value);
      this.el.inspFrictionVal.textContent = v.toFixed(2);
      this.editor.updateSelected({ friction: v });
    });
    this.el.inspAmp.addEventListener('input', () => {
      const v = Number(this.el.inspAmp.value);
      this.el.inspAmpVal.textContent = v.toFixed(2);
      this.editor.updateSelected({ amp: v });
    });
    this.el.inspToggleMuscle.addEventListener('click', () => {
      const info = this.editor.getSelectedInfo();
      if (info?.type === 'link') {
        this.editor.updateSelected({ isMuscle: !info.item.isMuscle });
      }
    });

    // Compartir URL + Exportar/Importar JSON
    this.el.btnShareUrl.addEventListener('click', () => this._shareGenomeUrl(this.editor.exportGenome()));
    this.el.btnShareRace.addEventListener('click', () => this._shareGenomeUrl(this.customGenome));
    this.el.btnExportJson.addEventListener('click', () => this._exportGenomeJson());
    this.el.btnImportJson.addEventListener('click', () => this.el.fileImportJson.click());
    this.el.fileImportJson.addEventListener('change', (ev) => this._importGenomeJson(ev));

    this.el.btnTrainCustom.addEventListener('click', () => this.trainCustomAndRace(false, 25));
    this.el.btnRaceNow.addEventListener('click', () => {
      this.editor.stopGravityTest();
      this._syncGravityButton();
      this.customGenome = this.editor.exportGenome(Date.now() & 0xffff);
      this.switchMode('race');
    });

    // Modo 3: Carrera / Duelo
    this.el.btnRematch.addEventListener('click', () => this.startRace());
    this.el.btnTrainMore.addEventListener('click', () => this.trainCustomAndRace(true, 25));
    this.el.btnBackSculpt.addEventListener('click', () => this.switchMode('editor'));

    // Atajos de teclado (Ctrl+Z / Ctrl+Y en editor)
    window.addEventListener('keydown', (ev) => {
      if (this.mode !== 'editor') return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) this.editor.redo();
        else this.editor.undo();
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        this.editor.redo();
      }
    });
  }

  async _bootstrap() {
    try {
      const res = await fetch('data/champions.json');
      if (res.ok) this.championsData = await res.json();
    } catch {
      this.championsData = null;
    }

    // Comprobar si viene una criatura compartida en el hash (#creature=...)
    const hashMatch = window.location.hash.match(/creature=([A-Za-z0-9_-]+)/);
    let loadedFromHash = false;
    if (hashMatch) {
      const decoded = decodeGenomeFromHash(hashMatch[1]);
      if (decoded) {
        this.customGenome = decoded;
        loadedFromHash = true;
      }
    }

    this.loadChampionForCurrent();
    this.editor.loadGenome(this.customGenome);
    if (loadedFromHash) {
      this._setStatus('statusSharedLoaded');
      this.switchMode('editor');
    }
    this._startLoop();
  }

  loadChampionForCurrent() {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = true;
    const key = this._championKey();
    const champ = this.championsData?.champions?.[key];
    if (champ) {
      this.engine = new EvolutionEngine({
        populationSize: 18,
        terrainId: this.terrainId,
        taskId: this.taskId,
        baseGenome: champ.genome,
        mutateBody: true,
        mutateTopology: this.mutateTopology,
        seed: 2026,
        initialGeneration: champ.generations,
        initialHistory: champ.history || [],
        initialSnapshots: champ.snapshots || [{ gen: champ.generations, fitness: champ.fitness, bestEver: champ.fitness, genome: champ.genome }],
        initialNiches: champ.niches || {},
      });
      this.engine.bestEver = {
        genome: ensureValidGenome(champ.genome),
        fitness: champ.fitness,
        efficiency: champ.efficiency ?? 0,
        metric: champ.metric ?? champ.fitness,
      };
      this._setStatus('statusChampLoaded', { d: champ.fitness.toFixed(1) });
    } else {
      this.resetFreshPopulation();
      return;
    }
    this._spawnGenerationBodies();
    this._renderNiches();
    this._redrawFitness();
  }

  resetFreshPopulation() {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = true;
    this.engine = new EvolutionEngine({
      populationSize: 18,
      terrainId: this.terrainId,
      taskId: this.taskId,
      templateId: this.taskId === 'salto_alto' ? 'saltador' : 'cuadrupedo',
      mutateBody: true,
      mutateTopology: this.mutateTopology,
      seed: 42 + Math.floor(Math.random() * 999),
    });
    this.engine.evolveOneGeneration(6.5);
    this._spawnGenerationBodies();
    this._renderNiches();
    this._redrawFitness();
    this._setStatus('statusPopFresh');
  }

  _spawnGenerationBodies(singleGenome = null) {
    if (singleGenome) {
      this.liveBodies = [new CreatureBody(ensureValidGenome(singleGenome), this.terrainId, { taskId: this.taskId })];
    } else {
      const topGenomes = [
        this.engine.bestEver.genome,
        ...this.engine.population.slice(0, 6).map((p) => p.genome),
      ];
      this.liveBodies = topGenomes.map((g) => new CreatureBody(ensureValidGenome(g), this.terrainId, { taskId: this.taskId }));
    }
    this.simTimer = 0;
    this.cameraX = 0;
    this.el.btnRestoreMuscles.hidden = true;
    this._updateMorphReadout(this.liveBodies[0]?.genome);
    this._updateBrainReadout();
  }

  _redrawFitness() {
    if (!this.engine) return;
    this.fitnessLayout = drawFitnessChart(this.el.fitnessCanvas, this.engine.history, {
      dark: this.theme === 'dark',
      selectedGen: this.inspectedGen,
      unit: 'm',
    });
  }

  _renderNiches() {
    if (!this.engine) return;
    const grid = this.el.nichesGrid;
    grid.innerHTML = '';
    for (const nicheId of NICHE_IDS) {
      const item = this.engine.niches?.[nicheId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'niche-card' + (this.activeNicheId === nicheId ? ' is-active' : '');
      btn.dataset.niche = nicheId;
      const title = this.i18n.t(NICHE_I18N[nicheId]);
      if (item) {
        const sub =
          nicheId === 'eficiente'
            ? `${item.efficiency.toFixed(1)} m/J · ${item.fitness.toFixed(1)} m`
            : `${this._fmtUnit(item.nodes, 'unitMass1', 'unitMassN')} · ${this._fmtUnit(item.muscles, 'unitMuscle1', 'unitMuscleN')}`;
        btn.innerHTML =
          `<span class="niche-title">${title}</span>` +
          `<strong class="niche-score mono">${item.fitness.toFixed(1)} m</strong>` +
          `<span class="niche-meta mono">${sub}</span>`;
        btn.addEventListener('click', () => {
          this.inspectedGen = null;
          this.el.btnBackLatest.hidden = true;
          this.activeNicheId = nicheId;
          this._spawnGenerationBodies(item.genome);
          this._setStatus('statusNicheLoaded', { name: title, d: item.fitness.toFixed(1) });
          this._renderNiches();
          this._redrawFitness();
        });
      } else {
        btn.disabled = true;
        btn.innerHTML =
          `<span class="niche-title">${title}</span>` +
          `<strong class="niche-score mono">—</strong>` +
          `<span class="niche-meta">${this.i18n.t('nicheEmpty')}</span>`;
      }
      grid.appendChild(btn);
    }
  }

  _onBrainPointer(ev, isClick) {
    if (!this.brainLayout || !this.liveBodies.length) return;
    const rect = this.el.brainCanvas.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * this.brainLayout.W;
    const sy = ((ev.clientY - rect.top) / rect.height) * this.brainLayout.H;
    const hitR = 13 * (this.brainLayout.W / 320);

    let found = null;
    for (const n of this.brainLayout.outputs) {
      if (Math.hypot(n.x - sx, n.y - sy) <= hitR) {
        found = { layer: 'output', index: n.idx };
        break;
      }
    }
    if (!found) {
      for (const n of this.brainLayout.inputs) {
        if (Math.hypot(n.x - sx, n.y - sy) <= hitR) {
          found = { layer: 'input', index: n.idx };
          break;
        }
      }
    }

    this.brainHover = found;
    if (isClick && found?.layer === 'output') {
      const leader = this._currentLeaderBody();
      if (leader) {
        leader.toggleMuscleAblation(found.index);
        this.el.btnRestoreMuscles.hidden = leader.disabledMuscles.size === 0;
      }
    }
    this._updateBrainReadout();
  }

  _updateBrainReadout() {
    const leader = this._currentLeaderBody();
    if (!leader) return;
    if (this.brainHover?.layer === 'output') {
      const idx = this.brainHover.index;
      const off = leader.disabledMuscles.has(idx);
      const val = (leader.lastOutputs[idx] ?? 0).toFixed(2);
      const tpl = this.i18n.t(off ? 'brainMuscleStateOff' : 'brainMuscleStateOn');
      this.el.brainReadout.textContent = tpl.replace('{n}', String(idx + 1)).replace('{v}', val);
    } else if (this.brainHover?.layer === 'input') {
      const idx = this.brainHover.index;
      const names = INPUT_LABELS[this.i18n.lang] || INPUT_LABELS.es;
      const val = (leader.lastInputs[idx] ?? 0).toFixed(2);
      this.el.brainReadout.textContent = this.i18n
        .t('brainSensorState')
        .replace('{name}', names[idx] || `#${idx}`)
        .replace('{v}', val);
    } else if (leader.disabledMuscles.size > 0) {
      this.el.brainReadout.textContent = this.i18n
        .t('brainAblatedCount')
        .replace('{n}', String(leader.disabledMuscles.size));
    } else {
      this.el.brainReadout.textContent = this.i18n.t('brainHint');
    }
  }

  _onFitnessChartClick(ev) {
    if (!this.fitnessLayout || !this.engine?.snapshots?.length) return;
    const rect = this.el.fitnessCanvas.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * this.fitnessLayout.W;
    const { padL, pw, minGen, maxGen } = this.fitnessLayout;
    const ratio = Math.max(0, Math.min(1, (sx - padL) / Math.max(1, pw)));
    const targetGen = minGen + ratio * (maxGen - minGen);

    // Buscar instantánea histórica más cercana
    const snap = this.engine.snapshots.reduce((best, cur) =>
      Math.abs(cur.gen - targetGen) < Math.abs(best.gen - targetGen) ? cur : best,
    );
    if (!snap) return;

    this.inspectedGen = snap.gen;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = false;
    this._spawnGenerationBodies(snap.genome);
    this._setStatus('statusArchive', { g: snap.gen, d: snap.fitness.toFixed(1) });
    this.el.timelineReadout.textContent = `Gen ${snap.gen} · ${snap.fitness.toFixed(1)} m`;
    this._renderNiches();
    this._redrawFitness();
  }

  _exitArchiveMode() {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = true;
    this.el.timelineReadout.textContent = this.i18n.t('fitnessHint');
    this._spawnGenerationBodies();
    this._setStatus('statusGenRecord', { g: this.engine.generation, d: this.engine.bestEver.fitness.toFixed(1) });
    this._renderNiches();
    this._redrawFitness();
  }

  _cancelWorker() {
    this._workerReqId += 1;
    this._fallbackCancel = true;
    this.workerBusy = false;
    if (this.worker) this.worker.postMessage({ type: 'cancel' });
    this.el.workerProgressWrap.hidden = true;
    this.el.raceProgressWrap.hidden = true;
  }

  _runWorkerBatch(payload, { onProgress, onDone }) {
    this._cancelWorker();
    const requestId = ++this._workerReqId;
    this.workerBusy = true;
    this._fallbackCancel = false;

    if (this.worker) {
      this.worker.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.requestId !== requestId) return;
        if (msg.type === 'progress') {
          onProgress?.(msg);
        } else if (msg.type === 'done') {
          this.workerBusy = false;
          onDone?.(msg);
        }
      };
      this.worker.postMessage({ type: 'evolveBatch', requestId, ...payload });
      return;
    }

    // Respaldo asíncrono por lotes si el entorno no soporta Web Worker module
    const eng = new EvolutionEngine({
      populationSize: payload.populationSize,
      terrainId: payload.terrainId,
      taskId: payload.taskId,
      mutateBody: payload.mutateBody,
      mutateTopology: payload.mutateTopology,
      seed: payload.seed,
      baseGenome: payload.baseGenome,
      initialGeneration: payload.initialGeneration,
      initialHistory: payload.initialHistory,
      initialSnapshots: payload.initialSnapshots,
      initialNiches: payload.initialNiches,
    });
    let done = 0;
    const step = () => {
      if (this._fallbackCancel || requestId !== this._workerReqId) return;
      if (done >= payload.generations) {
        this.workerBusy = false;
        onDone?.({
          mode: payload.mode,
          generation: eng.generation,
          bestEver: { ...eng.bestEver, genome: roundGenome(eng.bestEver.genome) },
          population: eng.population.slice(0, 8).map((p) => roundGenome(p.genome)),
          history: eng.history,
          snapshots: eng.snapshots,
          niches: eng.niches,
        });
        return;
      }
      const histEntry = eng.evolveOneGeneration(payload.durationSec);
      done += 1;
      onProgress?.({
        done,
        total: payload.generations,
        generation: eng.generation,
        histEntry,
        bestEver: { ...eng.bestEver, genome: cloneGenome(eng.bestEver.genome) },
        niches: eng.niches,
      });
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }

  runTurboGenerations(count) {
    if (!this.engine) return;
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = true;
    this.el.workerProgressWrap.hidden = false;
    this.el.workerProgressFill.style.width = '0%';

    this._runWorkerBatch(
      {
        mode: 'turbo',
        generations: count,
        durationSec: 7.0,
        populationSize: 18,
        terrainId: this.terrainId,
        taskId: this.taskId,
        mutateBody: true,
        mutateTopology: this.mutateTopology,
        seed: (Date.now() & 0xffff) || 2026,
        baseGenome: this.engine.bestEver.genome,
        initialGeneration: this.engine.generation,
        initialHistory: this.engine.history,
        initialSnapshots: this.engine.snapshots,
        initialNiches: this.engine.niches,
      },
      {
        onProgress: (p) => {
          const pct = Math.round((p.done / p.total) * 100);
          this.el.workerProgressFill.style.width = `${pct}%`;
          const msg = this.i18n
            .t('statusEvolving')
            .replace('{done}', String(p.done))
            .replace('{total}', String(p.total))
            .replace('{d}', p.bestEver.fitness.toFixed(1));
          this.el.workerProgressText.textContent = msg;
          this._setStatus('statusEvolving', { done: p.done, total: p.total, d: p.bestEver.fitness.toFixed(1) });
          this.engine.generation = p.generation;
          this.engine.history.push(p.histEntry);
          this.engine.bestEver = p.bestEver;
          this.engine.niches = p.niches;
          this._redrawFitness();
          if (p.done % 4 === 0) this._renderNiches();
        },
        onDone: (res) => {
          this.el.workerProgressWrap.hidden = true;
          this.engine.generation = res.generation;
          this.engine.bestEver = res.bestEver;
          this.engine.population = res.population.map((g) => ({ genome: g, fitness: 0, efficiency: 0, metric: 0 }));
          this.engine.history = res.history;
          this.engine.snapshots = res.snapshots;
          this.engine.niches = res.niches;
          this._spawnGenerationBodies();
          this._renderNiches();
          this._redrawFitness();
          this._setStatus('statusGenRecord', { g: res.generation, d: res.bestEver.fitness.toFixed(1) });
        },
      },
    );
  }

  switchMode(mode) {
    if (this.mode === 'editor' && mode !== 'editor') {
      this.editor.stopGravityTest();
      this._syncGravityButton();
    }
    this.mode = mode;
    this.el.modeBtns.forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    this.el.modePanels.forEach((p) => p.classList.toggle('is-active', p.id === `panel-${mode}`));

    if (mode === 'editor') {
      this.editor.dark = this.theme === 'dark';
      this.editor.draw();
      this._updateEditorStats();
      this._renderPieceInspector(this.editor.getSelectedInfo());
    } else if (mode === 'race') {
      if (!this.workerBusy) this.startRace();
    }
  }

  _syncGravityButton() {
    this.el.btnGravityTest.textContent = this.editor.testingGravity
      ? this.i18n.t('btnGravityStop')
      : this.i18n.t('btnGravityTest');
    this.el.btnGravityTest.classList.toggle('is-active', this.editor.testingGravity);
  }

  _updateEditorStats() {
    const muscles = this.editor.links.filter((l) => l.isMuscle).length;
    const bones = this.editor.links.length - muscles;
    this.el.editorStats.textContent =
      `${this._fmtUnit(this.editor.nodes.length, 'unitMass1', 'unitMassN')} · ` +
      `${this._fmtUnit(muscles, 'unitMuscle1', 'unitMuscleN')} · ` +
      `${this._fmtUnit(bones, 'unitBone1', 'unitBoneN')}`;
    this.el.btnUndo.disabled = !this.editor.canUndo;
    this.el.btnRedo.disabled = !this.editor.canRedo;
  }

  _renderPieceInspector(info) {
    if (!info) {
      this.el.inspEmpty.hidden = false;
      this.el.inspNodeControls.hidden = true;
      this.el.inspLinkControls.hidden = true;
      return;
    }
    this.el.inspEmpty.hidden = true;
    if (info.type === 'node') {
      this.el.inspNodeControls.hidden = false;
      this.el.inspLinkControls.hidden = true;
      const m = info.item.mass ?? 1.0;
      const f = info.item.friction ?? 0.9;
      this.el.inspMass.value = String(m);
      this.el.inspMassVal.textContent = m.toFixed(1);
      this.el.inspFriction.value = String(f);
      this.el.inspFrictionVal.textContent = f.toFixed(2);
    } else {
      this.el.inspNodeControls.hidden = true;
      this.el.inspLinkControls.hidden = false;
      const amp = info.item.amp ?? 0.34;
      this.el.inspAmp.value = String(amp);
      this.el.inspAmpVal.textContent = amp.toFixed(2);
      this.el.inspToggleMuscle.textContent = info.item.isMuscle
        ? this.i18n.t('inspSwitchBone')
        : this.i18n.t('inspSwitchMuscle');
    }
  }

  trainCustomAndRace(continueExisting = false, gens = 25) {
    this.editor.stopGravityTest();
    this._syncGravityButton();
    const raw = continueExisting ? cloneGenome(this.customGenome) : this.editor.exportGenome(Date.now() & 0xffff);
    if (raw.links.filter((l) => l.isMuscle).length === 0) {
      this._setStatus('statusNeedMuscle');
      return;
    }

    // Pasar a Modo 3 inmediatamente para ver en vivo cómo aprende generación a generación
    this.customGenome = raw;
    this.switchMode('race');
    this.startRace();
    this.el.raceProgressWrap.hidden = false;
    this.el.raceProgressFill.style.width = '0%';

    this._runWorkerBatch(
      {
        mode: 'trainCustom',
        generations: gens,
        durationSec: 6.8,
        populationSize: 18,
        terrainId: this.terrainId,
        taskId: this.taskId,
        mutateBody: false, // Respeta exactamente la anatomía esculpida por el usuario
        mutateTopology: false,
        seed: (Date.now() & 0xffff) || 777,
        baseGenome: raw,
      },
      {
        onProgress: (p) => {
          const pct = Math.round((p.done / p.total) * 100);
          this.el.raceProgressFill.style.width = `${pct}%`;
          const msg = this.i18n
            .t('statusTraining')
            .replace('{done}', String(p.done))
            .replace('{total}', String(p.total))
            .replace('{d}', p.bestEver.fitness.toFixed(1));
          this.el.raceProgressText.textContent = msg;
          this._setStatus('statusTraining', { done: p.done, total: p.total, d: p.bestEver.fitness.toFixed(1) });
          this.customGenome = cloneGenome(p.bestEver.genome);
          // Mostrar hitos intermedios en vivo en la pista (Gen 1, 5, 10, 15, 20...)
          if (p.done === 1 || p.done % 6 === 0) {
            this.startRace();
          }
        },
        onDone: (res) => {
          this.el.raceProgressWrap.hidden = true;
          this.customGenome = cloneGenome(res.bestEver.genome);
          this._setStatus('statusTrained', { d: res.bestEver.fitness.toFixed(1) });
          this.startRace();
        },
      },
    );
  }

  startRace() {
    const key = this._championKey();
    const champGenome =
      this.championsData?.champions?.[key]?.genome || this.engine?.bestEver?.genome || this.customGenome;
    this.raceBodies = [
      new CreatureBody(ensureValidGenome(champGenome), this.terrainId, { taskId: this.taskId }),
      new CreatureBody(ensureValidGenome(this.customGenome), this.terrainId, { taskId: this.taskId }),
    ];
    this.raceWinner = null;
    this.raceTimer = 0;
    this.cameraX = 0;
  }

  async _shareGenomeUrl(genome) {
    const encoded = encodeGenomeToHash(genome);
    const nextHash = `#creature=${encoded}`;
    try {
      window.history.replaceState(null, '', nextHash);
    } catch {
      window.location.hash = nextHash;
    }
    const url = window.location.href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    } catch {
      // Silencioso si el navegador restringe portapapeles sin HTTPS
    }
    this._setStatus('statusSharedCopied');
  }

  _exportGenomeJson() {
    const data = JSON.stringify(roundGenome(this.editor.exportGenome()), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'criatura-evolutiva.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async _importGenomeJson(ev) {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed?.nodes) || parsed.nodes.length < 3 || !Array.isArray(parsed?.links)) {
        throw new Error('invalid');
      }
      const valid = ensureValidGenome(parsed);
      this.customGenome = valid;
      this.editor.loadGenome(valid, { recordHistory: true });
      this._setStatus('statusImportedJson');
    } catch {
      this._setStatus('statusInvalidJson');
    } finally {
      ev.target.value = '';
    }
  }

  setLanguage(lang) {
    this.i18n.setLang(lang);
    document.documentElement.lang = lang;
    document.title = `${this.i18n.t('appTitle')} v2`;
    this.el.btnLang.textContent = lang === 'es' ? 'ES / en' : 'es / EN';
    document.querySelectorAll('[data-i18n]').forEach((n) => {
      const k = n.getAttribute('data-i18n');
      if (k === 'themeDark' || k === 'themeLight') return;
      n.textContent = this.i18n.t(k);
    });
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.el.btnPause.textContent = this.isPaused ? this.i18n.t('btnResume') : this.i18n.t('btnPause');
    this._syncGravityButton();
    this._setStatus(this.statusState.key, this.statusState.vars);
    this._updateMorphReadout(this.liveBodies[0]?.genome);
    this._updateEditorStats();
    this._renderPieceInspector(this.editor.getSelectedInfo());
    this._renderNiches();
    this._updateBrainReadout();
    const leader = this._currentLeaderBody();
    if (leader) {
      this.brainLayout = drawBrainActivations(this.el.brainCanvas, leader, {
        dark: this.theme === 'dark',
        muscLabel: this.i18n.t('brainMusc'),
        hover: this.brainHover,
      });
    }
  }

  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', this.theme);
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.editor.dark = this.theme === 'dark';
    if (this.mode === 'editor') this.editor.draw();
    this._redrawFitness();
  }

  _currentLeaderBody() {
    if (!this.liveBodies.length) return null;
    let leadIdx = 0;
    for (let i = 1; i < this.liveBodies.length; i++) {
      if (this.liveBodies[i].getChallengeMetric() > this.liveBodies[leadIdx].getChallengeMetric()) leadIdx = i;
    }
    return this.liveBodies[leadIdx];
  }

  _startLoop() {
    const finishLine = CHALLENGES.velocidad.goal;
    const fmtSpeed = (v, digits) => {
      const clean = Math.abs(v) < (digits === 2 ? 0.005 : 0.05) ? 0 : v;
      return clean.toFixed(digits);
    };

    const tick = () => {
      if (this.mode === 'editor' && this.editor.testingGravity) {
        this.editor.stepGravityTest(1 / 60);
      } else if (!this.isPaused) {
        if (this.mode === 'evolve' && this.liveBodies.length) {
          for (let s = 0; s < this.speedMult; s++) {
            for (const b of this.liveBodies) b.step(1 / 60);
            this.simTimer += 1 / 60;
          }
          // Solo avanzar automáticamente de generación si NO estamos en archivo/especie ni con Worker activo
          if (this.simTimer >= 11.0) {
            if (this.inspectedGen === null && !this.activeNicheId && !this.workerBusy) {
              this.engine.evolveOneGeneration(7.0);
              this._spawnGenerationBodies();
              this._renderNiches();
              this._redrawFitness();
            } else {
              // Repetir el ciclo del espécimen inspeccionado para verlo de nuevo
              this._spawnGenerationBodies(this.liveBodies[0].genome);
            }
          }

          let leadIdx = 0;
          for (let i = 1; i < this.liveBodies.length; i++) {
            if (this.liveBodies[i].getChallengeMetric() > this.liveBodies[leadIdx].getChallengeMetric()) leadIdx = i;
          }
          const leader = this.liveBodies[leadIdx];
          const com = leader.centerOfMass();
          this.cameraX += (com.x - this.cameraX) * 0.1;

          this.el.mGen.textContent =
            this.inspectedGen !== null ? `${this.inspectedGen} / ${this.engine.generation}` : String(this.engine.generation);
          const liveMetric = leader.getChallengeMetric();
          this.el.mBest.textContent = `${Math.max(this.engine.bestEver.fitness, liveMetric).toFixed(1)} m`;
          this.el.mSpeed.textContent =
            this.taskId === 'salto_alto'
              ? `↑ ${leader.peakHeight.toFixed(2)} m`
              : this.taskId === 'salto_largo'
                ? `↷ ${leader.maxAirborneSpan.toFixed(2)} m`
                : `${fmtSpeed(com.vx, 2)} m/s`;
          this.el.mEff.textContent = `${leader.efficiency.toFixed(1)} m/J`;

          const tag = this.inspectedGen !== null ? `${this.i18n.t('archiveTag')} G${this.inspectedGen}` : this.i18n.t('leaderTag');
          drawTrackScene(this.el.evolveCanvas, {
            bodies: this.liveBodies,
            leaderIdx: leadIdx,
            terrainId: this.terrainId,
            taskId: this.taskId,
            cameraX: this.cameraX,
            dark: this.theme === 'dark',
            leaderTag: tag,
            finishTag: this.i18n.t('finishTag'),
            showVectors: this.showVectors,
            highlightedMuscle: this.brainHover?.layer === 'output' ? this.brainHover.index : -1,
          });
          this.brainLayout = drawBrainActivations(this.el.brainCanvas, leader, {
            dark: this.theme === 'dark',
            muscLabel: this.i18n.t('brainMusc'),
            hover: this.brainHover,
          });
          if (this.brainHover) this._updateBrainReadout();
        } else if (this.mode === 'race' && this.raceBodies.length === 2) {
          if (!this.raceWinner) {
            for (const b of this.raceBodies) b.step(1 / 60);
            this.raceTimer += 1 / 60;
            if (this.taskId === 'velocidad') {
              if (this.raceBodies[0].distance >= finishLine) this.raceWinner = 'champ';
              else if (this.raceBodies[1].distance >= finishLine) this.raceWinner = 'yours';
            } else if (this.raceTimer >= 8.5) {
              const s0 = this.raceBodies[0].getChallengeMetric();
              const s1 = this.raceBodies[1].getChallengeMetric();
              this.raceWinner = s1 > s0 ? 'yours' : 'champ';
            }
          }
          const leadX = Math.max(this.raceBodies[0].centerOfMass().x, this.raceBodies[1].centerOfMass().x);
          this.cameraX += (leadX - this.cameraX) * 0.12;

          drawTrackScene(this.el.raceCanvas, {
            bodies: this.raceBodies,
            terrainId: this.terrainId,
            taskId: this.taskId,
            cameraX: this.cameraX,
            finishX: this.taskId === 'velocidad' ? finishLine : null,
            dark: this.theme === 'dark',
            raceLabels: [this.i18n.t('raceChampTag'), this.i18n.t('raceYoursTag')],
            finishTag: this.i18n.t('finishTag'),
            showVectors: this.showVectors,
          });

          const b0 = this.raceBodies[0];
          const b1 = this.raceBodies[1];
          const val0 =
            this.taskId === 'salto_alto'
              ? `↑${b0.peakHeight.toFixed(2)} m`
              : this.taskId === 'salto_largo'
                ? `↷${b0.maxAirborneSpan.toFixed(2)} m`
                : `${b0.distance.toFixed(1)} m (${fmtSpeed(b0.centerOfMass().vx, 1)} m/s)`;
          const val1 =
            this.taskId === 'salto_alto'
              ? `↑${b1.peakHeight.toFixed(2)} m`
              : this.taskId === 'salto_largo'
                ? `↷${b1.maxAirborneSpan.toFixed(2)} m`
                : `${b1.distance.toFixed(1)} m (${fmtSpeed(b1.centerOfMass().vx, 1)} m/s)`;
          const winName = this.raceWinner === 'champ' ? this.i18n.t('raceChampName') : this.i18n.t('raceYoursName');
          this.el.raceScoreboard.innerHTML =
            `<span><strong>${this.i18n.t('raceChampName')}:</strong> ${val0}</span>` +
            `<span><strong>${this.i18n.t('raceYoursName')}:</strong> ${val1}</span>` +
            (this.raceWinner ? `<span class="race-win">${this.i18n.t('raceWinnerLabel')}: ${winName}</span>` : '');
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__criaturasApp = new CriaturasApp();
});
