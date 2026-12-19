/**
 * Editor interactivo de criatura v2 (Modo Esculpir):
 *  - Herramientas: Masa (añadir/mover), Músculo, Hueso, Inspeccionar, Borrar
 *  - Deshacer / Rehacer (Ctrl+Z / Ctrl+Y)
 *  - Rejilla magnética (0.25 m) y modo Simetría especular (eje X)
 *  - Inspector por pieza (masa y agarre por nodo; músculo/hueso y amplitud por enlace)
 *  - Prueba de gravedad en vivo sobre la misma mesa técnica antes de entrenar
 */

import { CreatureBody } from './physics.js';
import { createBrain, ensureValidGenome, PRNG } from './evolution.js';

export class CreatureEditor {
  constructor(canvas, { onChange, onSelect } = {}) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.onSelect = onSelect;
    this.tool = 'muscle'; // 'node' | 'muscle' | 'bone' | 'select' | 'erase'
    this.dark = false;
    this.snapGrid = true;
    this.symmetry = false;
    this.nodes = [];
    this.links = [];
    this.selected = null; // null | { type: 'node' | 'link', index: number }

    this._undoStack = [];
    this._redoStack = [];
    this._dragNode = -1;
    this._dragMoved = false;
    this._dragPushed = false;
    this._linkStart = -1;
    this._hoverPos = null;

    // Prueba de gravedad en vivo
    this.testBody = null;
    this.testingGravity = false;
    this._testLabel = 'GRAVEDAD';

    this._bindPointer();
  }

  get canUndo() {
    return this._undoStack.length > 0;
  }

  get canRedo() {
    return this._redoStack.length > 0;
  }

  _snapshot() {
    return {
      nodes: this.nodes.map((n) => ({ ...n })),
      links: this.links.map((l) => ({ ...l })),
    };
  }

  _pushHistory() {
    this._undoStack.push(this._snapshot());
    if (this._undoStack.length > 40) this._undoStack.shift();
    this._redoStack.length = 0;
  }

  undo() {
    if (!this._undoStack.length) return false;
    this.stopGravityTest();
    this._redoStack.push(this._snapshot());
    const prev = this._undoStack.pop();
    this.nodes = prev.nodes;
    this.links = prev.links;
    this.selected = null;
    this.draw();
    this.onChange?.();
    this.onSelect?.(null);
    return true;
  }

  redo() {
    if (!this._redoStack.length) return false;
    this.stopGravityTest();
    this._undoStack.push(this._snapshot());
    const next = this._redoStack.pop();
    this.nodes = next.nodes;
    this.links = next.links;
    this.selected = null;
    this.draw();
    this.onChange?.();
    this.onSelect?.(null);
    return true;
  }

  loadGenome(genome, { recordHistory = false } = {}) {
    this.stopGravityTest();
    if (recordHistory && this.nodes.length) this._pushHistory();
    this.nodes = genome.nodes.map((n) => ({
      x: Number(n.x.toFixed(2)),
      y: Number(n.y.toFixed(2)),
      mass: Number((n.mass ?? 1.0).toFixed(2)),
      friction: Number((n.friction ?? 0.9).toFixed(2)),
    }));
    this.links = genome.links.map((l) => ({
      a: l.a,
      b: l.b,
      isMuscle: Boolean(l.isMuscle),
      amp: Number((l.amp ?? 0.34).toFixed(2)),
      stiffness: l.stiffness ?? (l.isMuscle ? 265 : 440),
    }));
    this.selected = null;
    this.draw();
    this.onChange?.();
    this.onSelect?.(null);
  }

  exportGenome(seed = 2026) {
    const validLinks = this.links.filter((l) => l.a !== l.b && l.a < this.nodes.length && l.b < this.nodes.length);
    const muscles = validLinks.filter((l) => l.isMuscle).length;
    const raw = {
      templateId: 'custom',
      nodes: this.nodes.map((n) => ({
        x: n.x,
        y: n.y,
        mass: n.mass ?? 1.0,
        friction: n.friction ?? (n.y < 0.55 ? 0.94 : 0.72),
      })),
      links: validLinks.map((l) => ({
        a: l.a,
        b: l.b,
        isMuscle: l.isMuscle,
        stiffness: l.stiffness ?? (l.isMuscle ? 265 : 440),
        amp: l.amp ?? 0.34,
      })),
      brain: createBrain(Math.max(1, muscles), new PRNG(seed)),
    };
    return ensureValidGenome(raw, new PRNG(seed));
  }

  updateSelected(patch) {
    if (!this.selected) return;
    this._pushHistory();
    if (this.selected.type === 'node' && this.nodes[this.selected.index]) {
      Object.assign(this.nodes[this.selected.index], patch);
    } else if (this.selected.type === 'link' && this.links[this.selected.index]) {
      const lk = this.links[this.selected.index];
      Object.assign(lk, patch);
      if ('isMuscle' in patch) {
        lk.stiffness = lk.isMuscle ? 265 : 440;
      }
    }
    this.draw();
    this.onChange?.();
    this.onSelect?.(this.getSelectedInfo());
  }

  getSelectedInfo() {
    if (!this.selected) return null;
    if (this.selected.type === 'node' && this.nodes[this.selected.index]) {
      return { type: 'node', index: this.selected.index, item: { ...this.nodes[this.selected.index] } };
    }
    if (this.selected.type === 'link' && this.links[this.selected.index]) {
      return { type: 'link', index: this.selected.index, item: { ...this.links[this.selected.index] } };
    }
    return null;
  }

  /** Añade refuerzos diagonales (huesos) entre los pares más cercanos hasta cumplir rigidez de Maxwell (E >= 2V - 3). */
  autoBraceTriangles() {
    const n = this.nodes.length;
    const needed = Math.max(3, n * 2 - 3);
    if (n < 3 || this.links.length >= needed) return 0;

    const pairs = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const exists = this.links.some((l) => (l.a === i && l.b === j) || (l.a === j && l.b === i));
        if (!exists) {
          const d = Math.hypot(this.nodes[i].x - this.nodes[j].x, this.nodes[i].y - this.nodes[j].y);
          pairs.push({ a: i, b: j, d });
        }
      }
    }
    pairs.sort((u, v) => u.d - v.d);
    if (!pairs.length) return 0;

    this._pushHistory();
    let added = 0;
    for (const p of pairs) {
      if (this.links.length >= needed) break;
      this.links.push({ a: p.a, b: p.b, isMuscle: false, amp: 0.34, stiffness: 440 });
      added++;
    }
    this.draw();
    this.onChange?.();
    return added;
  }

  startGravityTest(label = 'PRUEBA GRAVEDAD') {
    if (this.nodes.length < 2) return;
    this._testLabel = label;
    const g = this.exportGenome(123);
    this.testBody = new CreatureBody(g, 'llano', { passive: true });
    this.testingGravity = true;
    this.draw();
  }

  stopGravityTest() {
    this.testingGravity = false;
    this.testBody = null;
    this.draw();
  }

  stepGravityTest(dt = 1 / 60) {
    if (!this.testingGravity || !this.testBody) return;
    this.testBody.step(dt);
    this.draw();
  }

  _snap(val) {
    if (!this.snapGrid) return Number(val.toFixed(2));
    return Number((Math.round(val * 4) / 4).toFixed(2));
  }

  _toWorld(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = (ev.clientX - rect.left) / rect.width;
    const ny = (ev.clientY - rect.top) / rect.height;
    return {
      x: Math.max(-1.85, Math.min(1.85, (nx - 0.5) * 4.6)),
      y: Math.max(0.18, Math.min(2.35, (0.86 - ny) * 3.1)),
    };
  }

  _toScreen(wx, wy) {
    return {
      sx: (0.5 + wx / 4.6) * this.canvas.width,
      sy: (0.86 - wy / 3.1) * this.canvas.height,
    };
  }

  _hitNode(wx, wy, maxDist = 0.28) {
    let best = -1;
    let bestD = maxDist;
    this.nodes.forEach((n, idx) => {
      const d = Math.hypot(n.x - wx, n.y - wy);
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    });
    return best;
  }

  _hitLink(wx, wy, maxDist = 0.16) {
    let bestL = -1;
    let bestD = maxDist;
    this.links.forEach((l, idx) => {
      const a = this.nodes[l.a];
      const b = this.nodes[l.b];
      if (!a || !b) return;
      const d = distToSegment(wx, wy, a.x, a.y, b.x, b.y);
      if (d < bestD) {
        bestD = d;
        bestL = idx;
      }
    });
    return bestL;
  }

  _findMirrorNode(idx) {
    const src = this.nodes[idx];
    if (!src || Math.abs(src.x) < 0.12) return -1;
    let best = -1;
    let bestD = 0.25;
    this.nodes.forEach((n, i) => {
      if (i === idx) return;
      const d = Math.hypot(n.x + src.x, n.y - src.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  _bindPointer() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      if (this.testingGravity) return;
      const pt = this._toWorld(ev);
      const hit = this._hitNode(pt.x, pt.y);

      if (this.tool === 'select') {
        if (hit >= 0) {
          this.selected = { type: 'node', index: hit };
          this._dragNode = hit;
          this._dragPushed = false;
        } else {
          const hitL = this._hitLink(pt.x, pt.y);
          this.selected = hitL >= 0 ? { type: 'link', index: hitL } : null;
        }
        this.onSelect?.(this.getSelectedInfo());
      } else if (this.tool === 'node') {
        if (hit >= 0) {
          this._dragNode = hit;
          this._dragPushed = false;
          this.selected = { type: 'node', index: hit };
          this.onSelect?.(this.getSelectedInfo());
        } else if (this.nodes.length < 12) {
          this._pushHistory();
          const sx = this._snap(pt.x);
          const sy = Math.max(0.2, this._snap(pt.y));
          const fric = sy < 0.55 ? 0.94 : 0.72;
          this.nodes.push({ x: sx, y: sy, mass: 1.0, friction: fric });
          this.selected = { type: 'node', index: this.nodes.length - 1 };
          if (this.symmetry && Math.abs(sx) >= 0.25 && this.nodes.length < 12) {
            this.nodes.push({ x: Number((-sx).toFixed(2)), y: sy, mass: 1.0, friction: fric });
          }
          this.onChange?.();
          this.onSelect?.(this.getSelectedInfo());
        }
      } else if (this.tool === 'muscle' || this.tool === 'bone') {
        if (hit >= 0) {
          this._linkStart = hit;
          this._hoverPos = pt;
        } else {
          const hitL = this._hitLink(pt.x, pt.y);
          if (hitL >= 0) {
            this.selected = { type: 'link', index: hitL };
            this.onSelect?.(this.getSelectedInfo());
          }
        }
      } else if (this.tool === 'erase') {
        if (hit >= 0 && this.nodes.length > 3) {
          this._pushHistory();
          this.nodes.splice(hit, 1);
          this.links = this.links
            .filter((l) => l.a !== hit && l.b !== hit)
            .map((l) => ({
              ...l,
              a: l.a > hit ? l.a - 1 : l.a,
              b: l.b > hit ? l.b - 1 : l.b,
            }));
          this.selected = null;
          this.onChange?.();
          this.onSelect?.(null);
        } else {
          const bestL = this._hitLink(pt.x, pt.y);
          if (bestL >= 0) {
            this._pushHistory();
            this.links.splice(bestL, 1);
            this.selected = null;
            this.onChange?.();
            this.onSelect?.(null);
          }
        }
      }
      this.draw();
    });

    window.addEventListener('pointermove', (ev) => {
      if (this.testingGravity || (this._dragNode < 0 && this._linkStart < 0)) return;
      const pt = this._toWorld(ev);
      if (this._dragNode >= 0) {
        if (!this._dragPushed) {
          this._pushHistory();
          this._dragPushed = true;
        }
        const mirrorIdx = this.symmetry ? this._findMirrorNode(this._dragNode) : -1;
        const sx = this._snap(pt.x);
        const sy = Math.max(0.2, this._snap(pt.y));
        this.nodes[this._dragNode].x = sx;
        this.nodes[this._dragNode].y = sy;
        if (mirrorIdx >= 0) {
          this.nodes[mirrorIdx].x = Number((-sx).toFixed(2));
          this.nodes[mirrorIdx].y = sy;
        }
        this._dragMoved = true;
        this.onChange?.();
      } else if (this._linkStart >= 0) {
        this._hoverPos = pt;
      }
      this.draw();
    });

    window.addEventListener('pointerup', (ev) => {
      if (this._linkStart >= 0) {
        const pt = this._toWorld(ev);
        const end = this._hitNode(pt.x, pt.y, 0.34);
        if (end >= 0 && end !== this._linkStart) {
          const addPair = (a, b) => {
            if (a === b || a < 0 || b < 0) return false;
            const exists = this.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
            if (exists) return false;
            const isM = this.tool === 'muscle';
            this.links.push({ a, b, isMuscle: isM, amp: 0.34, stiffness: isM ? 265 : 440 });
            return true;
          };
          const existsMain = this.links.some(
            (l) => (l.a === this._linkStart && l.b === end) || (l.a === end && l.b === this._linkStart),
          );
          if (!existsMain) {
            this._pushHistory();
            addPair(this._linkStart, end);
            if (this.symmetry) {
              const ma = this._findMirrorNode(this._linkStart);
              const mb = this._findMirrorNode(end);
              const targetA = ma >= 0 ? ma : Math.abs(this.nodes[this._linkStart].x) < 0.12 ? this._linkStart : -1;
              const targetB = mb >= 0 ? mb : Math.abs(this.nodes[end].x) < 0.12 ? end : -1;
              if (targetA >= 0 && targetB >= 0) addPair(targetA, targetB);
            }
            this.selected = { type: 'link', index: this.links.length - 1 };
            this.onChange?.();
            this.onSelect?.(this.getSelectedInfo());
          }
        }
      }
      this._dragNode = -1;
      this._dragMoved = false;
      this._dragPushed = false;
      this._linkStart = -1;
      this._hoverPos = null;
      this.draw();
    });
  }

  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(740 * dpr);
    const H = Math.round(350 * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }

    const ctx = this.canvas.getContext('2d');
    ctx.fillStyle = this.dark ? '#1f1d19' : '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Rejilla técnica (cada 0.25 m) y eje de simetría (x = 0)
    ctx.lineWidth = 1 * dpr;
    for (let gx = -2.0; gx <= 2.01; gx += 0.25) {
      const p = this._toScreen(gx, 0);
      const isMajor = Math.abs(gx * 2 - Math.round(gx * 2)) < 0.01;
      ctx.strokeStyle =
        Math.abs(gx) < 0.01
          ? this.symmetry
            ? 'rgba(27,77,137,0.45)'
            : this.dark
              ? 'rgba(236,231,220,0.12)'
              : 'rgba(23,21,17,0.12)'
          : isMajor
            ? this.dark
              ? 'rgba(236,231,220,0.07)'
              : 'rgba(23,21,17,0.06)'
            : this.dark
              ? 'rgba(236,231,220,0.03)'
              : 'rgba(23,21,17,0.025)';
      ctx.beginPath();
      ctx.moveTo(p.sx, 0);
      ctx.lineTo(p.sx, H);
      ctx.stroke();
    }
    for (let gy = 0.25; gy <= 2.5; gy += 0.25) {
      const p = this._toScreen(0, gy);
      const isMajor = Math.abs(gy * 2 - Math.round(gy * 2)) < 0.01;
      ctx.strokeStyle = isMajor
        ? this.dark
          ? 'rgba(236,231,220,0.07)'
          : 'rgba(23,21,17,0.06)'
        : this.dark
          ? 'rgba(236,231,220,0.03)'
          : 'rgba(23,21,17,0.025)';
      ctx.beginPath();
      ctx.moveTo(0, p.sy);
      ctx.lineTo(W, p.sy);
      ctx.stroke();
    }

    // Línea de suelo
    const ground = this._toScreen(0, 0);
    ctx.fillStyle = this.dark ? '#29251f' : '#efe9dc';
    ctx.fillRect(0, ground.sy, W, H - ground.sy);
    ctx.strokeStyle = this.dark ? '#696054' : '#9c9284';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, ground.sy);
    ctx.lineTo(W, ground.sy);
    ctx.stroke();

    // Si está activa la prueba de gravedad en vivo, dibujar la instancia física
    if (this.testingGravity && this.testBody) {
      const body = this.testBody;
      for (const lk of body.links) {
        const a = this._toScreen(body.nodes[lk.a].x, body.nodes[lk.a].y);
        const b = this._toScreen(body.nodes[lk.b].x, body.nodes[lk.b].y);
        ctx.strokeStyle = lk.isMuscle ? (this.dark ? '#e06d49' : '#c2451f') : this.dark ? '#b8b0a1' : '#3a362f';
        ctx.lineWidth = (lk.isMuscle ? 4.2 : 2.8) * dpr;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      body.nodes.forEach((n, idx) => {
        const p = this._toScreen(n.x, n.y);
        const rad = (7 + Math.sqrt(n.mass) * 3.5) * dpr;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
        ctx.fillStyle = n.grounded ? '#c27d16' : this.dark ? '#ece7dc' : '#171511';
        ctx.fill();
        ctx.fillStyle = this.dark ? '#171511' : '#fcfbf7';
        ctx.font = `700 ${8.5 * dpr}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), p.sx, p.sy);
      });
      ctx.fillStyle = this.dark ? '#5c98dc' : '#1b4d89';
      ctx.font = `700 ${11 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${this._testLabel} · ${body.time.toFixed(1)}s`, 14 * dpr, 12 * dpr);
      return;
    }

    // Enlaces del plano editable
    this.links.forEach((l, idx) => {
      const a = this._toScreen(this.nodes[l.a].x, this.nodes[l.a].y);
      const b = this._toScreen(this.nodes[l.b].x, this.nodes[l.b].y);
      const isSel = this.selected?.type === 'link' && this.selected.index === idx;
      if (isSel) {
        ctx.strokeStyle = this.dark ? '#5c98dc' : '#1b4d89';
        ctx.lineWidth = 9 * dpr;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      ctx.strokeStyle = l.isMuscle ? (this.dark ? '#e06d49' : '#c2451f') : this.dark ? '#b8b0a1' : '#3a362f';
      ctx.lineWidth = (l.isMuscle ? 4.2 : 2.8) * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    });

    // Enlace en arrastre
    if (this._linkStart >= 0 && this._hoverPos) {
      const a = this._toScreen(this.nodes[this._linkStart].x, this.nodes[this._linkStart].y);
      const b = this._toScreen(this._hoverPos.x, this._hoverPos.y);
      ctx.strokeStyle = this.tool === 'muscle' ? '#e06d49' : '#1b4d89';
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.lineWidth = 2.4 * dpr;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Nodos (tamaño según masa + anillo según agarre/fricción)
    this.nodes.forEach((n, idx) => {
      const p = this._toScreen(n.x, n.y);
      const mass = n.mass ?? 1.0;
      const fric = n.friction ?? 0.9;
      const rad = (7 + Math.sqrt(mass) * 3.5) * dpr;
      const isSel = this.selected?.type === 'node' && this.selected.index === idx;

      if (isSel) {
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, rad + 5 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = this.dark ? '#5c98dc' : '#1b4d89';
        ctx.lineWidth = 2.5 * dpr;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
      ctx.fillStyle = this.dark ? '#ece7dc' : '#171511';
      ctx.fill();

      // Anillo de agarre: ocre para goma (alta fricción), cobalto tenue para deslizador (baja fricción)
      ctx.lineWidth = 2.2 * dpr;
      ctx.strokeStyle = fric >= 0.8 ? '#c27d16' : fric <= 0.48 ? '#4998b3' : 'transparent';
      ctx.stroke();

      ctx.fillStyle = this.dark ? '#171511' : '#fcfbf7';
      ctx.font = `700 ${9 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), p.sx, p.sy);
    });
  }
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1e-6;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
