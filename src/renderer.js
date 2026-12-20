/**
 * Renderizador Canvas 2D "Caja de Cristal" para Criaturas Evolutivas v3:
 *  - Pista biomecánica: cuencas de agua (estanque y triatlón), 3 rayos láser de visión,
 *    estela del centro de masa, vectores de reacción en el suelo, cajas dinámicas, viento y Mano de Dios
 *  - Cerebro caja de cristal: 14 sensores -> capa oculta con arcos de memoria recurrente -> músculos (hover/ablación)
 *  - Diagrama biomecánico de marcha (Hildebrand footfall chart) con clasificación automática
 *  - Árbol filogenético vivo de especies con mini-siluetas anatómicas clicables
 *  - Arena Karl Sims: colisión cuerpo a cuerpo en Sumo, Rey de la Colina y Duelo de Balón
 */

import { terrainHeightAt, waterLevelAt, surfaceMaterialAt } from './physics.js';
import { ECO_MIN_X, ECO_MAX_X, ecosystemGroundAt } from './ecosystem.js';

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
    compareLabels = null,
    leaderTag = 'LÍDER',
    finishTag = 'META',
    showVectors = true,
    showHydrostatic = true,
    biomeLabels = { ice: 'HIELO', trampoline: 'TRAMPOLÍN', mud: 'BARRO' },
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

  // Bandas superficiales de materiales físicos en terreno Biomas (hielo, trampolín, barro)
  if (terrainId === 'biomas') {
    const matColors = {
      ice: dark ? '#6ec4e8' : '#3a95c4',
      trampoline: dark ? '#e8a23d' : '#c67a0e',
      mud: dark ? '#6d4c34' : '#7b5538',
    };
    const matStep = 4 * dpr;
    ctx.save();
    ctx.lineCap = 'butt';
    for (let sx = 0; sx < W; sx += matStep) {
      const wx = cameraX + (sx - W * 0.36) / ppm;
      const mat = surfaceMaterialAt('biomas', wx);
      if (mat === 'normal') continue;
      const y1 = toY(terrainHeightAt('biomas', wx, taskId));
      const y2 = toY(terrainHeightAt('biomas', wx + matStep / ppm, taskId));
      ctx.strokeStyle = matColors[mat];
      ctx.lineWidth = (mat === 'trampoline' ? 6.5 : 5.2) * dpr;
      ctx.beginPath();
      ctx.moveTo(sx, y1 + 1.5 * dpr);
      ctx.lineTo(sx + matStep + 1, y2 + 1.5 * dpr);
      ctx.stroke();
    }
    // Etiquetas de zona cada ciclo de 18 m (hielo 4..10, trampolín 10..15, barro 15..22)
    ctx.font = `700 ${8.5 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    const startCycle = Math.max(0, Math.floor((minWorldX - 4) / 18));
    const endCycle = Math.ceil((maxWorldX - 4) / 18);
    for (let cyc = startCycle; cyc <= endCycle; cyc++) {
      const base = 4 + cyc * 18;
      const zones = [
        { x: base + 3.0, col: matColors.ice, lbl: biomeLabels.ice || 'HIELO' },
        { x: base + 8.5, col: matColors.trampoline, lbl: biomeLabels.trampoline || 'TRAMPOLÍN' },
        { x: base + 14.5, col: matColors.mud, lbl: biomeLabels.mud || 'BARRO' },
      ];
      for (const z of zones) {
        const zx = toX(z.x);
        if (zx < -40 || zx > W + 40) continue;
        const zy = toY(terrainHeightAt('biomas', z.x, taskId));
        ctx.fillStyle = z.col;
        ctx.fillText(z.lbl, zx, Math.min(H - 18 * dpr, zy + 28 * dpr));
      }
    }
    ctx.restore();
  }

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

  const focusBody = raceLabels || compareLabels ? bodies[1] : bodies[leaderIdx];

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

    if (isFocus && showHydrostatic && body._hullIndices?.length >= 3) {
      ctx.save();
      ctx.beginPath();
      body._hullIndices.forEach((nIdx, k) => {
        const pt = body.nodes[nIdx];
        const sx = toX(pt.x);
        const sy = toY(pt.y);
        if (k === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = dark ? 'rgba(73,179,169,0.11)' : 'rgba(23,105,98,0.08)';
      ctx.fill();
      ctx.restore();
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
  } else if (compareLabels) {
    // Comparativa educativa: bodies[0] = Gen 1 (gris pizarra), bodies[1] = Campeona (a todo color)
    const x0 = bodies[0] ? toX(bodies[0].centerOfMass().x) : 0;
    const x1 = bodies[1] ? toX(bodies[1].centerOfMass().x) : 0;
    const closeX = bodies[0] && bodies[1] && Math.abs(x0 - x1) < 150 * dpr;
    if (bodies[0]) {
      const offLeft = x0 < 95 * dpr;
      drawCreature(bodies[0], 0.78, p.faint, offLeft ? null : compareLabels[0], closeX ? -19 * dpr : 0, false);
      if (offLeft) {
        const badgeText = `◀ ${compareLabels[0]} · ${bodies[0].distance.toFixed(1)}m`;
        ctx.save();
        ctx.font = `700 ${9.5 * dpr}px "IBM Plex Mono", monospace`;
        const tw = ctx.measureText(badgeText).width + 14 * dpr;
        ctx.fillStyle = dark ? 'rgba(35,32,28,0.9)' : 'rgba(252,251,247,0.92)';
        ctx.strokeStyle = p.faint;
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.roundRect(10 * dpr, H * 0.42, tw, 22 * dpr, 6 * dpr);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, 17 * dpr, H * 0.42 + 11 * dpr);
        ctx.restore();
      }
    }
    if (bodies[1]) drawCreature(bodies[1], 1.0, null, compareLabels[1], 0, true);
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
  const grabTarget = compareLabels ? bodies[1] : bodies[leaderIdx];
  if (env?.grab && grabTarget?.nodes[env.grab.nodeIdx]) {
    const gp = grabTarget.nodes[env.grab.nodeIdx];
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
 * Red neuronal interactiva con bandas visuales agrupadas (RITMO / CUERPO / ENTORNO)
 * para entender a simple vista qué entra, qué recuerda y qué músculo mueve.
 */
export function drawBrainActivations(
  canvas,
  body,
  {
    dark = false,
    muscLabel = 'MÚSC',
    colLabels = null,
    groupLabels = ['RITMO', 'CUERPO', 'ENTORNO'],
    hover = null,
  } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(202 * dpr);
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
    { arr: body.lastInputs, x: W * 0.25, lbl: colLabels?.[0] || 'SENSORES' },
    { arr: body.lastHidden, x: W * 0.56, lbl: colLabels?.[1] || 'MEMORIA' },
    { arr: body.lastOutputs, x: W * 0.85, lbl: colLabels?.[2] || muscLabel },
  ];

  const coords = cols.map((col, colIdx) => {
    const n = Math.max(1, col.arr.length);
    const padY = 22 * dpr;
    const span = H - padY - 10 * dpr;
    return Array.from({ length: n }, (_, i) => ({
      x: col.x,
      y: n === 1 ? H / 2 : padY + (i / (n - 1)) * span,
      r: (colIdx === 2 ? 5.3 : 3.8) * dpr,
      idx: i,
      val: col.arr[i] ?? 0,
      recW: colIdx === 1 ? (body.genome?.brain?.wh?.[i] ?? 0) : 0,
      ablated: colIdx === 2 && body.disabledMuscles?.has(i),
    }));
  });

  // Bandas visuales agrupando los 14 sensores en 3 categorías legibles (RITMO / CUERPO / ENTORNO)
  const inPts = coords[0];
  if (inPts.length >= 14) {
    const groups = [
      { start: 0, end: 3, label: groupLabels[0] || 'RITMO', color: p.cobalt },
      { start: 4, end: 8, label: groupLabels[1] || 'CUERPO', color: p.extend },
      { start: 9, end: 13, label: groupLabels[2] || 'ENTORNO', color: p.ochre },
    ];
    for (const gr of groups) {
      const yTop = inPts[gr.start].y - 5 * dpr;
      const yBot = inPts[gr.end].y + 5 * dpr;
      const yMid = (yTop + yBot) * 0.5;
      ctx.save();
      ctx.fillStyle = gr.color;
      ctx.globalAlpha = dark ? 0.14 : 0.08;
      ctx.fillRect(5 * dpr, yTop, W * 0.24 - 6 * dpr, yBot - yTop);
      ctx.globalAlpha = 0.85;
      ctx.fillRect(5 * dpr, yTop, 2.6 * dpr, yBot - yTop);
      ctx.font = `700 ${6.8 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(gr.label, 10 * dpr, yMid);
      ctx.restore();
    }
  }

  const Hcount = body.lastHidden?.length || 10;
  for (let c = 0; c < 2; c++) {
    for (const a of coords[c]) {
      for (const b of coords[c + 1]) {
        const focused =
          (hover?.layer === 'input' && c === 0 && hover.index === a.idx) ||
          (hover?.layer === 'output' && c === 1 && hover.index === b.idx);
        const s = Math.abs(a.val * b.val);
        const dw = c === 1 && body.deltaW2 ? Math.abs(body.deltaW2[b.idx * Hcount + a.idx] || 0) : 0;
        const isPlastic = dw > 0.05;
        ctx.lineWidth = (focused ? 1.55 : isPlastic ? 0.9 + Math.min(1.4, dw * 1.4) : 0.72) * dpr;
        const alpha = focused ? 0.38 + s * 0.6 : isPlastic ? Math.min(0.88, 0.25 + dw * 0.95) : 0.05 + s * 0.32;
        if (isPlastic) {
          ctx.strokeStyle = dark
            ? `rgba(216,155,60,${alpha.toFixed(2)})`
            : `rgba(182,115,14,${alpha.toFixed(2)})`;
        } else {
          ctx.strokeStyle =
            a.val * b.val >= 0
              ? `rgba(27,77,137,${alpha.toFixed(2)})`
              : `rgba(194,69,31,${alpha.toFixed(2)})`;
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  coords.forEach((layer, li) => {
    ctx.font = `600 ${7.8 * dpr}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = p.faint;
    ctx.fillText(cols[li].lbl, cols[li].x, 12 * dpr);

    for (const n of layer) {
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

      ctx.font = `500 ${6.9 * dpr}px "IBM Plex Mono", monospace`;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHovered ? p.ink : p.faint;
      if (li === 0) {
        ctx.textAlign = 'right';
        ctx.fillText(SENSOR_SHORT[n.idx] ?? String(n.idx), n.x - 6 * dpr, n.y);
      } else if (li === 2) {
        ctx.textAlign = 'left';
        ctx.fillText(`M${n.idx + 1}`, n.x + 7.5 * dpr, n.y);
      }
    }
  });

  return { W, H, inputs: coords[0], hidden: coords[1], outputs: coords[2] };
}

/**
 * Diagrama biomecánico de pisadas Hildebrand con leyenda clara (Apoyo %, Suelo, Agua, Aire).
 */
export function drawGaitDiagram(
  canvas,
  body,
  { dark = false, gaitText = 'TROTE', stanceLabel = 'Apoyo', legendLabels = ['Suelo', 'Agua'] } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(320 * dpr);
  const H = Math.round(118 * dpr);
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
  const padB = 18 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const rowH = ph / Math.max(1, numNodes);

  let contactCount = 0;
  let totalSlots = 0;
  for (const f of body.gaitHistory) {
    for (let i = 0; i < numNodes; i++) {
      totalSlots++;
      if (f.contacts[i] > 0) contactCount++;
    }
  }
  const dutyPct = totalSlots ? Math.round((contactCount / totalSlots) * 100) : 0;

  ctx.font = `700 ${8.3 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = p.cobalt;
  ctx.fillText(gaitText, padL, 5 * dpr);

  ctx.textAlign = 'right';
  ctx.font = `500 ${7.8 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.fillText(`${stanceLabel}: ${dutyPct}%`, W - padR, 5 * dpr);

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

  // Mini leyenda al pie
  const ly = H - 10 * dpr;
  ctx.font = `500 ${7.2 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.ochre;
  ctx.fillRect(padL, ly - 3 * dpr, 7 * dpr, 6 * dpr);
  ctx.fillStyle = p.faint;
  ctx.fillText(legendLabels[0] || 'Suelo', padL + 10 * dpr, ly);

  ctx.fillStyle = p.extend;
  ctx.fillRect(padL + 56 * dpr, ly - 3 * dpr, 7 * dpr, 6 * dpr);
  ctx.fillStyle = p.faint;
  ctx.fillText(legendLabels[1] || 'Agua', padL + 66 * dpr, ly);
}

/**
 * Diagrama visual educativo: "¿Cómo nace la siguiente generación?"
 * Dibuja Padre A × Padre B -> Hijo Mutado con mini-siluetas anatómicas reales
 * resaltando en ámbar la pieza mutada del hijo.
 */
export function drawGeneticsRecipe(
  canvas,
  birth,
  {
    dark = false,
    labels = { parentA: 'Padre A', parentB: 'Padre B', child: 'Hijo mutado', cross: 'Cruce', mutate: '+ Mutación' },
  } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(780 * dpr);
  const H = Math.round(130 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!birth?.parentA || !birth?.child) return;

  const drawMiniBox = (cx, cy, bw, bh, genome, title, sub, accentColor, hiNode = -1, hiLink = -1) => {
    ctx.save();
    ctx.fillStyle = dark ? '#1b1916' : '#f8f5ee';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 9 * dpr);
    ctx.fill();
    ctx.stroke();

    // Título superior
    ctx.font = `700 ${9 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(title, cx, cy - bh / 2 + 7 * dpr);

    // Mini-silueta biomecánica
    const ns = genome.nodes;
    const minX = Math.min(...ns.map((n) => n.x));
    const maxX = Math.max(...ns.map((n) => n.x));
    const minY = Math.min(...ns.map((n) => n.y));
    const maxY = Math.max(...ns.map((n) => n.y));
    const span = Math.max(1.2, maxX - minX, maxY - minY);
    const scale = (bh * 0.44) / span;
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const scx = cx;
    const scy = cy + 2 * dpr;

    genome.links.forEach((lk, idx) => {
      const a = ns[lk.a];
      const b = ns[lk.b];
      if (!a || !b) return;
      const ax = scx + (a.x - midX) * scale;
      const ay = scy - (a.y - midY) * scale;
      const bx = scx + (b.x - midX) * scale;
      const by = scy - (b.y - midY) * scale;
      if (idx === hiLink) {
        ctx.strokeStyle = p.ochre;
        ctx.lineWidth = 6 * dpr;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = lk.isMuscle ? p.contract : p.bone;
      ctx.lineWidth = (lk.isMuscle ? 2.5 : 1.7) * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    });

    ns.forEach((n, idx) => {
      const nx = scx + (n.x - midX) * scale;
      const ny = scy - (n.y - midY) * scale;
      if (idx === hiNode) {
        ctx.beginPath();
        ctx.arc(nx, ny, 6.2 * dpr, 0, Math.PI * 2);
        ctx.strokeStyle = p.ochre;
        ctx.lineWidth = 2 * dpr;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(nx, ny, 3.0 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = idx === hiNode ? p.ochre : p.ink;
      ctx.fill();
    });

    // Subtítulo inferior
    ctx.font = `600 ${8.2 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = p.faint;
    ctx.textBaseline = 'bottom';
    ctx.fillText(sub, cx, cy + bh / 2 - 6 * dpr);
    ctx.restore();
  };

  const bw = 185 * dpr;
  const bh = 104 * dpr;
  const cy = H * 0.5;
  const xA = W * 0.16;
  const xB = W * 0.47;
  const xC = W * 0.83;

  const pB = birth.parentB || birth.parentA;
  const subA = `${birth.fitA?.toFixed(1) ?? '—'} m · ${birth.parentA.nodes.length}m/${birth.parentA.links.filter((l) => l.isMuscle).length}M`;
  const subB = `${birth.fitB?.toFixed(1) ?? '—'} m · ${pB.nodes.length}m/${pB.links.filter((l) => l.isMuscle).length}M`;
  const subC = `Gen ${birth.gen + 1} · ${birth.child.nodes.length}m/${birth.child.links.filter((l) => l.isMuscle).length}M`;

  drawMiniBox(xA, cy, bw, bh, birth.parentA, labels.parentA, subA, p.cobalt);
  drawMiniBox(xB, cy, bw, bh, pB, labels.parentB, subB, p.extend);
  drawMiniBox(xC, cy, bw + 18 * dpr, bh, birth.child, labels.child, subC, p.contract, birth.changedNodeIdx, birth.changedLinkIdx);

  // Símbolo de Cruce (×) entre Padre A y Padre B
  const midAB = (xA + xB) * 0.5;
  ctx.fillStyle = p.ink;
  ctx.font = `700 ${17 * dpr}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('×', midAB, cy - 5 * dpr);
  ctx.font = `600 ${7.8 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.fillText(labels.cross, midAB, cy + 16 * dpr);

  // Flecha (+ Mutación) hacia el Hijo
  const arrStart = xB + bw / 2 + 8 * dpr;
  const arrEnd = xC - (bw + 18 * dpr) / 2 - 10 * dpr;
  ctx.strokeStyle = p.ochre;
  ctx.lineWidth = 2.2 * dpr;
  ctx.beginPath();
  ctx.moveTo(arrStart, cy);
  ctx.lineTo(arrEnd, cy);
  ctx.stroke();
  ctx.fillStyle = p.ochre;
  ctx.beginPath();
  ctx.moveTo(arrEnd + 5 * dpr, cy);
  ctx.lineTo(arrEnd - 3 * dpr, cy - 5 * dpr);
  ctx.lineTo(arrEnd - 3 * dpr, cy + 5 * dpr);
  ctx.closePath();
  ctx.fill();

  ctx.font = `700 ${8 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(labels.mutate, (arrStart + arrEnd) * 0.5, cy - 12 * dpr);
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

/**
 * Mapa de calor 5×5 MAP-Elites (Complejidad morfológica × Eficiencia energética).
 * Dibuja la silueta y récord de cada especie descubierta y devuelve cajas clicables.
 */
export function drawMapElitesAtlas(
  canvas,
  atlasGrid = {},
  {
    dark = false,
    activeKey = null,
    xTitle = 'COMPLEJIDAD (MASAS)',
    yTitle = 'EFICIENCIA (m/J)',
  } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(780 * dpr);
  const H = Math.round(220 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const padL = 74 * dpr;
  const padR = 16 * dpr;
  const padT = 18 * dpr;
  const padB = 34 * dpr;
  const gw = W - padL - padR;
  const gh = H - padT - padB;
  const cols = 5;
  const rows = 5;
  const gap = 5 * dpr;
  const cellW = (gw - gap * (cols - 1)) / cols;
  const cellH = (gh - gap * (rows - 1)) / rows;

  const entries = Object.values(atlasGrid || {}).filter((c) => c?.genome);
  const maxFit = Math.max(4, ...entries.map((c) => c.fitness || 0));

  const colLabels = ['3m', '4m', '5m', '6m', '7+m'];
  const rowLabels = ['0–2', '2–4', '4–6', '6–9', '9+'];

  const hitCells = [];

  for (let row = 0; row < rows; row++) {
    // row 4 arriba (mayor eficiencia), row 0 abajo
    const y = padT + (rows - 1 - row) * (cellH + gap);
    ctx.font = `600 ${8 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = p.faint;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(rowLabels[row], padL - 8 * dpr, y + cellH * 0.5);

    for (let col = 0; col < cols; col++) {
      const x = padL + col * (cellW + gap);
      const key = `${col},${row}`;
      const cell = atlasGrid?.[key];
      const isAct = activeKey === key;

      if (cell?.genome) {
        const norm = Math.max(0.08, Math.min(1, (cell.fitness || 0) / maxFit));
        const fill = dark
          ? `rgba(${Math.round(40 + norm * 165)}, ${Math.round(92 + (1 - norm) * 65)}, ${Math.round(96 - norm * 42)}, 0.42)`
          : `rgba(${Math.round(30 + norm * 168)}, ${Math.round(128 - norm * 42)}, ${Math.round(118 - norm * 70)}, ${(0.16 + norm * 0.28).toFixed(2)})`;
        ctx.fillStyle = fill;
      } else {
        ctx.fillStyle = dark ? '#1a1815' : '#f4f0e8';
      }

      ctx.strokeStyle = isAct ? p.cobalt : cell?.genome ? p.groundStroke : p.grid;
      ctx.lineWidth = (isAct ? 2.4 : 1.1) * dpr;
      ctx.beginPath();
      ctx.roundRect(x, y, cellW, cellH, 5 * dpr);
      ctx.fill();
      ctx.stroke();

      if (cell?.genome) {
        // Mini silueta en la mitad izquierda + fitness en la mitad derecha
        const ns = cell.genome.nodes;
        const minX = Math.min(...ns.map((n) => n.x));
        const maxX = Math.max(...ns.map((n) => n.x));
        const minY = Math.min(...ns.map((n) => n.y));
        const maxY = Math.max(...ns.map((n) => n.y));
        const span = Math.max(0.9, maxX - minX, maxY - minY);
        const scale = (cellH * 0.62) / span;
        const cx0 = (minX + maxX) * 0.5;
        const cy0 = (minY + maxY) * 0.5;
        const sx0 = x + cellW * 0.3;
        const sy0 = y + cellH * 0.52;

        ctx.lineWidth = 1.25 * dpr;
        for (const lk of cell.genome.links) {
          const a = ns[lk.a];
          const b = ns[lk.b];
          if (!a || !b) continue;
          ctx.strokeStyle = lk.isMuscle ? p.contract : p.bone;
          ctx.beginPath();
          ctx.moveTo(sx0 + (a.x - cx0) * scale, sy0 - (a.y - cy0) * scale);
          ctx.lineTo(sx0 + (b.x - cx0) * scale, sy0 - (b.y - cy0) * scale);
          ctx.stroke();
        }

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${9 * dpr}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = p.ink;
        ctx.fillText(`${cell.fitness.toFixed(1)}m`, x + cellW - 7 * dpr, y + cellH * 0.38);

        ctx.font = `500 ${7.3 * dpr}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = p.faint;
        ctx.fillText(`G${cell.gen}·${cell.muscles}M`, x + cellW - 7 * dpr, y + cellH * 0.72);

        hitCells.push({ key, x, y, w: cellW, h: cellH, W, H, cell });
      }
    }
  }

  // Etiquetas eje X (Complejidad)
  ctx.font = `600 ${8.2 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let col = 0; col < cols; col++) {
    const cx = padL + col * (cellW + gap) + cellW * 0.5;
    ctx.fillText(colLabels[col], cx, padT + gh + 5 * dpr);
  }
  ctx.font = `700 ${7.6 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.ink;
  ctx.fillText(xTitle, padL + gw * 0.5, H - 12 * dpr);

  // Etiqueta vertical eje Y (Eficiencia)
  ctx.save();
  ctx.translate(15 * dpr, padT + gh * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.ink;
  ctx.fillText(yTitle, 0, 0);
  ctx.restore();

  return hitCells;
}

/**
 * Renderizador del Ecosistema Vivo (Modo 5): pradera continua [-13.5m, +13.5m],
 * brotes energéticos, herbívoros, depredadores, barras de energía y eventos de nacimiento/caza.
 */
export function drawEcosystemScene(
  canvas,
  ecoWorld,
  { dark = false, herbLabel = 'H', predLabel = 'D', grab = null } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(860 * dpr);
  const H = Math.round(350 * dpr);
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
  if (!ecoWorld) {
    ctx.restore();
    return null;
  }

  const worldSpan = ECO_MAX_X - ECO_MIN_X;
  const ppm = (W * 0.94) / worldSpan;
  const groundScreenY = H * 0.78;
  const toX = (wx) => W * 0.5 + wx * ppm;
  const toY = (wy) => groundScreenY - wy * ppm;

  // Guías discretas del valle
  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1 * dpr;
  for (let mx = -12; mx <= 12; mx += 4) {
    const sx = toX(mx);
    ctx.beginPath();
    ctx.moveTo(sx, 16 * dpr);
    ctx.lineTo(sx, H);
    ctx.stroke();
  }

  // Relieve de la pradera
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let sx = 0; sx <= W + 4 * dpr; sx += 4 * dpr) {
    const wx = (sx - W * 0.5) / ppm;
    ctx.lineTo(sx, toY(ecosystemGroundAt(wx)));
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = dark ? '#252820' : '#dad7c5';
  ctx.fill();
  ctx.strokeStyle = dark ? '#4b5a44' : '#738263';
  ctx.lineWidth = 2.4 * dpr;
  ctx.stroke();

  // Brotes de comida (energía vegetal)
  for (const f of ecoWorld.food) {
    const fx = toX(f.x);
    const fy = toY(f.y);
    const r = Math.max(4.5 * dpr, f.radius * ppm);
    ctx.save();
    ctx.strokeStyle = p.extend;
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.moveTo(fx, toY(ecosystemGroundAt(f.x)));
    ctx.lineTo(fx, fy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fillStyle = dark ? '#56c78d' : '#2a8f5e';
    ctx.fill();
    ctx.strokeStyle = p.skyTop;
    ctx.lineWidth = 1.2 * dpr;
    ctx.stroke();
    ctx.restore();
  }

  // Organismos vivos (herbívoros en verde/turquesa, depredadores en terracota)
  for (const org of ecoWorld.organisms) {
    const body = org.body;
    const isPred = org.diet === 'predator';
    const mainCol = isPred ? p.contract : p.extend;
    const com = body.centerOfMass();

    if (org.birthPulse > 0.02) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(toX(com.x), toY(com.y), (18 + (1 - org.birthPulse) * 26) * dpr, 0, Math.PI * 2);
      ctx.strokeStyle = p.ochre;
      ctx.globalAlpha = org.birthPulse * 0.85;
      ctx.lineWidth = 2.4 * dpr;
      ctx.stroke();
      ctx.restore();
    }

    for (const lk of body.links) {
      const a = body.nodes[lk.a];
      const b = body.nodes[lk.b];
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.y));
      ctx.lineTo(toX(b.x), toY(b.y));
      ctx.lineCap = 'round';
      if (lk.isMuscle) {
        ctx.strokeStyle = mainCol;
        ctx.lineWidth = (2.4 + Math.abs(lk.activation) * 2.2) * dpr;
      } else {
        ctx.strokeStyle = p.bone;
        ctx.lineWidth = 1.8 * dpr;
      }
      ctx.stroke();
    }

    for (const pt of body.nodes) {
      const r = Math.max(3.2 * dpr, pt.radius * ppm * 0.85);
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), r, 0, Math.PI * 2);
      ctx.fillStyle = pt.grounded ? p.ochre : mainCol;
      ctx.fill();
      ctx.strokeStyle = p.skyTop;
      ctx.lineWidth = 1.1 * dpr;
      ctx.stroke();
    }

    // Mini barra de energía + etiqueta de generación sobre cada organismo
    const barW = 28 * dpr;
    const barH = 4 * dpr;
    const bx = toX(com.x) - barW * 0.5;
    const by = Math.max(18 * dpr, toY(com.y + 1.55));
    const ratio = Math.max(0, Math.min(1, org.energy / org.maxEnergy));
    ctx.fillStyle = dark ? 'rgba(20,19,17,0.75)' : 'rgba(255,255,255,0.8)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = ratio < 0.25 ? p.ochre : mainCol;
    ctx.fillRect(bx, by, barW * ratio, barH);
    ctx.strokeStyle = p.border || p.faint;
    ctx.lineWidth = 0.8 * dpr;
    ctx.strokeRect(bx, by, barW, barH);

    ctx.font = `700 ${7.8 * dpr}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = mainCol;
    ctx.textAlign = 'center';
    ctx.fillText(`${isPred ? predLabel : herbLabel}·G${org.generation}`, toX(com.x), by - 3 * dpr);
  }

  // Anillos de eventos ecológicos (nacimiento, comida, caza, muerte)
  for (const ev of ecoWorld.events) {
    const col =
      ev.kind === 'birth'
        ? p.ochre
        : ev.kind === 'bite'
          ? p.contract
          : ev.kind === 'eat'
            ? p.extend
            : p.faint;
    ctx.save();
    ctx.beginPath();
    ctx.arc(toX(ev.x), toY(ev.y), (6 + (1 - ev.life) * 18) * dpr, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.globalAlpha = ev.life * 0.85;
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();
    ctx.restore();
  }

  // Correa Mano de Dios en el ecosistema
  if (grab) {
    const org = ecoWorld.organisms.find((o) => o.id === grab.orgId);
    const pt = org?.body?.nodes?.[grab.nodeIdx];
    if (pt) {
      ctx.strokeStyle = p.cobalt;
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(toX(pt.x), toY(pt.y));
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

/**
 * Gráfica Lotka-Volterra en tiempo real (Herbívoros vs. Depredadores vs. Brotes de comida).
 */
export function drawLotkaVolterraChart(
  canvas,
  popHistory = [],
  { dark = false, labels = { herb: 'Herbívoros', pred: 'Depredadores', food: 'Comida' } } = {},
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(780 * dpr);
  const H = Math.round(135 * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const p = pal(dark);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#23201c' : '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (!popHistory.length) return;

  const padL = 34 * dpr;
  const padR = 14 * dpr;
  const padT = 22 * dpr;
  const padB = 20 * dpr;
  const pw = W - padL - padR;
  const ph = H - padT - padB;

  const maxV = Math.max(10, ...popHistory.map((s) => Math.max(s.herbivores, s.predators, s.food)));
  const xOf = (i) => padL + (popHistory.length <= 1 ? 0 : (i / (popHistory.length - 1)) * pw);
  const yOf = (v) => padT + (1 - v / maxV) * ph;

  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1 * dpr;
  ctx.font = `500 ${8 * dpr}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = p.faint;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 2; i++) {
    const v = Math.round((maxV * i) / 2);
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + pw, y);
    ctx.stroke();
    ctx.fillText(String(v), padL - 6 * dpr, y);
  }

  const drawSeries = (field, color, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = (dashed ? 1.5 : 2.2) * dpr;
    if (dashed) ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.beginPath();
    popHistory.forEach((pt, idx) => {
      const x = xOf(idx);
      const y = yOf(pt[field]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  drawSeries('food', p.ochre, true);
  drawSeries('herbivores', p.extend, false);
  drawSeries('predators', p.contract, false);

  // Leyenda en línea superior
  ctx.font = `600 ${8 * dpr}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const ly = 10 * dpr;
  const items = [
    { col: p.extend, txt: labels.herb },
    { col: p.contract, txt: labels.pred },
    { col: p.ochre, txt: labels.food },
  ];
  let lx = padL;
  for (const it of items) {
    ctx.fillStyle = it.col;
    ctx.fillRect(lx, ly - 2 * dpr, 10 * dpr, 4 * dpr);
    ctx.fillStyle = p.ink;
    ctx.fillText(it.txt, lx + 14 * dpr, ly);
    lx += (it.txt.length * 6.2 + 34) * dpr;
  }

  // Tiempo al pie
  ctx.fillStyle = p.faint;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  const lastT = popHistory[popHistory.length - 1]?.t ?? 0;
  ctx.fillText(`t = ${lastT.toFixed(0)}s`, W - padR, padT + ph + 4 * dpr);
}

