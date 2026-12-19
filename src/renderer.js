/**
 * Renderizador Canvas 2D "Caja de Cristal" para Criaturas Evolutivas v3:
 *  - Pista biomecánica: cuencas de agua (estanque y triatlón), 3 rayos láser de visión,
 *    estela del centro de masa, vectores de reacción en el suelo, cajas dinámicas, viento y Mano de Dios
 *  - Cerebro caja de cristal: 14 sensores -> capa oculta con arcos de memoria recurrente -> músculos (hover/ablación)
 *  - Diagrama biomecánico de marcha (Hildebrand footfall chart) con clasificación automática
 *  - Árbol filogenético vivo de especies con mini-siluetas anatómicas clicables
 *  - Arena Karl Sims: colisión cuerpo a cuerpo en Sumo, Rey de la Colina y Duelo de Balón
 */

import { terrainHeightAt, waterLevelAt } from './physics.js';

const SENSOR_SHORT = ['sω', 'cω', '2s', '2c', 'tl', 'vy', 'fR', 'fF', 'st', '+1', '+2', '+3', 'aq', 'ft'];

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
        waterFill: 'rgba(73,179,169,0.22)',
        waterStroke: 'rgba(73,179,169,0.72)',
        laser: 'rgba(216,155,60,0.68)',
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
        waterFill: 'rgba(23,105,98,0.18)',
        waterStroke: 'rgba(23,105,98,0.68)',
        laser: 'rgba(166,105,13,0.62)',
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
    env = null, // { gravityScale, windX, grab, crates, time }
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

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(1, p.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const ppm = 46 * dpr;
  const groundScreenY = H * 0.77;
  const toX = (wx) => W * 0.36 + (wx - cameraX) * ppm;
  const toY = (wy) => groundScreenY - wy * ppm;

  const minWorldX = cameraX - (W * 0.42) / ppm;
  const maxWorldX = cameraX + (W * 0.72) / ppm;

  // Guías verticales cada 5 m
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
    ctx.lineTo(sx, Math.min(H, gy));
    ctx.stroke();
  }

  // Líneas de viento si hay viento activo
  const windX = env?.windX ?? 0;
  if (Math.abs(windX) > 0.2) {
    const t = env?.time ?? 0;
    const dir = windX > 0 ? 1 : -1;
    ctx.save();
    ctx.strokeStyle = p.cobalt;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.4 * dpr;
    for (let row = 0; row < 4; row++) {
      const sy = (34 + row * 38) * dpr;
      const shift = (((t * windX * 42) % 180) + 180) % 180;
      for (let bx = -120; bx < W + 120; bx += 180) {
        const x0 = bx + shift * dpr * 0.5;
        const len = (22 + Math.abs(windX) * 4) * dpr * dir;
        ctx.beginPath();
        ctx.moveTo(x0, sy);
        ctx.lineTo(x0 + len, sy);
        ctx.lineTo(x0 + len - 5 * dpr * dir, sy - 3.5 * dpr);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Guías horizontales en Salto de Altura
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

  // Volumen de agua translúcida (estanque / triatlón)
  if (terrainId === 'estanque' || terrainId === 'triatlon') {
    const t = env?.time ?? 0;
    const stepPx = 6 * dpr;
    ctx.save();
    ctx.beginPath();
    let inSegment = false;
    let segStartSx = 0;
    const waterPts = [];
    for (let sx = 0; sx <= W + stepPx; sx += stepPx) {
      const wx = cameraX + (sx - W * 0.36) / ppm;
      const wY = waterLevelAt(terrainId, wx);
      const gY = terrainHeightAt(terrainId, wx, taskId);
      if (Number.isFinite(wY) && wY > gY) {
        const wave = 0.025 * Math.sin(wx * 2.6 - t * 3.2);
        if (!inSegment) {
          inSegment = true;
          segStartSx = sx;
          waterPts.length = 0;
        }
        waterPts.push({ sx, wy: toY(wY + wave), gy: toY(gY) });
      } else if (inSegment && waterPts.length > 1) {
        drawWaterPolygon(ctx, waterPts, p);
        inSegment = false;
      }
    }
    if (inSegment && waterPts.length > 1) {
      drawWaterPolygon(ctx, waterPts, p);
    }
    void segStartSx;
    ctx.restore();
  }

  // Línea de meta en modo Carrera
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

  // Perfil sólido del terreno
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

  // Etiquetas métricas cada 5 m
  ctx.fillStyle = p.faint;
  for (let mx = firstMark; mx <= maxWorldX; mx += 5) {
    const sx = toX(mx);
    const gy = toY(terrainHeightAt(terrainId, mx, taskId));
    ctx.fillText(`${mx}m`, sx, Math.min(H - 8 * dpr, gy + 16 * dpr));
  }

  // Cajas físicas lanzadas sobre la pista
  if (env?.crates?.length) {
    for (const cr of env.crates) {
      const cx = toX(cr.x);
      const cy = toY(cr.y);
      const rr = cr.r * ppm;
      ctx.save();
      ctx.fillStyle = dark ? '#38322a' : '#e6dcc9';
      ctx.strokeStyle = p.ink;
      ctx.lineWidth = 1.8 * dpr;
      ctx.beginPath();
      ctx.roundRect(cx - rr, cy - rr, rr * 2, rr * 2, 4 * dpr);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = p.faint;
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      ctx.moveTo(cx - rr * 0.7, cy - rr * 0.7);
      ctx.lineTo(cx + rr * 0.7, cy + rr * 0.7);
      ctx.moveTo(cx + rr * 0.7, cy - rr * 0.7);
      ctx.lineTo(cx - rr * 0.7, cy + rr * 0.7);
      ctx.stroke();
      ctx.restore();
    }
  }

  const focusBody = raceLabels ? bodies[1] : bodies[leaderIdx];

  // Estela del centro de masa + 3 rayos láser telemétricos (+1m, +2.2m, +3.6m)
  if (showVectors && focusBody) {
    if (focusBody.comTrail?.length > 2) {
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

    if (focusBody.sensorRays?.length) {
      ctx.save();
      ctx.strokeStyle = p.laser;
      ctx.fillStyle = p.laser;
      ctx.lineWidth = 1.25 * dpr;
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      for (const ray of focusBody.sensorRays) {
        const sx1 = toX(ray.x1);
        const sy1 = toY(ray.y1);
        const sx2 = toX(ray.x2);
        const sy2 = toY(ray.y2);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(sx2, sy2, 2.8 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.setLineDash([3 * dpr, 3 * dpr]);
      }
      ctx.restore();
    }
  }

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

    if (isFocus && body.dustPuffs?.length) {
      for (const puff of body.dustPuffs) {
        ctx.beginPath();
        ctx.arc(toX(puff.x), toY(puff.y), (2.5 + (1 - puff.life) * 5) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = dark
          ? `rgba(216,155,60,${(puff.life * 0.25).toFixed(2)})`
          : `rgba(143,134,120,${(puff.life * 0.28).toFixed(2)})`;
        ctx.fill();
      }
    }
    if (isFocus && body.splashPuffs?.length) {
      for (const sp of body.splashPuffs) {
        ctx.beginPath();
        ctx.arc(toX(sp.x), toY(sp.y), 2.4 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = p.waterStroke;
        ctx.globalAlpha = sp.life * 0.8;
        ctx.fill();
        ctx.globalAlpha = alpha;
      }
    }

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

    for (const pt of body.nodes) {
      const r = Math.max(4.4 * dpr, pt.radius * ppm * 0.78);
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), r, 0, Math.PI * 2);
      ctx.fillStyle = pt.grounded ? p.ochre : pt.inWater ? p.extend : pt.friction <= 0.48 ? p.cobalt : p.ink;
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

  // Correa elástica de la Mano de Dios cuando el usuario sujeta un nodo en vivo
  if (env?.grab && bodies[leaderIdx]?.nodes[env.grab.nodeIdx]) {
    const gp = bodies[leaderIdx].nodes[env.grab.nodeIdx];
    const gx = toX(gp.x);
    const gy = toY(gp.y);
    const mx = toX(env.grab.wx);
    const my = toY(env.grab.wy);
    ctx.save();
    ctx.strokeStyle = p.cobalt;
    ctx.lineWidth = 2.2 * dpr;
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(mx, my, 6 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Etiqueta ambiental si gravedad != 1g o viento != 0
  const gScale = env?.gravityScale ?? 1;
  if (Math.abs(gScale - 1) > 0.02 || Math.abs(windX) > 0.2) {
    ctx.fillStyle = p.cobalt;
    ctx.font = `600 ${10 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(
      `G ${gScale.toFixed(2)}g${Math.abs(windX) > 0.2 ? ` · V ${windX > 0 ? '+' : ''}${windX.toFixed(1)}m/s` : ''}`,
      12 * dpr,
      20 * dpr,
    );
  }

  ctx.restore();

  return {
    toWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
      const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * H;
      return {
        wx: cameraX + (sx - W * 0.36) / ppm,
        wy: (groundScreenY - sy) / ppm,
      };
    },
  };
}

function drawWaterPolygon(ctx, pts, p) {
  ctx.beginPath();
  ctx.moveTo(pts[0].sx, pts[0].wy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].wy);
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].sx, pts[i].gy);
  ctx.closePath();
  ctx.fillStyle = p.waterFill;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(pts[0].sx, pts[0].wy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].sx, pts[i].wy);
  ctx.strokeStyle = p.waterStroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Red neuronal interactiva (14 sensores -> capa oculta con memoria recurrente -> músculos).
 */
export function drawBrainActivations(
  canvas,
  body,
  { dark = false, muscLabel = 'MÚSC', hover = null } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(196 * dpr);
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
    { arr: body.lastInputs, x: W * 0.17, lbl: 'IN (14)' },
    { arr: body.lastHidden, x: W * 0.51, lbl: 'H · REC' },
    { arr: body.lastOutputs, x: W * 0.83, lbl: muscLabel },
  ];

  const coords = cols.map((col, colIdx) => {
    const n = Math.max(1, col.arr.length);
    const padY = 22 * dpr;
    const span = H - padY - 10 * dpr;
    return Array.from({ length: n }, (_, i) => ({
      x: col.x,
      y: n === 1 ? H / 2 : padY + (i / (n - 1)) * span,
      r: (colIdx === 2 ? 5.4 : 3.9) * dpr,
      idx: i,
      val: col.arr[i] ?? 0,
      recW: colIdx === 1 ? (body.genome?.brain?.wh?.[i] ?? 0) : 0,
      ablated: colIdx === 2 && body.disabledMuscles?.has(i),
    }));
  });

  for (let c = 0; c < 2; c++) {
    for (const a of coords[c]) {
      for (const b of coords[c + 1]) {
        const focused =
          (hover?.layer === 'input' && c === 0 && hover.index === a.idx) ||
          (hover?.layer === 'output' && c === 1 && hover.index === b.idx);
        const s = Math.abs(a.val * b.val);
        ctx.lineWidth = (focused ? 1.5 : 0.72) * dpr;
        const alpha = focused ? 0.35 + s * 0.6 : 0.05 + s * 0.32;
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

  coords.forEach((layer, li) => {
    ctx.font = `600 ${8.0 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.faint;
    ctx.fillText(cols[li].lbl, cols[li].x, 12 * dpr);

    for (const n of layer) {
      // Arco de memoria recurrente en neuronas ocultas
      if (li === 1 && Math.abs(n.recW) > 0.14) {
        ctx.save();
        ctx.strokeStyle = n.recW > 0 ? p.cobalt : p.contract;
        ctx.globalAlpha = Math.min(0.75, 0.2 + Math.abs(n.recW) * 0.35);
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.arc(n.x + 4.5 * dpr, n.y, 3.6 * dpr, -Math.PI * 0.75, Math.PI * 0.75);
        ctx.stroke();
        ctx.restore();
      }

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

      ctx.font = `500 ${7.1 * dpr}px "IBM Plex Mono", monospace`;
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
 * Diagrama biomecánico de pisadas Hildebrand (contactos suelo / agua en el tiempo).
 */
export function drawGaitDiagram(canvas, body, { dark = false, gaitText = 'TROTE' } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(108 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!body) return;

  const numNodes = Math.min(8, body.nodes.length);
  const padL = 28 * dpr;
  const padR = 10 * dpr;
  const padT = 20 * dpr;
  const padB = 8 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const rowH = ph / Math.max(1, numNodes);

  // Encabezado: clasificación de marcha + factor de apoyo (duty factor)
  let contactCount = 0;
  let totalSlots = 0;
  for (const f of body.gaitHistory) {
    for (let i = 0; i < numNodes; i++) {
      totalSlots++;
      if (f.contacts[i] > 0) contactCount++;
    }
  }
  const dutyPct = totalSlots ? Math.round((contactCount / totalSlots) * 100) : 0;

  ctx.font = `700 ${8.5 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = p.cobalt;
  ctx.fillText(gaitText, padL, 5 * dpr);

  ctx.textAlign = 'right';
  ctx.font = `500 ${8.0 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.fillText(`Duty ${dutyPct}%`, W - padR, 5 * dpr);

  const hist = body.gaitHistory;
  const maxCols = 120;
  const colW = pw / maxCols;

  for (let i = 0; i < numNodes; i++) {
    const ry = padT + i * rowH;
    ctx.fillStyle = p.faint;
    ctx.font = `600 ${7.4 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`N${i + 1}`, padL - 5 * dpr, ry + rowH * 0.5);

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(padL, ry + rowH * 0.5);
    ctx.lineTo(padL + pw, ry + rowH * 0.5);
    ctx.stroke();

    const offset = Math.max(0, maxCols - hist.length);
    for (let c = 0; c < hist.length; c++) {
      const state = hist[c].contacts[i] ?? 0;
      if (state === 0) continue;
      ctx.fillStyle = state === 2 ? p.extend : p.ochre;
      ctx.fillRect(
        padL + (offset + c) * colW,
        ry + rowH * 0.18,
        Math.max(1.5 * dpr, colW + 0.4 * dpr),
        Math.max(2.5 * dpr, rowH * 0.64),
      );
    }
  }
}

/**
 * Árbol filogenético interactivo de especies con mini-siluetas anatómicas clicables.
 */
export function drawPhylogenyTree(canvas, phylogeny, { dark = false, activeSpId = null } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(820 * dpr);
  const H = Math.round(156 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!Array.isArray(phylogeny) || !phylogeny.length) return [];

  const byId = new Map(phylogeny.map((s) => [s.id, s]));
  const children = new Map(phylogeny.map((s) => [s.id, []]));
  let root = phylogeny[0];
  for (const s of phylogeny) {
    if (s.parentId && byId.has(s.parentId) && s.parentId !== s.id) {
      children.get(s.parentId).push(s);
    } else if (s !== root && !s.parentId) {
      root = s;
    }
  }
  // Conectar huérfanos por poda a la raíz
  for (const s of phylogeny) {
    if (s !== root && (!s.parentId || !byId.has(s.parentId))) {
      children.get(root.id).push(s);
    }
  }

  // Asignar profundidad y orden vertical DFS sin cruces
  const depthMap = new Map();
  const yOrder = new Map();
  let leafCounter = 0;
  let maxDepth = 0;

  const dfs = (node, depth) => {
    depthMap.set(node.id, depth);
    if (depth > maxDepth) maxDepth = depth;
    const kids = children.get(node.id) || [];
    if (!kids.length) {
      yOrder.set(node.id, leafCounter++);
      return yOrder.get(node.id);
    }
    let sumY = 0;
    for (const k of kids) sumY += dfs(k, depth + 1);
    const avg = sumY / kids.length;
    yOrder.set(node.id, avg);
    return avg;
  };
  dfs(root, 0);

  const minGen = Math.min(...phylogeny.map((s) => s.gen));
  const maxGen = Math.max(minGen + 1, ...phylogeny.map((s) => s.gen));
  const padL = 54 * dpr;
  const padR = 78 * dpr;
  const padT = 28 * dpr;
  const padB = 32 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const denomLeaves = Math.max(1, leafCounter - 1);

  const pos = new Map();
  for (const s of phylogeny) {
    const dNorm = maxDepth > 0 ? (depthMap.get(s.id) ?? 0) / maxDepth : 0;
    const gNorm = (s.gen - minGen) / (maxGen - minGen);
    const blendX = maxDepth > 0 ? 0.52 * dNorm + 0.48 * gNorm : gNorm;
    const x = phylogeny.length === 1 ? W * 0.25 : padL + blendX * pw;
    const y = leafCounter <= 1 ? H * 0.5 : padT + ((yOrder.get(s.id) ?? 0) / denomLeaves) * ph;
    pos.set(s.id, { x, y });
  }

  // Ramas curvas padre -> hijo
  ctx.lineWidth = 1.8 * dpr;
  for (const s of phylogeny) {
    const kids = children.get(s.id) || [];
    const p0 = pos.get(s.id);
    for (const k of kids) {
      const p1 = pos.get(k.id);
      const midX = (p0.x + p1.x) * 0.5;
      ctx.strokeStyle = activeSpId === k.id ? p.cobalt : p.grid.replace('0.08', '0.26').replace('0.09', '0.28');
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(midX, p0.y, midX, p1.y, p1.x, p1.y);
      ctx.stroke();
    }
  }

  // Nodos de especie con mini-silueta anatómica + etiqueta
  const hitBoxes = [];
  for (const s of phylogeny) {
    const { x, y } = pos.get(s.id);
    const isAct = activeSpId === s.id;
    const r = 14 * dpr;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isAct ? (dark ? '#233246' : '#e5eef9') : dark ? '#2c2823' : '#f6f2e9';
    ctx.fill();
    ctx.lineWidth = (isAct ? 2.4 : 1.4) * dpr;
    ctx.strokeStyle = isAct ? p.cobalt : p.groundStroke;
    ctx.stroke();

    // Mini-silueta del genoma dentro del círculo
    if (s.genome?.nodes?.length) {
      const ns = s.genome.nodes;
      const minX = Math.min(...ns.map((n) => n.x));
      const maxX = Math.max(...ns.map((n) => n.x));
      const minY = Math.min(...ns.map((n) => n.y));
      const maxY = Math.max(...ns.map((n) => n.y));
      const span = Math.max(0.8, maxX - minX, maxY - minY);
      const scale = (r * 1.18) / span;
      const cx0 = (minX + maxX) * 0.5;
      const cy0 = (minY + maxY) * 0.5;

      ctx.lineWidth = 1.2 * dpr;
      for (const lk of s.genome.links) {
        const a = ns[lk.a];
        const b = ns[lk.b];
        if (!a || !b) continue;
        ctx.strokeStyle = lk.isMuscle ? p.contract : p.bone;
        ctx.beginPath();
        ctx.moveTo(x + (a.x - cx0) * scale, y - (a.y - cy0) * scale);
        ctx.lineTo(x + (b.x - cx0) * scale, y - (b.y - cy0) * scale);
        ctx.stroke();
      }
    }

    // Etiqueta debajo/al lado del nodo
    ctx.font = `600 ${7.8 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = isAct ? p.cobalt : p.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`G${s.gen}·${s.sig}`, x, y + r + 3 * dpr);

    ctx.font = `500 ${7.2 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = p.faint;
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${s.fitness.toFixed(1)}m`, x, y - r - 2 * dpr);

    hitBoxes.push({ id: s.id, x, y, r: r + 6 * dpr, W, H, species: s });
  }

  return hitBoxes;
}

/**
 * Curva de evolución interactiva (máquina del tiempo).
 */
export function drawFitnessChart(canvas, history, { dark = false, selectedGen = null, unit = 'm' } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(145 * dpr);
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

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`G${minGen}`, padL, padT + ph + 5 * dpr);
  ctx.fillText(`G${Math.round((minGen + maxGen) / 2)}`, padL + pw / 2, padT + ph + 5 * dpr);
  ctx.fillText(`G${maxGen}`, padL + pw, padT + ph + 5 * dpr);

  ctx.strokeStyle = p.extend;
  ctx.lineWidth = 1.6 * dpr;
  ctx.beginPath();
  history.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(xOf(pt.gen), yOf(pt.mean));
    else ctx.lineTo(xOf(pt.gen), yOf(pt.mean));
  });
  ctx.stroke();

  ctx.strokeStyle = p.contract;
  ctx.lineWidth = 2.2 * dpr;
  ctx.beginPath();
  history.forEach((pt, i) => {
    if (i === 0) ctx.moveTo(xOf(pt.gen), yOf(pt.bestEver));
    else ctx.lineTo(xOf(pt.gen), yOf(pt.bestEver));
  });
  ctx.stroke();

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

/**
 * Renderizador de la Arena Karl Sims (Sumo, Rey de la Colina, Duelo de Balón)
 * con colisión física entre las dos criaturas.
 */
export function drawArenaScene(
  canvas,
  arenaSim,
  { dark = false, leftLabel = 'ROJA', rightLabel = 'AZUL', summitLabel = 'CIMA', goalLabel = 'META', grab = null } = {},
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

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(1, p.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  if (!arenaSim) {
    ctx.restore();
    return null;
  }

  const ppm = 54 * dpr;
  const groundScreenY = H * 0.78;
  const toX = (wx) => W * 0.5 + wx * ppm;
  const toY = (wy) => groundScreenY - wy * ppm;

  // Guías simétricas del ring
  ctx.font = `600 ${10 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  for (let mx = -6; mx <= 6; mx += 2) {
    const sx = toX(mx);
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(sx, 18 * dpr);
    ctx.lineTo(sx, H);
    ctx.stroke();
  }

  // Marcadores especiales por modalidad Karl Sims
  if (arenaSim.arenaMode === 'sumo') {
    for (const edge of [-4.8, 4.8]) {
      const ex = toX(edge);
      ctx.strokeStyle = p.contract;
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(ex, 24 * dpr);
      ctx.lineTo(ex, toY(0.55));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (arenaSim.arenaMode === 'colina') {
    const cx = toX(0);
    const cy = toY(arenaSim.arenaHeightAt(0));
    ctx.strokeStyle = p.ochre;
    ctx.lineWidth = 2 * dpr;
    ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.beginPath();
    ctx.moveTo(cx, 20 * dpr);
    ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.ochre;
    ctx.fillText(`★ ${summitLabel}`, cx, 16 * dpr);
  } else if (arenaSim.arenaMode === 'balon') {
    for (const [gx, col] of [
      [-5.4, p.cobalt],
      [5.4, p.contract],
    ]) {
      const sx = toX(gx);
      ctx.strokeStyle = col;
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.moveTo(sx, toY(0));
      ctx.lineTo(sx, toY(2.3));
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillText(goalLabel, sx, toY(2.42));
    }
  }

  // Perfil del terreno de la Arena
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let sx = 0; sx <= W + 4 * dpr; sx += 4 * dpr) {
    const wx = (sx - W * 0.5) / ppm;
    ctx.lineTo(sx, toY(arenaSim.arenaHeightAt(wx)));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = p.groundFill;
  ctx.fill();
  ctx.strokeStyle = p.groundStroke;
  ctx.lineWidth = 2.2 * dpr;
  ctx.stroke();

  const drawFighter = (body, mainColor, label, offsetY = 0) => {
    for (const lk of body.links) {
      const a = body.nodes[lk.a];
      const b = body.nodes[lk.b];
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.y));
      ctx.lineTo(toX(b.x), toY(b.y));
      ctx.lineCap = 'round';
      if (lk.isMuscle) {
        ctx.strokeStyle = mainColor;
        ctx.lineWidth = (3.5 + Math.abs(lk.activation) * 3.2) * dpr;
      } else {
        ctx.strokeStyle = p.bone;
        ctx.lineWidth = 2.7 * dpr;
      }
      ctx.stroke();
    }
    for (const pt of body.nodes) {
      const r = Math.max(4.6 * dpr, pt.radius * ppm * 0.78);
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), r, 0, Math.PI * 2);
      ctx.fillStyle = pt.grounded ? p.ochre : mainColor;
      ctx.fill();
      ctx.strokeStyle = p.skyTop;
      ctx.lineWidth = 1.6 * dpr;
      ctx.stroke();
    }
    const com = body.centerOfMass();
    ctx.fillStyle = mainColor;
    ctx.font = `700 ${11 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(label, toX(com.x), Math.max(24 * dpr, toY(com.y + 1.45) + offsetY));
  };

  const closeFighters =
    Math.abs(toX(arenaSim.left.centerOfMass().x) - toX(arenaSim.right.centerOfMass().x)) < 120 * dpr;
  drawFighter(arenaSim.left, p.contract, leftLabel, 0);
  drawFighter(arenaSim.right, p.cobalt, rightLabel, closeFighters ? -18 * dpr : 0);

  // Balón físico en Duelo de Balón
  if (arenaSim.ball) {
    const bx = toX(arenaSim.ball.x);
    const by = toY(arenaSim.ball.y);
    const br = arenaSim.ball.r * ppm;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = p.ochre;
    ctx.fill();
    ctx.lineWidth = 2.2 * dpr;
    ctx.strokeStyle = p.ink;
    ctx.stroke();
  }

  // Chispas de choque cuerpo a cuerpo
  for (const sp of arenaSim.sparks) {
    ctx.beginPath();
    ctx.arc(toX(sp.x), toY(sp.y), (3 + (1 - sp.life) * 7) * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = p.ochre;
    ctx.globalAlpha = sp.life;
    ctx.lineWidth = 1.8 * dpr;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Correa Mano de Dios en la Arena
  if (grab) {
    let gx = null;
    let gy = null;
    if (grab.side === 'ball' && arenaSim.ball) {
      gx = toX(arenaSim.ball.x);
      gy = toY(arenaSim.ball.y);
    } else if (grab.side === 'left' && arenaSim.left.nodes[grab.nodeIdx]) {
      gx = toX(arenaSim.left.nodes[grab.nodeIdx].x);
      gy = toY(arenaSim.left.nodes[grab.nodeIdx].y);
    } else if (grab.side === 'right' && arenaSim.right.nodes[grab.nodeIdx]) {
      gx = toX(arenaSim.right.nodes[grab.nodeIdx].x);
      gy = toY(arenaSim.right.nodes[grab.nodeIdx].y);
    }
    if (gx !== null) {
      ctx.strokeStyle = p.ochre;
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(toX(grab.wx), toY(grab.wy));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
  return {
    toWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
      const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * H;
      return {
        wx: (sx - W * 0.5) / ppm,
        wy: (groundScreenY - sy) / ppm,
      };
    },
  };
}
