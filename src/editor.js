/**
 * Editor interactivo de criatura (Modo Esculpir):
 * Permite colocar masas, arrastrarlas, conectar huesos o músculos y eliminar piezas
 * sobre un plano técnico antes de entrenar su cerebro y competir contra la campeona.
 */

import { createBrain, PRNG } from './evolution.js';

export class CreatureEditor {
  constructor(canvas, onChange) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.tool = 'muscle'; // 'node' | 'muscle' | 'bone' | 'erase'
    this.dark = false;
    this.nodes = [];
    this.links = [];
    this._dragNode = -1;
    this._linkStart = -1;
    this._hoverPos = null;

    this._bindPointer();
  }

  loadGenome(genome) {
    this.nodes = genome.nodes.map((n) => ({ x: n.x, y: n.y, friction: n.friction ?? 0.9 }));
    this.links = genome.links.map((l) => ({ a: l.a, b: l.b, isMuscle: Boolean(l.isMuscle) }));
    this.draw();
    this.onChange?.();
  }

  exportGenome(seed = 2026) {
    const validLinks = this.links.filter((l) => l.a !== l.b && l.a < this.nodes.length && l.b < this.nodes.length);
    const muscles = validLinks.filter((l) => l.isMuscle).length;
    return {
      templateId: 'custom',
      nodes: this.nodes.map((n) => ({ x: n.x, y: n.y, friction: n.y < 0.55 ? 0.95 : 0.72 })),
      links: validLinks.map((l) => ({
        a: l.a,
        b: l.b,
        isMuscle: l.isMuscle,
        stiffness: l.isMuscle ? 260 : 420,
        amp: 0.34,
      })),
      brain: createBrain(Math.max(1, muscles), new PRNG(seed)),
    };
  }

  _toWorld(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = (ev.clientX - rect.left) / rect.width;
    const ny = (ev.clientY - rect.top) / rect.height;
    return {
      x: Math.max(-1.8, Math.min(1.8, (nx - 0.5) * 4.6)),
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

  _bindPointer() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      const pt = this._toWorld(ev);
      const hit = this._hitNode(pt.x, pt.y);

      if (this.tool === 'node') {
        if (hit >= 0) {
          this._dragNode = hit;
        } else if (this.nodes.length < 12) {
          this.nodes.push({ x: Number(pt.x.toFixed(2)), y: Number(pt.y.toFixed(2)), friction: pt.y < 0.5 ? 0.94 : 0.72 });
          this.onChange?.();
        }
      } else if (this.tool === 'muscle' || this.tool === 'bone') {
        if (hit >= 0) {
          this._linkStart = hit;
          this._hoverPos = pt;
        }
      } else if (this.tool === 'erase') {
        if (hit >= 0 && this.nodes.length > 3) {
          this.nodes.splice(hit, 1);
          this.links = this.links
            .filter((l) => l.a !== hit && l.b !== hit)
            .map((l) => ({
              ...l,
              a: l.a > hit ? l.a - 1 : l.a,
              b: l.b > hit ? l.b - 1 : l.b,
            }));
          this.onChange?.();
        } else {
          // Borrar enlace más cercano
          let bestL = -1;
          let bestD = 0.16;
          this.links.forEach((l, idx) => {
            const a = this.nodes[l.a];
            const b = this.nodes[l.b];
            const d = distToSegment(pt.x, pt.y, a.x, a.y, b.x, b.y);
            if (d < bestD) {
              bestD = d;
              bestL = idx;
            }
          });
          if (bestL >= 0) {
            this.links.splice(bestL, 1);
            this.onChange?.();
          }
        }
      }
      this.draw();
    });

    window.addEventListener('pointermove', (ev) => {
      if (this._dragNode < 0 && this._linkStart < 0) return;
      const pt = this._toWorld(ev);
      if (this._dragNode >= 0) {
        this.nodes[this._dragNode].x = Number(pt.x.toFixed(2));
        this.nodes[this._dragNode].y = Number(pt.y.toFixed(2));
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
          const exists = this.links.some(
            (l) => (l.a === this._linkStart && l.b === end) || (l.a === end && l.b === this._linkStart)
          );
          if (!exists) {
            this.links.push({ a: this._linkStart, b: end, isMuscle: this.tool === 'muscle' });
            this.onChange?.();
          }
        }
      }
      this._dragNode = -1;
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

    // Línea de suelo
    const ground = this._toScreen(0, 0);
    ctx.strokeStyle = this.dark ? '#696054' : '#9c9284';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, ground.sy);
    ctx.lineTo(W, ground.sy);
    ctx.stroke();

    // Enlaces actuales
    for (const l of this.links) {
      const a = this._toScreen(this.nodes[l.a].x, this.nodes[l.a].y);
      const b = this._toScreen(this.nodes[l.b].x, this.nodes[l.b].y);
      ctx.strokeStyle = l.isMuscle ? (this.dark ? '#e06d49' : '#c2451f') : this.dark ? '#b8b0a1' : '#3a362f';
      ctx.lineWidth = (l.isMuscle ? 4.2 : 2.8) * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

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

    // Nodos
    this.nodes.forEach((n, idx) => {
      const p = this._toScreen(n.x, n.y);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 10 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = this.dark ? '#ece7dc' : '#171511';
      ctx.fill();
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
