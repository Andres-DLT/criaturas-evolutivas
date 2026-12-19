/**
 * Renderizador Canvas 2D "Caja de Cristal" de alta densidad para Criaturas Evolutivas v2:
 *  - Escena de pista: terreno con perfiles, vallas y rampas, estela del centro de masa,
 *    vectores de reacción en el suelo, polvo en pisadas, resaltado y ablación de músculos
 *  - Red neuronal interactiva (12 sensores -> capa oculta -> músculos) con coordenadas para hover/clic
 *  - Curva de fitness generacional interactiva con cursor de línea del tiempo (máquina del tiempo)
 */

import { terrainHeightAt } from './physics.js';

const SENSOR_SHORT = ['sω', 'cω', '2s', '2c', 'tl', 'vy', 'fR', 'fF', 'st', '+1', '+2', '+3'];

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
        trail: 'rgba(92,152,220,0.55)',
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
        trail: 'rgba(27,77,137,0.45)',
      };
}

export function drawTrackScene(
  canvas,
  {
    bodies,
    leaderIdx = 0,
    terrainId,
    taskId = 'velocidad',
    cameraX,
    finishX = null,
    dark = false,
    raceLabels = null,
    leaderTag = 'LÍDER',
    finishTag = 'META',
    showVectors = true,
    highlightedMuscle = -1,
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

  const ppm = 46 * dpr; // píxeles por metro
  const groundScreenY = H * 0.79;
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
    const gy = toY(terrainHeightAt(terrainId, mx, taskId));
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(sx, 14 * dpr);
    ctx.lineTo(sx, gy);
    ctx.stroke();
  }

  // Guías horizontales de altura para Salto de Altura
  if (taskId === 'salto_alto') {
    for (let h = 1; h <= 4; h++) {
      const sy = toY(h);
      if (sy < 14 * dpr) continue;
      ctx.strokeStyle = p.grid;
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(W, sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = p.faint;
      ctx.textAlign = 'left';
      ctx.fillText(`+${h}m`, 8 * dpr, sy - 4 * dpr);
    }
    ctx.textAlign = 'center';
  }

  // Línea de meta en modo Carrera (velocidad)
  if (finishX !== null && taskId === 'velocidad') {
    const fx = toX(finishX);
    const gy = toY(terrainHeightAt(terrainId, finishX, taskId));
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
  const stepPx = 4 * dpr;
  for (let sx = 0; sx <= W + stepPx; sx += stepPx) {
    const wx = cameraX + (sx - W * 0.36) / ppm;
    const wy = terrainHeightAt(terrainId, wx, taskId);
    ctx.lineTo(sx, toY(wy));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = p.groundFill;
  ctx.fill();

  ctx.strokeStyle = p.groundStroke;
  ctx.lineWidth = 2 * dpr;
  ctx.stroke();

  // Etiquetas de distancia sobre la franja del terreno
  ctx.fillStyle = p.faint;
  for (let mx = firstMark; mx <= maxWorldX; mx += 5) {
    const sx = toX(mx);
    const gy = toY(terrainHeightAt(terrainId, mx, taskId));
    ctx.fillText(`${mx}m`, sx, Math.min(H - 8 * dpr, gy + 16 * dpr));
  }

  // Estela del centro de masa del protagonista (si showVectors activo)
  const focusBody = raceLabels ? bodies[1] : bodies[leaderIdx];
  if (showVectors && focusBody?.comTrail?.length > 2) {
    ctx.save();
    ctx.strokeStyle = p.trail;
    ctx.lineWidth = 1.8 * dpr;
    ctx.setLineDash([3 * dpr, 4 * dpr]);
    ctx.beginPath();
    focusBody.comTrail.forEach((pt, idx) => {
      const sx = toX(pt.x);
      const sy = toY(pt.y);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Indicador de altura máxima en Salto de Altura
  if (taskId === 'salto_alto' && focusBody && focusBody.peakHeight > 0.08) {
    const baseG = terrainHeightAt(terrainId, focusBody.centerOfMass().x, taskId);
    const py = toY(baseG + focusBody.peakHeight);
    ctx.save();
    ctx.strokeStyle = p.contract;
    ctx.lineWidth = 1.5 * dpr;
    ctx.setLineDash([5 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.moveTo(toX(focusBody.centerOfMass().x) - 55 * dpr, py);
    ctx.lineTo(toX(focusBody.centerOfMass().x) + 55 * dpr, py);
    ctx.stroke();
    ctx.restore();
  }

  const drawCreature = (body, alpha, accentOverride, tagLabel, labelOffsetY = 0, isFocus = false) => {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Polvo sutil al pisar el suelo
    if (isFocus && body.dustPuffs?.length) {
      for (const puff of body.dustPuffs) {
        ctx.beginPath();
        ctx.arc(toX(puff.x), toY(puff.y), (2.5 + (1 - puff.life) * 5) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = dark ? `rgba(216,155,60,${(puff.life * 0.25).toFixed(2)})` : `rgba(143,134,120,${(puff.life * 0.28).toFixed(2)})`;
        ctx.fill();
      }
    }

    // Enlaces (huesos y músculos, con resaltado y ablación de caja de cristal)
    let muscleSlot = 0;
    for (const lk of body.links) {
      const a = body.nodes[lk.a];
      const b = body.nodes[lk.b];
      const ax = toX(a.x);
      const ay = toY(a.y);
      const bx = toX(b.x);
      const by = toY(b.y);
      const isHi = isFocus && lk.isMuscle && muscleSlot === highlightedMuscle;

      if (isHi) {
        ctx.save();
        ctx.strokeStyle = p.ochre;
        ctx.lineWidth = 10 * dpr;
        ctx.globalAlpha = 0.45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineCap = 'round';
      if (lk.isMuscle) {
        if (lk.ablated) {
          ctx.strokeStyle = p.faint;
          ctx.lineWidth = 2.4 * dpr;
          ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.stroke();
          ctx.setLineDash([]);
          // Pequeña cruz de músculo paralizado
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5;
          ctx.strokeStyle = p.contract;
          ctx.lineWidth = 1.8 * dpr;
          ctx.beginPath();
          ctx.moveTo(mx - 4 * dpr, my - 4 * dpr);
          ctx.lineTo(mx + 4 * dpr, my + 4 * dpr);
          ctx.moveTo(mx + 4 * dpr, my - 4 * dpr);
          ctx.lineTo(mx - 4 * dpr, my + 4 * dpr);
          ctx.stroke();
        } else {
          const act = lk.activation;
          ctx.strokeStyle = accentOverride || (act < 0 ? p.contract : p.extend);
          ctx.lineWidth = (3.3 + Math.abs(act) * 3.3 + (isHi ? 1.5 : 0)) * dpr;
          ctx.stroke();
        }
        muscleSlot++;
      } else {
        ctx.strokeStyle = accentOverride || p.bone;
        ctx.lineWidth = 2.6 * dpr;
        ctx.stroke();
      }
    }

    // Vectores de fuerza de reacción en los pies apoyados
    if (isFocus && showVectors) {
      for (const pt of body.nodes) {
        if (!pt.grounded) continue;
        const mag = Math.hypot(pt.grx, pt.gry);
        if (mag < 8) continue;
        const scale = Math.min(34 * dpr, mag * 0.24 * dpr) / mag;
        const sx = toX(pt.x);
        const sy = toY(pt.y);
        const ex = sx + pt.grx * scale;
        const ey = sy - pt.gry * scale;
        ctx.save();
        ctx.strokeStyle = p.ochre;
        ctx.lineWidth = 2.0 * dpr;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // Punta de flecha
        const ang = Math.atan2(ey - sy, ex - sx);
        ctx.fillStyle = p.ochre;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - 5.5 * dpr * Math.cos(ang - 0.45), ey - 5.5 * dpr * Math.sin(ang - 0.45));
        ctx.lineTo(ex - 5.5 * dpr * Math.cos(ang + 0.45), ey - 5.5 * dpr * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Masas (nodos articulares escalados por masa + color por apoyo/agarre)
    for (const pt of body.nodes) {
      const r = Math.max(4.4 * dpr, pt.radius * ppm * 0.78);
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), r, 0, Math.PI * 2);
      ctx.fillStyle = pt.grounded ? p.ochre : pt.friction <= 0.48 ? p.cobalt : p.ink;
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
      const val =
        taskId === 'salto_alto'
          ? `↑${body.peakHeight.toFixed(2)}m`
          : taskId === 'salto_largo'
            ? `↷${body.maxAirborneSpan.toFixed(1)}m`
            : `${body.distance.toFixed(1)}m`;
      ctx.fillText(`${tagLabel} · ${val}`, tx, Math.max(22 * dpr, ty));
    }
    ctx.restore();
  };

  if (raceLabels) {
    const closeX =
      bodies[0] && bodies[1] && Math.abs(toX(bodies[0].centerOfMass().x) - toX(bodies[1].centerOfMass().x)) < 135 * dpr;
    if (bodies[0]) drawCreature(bodies[0], 0.92, p.cobalt, raceLabels[0], closeX ? -18 * dpr : 0, false);
    if (bodies[1]) drawCreature(bodies[1], 1.0, null, raceLabels[1], 0, true);
  } else {
    bodies.forEach((b, idx) => {
      if (idx === leaderIdx) return;
      drawCreature(b, 0.2, p.faint, null, 0, false);
    });
    if (bodies[leaderIdx]) {
      drawCreature(bodies[leaderIdx], 1.0, null, leaderTag, 0, true);
    }
  }

  ctx.restore();
}

/**
 * Dibuja la red neuronal en vivo y devuelve las coordenadas de sus neuronas
 * para soportar inspección por hover y ablación (cirugía) de músculos por clic.
 */
export function drawBrainActivations(
  canvas,
  body,
  { dark = false, muscLabel = 'MÚSC', hover = null } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(188 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!body) return null;

  const cols = [
    { arr: body.lastInputs, x: W * 0.17, lbl: 'IN (12)' },
    { arr: body.lastHidden, x: W * 0.51, lbl: 'H' },
    { arr: body.lastOutputs, x: W * 0.83, lbl: muscLabel },
  ];

  const coords = cols.map((col, colIdx) => {
    const n = Math.max(1, col.arr.length);
    const padY = 22 * dpr;
    const span = H - padY - 10 * dpr;
    return Array.from({ length: n }, (_, i) => ({
      x: col.x,
      y: n === 1 ? H / 2 : padY + (i / (n - 1)) * span,
      r: (colIdx === 2 ? 5.6 : 4.2) * dpr,
      idx: i,
      val: col.arr[i] ?? 0,
      ablated: colIdx === 2 && body.disabledMuscles?.has(i),
    }));
  });

  // Conexiones
  for (let c = 0; c < 2; c++) {
    for (const a of coords[c]) {
      for (const b of coords[c + 1]) {
        const focused =
          (hover?.layer === 'input' && c === 0 && hover.index === a.idx) ||
          (hover?.layer === 'output' && c === 1 && hover.index === b.idx);
        const s = Math.abs(a.val * b.val);
        ctx.lineWidth = (focused ? 1.5 : 0.75) * dpr;
        const alpha = focused ? 0.35 + s * 0.6 : 0.06 + s * 0.34;
        ctx.strokeStyle =
          a.val * b.val >= 0
            ? `rgba(27,77,137,${alpha.toFixed(2)})`
            : `rgba(194,69,31,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  // Cabeceras y neuronas
  ctx.font = `600 ${8.2 * dpr}px "IBM Plex Mono", monospace`;
  coords.forEach((layer, li) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.faint;
    ctx.fillText(cols[li].lbl, cols[li].x, 12 * dpr);

    for (const n of layer) {
      const isHovered =
        (li === 0 && hover?.layer === 'input' && hover.index === n.idx) ||
        (li === 2 && hover?.layer === 'output' && hover.index === n.idx);

      if (isHovered) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 3.2 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = p.ochre;
        ctx.lineWidth = 2 * dpr;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      if (n.ablated) {
        ctx.fillStyle = dark ? '#3a342c' : '#e6dfd1';
        ctx.fill();
        ctx.strokeStyle = p.contract;
        ctx.lineWidth = 1.6 * dpr;
        ctx.stroke();
        // Cruz de cirugía / ablación
        ctx.beginPath();
        ctx.moveTo(n.x - 3 * dpr, n.y - 3 * dpr);
        ctx.lineTo(n.x + 3 * dpr, n.y + 3 * dpr);
        ctx.moveTo(n.x + 3 * dpr, n.y - 3 * dpr);
        ctx.lineTo(n.x - 3 * dpr, n.y + 3 * dpr);
        ctx.stroke();
      } else {
        ctx.fillStyle = n.val >= 0 ? p.extend : p.contract;
        ctx.globalAlpha = 0.25 + Math.min(1, Math.abs(n.val)) * 0.75;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Etiquetas laterales compactas
      ctx.font = `500 ${7.4 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHovered ? p.ink : p.faint;
      if (li === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(SENSOR_SHORT[n.idx] ?? String(n.idx), n.x - 7 * dpr, n.y);
      } else if (li === 2) {
        ctx.textAlign = 'left';
        ctx.fillText(`M${n.idx + 1}`, n.x + 8 * dpr, n.y);
      }
    }
  });

  return { W, H, inputs: coords[0], hidden: coords[1], outputs: coords[2] };
}

/**
 * Dibuja la curva de evolución (Récord histórico y Media) y devuelve geometría
 * para clicar cualquier generación (máquina del tiempo interactiva).
 */
export function drawFitnessChart(canvas, history, { dark = false, selectedGen = null, unit = 'm' } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(158 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!history.length) return null;

  const padL = 40 * dpr;
  const padR = 12 * dpr;
  const padT = 14 * dpr;
  const padB = 22 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const minGen = history[0].gen;
  const maxGen = Math.max(minGen + 1, history[history.length - 1].gen);
  const maxVal = Math.max(3, ...history.map((h) => h.bestEver)) * 1.12;
  const xOf = (g) => padL + ((g - minGen) / (maxGen - minGen)) * pw;
  const yOf = (v) => padT + (1 - Math.max(0, v) / maxVal) * ph;

  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1 * dpr;
  ctx.font = `500 ${8.5 * dpr}px "IBM Plex Mono", monospace`;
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
    ctx.fillText(`${v.toFixed(maxVal < 5 ? 1 : 0)}${unit}`, padL - 5 * dpr, y);
  }

  // Etiquetas de generación en el eje X
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`G${minGen}`, padL, padT + ph + 5 * dpr);
  ctx.fillText(`G${Math.round((minGen + maxGen) / 2)}`, padL + pw / 2, padT + ph + 5 * dpr);
  ctx.fillText(`G${maxGen}`, padL + pw, padT + ph + 5 * dpr);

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

  // Cursor de línea del tiempo (máquina del tiempo interactiva)
  if (selectedGen !== null) {
    const pt = history.reduce((best, cur) =>
      Math.abs(cur.gen - selectedGen) < Math.abs(best.gen - selectedGen) ? cur : best,
    );
    const sx = xOf(pt.gen);
    const sy = yOf(pt.bestEver);
    ctx.strokeStyle = p.cobalt;
    ctx.lineWidth = 1.4 * dpr;
    ctx.setLineDash([3 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.moveTo(sx, padT);
    ctx.lineTo(sx, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(sx, sy, 4.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = p.cobalt;
    ctx.fill();
    ctx.strokeStyle = dark ? '#23201c' : '#ffffff';
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
  }

  return { W, H, padL, pw, minGen, maxGen };
}
