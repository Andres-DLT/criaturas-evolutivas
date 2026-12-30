/**
 * Controlador principal de Criaturas Evolutivas v3.5 (Edición Educativa y Visual):
 *  - Modo Guiado vs. Laboratorio completo (revelación progresiva sin perder profundidad)
 *  - Recorrido visual interactivo de 5 experimentos guiados ("Aprende viendo y tocando")
 *  - Comparativa lado a lado Gen 1 (sin entrenar) vs. Campeona en la misma pista
 *  - Diagrama genético visual (Padre A × Padre B -> Hijo Mutado) + botón "+1 gen paso a paso"
 *  - Fichas desplegables "? Explicación" en cada instrumento + cerebro agrupado + Hildebrand legible
 *  - Asistente biomecánico en vivo en el Editor (regla de Maxwell, conectividad, agarre)
 *  - Todo el motor v3 intacto (agua, triatlón, Mano de Dios, filogenia, MAP-Elites y Arena Karl Sims)
 */

import {
  CreatureBody,
  ArenaSimulation,
  stepDynamicCrates,
  terrainHeightAt,
  INPUT_LABELS,
  CHALLENGES,
} from './physics.js';
import {
  EvolutionEngine,
  ArenaCoEvolution,
  NICHE_IDS,
  createGenomeFromTemplate,
  cloneGenome,
  roundGenome,
  ensureValidGenome,
  isGraphConnected,
  describeGenomeDiff,
  encodeGenomeToHash,
  decodeGenomeFromHash,
  PRNG,
} from './evolution.js';
import {
  drawTrackScene,
  drawBrainActivations,
  drawGaitDiagram,
  drawGeneticsRecipe,
  drawMapElitesAtlas,
  drawPhylogenyTree,
  drawFitnessChart,
  drawArenaScene,
  drawEcosystemScene,
  drawLotkaVolterraChart,
} from './renderer.js';
import { ParallelIslandPool } from './worker_pool.js';
import { EcosystemWorld } from './ecosystem.js';
import {
  CreatureBody3D,
  EvolutionEngine3D,
  createGenome3DFromTemplate,
  extrude2DTo3D,
  cloneGenome3D,
  roundGenome3D,
} from './physics3d.js';
import { Scene3DViewer } from './renderer3d.js';
import { CreatureEditor } from './editor.js';
import { createTranslator } from './i18n.js';
import { readUrlState, buildUrlState } from './urlstate.js';

const TOUR_KEY = 'criaturas_tour_v1';

const NICHE_I18N = {
  ligera: 'nicheLigera',
  media: 'nicheMedia',
  compleja: 'nicheCompleja',
  eficiente: 'nicheEficiente',
};

const GAIT_I18N = {
  trote: 'gaitTrote',
  galope: 'gaitGalope',
  salto: 'gaitSalto',
  natacion: 'gaitNatacion',
  oruga: 'gaitOruga',
};

const MUT_BADGE_I18N = {
  crossover: 'mutCrossover',
  brain: 'mutBrain',
  body: 'mutBody',
  freq: 'mutFreq',
  topo_add_node: 'mutAddNode',
  topo_del_node: 'mutDelNode',
  topo_add_muscle: 'mutAddMuscle',
  topo_del_muscle: 'mutDelMuscle',
  topo_link: 'mutLink',
};

const LESSONS = [
  { title: 'l1Title', body: 'l1Body', action: 'l1Action' },
  { title: 'l2Title', body: 'l2Body', action: 'l2Action' },
  { title: 'l3Title', body: 'l3Body', action: 'l3Action' },
  { title: 'l4Title', body: 'l4Body', action: 'l4Action' },
  { title: 'l5Title', body: 'l5Body', action: 'l5Action' },
  { title: 'l6Title', body: 'l6Body', action: 'l6Action' },
];

class CriaturasApp {
  constructor() {
    this.i18n = createTranslator('es');
    this.theme = 'light';
    this.viewMode = 'guided'; // 'guided' | 'lab'
    this.mode = 'evolve'; // 'evolve' | 'editor' | 'race' | 'arena' | 'ecosystem' | 'lab3d'
    this.terrainId = 'llano';
    this.taskId = 'velocidad';
    this.speedMult = 1;
    this.isPaused = false;
    this.mutateTopology = true;
    this.showVectors = true;
    this.plasticityEnabled = true;
    this.hydrostaticEnabled = true;

    // Educativo: 6 lecciones + comparativa Gen 1 vs. Campeona + estado compartible + tour
    this.currentLesson = 0;
    this.completedLessons = new Set();
    this.lessonsVisible = true;
    this.compareGen1 = false;
    this.seed = 2026;
    this._bootstrapping = true;
    this._copyFeedbackActive = false;
    this._copyToastTimer = null;
    this._toastKey = null;
    this._tourStep = 0;
    this._tourOpen = false;

    // Entorno interactivo: gravedad, viento, cajas y Mano de Dios
    this.gravityScale = 1.0;
    this.windX = 0.0;
    this.crates = [];
    this.trackView = null;
    this.trackGrab = null;

    this.championsData = null;
    this.engine = null;
    this.liveBodies = [];
    this.simTimer = 0;
    this.cameraX = 0;

    // Caja de cristal: cerebro, filogenia, curva de fitness, nichos y Atlas 5x5 MAP-Elites
    this.brainLayout = null;
    this.brainHover = null;
    this.fitnessLayout = null;
    this.phyloBoxes = [];
    this.atlasCells = [];
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.activeSpeciesId = null;

    // Criatura esculpida + duelo en pista
    this.customGenome = createGenomeFromTemplate('cuadrupedo', new PRNG(77));
    this.raceBodies = [];
    this.raceWinner = null;
    this.raceTimer = 0;

    // Modo 4: Arena Karl Sims
    this.arenaMode = 'sumo';
    this.arenaMatchType = 'coevolved';
    this.arenaRedGenome = createGenomeFromTemplate('cuadrupedo', new PRNG(101));
    this.arenaBlueGenome = createGenomeFromTemplate('bipedo', new PRNG(202));
    this.arenaSim = null;
    this.arenaView = null;
    this.arenaGrab = null;

    // Modo 5: Ecosistema Vivo
    this.ecoWorld = null;
    this.ecoView = null;
    this.ecoGrab = null;
    this.ecoSpeed = 1;

    // Modo 6: Laboratorio 3D (Three.js)
    this.lab3dTpl = 'cuadrupedo3d';
    this.lab3dGenome = null;
    this.lab3dGen = 0;
    this.lab3dBody = null;
    this.lab3dViewer = null;
    this.lab3dTimer = 0;
    this._pushSign = 1;

    this.statusState = { key: 'statusPopFresh', vars: {} };

    this.worker = null;
    this.islandPool = null;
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
        this.islandPool = new ParallelIslandPool(new URL('./worker.js', import.meta.url));
      }
    } catch {
      this.worker = null;
      this.islandPool = null;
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
      btnViewGuided: id('btn-view-guided'),
      btnViewLab: id('btn-view-lab'),
      btnOpenLab: id('btn-open-lab'),
      terrainSelect: id('terrain-select'),
      taskSelect: id('task-select'),
      btnCopyLink: id('btn-copy-link'),
      copyToast: id('copy-toast'),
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
      helpBtns: Array.from(document.querySelectorAll('.btn-help')),

      lessonStrip: id('lesson-strip'),
      btnToggleLessons: id('btn-toggle-lessons'),
      lessonTabs: Array.from(document.querySelectorAll('.lesson-tab')),
      lessonTitle: id('lesson-title'),
      lessonDesc: id('lesson-desc'),
      btnLessonTry: id('btn-lesson-try'),
      btnLessonNext: id('btn-lesson-next'),

      evolveCanvas: id('evolve-canvas'),
      envBar: id('env-bar'),
      cardGait: id('card-gait'),
      geneticsCanvas: id('genetics-canvas'),
      geneticsBadges: id('genetics-badges'),
      btnStepGen: id('btn-step-gen'),
      btnCompareGen1: id('btn-compare-gen1'),
      brainCanvas: id('brain-canvas'),
      brainReadout: id('brain-readout'),
      btnRestoreMuscles: id('btn-restore-muscles'),
      gaitCanvas: id('gait-canvas'),
      fitnessCanvas: id('fitness-canvas'),
      timelineReadout: id('timeline-readout'),
      btnBackLatest: id('btn-back-latest'),
      nichesGrid: id('niches-grid'),
      atlasCanvas: id('atlas-canvas'),
      atlasReadout: id('atlas-readout'),
      phylogenyCanvas: id('phylogeny-canvas'),
      phylogenyReadout: id('phylogeny-readout'),

      btnPause: id('btn-pause'),
      speedSelect: id('speed-select'),
      btnTurbo10: id('btn-turbo-10'),
      btnTurbo50: id('btn-turbo-50'),
      btnLoadChamp: id('btn-load-champ'),
      btnResetPop: id('btn-reset-pop'),
      chkTopology: id('chk-topology'),
      chkVectors: id('chk-vectors'),
      chkPlasticity: id('chk-plasticity'),
      chkHydrostatic: id('chk-hydrostatic'),
      gravitySelect: id('gravity-select'),
      windSelect: id('wind-select'),
      btnDropCrate: id('btn-drop-crate'),
      btnClearCrates: id('btn-clear-crates'),
      workerProgressWrap: id('worker-progress-wrap'),
      workerProgressText: id('worker-progress-text'),
      workerProgressFill: id('worker-progress-fill'),
      btnCancelWorker: id('btn-cancel-worker'),

      editorCanvas: id('editor-canvas'),
      editorStats: id('editor-stats'),
      editorCoach: id('editor-coach'),
      editorCoachText: id('editor-coach-text'),
      btnAutoBrace: id('btn-auto-brace'),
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

      arenaCanvas: id('arena-canvas'),
      arenaModeSelect: id('arena-mode-select'),
      arenaMatchSelect: id('arena-match-select'),
      btnArenaRestart: id('btn-arena-restart'),
      btnArenaCoevolve: id('btn-arena-coevolve'),
      btnArenaSculpt: id('btn-arena-sculpt'),
      arenaProgressWrap: id('arena-progress-wrap'),
      arenaProgressText: id('arena-progress-text'),
      arenaProgressFill: id('arena-progress-fill'),
      btnCancelArena: id('btn-cancel-arena'),
      arenaScoreboard: id('arena-scoreboard'),

      // Modo 5: Ecosistema Vivo
      ecoCanvas: id('eco-canvas'),
      ecoChartCanvas: id('eco-chart-canvas'),
      btnEcoFood: id('btn-eco-food'),
      btnEcoHerb: id('btn-eco-herb'),
      btnEcoPred: id('btn-eco-pred'),
      btnEcoReset: id('btn-eco-reset'),
      ecoSpeedSelect: id('eco-speed-select'),
      ecoHerbVal: id('eco-herb-val'),
      ecoPredVal: id('eco-pred-val'),
      ecoFoodVal: id('eco-food-val'),
      ecoBirthsVal: id('eco-births-val'),
      ecoDeathsVal: id('eco-deaths-val'),
      ecoMaxgenVal: id('eco-maxgen-val'),

      // Modo 6: Laboratorio 3D
      canvas3dWrap: id('canvas3d-wrap'),
      lab3dTplSelect: id('lab3d-tpl-select'),
      btnPush3d: id('btn-push-3d'),
      btnEvolve3d: id('btn-evolve-3d'),
      btnExtrude2d: id('btn-extrude-2d'),
      btnReset3d: id('btn-reset-3d'),
      btnCam3d: id('btn-cam-3d'),
      lab3dProgressWrap: id('lab3d-progress-wrap'),
      lab3dProgressText: id('lab3d-progress-text'),
      lab3dProgressFill: id('lab3d-progress-fill'),
      btnCancel3d: id('btn-cancel-3d'),
      m3dDist: id('m3d-dist'),
      m3dPitch: id('m3d-pitch'),
      m3dRoll: id('m3d-roll'),
      m3dStab: id('m3d-stab'),
    };
  }

  _bindEvents() {
    // Nivel de interfaz: Guiado vs. Laboratorio
    this.el.btnViewGuided.addEventListener('click', () => this.setViewMode('guided'));
    this.el.btnViewLab.addEventListener('click', () => this.setViewMode('lab'));
    this.el.btnOpenLab.addEventListener('click', () => this.setViewMode('lab'));

    // Fichas educativas "? Explicación"
    this.el.helpBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.help);
        if (!target) return;
        const willOpen = target.hidden;
        target.hidden = !willOpen;
        btn.setAttribute('aria-expanded', String(willOpen));
      });
    });

    // Recorrido de 5 lecciones visuales
    this.el.btnToggleLessons.addEventListener('click', () => {
      this.lessonsVisible = !this.lessonsVisible;
      this.el.lessonStrip.hidden = !this.lessonsVisible;
      this.el.btnToggleLessons.textContent = this.lessonsVisible
        ? this.i18n.t('btnHideLessons')
        : this.i18n.t('btnShowLessons');
    });
    this.el.lessonTabs.forEach((tab) => {
      tab.addEventListener('click', () => this.selectLesson(Number(tab.dataset.lesson)));
    });
    this.el.btnLessonTry.addEventListener('click', () => this.runCurrentLessonAction());
    this.el.btnLessonNext.addEventListener('click', () => {
      this.selectLesson((this.currentLesson + 1) % LESSONS.length);
    });

    this.el.terrainSelect.addEventListener('change', () => {
      this._cancelWorker();
      this.compareGen1 = false;
      this._syncCompareButton();
      this.terrainId = this.el.terrainSelect.value;
      if (this.terrainId === 'estanque' || this.terrainId === 'triatlon' || this.terrainId === 'biomas') {
        this.taskId = 'velocidad';
        this.el.taskSelect.value = 'velocidad';
      }
      this.crates.length = 0;
      this.el.btnClearCrates.hidden = true;
      this.loadChampionForCurrent();
      this._syncUrl();
      if (this.mode === 'race') this.startRace();
    });

    this.el.taskSelect.addEventListener('change', () => {
      this._cancelWorker();
      this.compareGen1 = false;
      this._syncCompareButton();
      this.taskId = this.el.taskSelect.value;
      if (this.taskId !== 'velocidad') {
        this.terrainId = 'llano';
        this.el.terrainSelect.value = 'llano';
      }
      this.crates.length = 0;
      this.el.btnClearCrates.hidden = true;
      this.loadChampionForCurrent();
      this._syncUrl();
      if (this.mode === 'race') this.startRace();
    });

    this.el.btnCopyLink?.addEventListener('click', () => this._copyStateUrl());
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
    this.el.btnCompareGen1.addEventListener('click', () => this.toggleCompareGen1());
    this.el.btnStepGen.addEventListener('click', () => this.stepOneGenerationVisual());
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
    this.el.chkPlasticity.addEventListener('change', () => {
      this.plasticityEnabled = this.el.chkPlasticity.checked;
      if (!this.plasticityEnabled) {
        for (const b of this.liveBodies) {
          b.deltaW2.fill(0);
          b.plasticityNorm = 0;
        }
      }
    });
    this.el.chkHydrostatic.addEventListener('change', () => {
      this.hydrostaticEnabled = this.el.chkHydrostatic.checked;
    });
    this.el.gravitySelect.addEventListener('change', () => {
      this.gravityScale = Number(this.el.gravitySelect.value);
    });
    this.el.windSelect.addEventListener('change', () => {
      this.windX = Number(this.el.windSelect.value);
    });
    this.el.btnDropCrate.addEventListener('click', () => this._dropCrateInFront());
    this.el.btnClearCrates.addEventListener('click', () => {
      this.crates.length = 0;
      this.el.btnClearCrates.hidden = true;
    });

    this.el.btnTurbo10.addEventListener('click', () => this.runTurboGenerations(10));
    this.el.btnTurbo50.addEventListener('click', () => this.runTurboGenerations(50));
    this.el.btnLoadChamp.addEventListener('click', () => {
      this._cancelWorker();
      this.compareGen1 = false;
      this._syncCompareButton();
      this.loadChampionForCurrent();
    });
    this.el.btnResetPop.addEventListener('click', () => {
      this._cancelWorker();
      this.compareGen1 = false;
      this._syncCompareButton();
      this.resetFreshPopulation(true);
    });
    this.el.btnCancelWorker.addEventListener('click', () => this._cancelWorker());
    this.el.btnCancelRaceTrain.addEventListener('click', () => this._cancelWorker());
    this.el.btnCancelArena.addEventListener('click', () => this._cancelWorker());
    this.el.btnCancel3d.addEventListener('click', () => this._cancelWorker());

    // Mano de Dios en pista
    this.el.evolveCanvas.addEventListener('pointerdown', (ev) => {
      const leader = this._currentLeaderBody();
      if (!this.trackView || !leader) return;
      const { wx, wy } = this.trackView.toWorld(ev.clientX, ev.clientY);
      let best = -1;
      let bestD = 1.25;
      leader.nodes.forEach((pt, idx) => {
        const d = Math.hypot(pt.x - wx, pt.y - wy);
        if (d < bestD) {
          bestD = d;
          best = idx;
        }
      });
      if (best >= 0) this.trackGrab = { nodeIdx: best, wx, wy };
    });
    window.addEventListener('pointermove', (ev) => {
      if (this.trackGrab && this.trackView) {
        const { wx, wy } = this.trackView.toWorld(ev.clientX, ev.clientY);
        this.trackGrab.wx = wx;
        this.trackGrab.wy = Math.max(terrainHeightAt(this.terrainId, wx, this.taskId) + 0.15, wy);
      }
      if (this.arenaGrab && this.arenaView) {
        const { wx, wy } = this.arenaView.toWorld(ev.clientX, ev.clientY);
        this.arenaGrab.wx = wx;
        this.arenaGrab.wy = wy;
      }
      if (this.ecoGrab && this.ecoView) {
        const { wx, wy } = this.ecoView.toWorld(ev.clientX, ev.clientY);
        this.ecoGrab.wx = wx;
        this.ecoGrab.wy = Math.max(0.15, wy);
      }
    });
    window.addEventListener('pointerup', () => {
      this.trackGrab = null;
      this.arenaGrab = null;
      this.ecoGrab = null;
    });

    // Cerebro caja de cristal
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

    this.el.atlasCanvas.addEventListener('click', (ev) => this._onAtlasClick(ev));
    this.el.phylogenyCanvas.addEventListener('click', (ev) => this._onPhylogenyClick(ev));
    this.el.fitnessCanvas.addEventListener('click', (ev) => this._onFitnessChartClick(ev));
    this.el.btnBackLatest.addEventListener('click', () => this._exitArchiveMode());

    // Modo 2: Editor + Asistente biomecánico
    this.el.btnAutoBrace.addEventListener('click', () => this.editor.autoBraceTriangles());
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
      if (this.editor.testingGravity) this.editor.stopGravityTest();
      else this.editor.startGravityTest(this.i18n.t('gravityLabel'));
      this._syncGravityButton();
    });
    this.el.btnImportLeader.addEventListener('click', () => {
      const g = this._currentLeaderBody()?.genome || this.engine?.bestEver?.genome;
      if (g) {
        this.editor.loadGenome(g, { recordHistory: true });
        this._syncGravityButton();
      }
    });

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
      if (info?.type === 'link') this.editor.updateSelected({ isMuscle: !info.item.isMuscle });
    });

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

    // Modo 3: Duelo en pista
    this.el.btnRematch.addEventListener('click', () => this.startRace());
    this.el.btnTrainMore.addEventListener('click', () => this.trainCustomAndRace(true, 25));
    this.el.btnBackSculpt.addEventListener('click', () => this.switchMode('editor'));

    // Modo 4: Arena Karl Sims
    this.el.arenaModeSelect.addEventListener('change', () => {
      this.arenaMode = this.el.arenaModeSelect.value;
      this.startArena();
    });
    this.el.arenaMatchSelect.addEventListener('change', () => {
      this.arenaMatchType = this.el.arenaMatchSelect.value;
      this.startArena();
    });
    this.el.btnArenaRestart.addEventListener('click', () => this.startArena());
    this.el.btnArenaCoevolve.addEventListener('click', () => this.runArenaCoEvolution(12));
    this.el.btnArenaSculpt.addEventListener('click', () => this.switchMode('editor'));

    this.el.arenaCanvas.addEventListener('pointerdown', (ev) => {
      if (!this.arenaView || !this.arenaSim) return;
      const { wx, wy } = this.arenaView.toWorld(ev.clientX, ev.clientY);
      if (this.arenaSim.ball && Math.hypot(this.arenaSim.ball.x - wx, this.arenaSim.ball.y - wy) < 0.85) {
        this.arenaGrab = { side: 'ball', nodeIdx: 0, wx, wy };
        return;
      }
      let best = null;
      let bestD = 1.1;
      this.arenaSim.left.nodes.forEach((pt, idx) => {
        const d = Math.hypot(pt.x - wx, pt.y - wy);
        if (d < bestD) {
          bestD = d;
          best = { side: 'left', nodeIdx: idx, wx, wy };
        }
      });
      this.arenaSim.right.nodes.forEach((pt, idx) => {
        const d = Math.hypot(pt.x - wx, pt.y - wy);
        if (d < bestD) {
          bestD = d;
          best = { side: 'right', nodeIdx: idx, wx, wy };
        }
      });
      if (best) this.arenaGrab = best;
    });

    // Modo 5: Ecosistema Vivo
    this.el.btnEcoFood.addEventListener('click', () => {
      this._ensureEcosystem();
      for (let i = 0; i < 3; i++) {
        this.ecoWorld.dropFoodAt((Math.random() * 2 - 1) * 10.5, 36);
      }
    });
    this.el.btnEcoHerb.addEventListener('click', () => {
      this._ensureEcosystem();
      this.ecoWorld.spawnOrganism('herbivore', null, null, Math.max(1, this.ecoWorld.maxGen));
    });
    this.el.btnEcoPred.addEventListener('click', () => {
      this._ensureEcosystem();
      this.ecoWorld.spawnOrganism('predator', null, null, Math.max(1, this.ecoWorld.maxGen));
    });
    this.el.btnEcoReset.addEventListener('click', () => {
      this._ensureEcosystem();
      this.ecoWorld.reset();
    });
    this.el.ecoSpeedSelect.addEventListener('change', () => {
      this.ecoSpeed = Number(this.el.ecoSpeedSelect.value) || 1;
    });
    this.el.ecoCanvas.addEventListener('pointerdown', (ev) => {
      if (!this.ecoView || !this.ecoWorld) return;
      const { wx, wy } = this.ecoView.toWorld(ev.clientX, ev.clientY);
      let hit = null;
      let bestD = 0.95;
      for (const org of this.ecoWorld.organisms) {
        org.body.nodes.forEach((pt, idx) => {
          const d = Math.hypot(pt.x - wx, pt.y - wy);
          if (d < bestD) {
            bestD = d;
            hit = { orgId: org.id, nodeIdx: idx, wx, wy };
          }
        });
      }
      if (hit) this.ecoGrab = hit;
      else this.ecoWorld.dropFoodAt(wx, 36);
    });

    // Modo 6: Laboratorio 3D
    this.el.lab3dTplSelect.addEventListener('change', () => {
      this._cancelWorker();
      const val = this.el.lab3dTplSelect.value;
      if (val === 'extruded2d') return;
      const extOpt = this.el.lab3dTplSelect.querySelector('option[value="extruded2d"]');
      if (extOpt) extOpt.hidden = true;
      this.lab3dTpl = val;
      this.load3DChampion(this.lab3dTpl);
    });
    this.el.btnPush3d.addEventListener('click', () => {
      if (!this.lab3dBody) return;
      this._pushSign = -this._pushSign;
      this.lab3dBody.applyLateralPush(4.5 * this._pushSign);
      this._setStatus('status3dPushed');
    });
    this.el.btnExtrude2d.addEventListener('click', () => {
      this._cancelWorker();
      const g2d = this.editor.exportGenome(Date.now() & 0xffff);
      this.lab3dGenome = extrude2DTo3D(g2d, new PRNG(Date.now() & 0xffff));
      this.lab3dGen = 0;
      const extOpt = this.el.lab3dTplSelect.querySelector('option[value="extruded2d"]');
      if (extOpt) extOpt.hidden = false;
      this.el.lab3dTplSelect.value = 'extruded2d';
      this.start3DRun();
      this._setStatus('status3dExtruded', { n: this.lab3dGenome.nodes.length });
    });
    this.el.btnEvolve3d.addEventListener('click', () => this.run3DEvolution(10));
    this.el.btnReset3d.addEventListener('click', () => this.start3DRun());
    this.el.btnCam3d.addEventListener('click', () => this.lab3dViewer?.resetCamera());

    window.addEventListener('resize', () => {
      if (this.mode === 'lab3d') this.lab3dViewer?.resize();
    });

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

  _syncUrl() {
    if (this._bootstrapping || !this.el || !this.i18n) return;
    const q = buildUrlState({
      view: this.viewMode,
      lang: this.i18n.lang,
      lesson: this.currentLesson,
      seed: this.seed,
      mode: this.mode,
      terrain: this.terrainId,
    });
    const hash = window.location.hash.startsWith('#creature=') ? window.location.hash : '';
    try {
      history.replaceState(null, '', q + hash);
    } catch {
      /* file:// */
    }
  }

  async _copyTextToClipboard(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below when clipboard API is unavailable or denied
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  }

  _showCopyFeedback(toastKey, statusKey) {
    this._toastKey = toastKey;
    this._copyFeedbackActive = true;
    if (this.el.btnCopyLink) {
      this.el.btnCopyLink.textContent = this.i18n.t('btnLinkCopied');
      this.el.btnCopyLink.classList.add('is-copied');
    }
    if (this.el.copyToast) {
      this.el.copyToast.textContent = this.i18n.t(toastKey);
      this.el.copyToast.hidden = false;
    }
    if (statusKey) this._setStatus(statusKey);
    clearTimeout(this._copyToastTimer);
    this._copyToastTimer = setTimeout(() => {
      this._copyFeedbackActive = false;
      this._toastKey = null;
      if (this.el.btnCopyLink) {
        this.el.btnCopyLink.textContent = this.i18n.t('btnCopyLink');
        this.el.btnCopyLink.classList.remove('is-copied');
      }
      if (this.el.copyToast) {
        this.el.copyToast.hidden = true;
      }
    }, 2400);
  }

  async _copyStateUrl() {
    this._syncUrl();
    await this._copyTextToClipboard(window.location.href);
    this._showCopyFeedback('toastLinkCopied', 'statusLinkCopied');
  }

  _renderTourStep() {
    const box = document.getElementById('tour');
    if (!box) return;
    const step = this._tourStep;
    box.setAttribute('aria-labelledby', `tour-t-${step}`);
    box.querySelectorAll('[data-tour-step]').forEach((n) => {
      n.hidden = Number(n.dataset.tourStep) !== step;
    });
    box.querySelectorAll('[data-tour-dot]').forEach((d) => {
      d.classList.toggle('is-active', Number(d.dataset.tourDot) === step);
    });
    const countEl = box.querySelector('#tour-count');
    if (countEl) countEl.textContent = `${step + 1} / 3`;
    const prevEl = box.querySelector('#tour-prev');
    if (prevEl) {
      prevEl.hidden = step === 0;
      prevEl.textContent = this.i18n.t('tourPrev');
    }
    const skipEl = box.querySelector('#tour-skip');
    if (skipEl) skipEl.textContent = this.i18n.t('tourSkip');
    const nextEl = box.querySelector('#tour-next');
    if (nextEl) nextEl.textContent = this.i18n.t(step === 2 ? 'tourDone' : 'tourNext');
  }

  _initTour() {
    let done = false;
    try {
      done = localStorage.getItem(TOUR_KEY) === '1';
    } catch {
      /* ignore */
    }
    if (done) return;
    const box = document.getElementById('tour');
    if (!box) return;
    this._tourStep = 0;
    this._tourOpen = true;

    const close = () => {
      this._tourOpen = false;
      box.hidden = true;
      try {
        localStorage.setItem(TOUR_KEY, '1');
      } catch {
        /* ignore */
      }
      document.removeEventListener('keydown', onKey);
    };
    const next = () => {
      if (this._tourStep >= 2) close();
      else {
        this._tourStep += 1;
        this._renderTourStep();
      }
    };
    const prev = () => {
      if (this._tourStep > 0) {
        this._tourStep -= 1;
        this._renderTourStep();
      }
    };
    const onKey = (e) => {
      if (!this._tourOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (box.contains(document.activeElement)) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          next();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          prev();
        }
      }
    };

    box.querySelector('#tour-next')?.addEventListener('click', next);
    box.querySelector('#tour-prev')?.addEventListener('click', prev);
    box.querySelector('#tour-skip')?.addEventListener('click', close);
    box.querySelector('#tour-close')?.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    box.hidden = false;
    this._renderTourStep();
    box.querySelector('#tour-next')?.focus();
  }

  setViewMode(nextMode) {
    this.viewMode = nextMode === 'lab' ? 'lab' : 'guided';
    document.body.dataset.view = this.viewMode;
    document.title = `${this.i18n.t('appTitle')} — ${this.i18n.t(this.viewMode === 'lab' ? 'viewLab' : 'viewGuided')}`;
    this._syncUrl();
    this.el.btnViewGuided.classList.toggle('is-active', this.viewMode === 'guided');
    this.el.btnViewLab.classList.toggle('is-active', this.viewMode === 'lab');
    if (this.viewMode === 'lab') {
      this.el.envBar.classList.remove('is-lesson-open');
      this.el.cardGait.classList.remove('is-lesson-open');
      this._redrawAtlas();
      this._redrawPhylogeny();
    }
    this._redrawGenetics();
    this._redrawFitness();
  }

  selectLesson(idx) {
    this.currentLesson = ((idx % LESSONS.length) + LESSONS.length) % LESSONS.length;
    const spec = LESSONS[this.currentLesson];
    this._syncUrl();
    this.el.lessonTabs.forEach((t, i) => {
      t.classList.toggle('is-active', i === this.currentLesson);
      t.setAttribute('aria-pressed', String(i === this.currentLesson));
      t.classList.toggle('is-done', this.completedLessons.has(i));
    });
    if (this.currentLesson !== 0) this.el.envBar.classList.remove('is-lesson-open');
    if (this.currentLesson !== 3) this.el.cardGait.classList.remove('is-lesson-open');
    this.el.lessonTitle.textContent = this.i18n.t(spec.title);
    this.el.lessonDesc.textContent = this.i18n.t(spec.body);
    this.el.btnLessonTry.textContent = this.i18n.t(spec.action);
  }

  runCurrentLessonAction() {
    this.completedLessons.add(this.currentLesson);
    this.el.lessonTabs[this.currentLesson]?.classList.add('is-done');

    if (this.currentLesson === 0) {
      // Lección 1: Músculos y agarre — cambiar a gravedad Luna para ver por qué la tracción depende de la gravedad
      this.switchMode('evolve');
      this.compareGen1 = false;
      this._syncCompareButton();
      if (this.terrainId !== 'llano') {
        this.terrainId = 'llano';
        this.el.terrainSelect.value = 'llano';
        this.loadChampionForCurrent();
      }
      this.el.envBar.classList.add('is-lesson-open');
      this.gravityScale = this.gravityScale < 0.5 ? 1.0 : 0.16;
      this.el.gravitySelect.value = String(this.gravityScale);
    } else if (this.currentLesson === 1) {
      // Lección 2: Cerebro y plasticidad Hebbiana — pasar a obstáculos y paralizar M1 en vivo
      this.switchMode('evolve');
      this.compareGen1 = false;
      this._syncCompareButton();
      this.gravityScale = 1.0;
      this.el.gravitySelect.value = '1';
      if (this.terrainId !== 'obstaculos') {
        this.terrainId = 'obstaculos';
        this.el.terrainSelect.value = 'obstaculos';
        this.loadChampionForCurrent();
      }
      const leader = this._currentLeaderBody();
      if (leader) {
        leader.toggleMuscleAblation(0);
        this.el.btnRestoreMuscles.hidden = leader.disabledMuscles.size === 0;
        this._updateBrainReadout();
      }
    } else if (this.currentLesson === 2) {
      // Lección 3: Selección natural — comparar Gen 1 vs. Campeona lado a lado
      this.switchMode('evolve');
      this.gravityScale = 1.0;
      this.el.gravitySelect.value = '1';
      if (this.terrainId !== 'llano') {
        this.terrainId = 'llano';
        this.el.terrainSelect.value = 'llano';
        this.loadChampionForCurrent();
      }
      this.compareGen1 = true;
      this._syncCompareButton();
      this._spawnCompareBodies();
    } else if (this.currentLesson === 3) {
      // Lección 4: Tierra vs. Agua — Triatlón Anfibio + Diagrama Hildebrand visible
      this.switchMode('evolve');
      this.compareGen1 = false;
      this._syncCompareButton();
      this.gravityScale = 1.0;
      this.el.gravitySelect.value = '1';
      this.terrainId = 'triatlon';
      this.el.terrainSelect.value = 'triatlon';
      this.el.cardGait.classList.add('is-lesson-open');
      this.loadChampionForCurrent();
    } else if (this.currentLesson === 4) {
      // Lección 5: Arena Karl Sims
      this.switchMode('arena');
      this.arenaMode = 'sumo';
      this.el.arenaModeSelect.value = 'sumo';
      this.startArena();
    } else if (this.currentLesson === 5) {
      // Lección 6: Laboratorio 3D
      this.switchMode('lab3d');
    }
  }

  _syncCompareButton() {
    this.el.btnCompareGen1.textContent = this.compareGen1
      ? this.i18n.t('btnCompareStop')
      : this.i18n.t('btnCompareGen1');
    this.el.btnCompareGen1.classList.toggle('is-active', this.compareGen1);
  }

  toggleCompareGen1() {
    this.compareGen1 = !this.compareGen1;
    this._syncCompareButton();
    if (this.compareGen1) {
      this._spawnCompareBodies();
    } else {
      this._spawnGenerationBodies();
      this._setStatus('statusGenRecord', { g: this.engine.generation, d: this.engine.bestEver.fitness.toFixed(1) });
    }
  }

  _spawnCompareBodies() {
    if (!this.engine) return;
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.el.btnBackLatest.hidden = true;
    const gen1Genome =
      this.engine.snapshots?.[0]?.genome || createGenomeFromTemplate(this.terrainId === 'estanque' ? 'oruga' : 'cuadrupedo', new PRNG(1));
    const champGenome = this.engine.bestEver.genome;
    this.liveBodies = [
      new CreatureBody(ensureValidGenome(gen1Genome), this.terrainId, { taskId: this.taskId }),
      new CreatureBody(ensureValidGenome(champGenome), this.terrainId, { taskId: this.taskId }),
    ];
    this.simTimer = 0;
    this.cameraX = 0;
    this.el.btnRestoreMuscles.hidden = true;
    this._updateMorphReadout(champGenome);
    this._setStatus('statusCompareOn', { g: this.engine.generation });
  }

  stepOneGenerationVisual() {
    if (!this.engine || this.workerBusy) return;
    this.compareGen1 = false;
    this._syncCompareButton();
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.el.btnBackLatest.hidden = true;
    this.engine.evolveOneGeneration(6.5);
    this.activeSpeciesId = this.engine.phylogeny[this.engine.phylogeny.length - 1]?.id ?? null;
    this._spawnGenerationBodies();
    this._renderNiches();
    this._redrawAtlas();
    this._redrawGenetics();
    this._redrawPhylogeny();
    this._redrawFitness();
    this._setStatus('statusGenRecord', { g: this.engine.generation, d: this.engine.bestEver.fitness.toFixed(1) });
  }

  async _bootstrap() {
    this._bootstrapping = true;
    try {
      const res = await fetch('data/champions.json');
      if (res.ok) this.championsData = await res.json();
    } catch {
      this.championsData = null;
    }

    if (this.championsData?.arena) {
      if (this.championsData.arena.red) this.arenaRedGenome = ensureValidGenome(this.championsData.arena.red);
      if (this.championsData.arena.blue) this.arenaBlueGenome = ensureValidGenome(this.championsData.arena.blue);
    }

    const hashMatch = window.location.hash.match(/creature=([A-Za-z0-9_-]+)/);
    let loadedFromHash = false;
    if (hashMatch) {
      const decoded = decodeGenomeFromHash(hashMatch[1]);
      if (decoded) {
        this.customGenome = decoded;
        loadedFromHash = true;
      }
    }

    const url = readUrlState(window.location.search, window.location.hash);
    if (url.seed != null) this.seed = url.seed;
    if (url.lang) this.i18n.setLang(url.lang);
    if (url.terrain) {
      this.terrainId = url.terrain;
      this.el.terrainSelect.value = url.terrain;
    }
    this.setViewMode(url.view ?? 'guided');
    this.selectLesson(url.lesson ?? 0);
    this.loadChampionForCurrent();
    this.editor.loadGenome(this.customGenome);
    this.startArena();
    if (loadedFromHash) {
      this._setStatus('statusSharedLoaded');
      this.switchMode('editor');
    } else if (url.mode && url.mode !== 'evolve') {
      this.switchMode(url.mode);
    }
    this.setLanguage(this.i18n.lang);
    this._bootstrapping = false;
    this._startLoop();
    this._initTour();
    this._syncUrl();
  }

  _dropCrateInFront() {
    const leader = this._currentLeaderBody();
    const comX = leader ? leader.centerOfMass().x : this.cameraX;
    const dropX = comX + 2.6;
    const baseG = terrainHeightAt(this.terrainId, dropX, this.taskId);
    this.crates.push({
      x: dropX,
      y: Math.max(baseG + 2.4, 2.2),
      vx: -0.6,
      vy: 0,
      r: 0.34,
      mass: 2.2,
    });
    if (this.crates.length > 8) this.crates.shift();
    this.el.btnClearCrates.hidden = false;
  }

  _ensureEngineLastBirth() {
    if (!this.engine || this.engine.lastBirth) return;
    const champ = this.engine.bestEver.genome;
    const altNiche = Object.values(this.engine.niches || {}).find((n) => n?.genome);
    const parentB = altNiche?.genome || this.engine.snapshots?.[Math.max(0, this.engine.snapshots.length - 2)]?.genome || champ;
    const diff = describeGenomeDiff(parentB, champ, true);
    this.engine.lastBirth = {
      gen: Math.max(1, this.engine.generation - 1),
      parentA: roundGenome(champ),
      fitA: Number(this.engine.bestEver.fitness.toFixed(1)),
      parentB: roundGenome(parentB),
      fitB: Number((altNiche?.fitness ?? this.engine.bestEver.fitness * 0.86).toFixed(1)),
      child: roundGenome(champ),
      tags: diff.tags,
      changedNodeIdx: diff.changedNodeIdx,
      changedLinkIdx: diff.changedLinkIdx,
    };
  }

  _redrawGenetics() {
    if (!this.engine) return;
    this._ensureEngineLastBirth();
    const birth = this.engine.lastBirth;
    drawGeneticsRecipe(this.el.geneticsCanvas, birth, {
      dark: this.theme === 'dark',
      labels: {
        parentA: this.i18n.t('genParentA'),
        parentB: this.i18n.t('genParentB'),
        child: this.i18n.t('genChild'),
        cross: this.i18n.t('genCross'),
        mutate: this.i18n.t('genMutate'),
      },
    });
    const row = this.el.geneticsBadges;
    row.innerHTML = '';
    if (birth?.tags?.length) {
      for (const tag of birth.tags) {
        const key = MUT_BADGE_I18N[tag];
        if (!key) continue;
        const span = document.createElement('span');
        span.className = 'mut-badge' + (tag.startsWith('topo_') ? ' is-highlight' : '');
        span.textContent = this.i18n.t(key);
        row.appendChild(span);
      }
    }
  }

  loadChampionForCurrent() {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.activeSpeciesId = null;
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
        seed: this.seed ?? 2026,
        initialGeneration: champ.generations,
        initialHistory: champ.history || [],
        initialSnapshots:
          champ.snapshots || [{ gen: champ.generations, fitness: champ.fitness, bestEver: champ.fitness, genome: champ.genome }],
        initialNiches: champ.niches || {},
        initialAtlas: champ.atlasGrid || {},
        initialPhylogeny: champ.phylogeny || null,
        initialLastBirth: champ.lastBirth || null,
      });
      // Si un preset anterior no tenía atlasGrid poblado, sembrarlo desde sus nichos
      if (Object.keys(this.engine.atlasGrid).length === 0 && champ.niches) {
        for (const item of Object.values(champ.niches)) {
          if (item?.genome) {
            this.engine._updateAtlas({
              genome: item.genome,
              fitness: item.fitness ?? 0,
              metric: item.metric ?? item.fitness ?? 0,
              efficiency: item.efficiency ?? 2,
              gait: item.gait || 'trote',
            });
          }
        }
      }
      this.engine.bestEver = {
        genome: ensureValidGenome(champ.genome),
        fitness: champ.fitness,
        efficiency: champ.efficiency ?? 0,
        metric: champ.metric ?? champ.fitness,
        gait: champ.gait ?? 'trote',
      };
      this.activeSpeciesId = this.engine.phylogeny[this.engine.phylogeny.length - 1]?.id ?? null;
      this._setStatus('statusChampLoaded', { d: champ.fitness.toFixed(1) });
    } else {
      this.resetFreshPopulation();
      return;
    }
    this._spawnGenerationBodies();
    this._renderNiches();
    this._redrawAtlas();
    this._redrawGenetics();
    this._redrawPhylogeny();
    this._redrawFitness();
  }

  resetFreshPopulation(freshSeed = false) {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.activeSpeciesId = null;
    this.el.btnBackLatest.hidden = true;
    if (freshSeed || this.seed == null) {
      this.seed = 42 + Math.floor(Math.random() * 9999);
    }
    const tpl =
      this.terrainId === 'estanque'
        ? 'oruga'
        : this.taskId === 'salto_alto'
          ? 'saltador'
          : 'cuadrupedo';
    this.engine = new EvolutionEngine({
      populationSize: 18,
      terrainId: this.terrainId,
      taskId: this.taskId,
      templateId: tpl,
      mutateBody: true,
      mutateTopology: this.mutateTopology,
      seed: this.seed,
    });
    this.engine.evolveOneGeneration(6.5);
    this.activeSpeciesId = this.engine.phylogeny[0]?.id ?? null;
    this._spawnGenerationBodies();
    this._renderNiches();
    this._redrawAtlas();
    this._redrawGenetics();
    this._redrawPhylogeny();
    this._redrawFitness();
    this._setStatus('statusPopFresh');
    this._syncUrl();
  }

  _spawnGenerationBodies(singleGenome = null) {
    this.trackGrab = null;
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

  _redrawAtlas() {
    if (!this.engine || !this.el.atlasCanvas) return;
    this.atlasCells = drawMapElitesAtlas(this.el.atlasCanvas, this.engine.atlasGrid, {
      dark: this.theme === 'dark',
      activeKey: this.activeAtlasKey,
      xTitle: this.i18n.t('atlasXTitle'),
      yTitle: this.i18n.t('atlasYTitle'),
    });
  }

  _onAtlasClick(ev) {
    if (!this.atlasCells.length) return;
    const rect = this.el.atlasCanvas.getBoundingClientRect();
    const W = this.atlasCells[0].W;
    const H = this.atlasCells[0].H;
    const sx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const sy = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * H;

    const hit = this.atlasCells.find((c) => sx >= c.x && sx <= c.x + c.w && sy >= c.y && sy <= c.y + c.h);
    if (!hit) return;

    this.compareGen1 = false;
    this._syncCompareButton();
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = hit.key;
    this.el.btnBackLatest.hidden = false;
    this._spawnGenerationBodies(hit.cell.genome);
    this._setStatus('statusAtlasLoaded', {
      c: hit.cell.nodes,
      e: (hit.cell.efficiency ?? 0).toFixed(1),
      d: hit.cell.fitness.toFixed(1),
    });
    this._renderNiches();
    this._redrawAtlas();
  }

  _redrawPhylogeny() {
    if (!this.engine) return;
    this.phyloBoxes = drawPhylogenyTree(this.el.phylogenyCanvas, this.engine.phylogeny, {
      dark: this.theme === 'dark',
      activeSpId: this.activeSpeciesId,
    });
  }

  _onPhylogenyClick(ev) {
    if (!this.phyloBoxes.length) return;
    const rect = this.el.phylogenyCanvas.getBoundingClientRect();
    const W = this.phyloBoxes[0].W;
    const H = this.phyloBoxes[0].H;
    const sx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const sy = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * H;

    let hit = null;
    let bestD = Infinity;
    for (const box of this.phyloBoxes) {
      const d = Math.hypot(box.x - sx, box.y - sy);
      if (d <= box.r * 1.25 && d < bestD) {
        bestD = d;
        hit = box.species;
      }
    }
    if (!hit) return;

    this.compareGen1 = false;
    this._syncCompareButton();
    this.activeSpeciesId = hit.id;
    this.inspectedGen = hit.gen;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.el.btnBackLatest.hidden = false;
    this._spawnGenerationBodies(hit.genome);
    this._setStatus('statusPhyloLoaded', { sig: hit.sig, g: hit.gen, d: hit.fitness.toFixed(1) });
    this._renderNiches();
    this._redrawAtlas();
    this._redrawPhylogeny();
    this._redrawFitness();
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
          this.compareGen1 = false;
          this._syncCompareButton();
          this.inspectedGen = null;
          this.activeAtlasKey = null;
          this.el.btnBackLatest.hidden = true;
          this.activeNicheId = nicheId;
          this._spawnGenerationBodies(item.genome);
          this._setStatus('statusNicheLoaded', { name: title, d: item.fitness.toFixed(1) });
          this._renderNiches();
          this._redrawAtlas();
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
      const lk = leader.links[leader.muscleIndices[idx]];
      const fatPct = Math.round((lk?.fatigue ?? 0) * 100);
      const tpl = this.i18n.t(off ? 'brainMuscleStateOff' : 'brainMuscleStateOn');
      this.el.brainReadout.textContent = tpl
        .replace('{n}', String(idx + 1))
        .replace('{v}', val)
        .replace('{f}', String(fatPct));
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
        .replace('{n}', String(leader.disabledMuscles.size))
        .replace('{p}', (leader.plasticityNorm || 0).toFixed(2));
    } else {
      const hint = this.i18n.t('brainHint');
      const pn = leader.plasticityNorm || 0;
      this.el.brainReadout.textContent = this.plasticityEnabled && pn > 0.01 ? `${hint} (|Δw|=${pn.toFixed(2)})` : hint;
    }
  }

  _onFitnessChartClick(ev) {
    if (!this.fitnessLayout || !this.engine?.snapshots?.length) return;
    const rect = this.el.fitnessCanvas.getBoundingClientRect();
    const sx = ((ev.clientX - rect.left) / rect.width) * this.fitnessLayout.W;
    const { padL, pw, minGen, maxGen } = this.fitnessLayout;
    const ratio = Math.max(0, Math.min(1, (sx - padL) / Math.max(1, pw)));
    const targetGen = minGen + ratio * (maxGen - minGen);

    const snap = this.engine.snapshots.reduce((best, cur) =>
      Math.abs(cur.gen - targetGen) < Math.abs(best.gen - targetGen) ? cur : best,
    );
    if (!snap) return;

    this.compareGen1 = false;
    this._syncCompareButton();
    this.inspectedGen = snap.gen;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.el.btnBackLatest.hidden = false;
    this._spawnGenerationBodies(snap.genome);
    this._setStatus('statusArchive', { g: snap.gen, d: snap.fitness.toFixed(1) });
    this.el.timelineReadout.textContent = `Gen ${snap.gen} · ${snap.fitness.toFixed(1)} m`;
    this._renderNiches();
    this._redrawAtlas();
    this._redrawFitness();
  }

  _exitArchiveMode() {
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.activeSpeciesId = this.engine?.phylogeny?.[this.engine.phylogeny.length - 1]?.id ?? null;
    this.el.btnBackLatest.hidden = true;
    this.el.timelineReadout.textContent = this.i18n.t('fitnessHint');
    this._spawnGenerationBodies();
    this._setStatus('statusGenRecord', { g: this.engine.generation, d: this.engine.bestEver.fitness.toFixed(1) });
    this._renderNiches();
    this._redrawAtlas();
    this._redrawPhylogeny();
    this._redrawFitness();
  }

  _cancelWorker() {
    this._workerReqId += 1;
    this._fallbackCancel = true;
    this.workerBusy = false;
    if (this.worker) this.worker.postMessage({ type: 'cancel' });
    if (this.islandPool) this.islandPool.cancel();
    this.el.workerProgressWrap.hidden = true;
    this.el.raceProgressWrap.hidden = true;
    this.el.arenaProgressWrap.hidden = true;
    this.el.lab3dProgressWrap.hidden = true;
  }

  _runWorkerBatch(payload, { progressWrap = null, progressFill = null, onProgress, onDone }) {
    this._cancelWorker();
    if (progressWrap) progressWrap.hidden = false;
    if (progressFill) progressFill.style.width = '0%';
    const requestId = ++this._workerReqId;
    this.workerBusy = true;
    this._fallbackCancel = false;

    if (this.worker) {
      this.worker.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.requestId !== requestId) return;
        if (msg.type === 'progress' || msg.type === 'arenaProgress' || msg.type === 'progress3D') {
          onProgress?.(msg);
        } else if (msg.type === 'done' || msg.type === 'arenaDone' || msg.type === 'done3D') {
          this.workerBusy = false;
          onDone?.(msg);
        }
      };
      this.worker.postMessage({ requestId, ...payload });
      return;
    }

    if (payload.type === 'evolve3DBatch') {
      const eng3d = new EvolutionEngine3D({
        populationSize: payload.populationSize,
        templateId: payload.templateId,
        seed: payload.seed,
        baseGenome: payload.baseGenome,
        initialGeneration: payload.initialGeneration,
        mutateBody: payload.mutateBody,
      });
      let done = 0;
      const step3d = () => {
        if (this._fallbackCancel || requestId !== this._workerReqId) return;
        if (done >= payload.generations) {
          this.workerBusy = false;
          onDone?.({
            generation: eng3d.generation,
            bestEver: {
              genome: roundGenome3D(eng3d.bestEver.genome),
              fitness: Number(eng3d.bestEver.fitness.toFixed(2)),
              distance: Number(eng3d.bestEver.distance.toFixed(2)),
              uprightness: eng3d.bestEver.uprightness,
            },
          });
          return;
        }
        const entry = eng3d.evolveOneGeneration(payload.durationSec);
        done += 1;
        onProgress?.({
          done,
          total: payload.generations,
          generation: eng3d.generation,
          entry,
          bestEver: {
            genome: roundGenome3D(eng3d.bestEver.genome),
            fitness: Number(eng3d.bestEver.fitness.toFixed(2)),
            distance: Number(eng3d.bestEver.distance.toFixed(2)),
            uprightness: eng3d.bestEver.uprightness,
          },
        });
        setTimeout(step3d, 0);
      };
      setTimeout(step3d, 0);
      return;
    }

    if (payload.type === 'coEvolveArena') {
      const co = new ArenaCoEvolution({
        populationSize: payload.populationSize,
        arenaMode: payload.arenaMode,
        seed: payload.seed,
        baseLeft: payload.baseLeft,
        baseRight: payload.baseRight,
        mutateTopology: payload.mutateTopology,
      });
      let done = 0;
      const stepArena = () => {
        if (this._fallbackCancel || requestId !== this._workerReqId) return;
        if (done >= payload.rounds) {
          this.workerBusy = false;
          onDone?.({ champLeft: roundGenome(co.champLeft), champRight: roundGenome(co.champRight), rounds: payload.rounds });
          return;
        }
        const res = co.evolveOneRound(payload.durationSec);
        done += 1;
        onProgress?.({ done, total: payload.rounds, ...res });
        setTimeout(stepArena, 0);
      };
      setTimeout(stepArena, 0);
      return;
    }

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
      initialAtlas: payload.initialAtlas,
      initialPhylogeny: payload.initialPhylogeny,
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
          atlasGrid: eng.atlasGrid,
          phylogeny: eng.phylogeny,
          lastBirth: eng.lastBirth,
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
        atlasGrid: eng.atlasGrid,
        phylogeny: eng.phylogeny,
        lastBirth: eng.lastBirth,
      });
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }

  runTurboGenerations(count) {
    if (!this.engine) return;
    this.compareGen1 = false;
    this._syncCompareButton();
    this.inspectedGen = null;
    this.activeNicheId = null;
    this.activeAtlasKey = null;
    this.el.btnBackLatest.hidden = true;

    const batchPayload = {
      type: 'evolveBatch',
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
      initialAtlas: this.engine.atlasGrid,
      initialPhylogeny: this.engine.phylogeny,
    };

    const applyDone = (res) => {
      this.workerBusy = false;
      this.el.workerProgressWrap.hidden = true;
      this.engine.generation = res.generation;
      this.engine.bestEver = res.bestEver;
      this.engine.population = res.population.map((g) => ({ genome: g, fitness: 0, efficiency: 0, metric: 0 }));
      this.engine.history = res.history;
      this.engine.snapshots = res.snapshots;
      this.engine.niches = res.niches;
      if (res.atlasGrid) this.engine.atlasGrid = res.atlasGrid;
      if (res.phylogeny) this.engine.phylogeny = res.phylogeny;
      if (res.lastBirth) this.engine.lastBirth = res.lastBirth;
      this.activeSpeciesId = this.engine.phylogeny[this.engine.phylogeny.length - 1]?.id ?? null;
      this._spawnGenerationBodies();
      this._renderNiches();
      this._redrawAtlas();
      this._redrawGenetics();
      this._redrawPhylogeny();
      this._redrawFitness();
      this._setStatus('statusGenRecord', { g: res.generation, d: res.bestEver.fitness.toFixed(1) });
    };

    // En lotes grandes (+50 gen), lanzar pool multi-hilo de Islas Evolutivas en paralelo
    if (count >= 20 && this.islandPool) {
      this._cancelWorker();
      this.el.workerProgressWrap.hidden = false;
      this.el.workerProgressFill.style.width = '0%';
      this.workerBusy = true;

      const launched = this.islandPool.runIslands(batchPayload, {
        onProgress: (p) => {
          const pct = Math.round((p.ratio ?? p.done / p.total) * 100);
          this.el.workerProgressFill.style.width = `${pct}%`;
          const msg = this.i18n
            .t('statusEvolvingIslands')
            .replace('{n}', String(p.islandCount))
            .replace('{done}', String(p.done))
            .replace('{total}', String(p.total))
            .replace('{d}', p.bestEver.fitness.toFixed(1));
          this.el.workerProgressText.textContent = msg;
          this._setStatus('statusEvolvingIslands', {
            n: p.islandCount,
            done: p.done,
            total: p.total,
            d: p.bestEver.fitness.toFixed(1),
          });
          this.engine.generation = p.generation;
          this.engine.bestEver = p.bestEver;
          this.engine.niches = p.niches;
          if (p.atlasGrid) this.engine.atlasGrid = p.atlasGrid;
          if (p.lastBirth) this.engine.lastBirth = p.lastBirth;
          if (p.done % 3 === 0) {
            this._renderNiches();
            this._redrawAtlas();
            this._redrawGenetics();
          }
        },
        onDone: applyDone,
        onError: () => {
          this.workerBusy = false;
          this.el.workerProgressWrap.hidden = true;
        },
      });
      if (launched > 0) return;
    }

    this._runWorkerBatch(batchPayload, {
      progressWrap: this.el.workerProgressWrap,
      progressFill: this.el.workerProgressFill,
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
        if (p.atlasGrid) this.engine.atlasGrid = p.atlasGrid;
        if (p.phylogeny) this.engine.phylogeny = p.phylogeny;
        if (p.lastBirth) this.engine.lastBirth = p.lastBirth;
        this._redrawFitness();
        if (p.done % 3 === 0) {
          this._renderNiches();
          this._redrawAtlas();
          this._redrawGenetics();
          this._redrawPhylogeny();
        }
      },
      onDone: applyDone,
    });
  }

  runArenaCoEvolution(rounds = 12) {
    this.arenaMatchType = 'coevolved';
    this.el.arenaMatchSelect.value = 'coevolved';

    this._runWorkerBatch(
      {
        type: 'coEvolveArena',
        rounds,
        durationSec: 6.0,
        populationSize: 10,
        arenaMode: this.arenaMode,
        seed: (Date.now() & 0xffff) || 555,
        baseLeft: this.arenaRedGenome,
        baseRight: this.arenaBlueGenome,
        mutateTopology: true,
      },
      {
        progressWrap: this.el.arenaProgressWrap,
        progressFill: this.el.arenaProgressFill,
        onProgress: (p) => {
          const pct = Math.round((p.done / p.total) * 100);
          this.el.arenaProgressFill.style.width = `${pct}%`;
          const msg = this.i18n
            .t('statusArenaCoevolving')
            .replace('{done}', String(p.done))
            .replace('{total}', String(p.total));
          this.el.arenaProgressText.textContent = msg;
          this._setStatus('statusArenaCoevolving', { done: p.done, total: p.total });
          this.arenaRedGenome = ensureValidGenome(p.champLeft);
          this.arenaBlueGenome = ensureValidGenome(p.champRight);
          if (p.done === 1 || p.done % 4 === 0) this.startArena();
        },
        onDone: (res) => {
          this.el.arenaProgressWrap.hidden = true;
          this.arenaRedGenome = ensureValidGenome(res.champLeft);
          this.arenaBlueGenome = ensureValidGenome(res.champRight);
          this._setStatus('statusArenaReady', { n: res.rounds });
          this.startArena();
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
    this._syncUrl();
    this.el.modeBtns.forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.el.modePanels.forEach((p) => p.classList.toggle('is-active', p.id === `panel-${mode}`));

    if (mode === 'editor') {
      this.editor.dark = this.theme === 'dark';
      this.editor.draw();
      this._updateEditorStats();
      this._renderPieceInspector(this.editor.getSelectedInfo());
    } else if (mode === 'race') {
      if (!this.workerBusy) this.startRace();
    } else if (mode === 'arena') {
      if (!this.workerBusy) this.startArena();
    } else if (mode === 'ecosystem') {
      this._ensureEcosystem();
    } else if (mode === 'lab3d') {
      this._ensure3DLab();
    }
  }

  _ensureEcosystem() {
    if (this.ecoWorld) return;
    const seeds = [];
    if (this.championsData?.champions) {
      for (const k of ['llano', 'colinas', 'obstaculos']) {
        const g = this.championsData.champions[k]?.genome;
        if (g) seeds.push(g);
      }
    }
    this.ecoWorld = new EcosystemWorld({ seed: 2026, seedGenomes: seeds });
  }

  _ensure3DLab() {
    if (!this.lab3dViewer && this.el.canvas3dWrap) {
      this.lab3dViewer = new Scene3DViewer(this.el.canvas3dWrap);
      this.lab3dViewer.setTheme(this.theme === 'dark');
    }
    this.lab3dViewer?.resize();
    if (!this.lab3dGenome) {
      this.load3DChampion(this.lab3dTpl);
    } else if (this.lab3dBody) {
      this.lab3dViewer?.render(this.lab3dBody);
    }
  }

  load3DChampion(tplId = 'cuadrupedo3d') {
    this.lab3dTpl = tplId;
    const preset = this.championsData?.champions3d?.[tplId];
    if (preset?.genome) {
      this.lab3dGenome = cloneGenome3D(preset.genome);
      this.lab3dGen = preset.generations || 20;
      this.start3DRun();
      this._setStatus('status3dLoaded', { d: (preset.distance ?? preset.fitness ?? 0).toFixed(1), g: this.lab3dGen });
    } else {
      this.lab3dGenome = createGenome3DFromTemplate(tplId, new PRNG(2026));
      this.lab3dGen = 0;
      this.start3DRun();
    }
  }

  start3DRun() {
    if (!this.lab3dGenome) this.lab3dGenome = createGenome3DFromTemplate(this.lab3dTpl, new PRNG(2026));
    this.lab3dBody = new CreatureBody3D(cloneGenome3D(this.lab3dGenome));
    this.lab3dTimer = 0;
    if (this.lab3dViewer) {
      this.lab3dViewer.targetX = 0;
      this.lab3dViewer.targetZ = 0;
      this.lab3dViewer.render(this.lab3dBody);
    }
  }

  run3DEvolution(generations = 10) {
    if (!this.lab3dGenome) this.load3DChampion(this.lab3dTpl);
    this._runWorkerBatch(
      {
        type: 'evolve3DBatch',
        generations,
        durationSec: 7.0,
        populationSize: 16,
        templateId: this.lab3dTpl,
        seed: (Date.now() & 0xffff) || 303,
        baseGenome: this.lab3dGenome,
        initialGeneration: this.lab3dGen,
        mutateBody: true,
      },
      {
        progressWrap: this.el.lab3dProgressWrap,
        progressFill: this.el.lab3dProgressFill,
        onProgress: (p) => {
          const pct = Math.round((p.done / p.total) * 100);
          this.el.lab3dProgressFill.style.width = `${pct}%`;
          const msg = this.i18n
            .t('status3dEvolving')
            .replace('{done}', String(p.done))
            .replace('{total}', String(p.total))
            .replace('{d}', (p.bestEver.distance ?? p.bestEver.fitness).toFixed(1));
          this.el.lab3dProgressText.textContent = msg;
          this._setStatus('status3dEvolving', {
            done: p.done,
            total: p.total,
            d: (p.bestEver.distance ?? p.bestEver.fitness).toFixed(1),
          });
          this.lab3dGenome = cloneGenome3D(p.bestEver.genome);
          this.lab3dGen = p.generation;
          if (p.done === 1 || p.done % 4 === 0) this.start3DRun();
        },
        onDone: (res) => {
          this.el.lab3dProgressWrap.hidden = true;
          this.lab3dGenome = cloneGenome3D(res.bestEver.genome);
          this.lab3dGen = res.generation;
          this.start3DRun();
          this._setStatus('status3dDone', {
            g: res.generation,
            d: (res.bestEver.distance ?? res.bestEver.fitness).toFixed(1),
            u: res.bestEver.uprightness ?? 100,
          });
        },
      },
    );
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
    this._updateEditorCoach();
  }

  /** Asistente biomecánico en tiempo real: músculos, conectividad, rigidez de Maxwell y agarre de pies. */
  _updateEditorCoach() {
    const nodes = this.editor.nodes;
    const links = this.editor.links;
    const muscles = links.filter((l) => l.isMuscle).length;
    const connected = isGraphConnected(nodes.length, links);
    const minMaxwell = Math.max(3, nodes.length * 2 - 3);
    const minY = nodes.length ? Math.min(...nodes.map((n) => n.y)) : 0;
    const feet = nodes.filter((n) => n.y <= minY + 0.35);
    const lowGrip = feet.length > 0 && feet.every((f) => (f.friction ?? 0.9) < 0.72);

    const banner = this.el.editorCoach;
    banner.classList.remove('is-ok', 'is-warn', 'is-error');
    this.el.btnAutoBrace.hidden = true;

    if (muscles === 0) {
      banner.classList.add('is-error');
      this.el.editorCoachText.textContent = this.i18n.t('coachNoMuscle');
    } else if (!connected) {
      banner.classList.add('is-error');
      this.el.editorCoachText.textContent = this.i18n.t('coachDisconnected');
      this.el.btnAutoBrace.hidden = false;
    } else if (links.length < minMaxwell) {
      banner.classList.add('is-warn');
      this.el.editorCoachText.textContent = this.i18n.t('coachFloppy');
      this.el.btnAutoBrace.hidden = false;
    } else if (lowGrip) {
      banner.classList.add('is-warn');
      this.el.editorCoachText.textContent = this.i18n.t('coachLowGrip');
    } else {
      banner.classList.add('is-ok');
      this.el.editorCoachText.textContent = this.i18n.t('coachOk');
    }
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

    this.customGenome = raw;
    this.switchMode('race');
    this.startRace();

    this._runWorkerBatch(
      {
        type: 'evolveBatch',
        mode: 'trainCustom',
        generations: gens,
        durationSec: 6.8,
        populationSize: 18,
        terrainId: this.terrainId,
        taskId: this.taskId,
        mutateBody: false,
        mutateTopology: false,
        seed: (Date.now() & 0xffff) || 777,
        baseGenome: raw,
      },
      {
        progressWrap: this.el.raceProgressWrap,
        progressFill: this.el.raceProgressFill,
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
          if (p.done === 1 || p.done % 6 === 0) this.startRace();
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

  startArena() {
    this.arenaGrab = null;
    const key = this._championKey();
    const champGenome =
      this.championsData?.champions?.[key]?.genome || this.engine?.bestEver?.genome || this.arenaBlueGenome;
    const leftG = this.arenaMatchType === 'custom' ? this.customGenome : this.arenaRedGenome;
    const rightG = this.arenaMatchType === 'custom' ? champGenome : this.arenaBlueGenome;
    this.arenaSim = new ArenaSimulation(ensureValidGenome(leftG), ensureValidGenome(rightG), this.arenaMode);
  }

  async _shareGenomeUrl(genome) {
    const encoded = encodeGenomeToHash(genome);
    const nextHash = `#creature=${encoded}`;
    this._syncUrl();
    try {
      window.history.replaceState(null, '', window.location.search + nextHash);
    } catch {
      window.location.hash = nextHash;
    }
    await this._copyTextToClipboard(window.location.href);
    this._showCopyFeedback('statusSharedCopied', 'statusSharedCopied');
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
    this._syncUrl();
    document.documentElement.lang = lang;
    document.title = `${this.i18n.t('appTitle')} — ${this.i18n.t(this.viewMode === 'lab' ? 'viewLab' : 'viewGuided')}`;
    this.el.btnLang.textContent = lang === 'es' ? 'ES / en' : 'es / EN';
    document.querySelectorAll('[data-i18n]').forEach((n) => {
      const k = n.getAttribute('data-i18n');
      if (k === 'themeDark' || k === 'themeLight') return;
      n.textContent = this.i18n.t(k);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((n) => {
      const k = n.getAttribute('data-i18n-aria');
      n.setAttribute('aria-label', this.i18n.t(k));
    });
    if (this.el.btnCopyLink) {
      this.el.btnCopyLink.textContent = this._copyFeedbackActive
        ? this.i18n.t('btnLinkCopied')
        : this.i18n.t('btnCopyLink');
    }
    if (this.el.copyToast && !this.el.copyToast.hidden && this._toastKey) {
      this.el.copyToast.textContent = this.i18n.t(this._toastKey);
    }
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.el.btnPause.textContent = this.isPaused ? this.i18n.t('btnResume') : this.i18n.t('btnPause');
    this.el.btnToggleLessons.textContent = this.lessonsVisible
      ? this.i18n.t('btnHideLessons')
      : this.i18n.t('btnShowLessons');
    if (this._tourOpen) this._renderTourStep();
    if (this.editor.testingGravity) this.editor._testLabel = this.i18n.t('gravityLabel');
    this._syncCompareButton();
    this._syncGravityButton();
    this.selectLesson(this.currentLesson);
    this._setStatus(this.statusState.key, this.statusState.vars);
    this._updateMorphReadout(this.liveBodies[this.compareGen1 ? 1 : 0]?.genome);
    this._updateEditorStats();
    this._renderPieceInspector(this.editor.getSelectedInfo());
    this._renderNiches();
    this._redrawAtlas();
    this._redrawGenetics();
    this._redrawPhylogeny();
    this._updateBrainReadout();
    const leader = this._currentLeaderBody();
    if (leader) {
      this._drawBrainFor(leader);
      this._drawGaitFor(leader);
    }
  }

  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', this.theme);
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.editor.dark = this.theme === 'dark';
    if (this.mode === 'editor') this.editor.draw();
    this.lab3dViewer?.setTheme(this.theme === 'dark');
    this._redrawAtlas();
    this._redrawGenetics();
    this._redrawPhylogeny();
    this._redrawFitness();
  }

  _drawBrainFor(leader) {
    this.brainLayout = drawBrainActivations(this.el.brainCanvas, leader, {
      dark: this.theme === 'dark',
      muscLabel: this.i18n.t('brainMusc'),
      colLabels: [this.i18n.t('brainColSensors'), this.i18n.t('brainColMemory'), this.i18n.t('brainMusc')],
      groupLabels: [this.i18n.t('brainGrpRhythm'), this.i18n.t('brainGrpBody'), this.i18n.t('brainGrpEnv')],
      hover: this.brainHover,
    });
  }

  _drawGaitFor(leader) {
    const gaitKey = GAIT_I18N[leader.classifyGait()] || 'gaitTrote';
    drawGaitDiagram(this.el.gaitCanvas, leader, {
      dark: this.theme === 'dark',
      gaitText: this.i18n.t(gaitKey),
      stanceLabel: this.i18n.t('gaitStance'),
      legendLabels: [this.i18n.t('gaitLegGround'), this.i18n.t('gaitLegWater')],
    });
  }

  _currentLeaderBody() {
    if (!this.liveBodies.length) return null;
    if (this.compareGen1 && this.liveBodies.length >= 2) return this.liveBodies[1];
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
          let leadIdx = this.compareGen1 && this.liveBodies.length >= 2 ? 1 : 0;
          if (!this.compareGen1) {
            for (let i = 1; i < this.liveBodies.length; i++) {
              if (this.liveBodies[i].getChallengeMetric() > this.liveBodies[leadIdx].getChallengeMetric()) leadIdx = i;
            }
          }

          for (let s = 0; s < this.speedMult; s++) {
            stepDynamicCrates(this.crates, this.terrainId, this.taskId, 1 / 60, this.gravityScale);
            this.liveBodies.forEach((b, idx) => {
              b.step(1 / 60, {
                gravityScale: this.gravityScale,
                windX: this.windX,
                crates: this.crates,
                grab: idx === leadIdx ? this.trackGrab : null,
                plasticity: this.plasticityEnabled,
                hydrostatic: this.hydrostaticEnabled,
              });
            });
            this.simTimer += 1 / 60;
          }

          if (this.simTimer >= 11.5 && !this.trackGrab) {
            if (this.compareGen1) {
              this._spawnCompareBodies();
            } else if (this.inspectedGen === null && !this.activeNicheId && !this.activeAtlasKey && !this.workerBusy) {
              this.engine.evolveOneGeneration(7.0);
              this.activeSpeciesId = this.engine.phylogeny[this.engine.phylogeny.length - 1]?.id ?? null;
              this._spawnGenerationBodies();
              this._renderNiches();
              this._redrawAtlas();
              this._redrawGenetics();
              this._redrawPhylogeny();
              this._redrawFitness();
            } else {
              this._spawnGenerationBodies(this.liveBodies[0].genome);
            }
          }

          leadIdx = this.compareGen1 && this.liveBodies.length >= 2 ? 1 : 0;
          if (!this.compareGen1) {
            for (let i = 1; i < this.liveBodies.length; i++) {
              if (this.liveBodies[i].getChallengeMetric() > this.liveBodies[leadIdx].getChallengeMetric()) leadIdx = i;
            }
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

          const tag =
            this.inspectedGen !== null
              ? `${this.i18n.t('lineageTag')} G${this.inspectedGen}`
              : this.i18n.t('leaderTag');

          this.trackView = drawTrackScene(this.el.evolveCanvas, {
            bodies: this.liveBodies,
            leaderIdx: leadIdx,
            terrainId: this.terrainId,
            taskId: this.taskId,
            cameraX: this.cameraX,
            dark: this.theme === 'dark',
            compareLabels: this.compareGen1
              ? [this.i18n.t('compareGen1Tag'), `${this.i18n.t('compareChampTag')} (G${this.engine.generation})`]
              : null,
            leaderTag: tag,
            finishTag: this.i18n.t('finishTag'),
            showVectors: this.showVectors,
            showHydrostatic: this.hydrostaticEnabled,
            biomeLabels: {
              ice: this.i18n.t('biomeIce'),
              trampoline: this.i18n.t('biomeTramp'),
              mud: this.i18n.t('biomeMud'),
            },
            highlightedMuscle: this.brainHover?.layer === 'output' ? this.brainHover.index : -1,
            env: {
              gravityScale: this.gravityScale,
              windX: this.windX,
              grab: this.trackGrab,
              crates: this.crates,
              time: this.simTimer,
            },
          });

          this._drawBrainFor(leader);
          this._drawGaitFor(leader);
          if (this.brainHover || Math.floor(this.simTimer * 4) !== Math.floor((this.simTimer - 1 / 60) * 4)) {
            this._updateBrainReadout();
          }
        } else if (this.mode === 'race' && this.raceBodies.length === 2) {
          if (!this.raceWinner) {
            for (const b of this.raceBodies) {
              b.step(1 / 60, { plasticity: this.plasticityEnabled, hydrostatic: this.hydrostaticEnabled });
            }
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
            showHydrostatic: this.hydrostaticEnabled,
            biomeLabels: {
              ice: this.i18n.t('biomeIce'),
              trampoline: this.i18n.t('biomeTramp'),
              mud: this.i18n.t('biomeMud'),
            },
            env: { gravityScale: 1, windX: 0, time: this.raceTimer },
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
        } else if (this.mode === 'arena' && this.arenaSim) {
          this.arenaSim.step(1 / 60, this.arenaGrab);

          const leftName =
            this.arenaMatchType === 'custom' ? this.i18n.t('arenaLeftCustom') : this.i18n.t('arenaLeftRed');
          const rightName =
            this.arenaMatchType === 'custom' ? this.i18n.t('arenaRightChamp') : this.i18n.t('arenaRightBlue');

          this.arenaView = drawArenaScene(this.el.arenaCanvas, this.arenaSim, {
            dark: this.theme === 'dark',
            leftLabel: leftName,
            rightLabel: rightName,
            summitLabel: this.i18n.t('arenaSummit'),
            goalLabel: this.i18n.t('arenaGoal'),
            grab: this.arenaGrab,
          });

          const unit = this.arenaMode === 'colina' ? 'pts' : 'm';
          const sL = this.arenaSim.scoreLeft.toFixed(1);
          const sR = this.arenaSim.scoreRight.toFixed(1);
          const winStr =
            this.arenaSim.winner === 'left' ? leftName : this.arenaSim.winner === 'right' ? rightName : null;
          this.el.arenaScoreboard.innerHTML =
            `<span><strong>${leftName}:</strong> ${sL} ${unit}</span>` +
            `<span><strong>${rightName}:</strong> ${sR} ${unit}</span>` +
            `<span>t = ${this.arenaSim.time.toFixed(1)}s</span>` +
            (winStr ? `<span class="race-win">${this.i18n.t('raceWinnerLabel')}: ${winStr}</span>` : '');
        } else if (this.mode === 'ecosystem' && this.ecoWorld) {
          for (let s = 0; s < this.ecoSpeed; s++) {
            this.ecoWorld.step(1 / 60, {
              grab: this.ecoGrab,
              plasticity: this.plasticityEnabled,
              hydrostatic: this.hydrostaticEnabled,
            });
          }
          const c = this.ecoWorld.getCounts();
          this.el.ecoHerbVal.textContent = String(c.herbivores);
          this.el.ecoPredVal.textContent = String(c.predators);
          this.el.ecoFoodVal.textContent = String(c.food);
          this.el.ecoBirthsVal.textContent = String(c.births);
          this.el.ecoDeathsVal.textContent = String(c.deaths);
          this.el.ecoMaxgenVal.textContent = String(c.maxGen);

          this.ecoView = drawEcosystemScene(this.el.ecoCanvas, this.ecoWorld, {
            dark: this.theme === 'dark',
            herbLabel: this.i18n.lang === 'en' ? 'H' : 'H',
            predLabel: this.i18n.lang === 'en' ? 'P' : 'D',
            grab: this.ecoGrab,
          });
          drawLotkaVolterraChart(this.el.ecoChartCanvas, this.ecoWorld.popHistory, {
            dark: this.theme === 'dark',
            labels: {
              herb: this.i18n.t('ecoHerb'),
              pred: this.i18n.t('ecoPred'),
              food: this.i18n.t('ecoFood'),
            },
          });
        } else if (this.mode === 'lab3d' && this.lab3dBody) {
          this.lab3dBody.step(1 / 60);
          this.lab3dTimer += 1 / 60;
          if (this.lab3dTimer >= 22.0) {
            this.start3DRun();
          }
          this.el.m3dDist.textContent = `${this.lab3dBody.distance.toFixed(1)} m`;
          this.el.m3dPitch.textContent = `${this.lab3dBody.pitchDeg >= 0 ? '+' : ''}${this.lab3dBody.pitchDeg.toFixed(0)}°`;
          this.el.m3dRoll.textContent = `${this.lab3dBody.rollDeg >= 0 ? '+' : ''}${this.lab3dBody.rollDeg.toFixed(0)}°`;
          this.el.m3dStab.textContent = `${this.lab3dBody.uprightness}%`;
          this.lab3dViewer?.render(this.lab3dBody);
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
