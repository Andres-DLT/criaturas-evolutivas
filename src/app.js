/**
 * Controlador principal de Criaturas Evolutivas:
 *  - Modo 1: Evolución en vivo (población corriendo en pista + red neuronal + curva de fitness)
 *  - Modo 2: Editor interactivo para esculpir tu criatura (masas, músculos, huesos + plantillas)
 *  - Modo 3: Carrera cara a cara (Tu Criatura vs. La Campeona pre-evolucionada)
 */

import { CreatureBody } from './physics.js';
import { EvolutionEngine, TEMPLATES, createGenomeFromTemplate, cloneGenome, PRNG } from './evolution.js';
import { drawTrackScene, drawBrainActivations, drawFitnessChart } from './renderer.js';
import { CreatureEditor } from './editor.js';
import { createTranslator } from './i18n.js';

class CriaturasApp {
  constructor() {
    this.i18n = createTranslator('es');
    this.theme = 'light';
    this.mode = 'evolve'; // 'evolve' | 'editor' | 'race'
    this.terrainId = 'llano';
    this.speedMult = 1;
    this.isPaused = false;

    this.championsData = null;
    this.engine = null;
    this.liveBodies = [];
    this.simTimer = 0;
    this.cameraX = 0;

    this.customGenome = createGenomeFromTemplate('cuadrupedo', new PRNG(77));
    this.raceBodies = [];
    this.raceWinner = null; // null | 'champ' | 'yours'
    this.statusState = { key: 'statusPopFresh', vars: {} };

    this._cacheDom();
    this.editor = new CreatureEditor(this.el.editorCanvas, () => this._updateEditorStats());
    this._bindEvents();
    this._bootstrap();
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

  _updateMorphReadout() {
    if (!this.engine?.bestEver?.genome) return;
    const g0 = this.engine.bestEver.genome;
    const muscles = g0.links.filter((l) => l.isMuscle).length;
    this.el.mMorph.textContent = `${this._fmtUnit(g0.nodes.length, 'unitMass1', 'unitMassN')} · ${this._fmtUnit(muscles, 'unitMuscle1', 'unitMuscleN')}`;
  }

  _cacheDom() {
    const id = (x) => document.getElementById(x);
    this.el = {
      terrainSelect: id('terrain-select'),
      btnLang: id('btn-lang'),
      btnTheme: id('btn-theme'),
      mGen: id('metric-gen'),
      mBest: id('metric-best'),
      mSpeed: id('metric-speed'),
      mMorph: id('metric-morph'),
      mStatus: id('metric-status'),

      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      modePanels: Array.from(document.querySelectorAll('.mode-panel')),

      evolveCanvas: id('evolve-canvas'),
      brainCanvas: id('brain-canvas'),
      fitnessCanvas: id('fitness-canvas'),
      btnPause: id('btn-pause'),
      speedSelect: id('speed-select'),
      btnTurbo10: id('btn-turbo-10'),
      btnLoadChamp: id('btn-load-champ'),
      btnResetPop: id('btn-reset-pop'),

      editorCanvas: id('editor-canvas'),
      editorStats: id('editor-stats'),
      toolBtns: Array.from(document.querySelectorAll('.tool-btn')),
      tplBtns: Array.from(document.querySelectorAll('.tpl-btn')),
      btnTrainCustom: id('btn-train-custom'),

      raceCanvas: id('race-canvas'),
      raceScoreboard: id('race-scoreboard'),
      btnRematch: id('btn-rematch'),
      btnBackSculpt: id('btn-back-sculpt'),
    };
  }

  _bindEvents() {
    this.el.terrainSelect.addEventListener('change', () => {
      this.terrainId = this.el.terrainSelect.value;
      this.loadChampionForTerrain(this.terrainId);
      if (this.mode === 'race') this.startRace();
    });
    this.el.btnLang.addEventListener('click', () => this.setLanguage(this.i18n.lang === 'es' ? 'en' : 'es'));
    this.el.btnTheme.addEventListener('click', () => this.setTheme(this.theme === 'light' ? 'dark' : 'light'));

    this.el.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => this.switchMode(btn.dataset.mode));
    });

    this.el.btnPause.addEventListener('click', () => {
      this.isPaused = !this.isPaused;
      this.el.btnPause.textContent = this.isPaused ? this.i18n.t('btnResume') : this.i18n.t('btnPause');
    });
    this.el.speedSelect.addEventListener('change', () => {
      this.speedMult = Number(this.el.speedSelect.value);
    });
    this.el.btnTurbo10.addEventListener('click', () => this.runTurboGenerations(10));
    this.el.btnLoadChamp.addEventListener('click', () => this.loadChampionForTerrain(this.terrainId));
    this.el.btnResetPop.addEventListener('click', () => this.resetFreshPopulation());

    // Editor
    this.el.toolBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editor.tool = btn.dataset.tool;
        this.el.toolBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });
    this.el.tplBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = createGenomeFromTemplate(btn.dataset.tpl, new PRNG(Date.now() & 0xffff));
        this.editor.loadGenome(g);
      });
    });
    this.el.btnTrainCustom.addEventListener('click', () => this.trainCustomAndRace());

    // Carrera
    this.el.btnRematch.addEventListener('click', () => this.startRace());
    this.el.btnBackSculpt.addEventListener('click', () => this.switchMode('editor'));
  }

  async _bootstrap() {
    try {
      const res = await fetch('data/champions.json');
      if (res.ok) this.championsData = await res.json();
    } catch {
      this.championsData = null;
    }
    this.loadChampionForTerrain(this.terrainId);
    this.editor.loadGenome(this.customGenome);
    this._startLoop();
  }

  loadChampionForTerrain(terrainId) {
    const champ = this.championsData?.champions?.[terrainId];
    if (champ) {
      this.engine = new EvolutionEngine({
        populationSize: 16,
        terrainId,
        baseGenome: champ.genome,
        mutateBody: true,
        seed: 2026,
      });
      this.engine.generation = champ.generations;
      this.engine.bestEver = { genome: cloneGenome(champ.genome), fitness: champ.fitness };
      this.engine.history = [...champ.history];
      this._setStatus('statusChampLoaded', { d: champ.fitness.toFixed(1) });
    } else {
      this.resetFreshPopulation();
      return;
    }
    this._spawnGenerationBodies();
    drawFitnessChart(this.el.fitnessCanvas, this.engine.history, this.theme === 'dark');
  }

  resetFreshPopulation() {
    this.engine = new EvolutionEngine({
      populationSize: 16,
      terrainId: this.terrainId,
      templateId: 'cuadrupedo',
      mutateBody: true,
      seed: 42 + Math.floor(Math.random() * 999),
    });
    this.engine.evolveOneGeneration(6.0);
    this._spawnGenerationBodies();
    drawFitnessChart(this.el.fitnessCanvas, this.engine.history, this.theme === 'dark');
    this._setStatus('statusPopFresh');
  }

  _spawnGenerationBodies() {
    const topGenomes = [
      this.engine.bestEver.genome,
      ...this.engine.population.slice(0, 7).map((p) => p.genome),
    ];
    this.liveBodies = topGenomes.map((g) => new CreatureBody(g, this.terrainId));
    this.simTimer = 0;
    this.cameraX = 0;
    this._updateMorphReadout();
  }

  runTurboGenerations(count) {
    this._setStatus('statusEvolving', { n: count });
    setTimeout(() => {
      for (let i = 0; i < count; i++) this.engine.evolveOneGeneration(7.0);
      this._spawnGenerationBodies();
      drawFitnessChart(this.el.fitnessCanvas, this.engine.history, this.theme === 'dark');
      this._setStatus('statusGenRecord', { g: this.engine.generation, d: this.engine.bestEver.fitness.toFixed(1) });
    }, 15);
  }

  switchMode(mode) {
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
    } else if (mode === 'race') {
      this.startRace();
    }
  }

  _updateEditorStats() {
    const muscles = this.editor.links.filter((l) => l.isMuscle).length;
    const bones = this.editor.links.length - muscles;
    this.el.editorStats.textContent =
      `${this._fmtUnit(this.editor.nodes.length, 'unitMass1', 'unitMassN')} · ` +
      `${this._fmtUnit(muscles, 'unitMuscle1', 'unitMuscleN')} · ` +
      `${this._fmtUnit(bones, 'unitBone1', 'unitBoneN')}`;
  }

  trainCustomAndRace() {
    const raw = this.editor.exportGenome(Date.now() & 0xffff);
    if (raw.links.filter((l) => l.isMuscle).length === 0) {
      this._setStatus('statusNeedMuscle');
      return;
    }
    this._setStatus('statusTraining');
    setTimeout(() => {
      const trainer = new EvolutionEngine({
        populationSize: 16,
        terrainId: this.terrainId,
        baseGenome: raw,
        mutateBody: false, // Respeta exactamente la anatomía que esculpió el usuario
        seed: 777,
      });
      for (let g = 0; g < 16; g++) trainer.evolveOneGeneration(6.5);
      this.customGenome = cloneGenome(trainer.bestEver.genome);
      this._setStatus('statusTrained', { d: trainer.bestEver.fitness.toFixed(1) });
      this.switchMode('race');
    }, 20);
  }

  startRace() {
    const champGenome =
      this.championsData?.champions?.[this.terrainId]?.genome || this.engine.bestEver.genome;
    this.raceBodies = [
      new CreatureBody(champGenome, this.terrainId),
      new CreatureBody(this.customGenome, this.terrainId),
    ];
    this.raceWinner = null;
    this.cameraX = 0;
  }

  setLanguage(lang) {
    this.i18n.setLang(lang);
    document.documentElement.lang = lang;
    this.el.btnLang.textContent = lang === 'es' ? 'ES / en' : 'es / EN';
    document.querySelectorAll('[data-i18n]').forEach((n) => {
      const k = n.getAttribute('data-i18n');
      if (k === 'themeDark' || k === 'themeLight') return;
      n.textContent = this.i18n.t(k);
    });
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.el.btnPause.textContent = this.isPaused ? this.i18n.t('btnResume') : this.i18n.t('btnPause');
    this._setStatus(this.statusState.key, this.statusState.vars);
    this._updateMorphReadout();
    this._updateEditorStats();
  }

  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', this.theme);
    this.el.btnTheme.textContent = this.theme === 'light' ? this.i18n.t('themeDark') : this.i18n.t('themeLight');
    this.editor.dark = this.theme === 'dark';
    if (this.mode === 'editor') this.editor.draw();
    if (this.engine) drawFitnessChart(this.el.fitnessCanvas, this.engine.history, this.theme === 'dark');
  }

  _startLoop() {
    const finishLine = 35;
    const fmtSpeed = (v, digits) => {
      const clean = Math.abs(v) < (digits === 2 ? 0.005 : 0.05) ? 0 : v;
      return clean.toFixed(digits);
    };
    const tick = () => {
      if (!this.isPaused) {
        if (this.mode === 'evolve' && this.liveBodies.length) {
          for (let s = 0; s < this.speedMult; s++) {
            for (const b of this.liveBodies) b.step(1 / 60);
            this.simTimer += 1 / 60;
          }
          if (this.simTimer >= 11.0) {
            this.engine.evolveOneGeneration(7.0);
            this._spawnGenerationBodies();
            drawFitnessChart(this.el.fitnessCanvas, this.engine.history, this.theme === 'dark');
          }

          let leadIdx = 0;
          for (let i = 1; i < this.liveBodies.length; i++) {
            if (this.liveBodies[i].distance > this.liveBodies[leadIdx].distance) leadIdx = i;
          }
          const leader = this.liveBodies[leadIdx];
          const com = leader.centerOfMass();
          this.cameraX += (com.x - this.cameraX) * 0.1;

          this.el.mGen.textContent = String(this.engine.generation);
          this.el.mBest.textContent = `${Math.max(this.engine.bestEver.fitness, leader.distance).toFixed(1)} m`;
          this.el.mSpeed.textContent = `${fmtSpeed(com.vx, 2)} m/s`;

          drawTrackScene(this.el.evolveCanvas, {
            bodies: this.liveBodies,
            leaderIdx: leadIdx,
            terrainId: this.terrainId,
            cameraX: this.cameraX,
            dark: this.theme === 'dark',
            leaderTag: this.i18n.t('leaderTag'),
            finishTag: this.i18n.t('finishTag'),
          });
          drawBrainActivations(this.el.brainCanvas, leader, this.theme === 'dark', this.i18n.t('brainMusc'));
        } else if (this.mode === 'race' && this.raceBodies.length === 2) {
          if (!this.raceWinner) {
            for (const b of this.raceBodies) b.step(1 / 60);
            if (this.raceBodies[0].distance >= finishLine) this.raceWinner = 'champ';
            else if (this.raceBodies[1].distance >= finishLine) this.raceWinner = 'yours';
          }
          const leadX = Math.max(this.raceBodies[0].centerOfMass().x, this.raceBodies[1].centerOfMass().x);
          this.cameraX += (leadX - this.cameraX) * 0.12;

          drawTrackScene(this.el.raceCanvas, {
            bodies: this.raceBodies,
            terrainId: this.terrainId,
            cameraX: this.cameraX,
            finishX: finishLine,
            dark: this.theme === 'dark',
            raceLabels: [this.i18n.t('raceChampTag'), this.i18n.t('raceYoursTag')],
            finishTag: this.i18n.t('finishTag'),
          });

          const d0 = this.raceBodies[0].distance.toFixed(1);
          const d1 = this.raceBodies[1].distance.toFixed(1);
          const v0 = fmtSpeed(this.raceBodies[0].centerOfMass().vx, 1);
          const v1 = fmtSpeed(this.raceBodies[1].centerOfMass().vx, 1);
          const winName = this.raceWinner === 'champ' ? this.i18n.t('raceChampName') : this.i18n.t('raceYoursName');
          this.el.raceScoreboard.innerHTML =
            `<span><strong>${this.i18n.t('raceChampName')}:</strong> ${d0} m (${v0} m/s)</span>` +
            `<span><strong>${this.i18n.t('raceYoursName')}:</strong> ${d1} m (${v1} m/s)</span>` +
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
