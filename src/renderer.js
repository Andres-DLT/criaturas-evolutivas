/**
 * Renderizador Canvas 2D de alta densidad para Criaturas Evolutivas:
 * - Escena de pista (terreno, marcas de distancia cada 5 m, sombras suaves,
 *   criaturas fantasma de la población, líder destacado con músculos por tensión)
 * - Mini-visor de activaciones neuronales (entrada -> oculta -> músculos)
 * - Curva de fitness generacional (Mejor / Media)
 */

import { terrainHeightAt } from './physics.js';

function pal(dark) {
  return dark
    ? {
        skyTop: '#161513',
        skyBot: '#1f1d19',
        groundFill: '#29251f',
        groundStroke: '#595146',
        ink: '#ece7dc',
        faint: '#8c8476',
        bone: '#c7bfb0',
        contract: '#e06d49',
        extend: '#49b3a9',
        cobalt: '#5c98dc',
        ochre: '#d89b3c',
        grid: 'rgba(236,231,220,0.09)',
      }
    : {
        skyTop: '#f8f5ee',
        skyBot: '#efe9dc',
        groundFill: '#ded6c6',
        groundStroke: '#8f8678',
        ink: '#171511',
        faint: '#7a7366',
        bone: '#4a453d',
        contract: '#c2451f',
        extend: '#176962',
        cobalt: '#1b4d89',
        ochre: '#a6690d',
        grid: 'rgba(23,21,17,0.08)',
      };
}

export function drawTrackScene(
  canvas,
  {
    bodies,
    leaderIdx = 0,
    terrainId,
    cameraX,
    finishX = null,
    dark = false,
    raceLabels = null,
    leaderTag = 'LÍDER',
    finishTag = 'META',
  },
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(860 * dpr);
  const H = Math.round(370 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.save();

  // Fondo editorial suave
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(1, p.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const ppm = 48 * dpr; // píxeles por metro
  const groundScreenY = H * 0.78;
  const toX = (wx) => W * 0.36 + (wx - cameraX) * ppm;
  const toY = (wy) => groundScreenY - wy * ppm;

  const minWorldX = cameraX - (W * 0.42) / ppm;
  const maxWorldX = cameraX + (W * 0.72) / ppm;

  // Guías verticales cada 5 metros
  const firstMark = Math.floor(minWorldX / 5) * 5;
  ctx.font = `600 ${10 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  for (let mx = firstMark; mx <= maxWorldX; mx += 5) {
    const sx = toX(mx);
    const gy = toY(terrainHeightAt(terrainId, mx));
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(sx, 14 * dpr);
    ctx.lineTo(sx, gy);
    ctx.stroke();
  }

  // Línea de meta en modo Carrera
  if (finishX !== null) {
    const fx = toX(finishX);
    const gy = toY(terrainHeightAt(terrainId, finishX));
    ctx.strokeStyle = p.contract;
    ctx.lineWidth = 2.4 * dpr;
    ctx.setLineDash([6 * dpr, 4 * dpr]);
    ctx.beginPath();
    ctx.moveTo(fx, 18 * dpr);
    ctx.lineTo(fx, gy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.contract;
    ctx.fillText(`${finishTag} ${finishX}m`, fx, 14 * dpr);
  }

  // Perfil continuo del terreno
  ctx.beginPath();
  ctx.moveTo(0, H);
  const stepPx = 6 * dpr;
  for (let sx = 0; sx <= W + stepPx; sx += stepPx) {
    const wx = cameraX + (sx - W * 0.36) / ppm;
    const wy = terrainHeightAt(terrainId, wx);
    ctx.lineTo(sx, toY(wy));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = p.groundFill;
  ctx.fill();

  ctx.strokeStyle = p.groundStroke;
  ctx.lineWidth = 2 * dpr;
  ctx.stroke();

  // Etiquetas de distancia sobre la banda de terreno para máxima legibilidad
  ctx.fillStyle = p.faint;
  for (let mx = firstMark; mx <= maxWorldX; mx += 5) {
    const sx = toX(mx);
    const gy = toY(terrainHeightAt(terrainId, mx));
    ctx.fillText(`${mx}m`, sx, Math.min(H - 8 * dpr, gy + 16 * dpr));
  }

  // Dibujar criaturas: primero fantasmas, luego protagonistas
  const drawCreature = (body, alpha, accentOverride, tagLabel, labelOffsetY = 0) => {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Enlaces (huesos y músculos coloreados por contracción / extensión)
    for (const lk of body.links) {
      const a = body.nodes[lk.a];
      const b = body.nodes[lk.b];
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.y));
      ctx.lineTo(toX(b.x), toY(b.y));
      ctx.lineCap = 'round';
      if (lk.isMuscle) {
        const act = lk.activation;
        ctx.strokeStyle = accentOverride || (act < 0 ? p.contract : p.extend);
        ctx.lineWidth = (3.4 + Math.abs(act) * 3.2) * dpr;
      } else {
        ctx.strokeStyle = accentOverride || p.bone;
        ctx.lineWidth = 2.6 * dpr;
      }
      ctx.stroke();
    }

    // Masas (nodos articulares)
    for (const pt of body.nodes) {
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), Math.max(4.5 * dpr, pt.radius * ppm * 0.72), 0, Math.PI * 2);
      ctx.fillStyle = pt.grounded ? p.ochre : p.ink;
      ctx.fill();
      ctx.strokeStyle = p.skyTop;
      ctx.lineWidth = 1.6 * dpr;
      ctx.stroke();
    }

    if (tagLabel) {
      const com = body.centerOfMass();
      const tx = toX(com.x);
      const ty = toY(com.y + 1.55) + labelOffsetY;
      ctx.globalAlpha = 1;
      ctx.fillStyle = accentOverride || p.ink;
      ctx.font = `700 ${11 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${tagLabel} · ${body.distance.toFixed(1)}m`, tx, Math.max(22 * dpr, ty));
    }
    ctx.restore();
  };

  if (raceLabels) {
    // Modo carrera: 0 = Campeona (cobalto), 1 = Tu Criatura (bermellón)
    const closeX =
      bodies[0] && bodies[1] && Math.abs(toX(bodies[0].centerOfMass().x) - toX(bodies[1].centerOfMass().x)) < 130 * dpr;
    if (bodies[0]) drawCreature(bodies[0], 0.92, p.cobalt, raceLabels[0], closeX ? -18 * dpr : 0);
    if (bodies[1]) drawCreature(bodies[1], 1.0, null, raceLabels[1], 0);
  } else {
    bodies.forEach((b, idx) => {
      if (idx === leaderIdx) return;
      drawCreature(b, 0.22, p.faint, null);
    });
    if (bodies[leaderIdx]) {
      drawCreature(bodies[leaderIdx], 1.0, null, leaderTag);
    }
  }

  ctx.restore();
}

export function drawBrainActivations(canvas, body, dark = false, muscLabel = 'MÚSC') {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(165 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!body) return;

  const cols = [
    { arr: body.lastInputs, x: W * 0.14, lbl: 'IN' },
    { arr: body.lastHidden, x: W * 0.5, lbl: 'H' },
    { arr: body.lastOutputs, x: W * 0.86, lbl: muscLabel },
  ];

  const coords = cols.map((col) => {
    const n = Math.max(1, col.arr.length);
    const padY = 22 * dpr;
    const span = H - padY * 2;
    return Array.from({ length: n }, (_, i) => ({
      x: col.x,
      y: n === 1 ? H / 2 : padY + (i / (n - 1)) * span,
      val: col.arr[i] ?? 0,
    }));
  });

  // Conexiones sutiles
  ctx.lineWidth = 0.8 * dpr;
  for (let c = 0; c < 2; c++) {
    for (const a of coords[c]) {
      for (const b of coords[c + 1]) {
        const s = Math.abs(a.val * b.val);
        ctx.strokeStyle = a.val * b.val >= 0 ? `rgba(27,77,137,${(0.08 + s * 0.45).toFixed(2)})` : `rgba(194,69,31,${(0.08 + s * 0.45).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  // Neuronas
  ctx.font = `600 ${8.5 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  coords.forEach((layer, li) => {
    ctx.fillStyle = p.faint;
    ctx.fillText(cols[li].lbl, cols[li].x, 12 * dpr);
    for (const n of layer) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, 4.4 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = n.val >= 0 ? p.extend : p.contract;
      ctx.globalAlpha = 0.25 + Math.min(1, Math.abs(n.val)) * 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  });
}

export function drawFitnessChart(canvas, history, dark = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(155 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!history.length) return;

  const padL = 38 * dpr;
  const padR = 12 * dpr;
  const padT = 14 * dpr;
  const padB = 24 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const maxGen = Math.max(5, history[history.length - 1].gen);
  const maxVal = Math.max(5, ...history.map((h) => h.bestEver)) * 1.1;
  const xOf = (g) => padL + (g / maxGen) * pw;
  const yOf = (v) => padT + (1 - Math.max(0, v) / maxVal) * ph;

  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1 * dpr;
  ctx.font = `500 ${9 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) {
    const v = (maxVal * i) / 3;
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + pw, y);
    ctx.stroke();
    ctx.fillText(`${v.toFixed(0)}m`, padL - 5 * dpr, y);
  }

  // Media generacional (verde petróleo)
  ctx.strokeStyle = p.extend;
  ctx.lineWidth = 1.6 * dpr;
  ctx.beginPath();
  history.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(xOf(pt.gen), yOf(pt.mean));
    else ctx.lineTo(xOf(pt.gen), yOf(pt.mean));
  });
  ctx.stroke();

  // Récord histórico (bermellón)
  ctx.strokeStyle = p.contract;
  ctx.lineWidth = 2.2 * dpr;
  ctx.beginPath();
  history.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(xOf(pt.gen), yOf(pt.bestEver));
    else ctx.lineTo(xOf(pt.gen), yOf(pt.bestEver));
  });
  ctx.stroke();
}
