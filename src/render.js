import { TUNING, ZONES, ZONES_BY_ID } from './config.js';
import { TAU, clamp, hexToRgba, lerp, mixHex, mulberry32 } from './utils.js';
import { drawDumpling } from './dumplingArt.js';

const INK = '#3a2a26';
const FONT_STACK = '"Trebuchet MS", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const PATH_HALF_WIDTH = 74;
const WORLD_CORNER = 72;

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function circlePath(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, radius), 0, TAU);
}

function ellipsePath(ctx, x, y, rx, ry, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rotation, 0, TAU);
}

function fillCircle(ctx, x, y, radius, fillStyle) {
  circlePath(ctx, x, y, radius);
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function fillEllipse(ctx, x, y, rx, ry, rotation, fillStyle) {
  ellipsePath(ctx, x, y, rx, ry, rotation);
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function traceBlob(ctx, points) {
  const count = points.length;
  const firstMidX = (points[count - 1].x + points[0].x) / 2;
  const firstMidY = (points[count - 1].y + points[0].y) / 2;
  ctx.beginPath();
  ctx.moveTo(firstMidX, firstMidY);
  for (let index = 0; index < count; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % count];
    ctx.quadraticCurveTo(current.x, current.y, (current.x + next.x) / 2, (current.y + next.y) / 2);
  }
  ctx.closePath();
}

function starPath(ctx, x, y, outer, inner, points = 4, rotation = 0) {
  ctx.beginPath();
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = rotation + (index * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function softCircle(ctx, x, y, radius, color, alpha) {
  if (radius <= 0 || alpha <= 0) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, hexToRgba(color, alpha));
  gradient.addColorStop(0.55, hexToRgba(color, alpha * 0.45));
  gradient.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

function buildPathPoints(zone) {
  const { width, height, seed } = zone;
  const centerY = height / 2;
  const phase = (seed % 360) * (Math.PI / 180);
  const points = [{ x: -70, y: centerY }];
  const count = 64;
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const x = t * width;
    const envelope = Math.sin(Math.PI * t);
    const y = centerY + envelope * 62 * Math.sin(TAU * t + phase);
    points.push({ x, y });
  }
  points.push({ x: width + 70, y: centerY });
  return points;
}

function distanceToPath(x, y, points) {
  let best = Infinity;
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy || 1;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / lengthSq, 0, 1);
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const dist = Math.hypot(x - px, y - py);
    if (dist < best) best = dist;
  }
  return best;
}

function createGroundCache(zone, scale, pathPoints) {
  const width = zone.width;
  const height = zone.height;
  const pal = zone.palette;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  ctx.save();
  roundedRectPath(ctx, 0, 0, width, height, WORLD_CORNER);
  ctx.clip();

  const base = ctx.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, mixHex(pal.ground, '#ffffff', 0.08));
  base.addColorStop(1, mixHex(pal.ground, pal.deep, 0.12));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const rng = mulberry32(zone.seed * 7919 + 17);
  for (let index = 0; index < 36; index += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const rx = 90 + rng() * 190;
    const ry = 55 + rng() * 120;
    const rotation = rng() * Math.PI;
    const bright = rng() > 0.5;
    const color = bright ? pal.patch : pal.groundAlt;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    const blob = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    blob.addColorStop(0, hexToRgba(color, bright ? 0.5 : 0.46));
    blob.addColorStop(0.65, hexToRgba(color, bright ? 0.22 : 0.2));
    blob.addColorStop(1, hexToRgba(color, 0));
    ctx.scale(1, ry / rx);
    ctx.fillStyle = blob;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Seamless 256px pattern tile: motifs stay away from edges.
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const tileCtx = tile.getContext('2d');
  const tileRng = mulberry32(97 + zone.seed);
  tileCtx.lineCap = 'round';
  for (let index = 0; index < 30; index += 1) {
    const x = 22 + tileRng() * 212;
    const y = 22 + tileRng() * 212;
    tileCtx.save();
    tileCtx.translate(x, y);
    tileCtx.rotate(tileRng() * Math.PI);
    if (tileRng() < 0.68) {
      tileCtx.strokeStyle = hexToRgba(pal.patternMark, 0.34);
      tileCtx.lineWidth = 1.6;
      tileCtx.beginPath();
      tileCtx.moveTo(0, 0);
      tileCtx.quadraticCurveTo(-4, -7, -8, -9);
      tileCtx.moveTo(0, 0);
      tileCtx.quadraticCurveTo(0, -9, 2, -13);
      tileCtx.moveTo(0, 0);
      tileCtx.quadraticCurveTo(5, -6, 9, -7);
      tileCtx.stroke();
    } else {
      tileCtx.fillStyle = hexToRgba(pal.patternMark, 0.26);
      tileCtx.beginPath();
      tileCtx.ellipse(0, 0, 5 + tileRng() * 4, 2.4 + tileRng() * 2, tileRng() * Math.PI, 0, TAU);
      tileCtx.fill();
    }
    tileCtx.restore();
  }
  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
  }

  const strokeRibbon = (color, lineWidth, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pathPoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
    ctx.restore();
  };
  strokeRibbon(hexToRgba(pal.deep, 0.22), 186);
  strokeRibbon(pal.pathEdge, 168);
  strokeRibbon(pal.path, 144);
  strokeRibbon(pal.pathLight, 92, 0.55);
  strokeRibbon(pal.path, 54, 0.38);

  ctx.lineCap = 'round';
  for (let index = 0; index < 120; index += 1) {
    const pointIndex = Math.floor(rng() * (pathPoints.length - 2)) + 1;
    const basePoint = pathPoints[pointIndex];
    const nextPoint = pathPoints[Math.min(pathPoints.length - 1, pointIndex + 1)];
    const tx = nextPoint.x - basePoint.x;
    const ty = nextPoint.y - basePoint.y;
    const length = Math.hypot(tx, ty) || 1;
    const nx = -ty / length;
    const ny = tx / length;
    const lateral = (rng() - 0.5) * 132;
    const x = basePoint.x + nx * lateral + (rng() - 0.5) * 12;
    const y = basePoint.y + ny * lateral + (rng() - 0.5) * 12;
    const rx = 2 + rng() * 4.5;
    const ry = 1.4 + rng() * 2.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = rng() > 0.5 ? hexToRgba(pal.pathEdge, 0.42) : hexToRgba(pal.pathLight, 0.56);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Grass fringe brushing over the path edges.
  for (let index = 3; index < pathPoints.length - 3; index += 2) {
    const point = pathPoints[index];
    const next = pathPoints[index + 1];
    const tx = next.x - point.x;
    const ty = next.y - point.y;
    const length = Math.hypot(tx, ty) || 1;
    const nx = -ty / length;
    const ny = tx / length;
    for (const side of [-1, 1]) {
      const offset = side * (PATH_HALF_WIDTH + 2 + rng() * 9);
      const gx = point.x + nx * offset;
      const gy = point.y + ny * offset;
      const lean = side * (0.6 + rng() * 0.5);
      ctx.save();
      ctx.strokeStyle = side > 0 ? hexToRgba(pal.patternMark, 0.62) : hexToRgba(pal.foliageDark, 0.42);
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + nx * lean * 6 - tx / length * 2.4, gy + ny * lean * 6 - ty / length * 2.4);
      ctx.moveTo(gx + 2, gy + 2);
      ctx.lineTo(gx + nx * lean * 8 + tx / length * 2.2, gy + ny * lean * 8 + ty / length * 2.2);
      ctx.stroke();
      ctx.restore();
    }
  }

  const centerY = height / 2;
  const gateLaneClear = (x, y) => (x < 175 || x > width - 175) && Math.abs(y - centerY) < 175;
  const decorPoints = [];
  let attempts = 0;
  while (decorPoints.length < 250 && attempts < 1600) {
    attempts += 1;
    const x = 46 + rng() * (width - 92);
    const y = 46 + rng() * (height - 92);
    if (gateLaneClear(x, y)) continue;
    if (distanceToPath(x, y, pathPoints) < PATH_HALF_WIDTH + 32) continue;
    let blocked = false;
    for (const obstacle of zone.obstacles) {
      if (Math.hypot(x - obstacle.x, y - obstacle.y) < obstacle.r + 26) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    decorPoints.push({ x, y });
  }

  for (const point of decorPoints) {
    const { x, y } = point;
    const roll = rng();
    const scale = 0.8 + rng() * 0.7;
    ctx.save();
    ctx.translate(x, y);
    if (roll < 0.4) {
      ctx.strokeStyle = hexToRgba(rng() > 0.45 ? pal.patternMark : pal.foliageDark, 0.55);
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-3 * scale, -7 * scale, -8 * scale, -10 * scale);
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(0, -8 * scale, 2 * scale, -14 * scale);
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(4 * scale, -6 * scale, 9 * scale, -8 * scale);
      ctx.stroke();
    } else if (roll < 0.6) {
      const petals = 5;
      const petalRadius = 2.6 + rng() * 2;
      const spread = 4 + rng() * 2.6;
      ctx.strokeStyle = hexToRgba(pal.foliageDark, 0.55);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 6 * scale);
      ctx.quadraticCurveTo(-2, 2, 0, 0);
      ctx.stroke();
      for (let index = 0; index < petals; index += 1) {
        const angle = (index / petals) * TAU;
        fillCircle(ctx, Math.cos(angle) * spread, Math.sin(angle) * spread, petalRadius, hexToRgba(pal.flower, 0.92));
      }
      fillCircle(ctx, 0, 0, petalRadius * 0.92, pal.accent);
    } else if (roll < 0.75) {
      fillEllipse(ctx, 0, 0, 5 + rng() * 3, 3 + rng() * 1.6, rng(), hexToRgba(pal.rockLight, 0.55));
      fillEllipse(ctx, -1.2, -1, 2.2, 1, 0, hexToRgba('#ffffff', 0.28));
    } else if (roll < 0.88) {
      const angle = rng() * Math.PI;
      const leafColor = zone.id === 'chili-canyon' ? pal.foliageLight : pal.foliageLight;
      const leafColorAlt = zone.id === 'moonlit-lake' ? pal.accent : pal.foliage;
      fillEllipse(ctx, -3, 0, 5.5 * scale, 2.2 * scale, angle, hexToRgba(leafColor, 0.68));
      fillEllipse(ctx, 3, 1, 5 * scale, 2 * scale, -angle + 0.5, hexToRgba(leafColorAlt, 0.58));
    } else if (roll < 0.96) {
      for (let index = 0; index < 3; index += 1) {
        fillCircle(ctx, (rng() - 0.5) * 12, (rng() - 0.5) * 10, 1.2 + rng() * 1.4, hexToRgba(pal.patternMark, 0.45));
      }
    } else {
      const cx = 0;
      const cy = 0;
      for (let index = 0; index < 4; index += 1) {
        const angle = (index / 4) * TAU + 0.6;
        fillEllipse(ctx, cx + Math.cos(angle) * 3.6, cy + Math.sin(angle) * 3.6, 3.2, 1.8, angle, hexToRgba(pal.chili ?? pal.accent, 0.85));
      }
      fillCircle(ctx, cx, cy, 1.8, hexToRgba(pal.foliageDark, 0.8));
    }
    ctx.restore();
  }

  if (zone.id === 'moonlit-lake') {
    const glowRng = mulberry32(zone.seed + 99);
    for (let index = 0; index < 26; index += 1) {
      const x = 60 + glowRng() * (width - 120);
      const y = 60 + glowRng() * (height - 120);
      if (distanceToPath(x, y, pathPoints) < PATH_HALF_WIDTH + 10) continue;
      softCircle(ctx, x, y, 10 + glowRng() * 12, pal.waterLight, 0.22);
      fillCircle(ctx, x, y, 1.8 + glowRng() * 1.4, hexToRgba(pal.flower, 0.9));
    }
  }

  // Gentle inner rim shading.
  roundedRectPath(ctx, 0, 0, width, height, WORLD_CORNER);
  ctx.lineWidth = 76;
  ctx.strokeStyle = hexToRgba(pal.edge, 0.42);
  ctx.stroke();

  ctx.restore();

  roundedRectPath(ctx, 0, 0, width, height, WORLD_CORNER);
  ctx.lineWidth = 12;
  ctx.strokeStyle = mixHex(pal.edge, pal.deep, 0.35);
  ctx.stroke();

  roundedRectPath(ctx, 6, 6, width - 12, height - 12, WORLD_CORNER - 6);
  ctx.lineWidth = 3;
  ctx.strokeStyle = hexToRgba('#ffffff', 0.2);
  ctx.stroke();

  return canvas;
}

function createAmbient(zone) {
  const rng = mulberry32(zone.seed * 3571 + 5);
  const pal = zone.palette;
  const width = zone.width;
  const height = zone.height;
  const items = [];
  const type = zone.ambient;

  if (type === 'steam') {
    for (let index = 0; index < 18; index += 1) {
      items.push({
        x: rng() * width,
        y: rng() * height,
        phase: rng() * TAU,
        speed: 14 + rng() * 18,
        size: 26 + rng() * 42,
        drift: (rng() - 0.5) * 22,
      });
    }
  } else if (type === 'leaves') {
    const colors = [pal.foliageLight, pal.foliage, pal.accent, pal.bambooLight ?? pal.foliageLight];
    for (let index = 0; index < 26; index += 1) {
      items.push({
        x: rng() * width,
        y: rng() * height,
        phase: rng() * TAU,
        speed: 26 + rng() * 34,
        fall: 8 + rng() * 18,
        size: 6 + rng() * 5,
        spin: (rng() - 0.5) * 3.2,
        color: colors[Math.floor(rng() * colors.length)],
      });
    }
  } else if (type === 'embers') {
    const colors = [pal.accent, '#ffe0a3', '#ff9f5a'];
    for (let index = 0; index < 30; index += 1) {
      items.push({
        x: rng() * width,
        y: rng() * height,
        phase: rng() * TAU,
        speed: 18 + rng() * 28,
        size: 1.8 + rng() * 2.4,
        drift: (rng() - 0.5) * 34,
        color: colors[Math.floor(rng() * colors.length)],
      });
    }
  } else {
    for (let index = 0; index < 28; index += 1) {
      items.push({
        x: rng() * width,
        y: rng() * height,
        phase: rng() * TAU,
        speed: 7 + rng() * 10,
        size: 2.2 + rng() * 2.2,
        drift: 18 + rng() * 24,
        twinkle: 1.2 + rng() * 1.8,
      });
    }
  }
  return { type, items, palette: pal, width, height };
}

function buildZoneCache(zone, scale) {
  const pathPoints = buildPathPoints(zone);
  const ground = createGroundCache(zone, scale, pathPoints);
  return {
    key: `${zone.id}:${scale.toFixed(2)}`,
    canvas: ground,
    pathPoints,
    ambient: createAmbient(zone),
  };
}

// ---------------------------------------------------------------------------
// Obstacles
// ---------------------------------------------------------------------------

function drawRockShape(ctx, cx, cy, size, pal, rng, rotation = 0) {
  const count = 7;
  const points = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * TAU;
    const radius = size * (0.82 + rng() * 0.24);
    points.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.84 });
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  traceBlob(ctx, points);
  const gradient = ctx.createLinearGradient(-size * 0.7, -size, size * 0.7, size);
  gradient.addColorStop(0, mixHex(pal.rockLight, '#ffffff', 0.2));
  gradient.addColorStop(0.5, pal.rock);
  gradient.addColorStop(1, pal.rockShade);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = Math.max(2.5, size * 0.06);
  ctx.strokeStyle = hexToRgba(pal.deep, 0.5);
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, size * 0.065);
  ctx.strokeStyle = hexToRgba(pal.rockLight, 0.6);
  ctx.beginPath();
  ctx.moveTo(-size * 0.42, -size * 0.26);
  ctx.quadraticCurveTo(-size * 0.12, -size * 0.62, size * 0.18, -size * 0.48);
  ctx.stroke();
  ctx.strokeStyle = hexToRgba(pal.deep, 0.28);
  ctx.lineWidth = Math.max(1.8, size * 0.045);
  ctx.beginPath();
  ctx.moveTo(size * 0.08, 0.02 * size);
  ctx.quadraticCurveTo(size * 0.28, size * 0.16, size * 0.4, size * 0.4);
  ctx.stroke();
  ctx.restore();
}

function drawMossTuft(ctx, x, y, size, pal, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = hexToRgba(pal.foliageDark, 0.8);
  ctx.lineWidth = Math.max(2, size * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-size * 0.3, -size * 0.7, -size * 0.6, -size * 0.6);
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(0, -size * 0.8, size * 0.15, -size);
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(size * 0.4, -size * 0.5, size * 0.7, -size * 0.45);
  ctx.stroke();
  ctx.strokeStyle = hexToRgba(pal.foliageLight, 0.7);
  ctx.lineWidth = Math.max(1.5, size * 0.09);
  ctx.beginPath();
  ctx.moveTo(size * 0.06, -size * 0.1);
  ctx.quadraticCurveTo(size * 0.2, -size * 0.5, size * 0.44, -size * 0.56);
  ctx.stroke();
  ctx.restore();
}

function drawPond(ctx, obstacle, pal, time, reducedMotion) {
  const { x, y, r } = obstacle;
  const rng = mulberry32(Math.round(x * 31 + y * 17) + 3);
  ctx.save();
  circlePath(ctx, x, y, r);
  ctx.fillStyle = pal.rim;
  ctx.fill();
  circlePath(ctx, x, y, r - 6);
  ctx.fillStyle = mixHex(pal.rim, pal.rockLight, 0.45);
  ctx.fill();
  circlePath(ctx, x, y, r - 11);
  const water = ctx.createRadialGradient(x - r * 0.3, y - r * 0.34, r * 0.08, x, y, r);
  water.addColorStop(0, mixHex(pal.water, pal.waterLight, 0.6));
  water.addColorStop(0.55, pal.water);
  water.addColorStop(1, mixHex(pal.water, pal.deep, 0.42));
  ctx.fillStyle = water;
  ctx.fill();

  ctx.save();
  circlePath(ctx, x, y, r - 11);
  ctx.clip();
  const rippleTime = reducedMotion ? 0 : time;
  for (let index = 0; index < 3; index += 1) {
    const progress = ((rippleTime * 0.12 + index / 3) % 1 + 1) % 1;
    const rx = r * (0.2 + progress * 0.72);
    const cx = x + Math.sin(index * 2.1 + x) * r * 0.12;
    const cy = y + Math.cos(index * 1.7 + y) * r * 0.1;
    ctx.save();
    ctx.globalAlpha = reducedMotion ? 0.3 : (1 - progress) * 0.52;
    ctx.strokeStyle = pal.waterLight;
    ctx.lineWidth = 2.4;
    ellipsePath(ctx, cx, cy, rx, rx * 0.52, -0.15);
    ctx.stroke();
    ctx.restore();
  }
  // Lily pads
  const pads = [
    { px: x - r * 0.38, py: y + r * 0.24, size: r * 0.23, notch: 0.35 },
    { px: x + r * 0.36, py: y - r * 0.2, size: r * 0.18, notch: 2.2 },
    { px: x + r * 0.18, py: y + r * 0.46, size: r * 0.14, notch: 1.1 },
  ];
  for (const pad of pads) {
    ctx.save();
    ctx.translate(pad.px, pad.py);
    ctx.rotate(pad.notch);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, pad.size, 0.34, TAU - 0.34);
    ctx.closePath();
    ctx.fillStyle = mixHex(pal.foliage, pal.foliageLight, 0.35);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.deep, 0.35);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(pad.size * 0.8, -pad.size * 0.1);
    ctx.strokeStyle = hexToRgba(pal.foliageDark, 0.5);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
  const bloom = pads[1];
  for (let index = 0; index < 5; index += 1) {
    const angle = (index / 5) * TAU;
    fillEllipse(
      ctx,
      bloom.px + Math.cos(angle) * r * 0.055,
      bloom.py + Math.sin(angle) * r * 0.055,
      r * 0.05, r * 0.032, angle, hexToRgba(pal.flower, 0.96),
    );
  }
  fillCircle(ctx, bloom.px, bloom.py, r * 0.035, pal.accent);

  ctx.strokeStyle = hexToRgba('#ffffff', 0.34);
  ctx.lineWidth = Math.max(2.5, r * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, Math.PI * 1.08, Math.PI * 1.42);
  ctx.stroke();
  ctx.restore();

  // Shore stones
  for (let index = 0; index < 5; index += 1) {
    const angle = rng() * TAU;
    const dist = r * (0.94 + rng() * 0.06);
    const sx = x + Math.cos(angle) * dist;
    const sy = y + Math.sin(angle) * dist;
    fillEllipse(ctx, sx, sy, r * (0.09 + rng() * 0.05), r * (0.055 + rng() * 0.03), angle, hexToRgba(pal.rockLight, 0.86));
    fillEllipse(ctx, sx - r * 0.02, sy - r * 0.02, r * 0.04, r * 0.022, angle, hexToRgba('#ffffff', 0.3));
  }
  ctx.restore();
}

function drawBolder(ctx, obstacle, pal) {
  const { x, y, r } = obstacle;
  const rng = mulberry32(Math.round(x * 13 + y * 7) + 1);
  ctx.save();
  fillEllipse(ctx, x + r * 0.08, y + r * 0.42, r * 0.98, r * 0.34, 0, pal.shadow);
  drawRockShape(ctx, x - r * 0.44, y + r * 0.16, r * 0.46, pal, rng, -0.3);
  drawRockShape(ctx, x + r * 0.42, y + r * 0.2, r * 0.44, pal, rng, 0.4);
  drawRockShape(ctx, x + r * 0.02, y - r * 0.1, r * 0.74, pal, rng, 0.05);
  fillEllipse(ctx, x - r * 0.28, y - r * 0.36, r * 0.2, r * 0.11, -0.4, hexToRgba(pal.foliage, 0.55));
  fillEllipse(ctx, x + r * 0.2, y - r * 0.46, r * 0.14, r * 0.08, 0.3, hexToRgba(pal.foliageLight, 0.52));
  drawMossTuft(ctx, x - r * 0.62, y + r * 0.52, r * 0.26, pal, rng);
  drawMossTuft(ctx, x + r * 0.58, y + r * 0.5, r * 0.22, pal, rng);
  ctx.restore();
}

function drawBush(ctx, obstacle, pal) {
  const { x, y, r } = obstacle;
  ctx.save();
  fillEllipse(ctx, x, y + r * 0.48, r * 0.92, r * 0.32, 0, pal.shadow);
  const blobs = [
    [-0.46, 0.14, 0.42, 'dark'], [0.46, 0.14, 0.42, 'dark'], [0, 0.32, 0.46, 'dark'],
    [-0.3, -0.06, 0.46, 'mid'], [0.3, -0.06, 0.46, 'mid'], [0, -0.26, 0.5, 'mid'],
    [-0.54, -0.14, 0.32, 'light'], [0.5, -0.16, 0.3, 'light'], [-0.06, -0.44, 0.34, 'light'],
  ];
  for (const [ox, oy, size, tone] of blobs) {
    const color = tone === 'dark' ? pal.foliageDark : tone === 'mid' ? pal.foliage : pal.foliageLight;
    fillCircle(ctx, x + ox * r, y + oy * r, size * r, color);
  }
  ctx.save();
  ctx.globalAlpha = 0.25;
  for (const [ox, oy, size] of [[-0.3, -0.22, 0.16], [0.24, -0.3, 0.13], [-0.52, -0.26, 0.1]]) {
    fillEllipse(ctx, x + ox * r, y + oy * r, size * r, size * r * 0.55, -0.5, '#ffffff');
  }
  ctx.restore();
  const berryPositions = [[-0.42, 0.08], [0.3, 0.2], [0.08, -0.36], [0.52, -0.08], [-0.12, 0.26], [-0.56, -0.2]];
  for (let index = 0; index < berryPositions.length; index += 1) {
    const [bx, by] = berryPositions[index];
    const color = index % 2 === 0 ? pal.flower : pal.accent;
    fillCircle(ctx, x + bx * r, y + by * r, r * 0.07, color);
    fillCircle(ctx, x + bx * r - r * 0.02, y + by * r - r * 0.02, r * 0.026, hexToRgba('#ffffff', 0.6));
  }
  ctx.restore();
}

function drawVent(ctx, obstacle, pal, time, reducedMotion) {
  const { x, y, r } = obstacle;
  ctx.save();
  fillEllipse(ctx, x, y + r * 0.34, r * 1.02, r * 0.4, 0, pal.shadow);
  const rim = ctx.createRadialGradient(x - r * 0.3, y - r * 0.34, r * 0.1, x, y, r);
  rim.addColorStop(0, mixHex(pal.rockLight, '#ffffff', 0.22));
  rim.addColorStop(0.7, pal.rock);
  rim.addColorStop(1, pal.rockShade);
  circlePath(ctx, x, y, r);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = hexToRgba(pal.deep, 0.55);
  ctx.stroke();
  circlePath(ctx, x, y - r * 0.04, r * 0.62);
  const pit = ctx.createRadialGradient(x, y, r * 0.05, x, y, r * 0.62);
  pit.addColorStop(0, mixHex(pal.accent, '#ff9d4d', 0.3));
  pit.addColorStop(0.55, mixHex(pal.deep, pal.woodDark, 0.25));
  pit.addColorStop(1, pal.deep);
  ctx.fillStyle = pit;
  ctx.fill();
  ctx.save();
  circlePath(ctx, x, y - r * 0.04, r * 0.62);
  ctx.clip();
  ctx.strokeStyle = hexToRgba(pal.woodDark, 0.9);
  ctx.lineWidth = Math.max(5, r * 0.1);
  ctx.lineCap = 'round';
  for (let index = -2; index <= 2; index += 1) {
    const lineY = y - r * 0.04 + index * r * 0.24;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.66, lineY);
    ctx.lineTo(x + r * 0.66, lineY);
    ctx.stroke();
  }
  ctx.restore();
  const glow = reducedMotion ? 0.7 : 0.6 + Math.sin(time * 3.1 + obstacle.x) * 0.25;
  ctx.save();
  ctx.globalAlpha = glow;
  softCircle(ctx, x, y - r * 0.04, r * 0.5, pal.accent, 0.75);
  ctx.restore();
  const vents = 3;
  for (let index = 0; index < vents; index += 1) {
    const progress = reducedMotion ? 0.32 + index * 0.2 : ((time * 0.22 + index / vents) % 1 + 1) % 1;
    const px = x + Math.sin(time * 0.9 + index * 2 + obstacle.y) * r * 0.24;
    const py = y - r * 0.32 - progress * r * 1.9;
    const puffSize = r * (0.28 + progress * 0.52);
    ctx.save();
    ctx.globalAlpha = reducedMotion ? 0.32 : Math.sin(Math.PI * progress) * 0.62;
    softCircle(ctx, px, py, puffSize, '#ffffff', 0.95);
    ctx.restore();
  }
  ctx.restore();
}

function drawBamboo(ctx, obstacle, pal, time, reducedMotion) {
  const { x, y, r } = obstacle;
  ctx.save();
  fillEllipse(ctx, x, y + r * 0.44, r * 0.95, r * 0.32, 0, pal.shadow);
  const baseY = y + r * 0.34;
  const stalks = [
    { ox: -0.52, height: 1.72, width: 0.17, tone: 'dark', lean: -0.12 },
    { ox: 0.46, height: 1.9, width: 0.18, tone: 'mid', lean: 0.14 },
    { ox: -0.14, height: 2.2, width: 0.2, tone: 'mid', lean: -0.04 },
    { ox: 0.2, height: 2.32, width: 0.19, tone: 'light', lean: 0.07 },
    { ox: -0.34, height: 1.6, width: 0.15, tone: 'light', lean: -0.16 },
  ];
  const baseColor = { dark: mixHex(pal.bamboo ?? pal.foliage, pal.deep, 0.32), mid: pal.bamboo ?? pal.foliage, light: pal.bambooLight ?? pal.foliageLight };
  for (let index = 0; index < stalks.length; index += 1) {
    const stalk = stalks[index];
    const sway = reducedMotion ? 0 : Math.sin(time * 1.15 + index * 1.3 + obstacle.x * 0.01) * 0.035;
    const height = stalk.height * r;
    const stalkWidth = stalk.width * r;
    ctx.save();
    ctx.translate(x + stalk.ox * r, baseY);
    ctx.rotate(stalk.lean + sway);
    // stalk
    const gradient = ctx.createLinearGradient(-stalkWidth / 2, 0, stalkWidth / 2, 0);
    gradient.addColorStop(0, mixHex(baseColor[stalk.tone], pal.deep, 0.26));
    gradient.addColorStop(0.45, mixHex(baseColor[stalk.tone], '#ffffff', 0.16));
    gradient.addColorStop(1, baseColor[stalk.tone]);
    roundedRectPath(ctx, -stalkWidth / 2, -height, stalkWidth, height, stalkWidth / 2);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = hexToRgba(pal.deep, 0.5);
    ctx.stroke();
    // nodes
    ctx.strokeStyle = hexToRgba(pal.deep, 0.45);
    ctx.lineWidth = Math.max(2, r * 0.045);
    const spacing = r * 0.52;
    for (let nodeY = -spacing; nodeY > -height + r * 0.15; nodeY -= spacing) {
      ctx.beginPath();
      ctx.moveTo(-stalkWidth * 0.58, nodeY);
      ctx.lineTo(stalkWidth * 0.58, nodeY);
      ctx.stroke();
      ctx.strokeStyle = hexToRgba('#ffffff', 0.22);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-stalkWidth * 0.45, nodeY - 2.5);
      ctx.lineTo(stalkWidth * 0.45, nodeY - 2.5);
      ctx.stroke();
      ctx.strokeStyle = hexToRgba(pal.deep, 0.45);
      ctx.lineWidth = Math.max(2, r * 0.045);
    }
    // leaves near the top
    const leafCount = 4;
    for (let leafIndex = 0; leafIndex < leafCount; leafIndex += 1) {
      const side = leafIndex % 2 === 0 ? -1 : 1;
      const leafY = -height + (leafIndex * 0.12 + 0.04) * r * 2;
      const angle = side * (0.6 + leafIndex * 0.12) + Math.sin(time * 1.4 + leafIndex + index) * 0.06 * (reducedMotion ? 0 : 1);
      ctx.save();
      ctx.translate(side * stalkWidth * 0.3, leafY);
      ctx.rotate(angle);
      const leafColor = leafIndex % 2 === 0 ? pal.foliageLight : pal.foliage;
      ellipsePath(ctx, side * r * 0.32, 0, r * 0.4, r * 0.1, 0);
      ctx.fillStyle = leafColor;
      ctx.fill();
      ctx.strokeStyle = hexToRgba(pal.deep, 0.32);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * r * 0.66, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  // base mound
  for (const [ox, oy, size, light] of [[-0.36, 0.28, 0.34, false], [0.36, 0.28, 0.34, false], [0, 0.34, 0.4, false], [-0.18, 0.14, 0.28, true], [0.2, 0.16, 0.26, true]]) {
    fillCircle(ctx, x + ox * r, y + oy * r, size * r, light ? pal.foliageLight : pal.foliageDark);
  }
  ctx.restore();
}

function drawLantern(ctx, obstacle, pal, time, reducedMotion) {
  const { x, y, r } = obstacle;
  ctx.save();
  fillEllipse(ctx, x, y + r * 0.5, r * 0.64, r * 0.24, 0, pal.shadow);
  const baseY = y + r * 0.44;
  // post
  const postGradient = ctx.createLinearGradient(x - r * 0.1, 0, x + r * 0.1, 0);
  postGradient.addColorStop(0, pal.woodDark);
  postGradient.addColorStop(0.5, pal.wood);
  postGradient.addColorStop(1, pal.woodDark);
  ctx.fillStyle = postGradient;
  roundedRectPath(ctx, x - r * 0.1, y - r * 0.86, r * 0.2, baseY - (y - r * 0.86) + r * 0.08, r * 0.08);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.deep, 0.6);
  ctx.lineWidth = 3;
  ctx.stroke();
  // base stones
  fillEllipse(ctx, x, baseY + r * 0.02, r * 0.34, r * 0.15, 0, pal.rock);
  fillEllipse(ctx, x - r * 0.05, baseY - r * 0.02, r * 0.2, r * 0.07, 0, hexToRgba(pal.rockLight, 0.8));

  const lanternY = y - r * 0.82;
  const pulse = reducedMotion ? 0.85 : 0.8 + Math.sin(time * 2.4 + obstacle.x * 0.03) * 0.2;
  softCircle(ctx, x, lanternY, r * (1.6 + pulse * 0.25), pal.lantern, 0.34 * pulse);
  softCircle(ctx, x, lanternY, r * 0.95, pal.lantern, 0.4 * pulse);

  // lantern body
  const bodyRy = r * 0.56;
  const bodyRx = r * 0.52;
  const bodyGradient = ctx.createRadialGradient(x - r * 0.12, lanternY - r * 0.16, r * 0.06, x, lanternY, bodyRx * 1.15);
  bodyGradient.addColorStop(0, '#fff6d4');
  bodyGradient.addColorStop(0.5, pal.lantern);
  bodyGradient.addColorStop(1, mixHex(pal.lantern, '#b4592b', 0.42));
  ellipsePath(ctx, x, lanternY, bodyRx, bodyRy, 0);
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(pal.woodDark, 0.85);
  ctx.lineWidth = Math.max(2.5, r * 0.055);
  ctx.stroke();
  // ribs
  ctx.save();
  ellipsePath(ctx, x, lanternY, bodyRx, bodyRy, 0);
  ctx.clip();
  ctx.strokeStyle = hexToRgba(pal.woodDark, 0.3);
  ctx.lineWidth = Math.max(1.5, r * 0.028);
  for (const offset of [-0.24, 0, 0.24]) {
    ellipsePath(ctx, x + offset * r, lanternY, bodyRx * 0.5, bodyRy, 0);
    ctx.stroke();
  }
  ctx.restore();
  // caps
  ctx.fillStyle = pal.woodDark;
  roundedRectPath(ctx, x - r * 0.32, lanternY - bodyRy - r * 0.08, r * 0.64, r * 0.16, r * 0.06);
  ctx.fill();
  roundedRectPath(ctx, x - r * 0.28, lanternY + bodyRy - r * 0.08, r * 0.56, r * 0.15, r * 0.06);
  ctx.fill();
  // tassel
  ctx.strokeStyle = hexToRgba(pal.woodDark, 0.9);
  ctx.lineWidth = Math.max(2, r * 0.045);
  ctx.beginPath();
  ctx.moveTo(x, lanternY + bodyRy + r * 0.06);
  ctx.lineTo(x, lanternY + bodyRy + r * 0.22);
  ctx.stroke();
  fillCircle(ctx, x, lanternY + bodyRy + r * 0.25, r * 0.085, pal.accent);
  ctx.restore();
}

function drawRack(ctx, obstacle, pal) {
  const { x, y, r } = obstacle;
  ctx.save();
  fillEllipse(ctx, x, y + r * 0.42, r * 0.88, r * 0.28, 0, pal.shadow);
  const topY = y - r * 0.72;
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.woodDark;
  ctx.lineWidth = r * 0.13;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.58, y + r * 0.36);
  ctx.lineTo(x - r * 0.42, topY);
  ctx.moveTo(x + r * 0.58, y + r * 0.36);
  ctx.lineTo(x + r * 0.42, topY);
  ctx.stroke();
  ctx.strokeStyle = pal.wood;
  ctx.lineWidth = r * 0.075;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.56, y + r * 0.32);
  ctx.lineTo(x - r * 0.41, topY + r * 0.03);
  ctx.moveTo(x + r * 0.56, y + r * 0.32);
  ctx.lineTo(x + r * 0.41, topY + r * 0.03);
  ctx.stroke();
  // crossbar
  ctx.strokeStyle = pal.woodDark;
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.64, topY);
  ctx.lineTo(x + r * 0.64, topY);
  ctx.stroke();
  ctx.strokeStyle = mixHex(pal.wood, '#ffffff', 0.18);
  ctx.lineWidth = r * 0.045;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.58, topY - r * 0.025);
  ctx.lineTo(x + r * 0.58, topY - r * 0.025);
  ctx.stroke();

  // Hanging chili strings
  const strings = 5;
  for (let stringIndex = 0; stringIndex < strings; stringIndex += 1) {
    const sx = x + (-0.44 + stringIndex * 0.22) * r;
    const count = 4;
    ctx.strokeStyle = hexToRgba(pal.woodDark, 0.8);
    ctx.lineWidth = Math.max(2, r * 0.028);
    ctx.beginPath();
    ctx.moveTo(sx, topY + r * 0.04);
    ctx.lineTo(sx + Math.sin(stringIndex * 1.7) * r * 0.03, topY + r * 0.12 + count * r * 0.15);
    ctx.stroke();
    for (let index = 0; index < count; index += 1) {
      const cy = topY + r * 0.17 + index * r * 0.15;
      const cx = sx + Math.sin(stringIndex * 1.7) * r * 0.02 * index;
      const angle = (index % 2 === 0 ? -1 : 1) * 0.35;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ellipsePath(ctx, 0, 0, r * 0.082, r * 0.135, 0);
      ctx.fillStyle = index % 2 === 0 ? pal.chili ?? '#d9432f' : pal.chiliDark ?? '#a72e25';
      ctx.fill();
      ctx.strokeStyle = hexToRgba(pal.deep, 0.55);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ellipsePath(ctx, -r * 0.025, -r * 0.04, r * 0.022, r * 0.05, 0.2);
      ctx.fillStyle = 'rgba(255, 220, 190, 0.45)';
      ctx.fill();
      ctx.restore();
      if (index === 0) {
        fillEllipse(ctx, cx, cy - r * 0.13, r * 0.05, r * 0.03, 0.3, pal.foliageLight);
      }
    }
  }
  ctx.restore();
}

function drawObstacle(ctx, obstacle, zone, time, reducedMotion) {
  const pal = zone.palette;
  switch (obstacle.art) {
    case 'pond':
      drawPond(ctx, obstacle, pal, time, reducedMotion);
      break;
    case 'boulder':
      drawBolder(ctx, obstacle, pal);
      break;
    case 'rock':
      drawBolder(ctx, { ...obstacle, r: obstacle.r * 0.9 }, pal);
      break;
    case 'bush':
      drawBush(ctx, obstacle, pal);
      break;
    case 'vent':
      drawVent(ctx, obstacle, pal, time, reducedMotion);
      break;
    case 'bamboo':
      drawBamboo(ctx, obstacle, pal, time, reducedMotion);
      break;
    case 'lantern':
      drawLantern(ctx, obstacle, pal, time, reducedMotion);
      break;
    case 'rack':
      drawRack(ctx, obstacle, pal);
      break;
    default:
      drawBush(ctx, obstacle, pal);
      break;
  }
}

// ---------------------------------------------------------------------------
// Gates
// ---------------------------------------------------------------------------

function drawGate(ctx, game, side, time, reducedMotion) {
  const zone = game.zone;
  const pal = zone.palette;
  const width = zone.width;
  const centerY = zone.height / 2;
  const isLeft = side === 'left';
  const inward = isLeft ? 1 : -1;
  const gateX = isLeft ? 14 : width - 14;
  const zoneIndex = zone.order;
  const captures = zone.captures ?? 0;

  let kind = 'open';
  let label = '';
  if (isLeft) {
    if (zoneIndex > 0) {
      kind = 'open';
      const previous = ZONES[zoneIndex - 1];
      label = `← ${previous.name}`;
    } else {
      kind = 'decor';
      label = 'Trail begins here';
    }
  } else if (zoneIndex < ZONES.length - 1) {
    const next = ZONES[zoneIndex + 1];
    const unlocked = Array.isArray(game.save?.unlockedZoneIds) && game.save.unlockedZoneIds.includes(next.id);
    kind = unlocked ? 'open' : 'locked';
    label = unlocked ? `${next.name} →` : `${Math.min(captures, zone.quota)} / ${zone.quota} to unlock ${next.name}`;
  } else {
    kind = 'shrine';
    label = "Trail's end";
  }
  const open = kind === 'open' || kind === 'shrine' || kind === 'decor';

  ctx.save();

  // Soft clearing light on the path
  const clearing = ctx.createRadialGradient(gateX + inward * 22, centerY, 10, gateX + inward * 22, centerY, 168);
  clearing.addColorStop(0, hexToRgba(pal.pathLight, open ? 0.55 : 0.38));
  clearing.addColorStop(0.6, hexToRgba(pal.pathLight, 0.2));
  clearing.addColorStop(1, hexToRgba(pal.pathLight, 0));
  ctx.save();
  ctx.translate(gateX + inward * 22, centerY);
  ctx.scale(1, 1.08);
  ctx.translate(-(gateX + inward * 22), -centerY);
  ctx.fillStyle = clearing;
  ctx.beginPath();
  ctx.arc(gateX + inward * 22, centerY, 168, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Subtle shadows for the arch
  ctx.save();
  ctx.strokeStyle = pal.shadow;
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(gateX + inward * 6, centerY - 138);
  ctx.lineTo(gateX + inward * 6, centerY + 138);
  ctx.stroke();
  ctx.restore();

  const woodGradient = ctx.createLinearGradient(gateX - 12, 0, gateX + 12, 0);
  woodGradient.addColorStop(0, pal.woodDark);
  woodGradient.addColorStop(0.45, mixHex(pal.wood, '#ffffff', 0.16));
  woodGradient.addColorStop(1, pal.woodDark);
  ctx.strokeStyle = woodGradient;
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(gateX, centerY - 138);
  ctx.lineTo(gateX, centerY + 138);
  ctx.stroke();

  // Cross feet extending into the lane
  const footLength = 64;
  ctx.strokeStyle = pal.woodDark;
  ctx.lineWidth = 20;
  for (const direction of [-1, 1]) {
    const footY = centerY + direction * 134;
    ctx.beginPath();
    ctx.moveTo(gateX, footY);
    ctx.lineTo(gateX + inward * footLength, footY);
    ctx.stroke();
    ctx.strokeStyle = mixHex(pal.wood, '#ffffff', 0.12);
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(gateX + inward * 8, footY - 3);
    ctx.lineTo(gateX + inward * (footLength - 4), footY - 3);
    ctx.stroke();
    ctx.strokeStyle = pal.woodDark;
    ctx.lineWidth = 20;
  }
  // End caps on main beam
  for (const direction of [-1, 1]) {
    fillCircle(ctx, gateX, centerY + direction * 132, 15, pal.woodDark);
    fillCircle(ctx, gateX, centerY + direction * 132, 7, pal.accent);
  }

  // Hanging gate lanterns
  for (const direction of [-1, 1]) {
    const lx = gateX + inward * (footLength - 10);
    const ly = centerY + direction * 134 + 20;
    const pulse = reducedMotion ? 0.85 : 0.82 + Math.sin(time * 2.6 + direction) * 0.18;
    softCircle(ctx, lx, ly, 38, pal.lantern, 0.32 * pulse);
    fillCircle(ctx, lx, ly, 12.5, pal.lantern);
    ctx.strokeStyle = hexToRgba(pal.woodDark, 0.8);
    ctx.lineWidth = 2.5;
    circlePath(ctx, lx, ly, 12.5);
    ctx.stroke();
    roundedRectPath(ctx, lx - 6, ly - 17, 12, 5, 2);
    ctx.fillStyle = pal.woodDark;
    ctx.fill();
    fillCircle(ctx, lx, ly - 3.5, 2.5, `rgba(255, 250, 230, ${0.75 * pulse})`);
  }

  const openingHalf = TUNING.gateHalfHeight - 6;

  if (kind === 'locked') {
    // Lattice barrier
    ctx.save();
    ctx.fillStyle = hexToRgba(pal.deep, 0.16);
    roundedRectPath(ctx, gateX - 11, centerY - openingHalf, 22, openingHalf * 2, 10);
    ctx.fill();
    ctx.strokeStyle = pal.woodDark;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const offset of [-5, 5]) {
      ctx.beginPath();
      ctx.moveTo(gateX + offset, centerY - openingHalf);
      ctx.lineTo(gateX + offset, centerY + openingHalf);
      ctx.stroke();
    }
    ctx.strokeStyle = mixHex(pal.wood, pal.accent, 0.25);
    ctx.lineWidth = 7;
    for (let index = -2; index <= 2; index += 1) {
      const cy = centerY + index * 40;
      ctx.beginPath();
      ctx.moveTo(gateX - 15, cy);
      ctx.lineTo(gateX + 15, cy);
      ctx.stroke();
    }
    ctx.restore();
    // Lock medallion
    const lockX = gateX + inward * 10;
    const lockY = centerY;
    softCircle(ctx, lockX, lockY, 46, pal.accent, 0.3);
    const medallion = ctx.createRadialGradient(lockX - 7, lockY - 9, 2, lockX, lockY, 26);
    medallion.addColorStop(0, '#ffe8a8');
    medallion.addColorStop(0.6, pal.accent);
    medallion.addColorStop(1, mixHex(pal.accent, pal.woodDark, 0.55));
    fillCircle(ctx, lockX, lockY, 24, medallion);
    ctx.strokeStyle = pal.woodDark;
    ctx.lineWidth = 3.5;
    circlePath(ctx, lockX, lockY, 24);
    ctx.stroke();
    // Padlock glyph
    ctx.fillStyle = pal.deep;
    roundedRectPath(ctx, lockX - 9.5, lockY - 1, 19, 15, 4);
    ctx.fill();
    ctx.strokeStyle = pal.deep;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(lockX, lockY - 2, 6.5, Math.PI, 0);
    ctx.stroke();
    fillCircle(ctx, lockX, lockY + 5.5, 2.4, '#ffe8a8');
  } else if (open && kind !== 'decor') {
    // Animated chevrons on the path
    const rows = [-38, 0, 38];
    const columns = 2;
    for (const row of rows) {
      for (let column = 0; column < columns; column += 1) {
        const baseX = gateX + inward * (52 + column * 30);
        const wave = reducedMotion ? 0.6 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 3.4 - column * 1.2 - row * 0.02));
        const alpha = clamp(wave, 0, 1);
        const size = 11;
        const tipX = baseX - inward * 8;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#fff8e8';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(tipX - inward * size, centerY + row - size);
        ctx.lineTo(tipX, centerY + row);
        ctx.lineTo(tipX - inward * size, centerY + row + size);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (kind === 'shrine') {
      // Crescent moon emblem above the path
      const moonX = gateX + inward * 34;
      const moonY = centerY - 180;
      softCircle(ctx, moonX, moonY, 42, '#fff2a8', 0.4);
      fillCircle(ctx, moonX, moonY, 19, '#fff2a8');
      fillCircle(ctx, moonX + 8, moonY - 5, 16.5, pal.outside);
    }
  }

  // Label chip
  ctx.save();
  const fontSize = 20;
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  const paddingX = 16;
  const chipHeight = 38;
  const textWidth = ctx.measureText(label).width;
  const lockSpace = kind === 'locked' ? 20 : 0;
  const chipWidth = textWidth + paddingX * 2 + lockSpace;
  const chipCenterX = isLeft ? 26 + chipWidth / 2 : width - 26 - chipWidth / 2;
  const chipCenterY = centerY - 184;
  const chipX = chipCenterX - chipWidth / 2;
  const chipY = chipCenterY - chipHeight / 2;
  roundedRectPath(ctx, chipX, chipY + 3, chipWidth, chipHeight, chipHeight / 2);
  ctx.fillStyle = 'rgba(42, 32, 24, 0.25)';
  ctx.fill();
  roundedRectPath(ctx, chipX, chipY, chipWidth, chipHeight, chipHeight / 2);
  ctx.fillStyle = kind === 'locked' ? '#fff1d6' : '#fff8e8';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = kind === 'locked' ? mixHex(pal.accent, pal.woodDark, 0.35) : hexToRgba(pal.woodDark, 0.65);
  ctx.stroke();
  let textX = chipX + paddingX;
  if (kind === 'locked') {
    // tiny lock glyph inside chip
    const lx = chipX + paddingX + 6;
    const ly = chipCenterY;
    roundedRectPath(ctx, lx, ly - 3, 12, 10, 3);
    ctx.fillStyle = pal.woodDark;
    ctx.fill();
    ctx.strokeStyle = pal.woodDark;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(lx + 6, ly - 3.5, 4.2, Math.PI, 0);
    ctx.stroke();
    textX += lockSpace;
  }
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, textX, chipCenterY + 1);
  ctx.restore();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------

function drawPlayer(ctx, player, zone, time, reducedMotion, shadowColor) {
  const pal = zone.palette;
  const r = player.radius;
  const x = player.x;
  const y = player.y;
  const facing = (player.facing ?? 1) < 0 ? -1 : 1;
  const moving = Boolean(player.moving);
  const motion = reducedMotion ? 0.3 : 1;
  const step = Math.sin(player.walkPhase ?? 0);
  const bob = moving ? Math.abs(Math.sin(player.walkPhase ?? 0)) * r * 0.09 * motion : Math.sin(time * 2.1) * r * 0.022 * motion;

  ctx.save();
  // ground shadow
  fillEllipse(ctx, x + 1, y + r * 0.98, r * 0.86, r * 0.3, 0, shadowColor ?? pal.shadow);

  ctx.translate(x, y - bob);
  ctx.scale(facing * r, r);

  // capture pulse rings (drawn around the character)
  if ((player.capturePulse ?? 0) > 0.01) {
    const pulse = clamp(player.capturePulse, 0, 1);
    const ringRadius = 1.35 + (1 - pulse) * 1.15;
    ctx.save();
    ctx.globalAlpha = pulse * 0.85;
    ctx.strokeStyle = '#fff3c2';
    ctx.lineWidth = 0.16;
    ctx.beginPath();
    ctx.arc(0, 0.15, ringRadius, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = hexToRgba(pal.accent, 0.9);
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(0, 0.15, ringRadius * 1.14, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  const limbSwing = moving ? step * 0.28 * motion : 0;

  // Cape fluttering behind
  const flutter = Math.sin(time * 5 + (player.walkPhase ?? 0) * 0.6) * 0.08 * motion;
  ctx.save();
  ctx.fillStyle = '#c4553c';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.06;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.16, -0.38);
  ctx.bezierCurveTo(-0.62, -0.44, -0.94 - limbSwing * 0.4, -0.34 + flutter, -1.16 - limbSwing * 0.5, -0.12 + flutter * 1.6);
  ctx.bezierCurveTo(-0.9, 0.06 + flutter, -0.64, 0.24, -0.42, 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Satchel on the back
  ctx.save();
  ctx.translate(-0.62, 0.24);
  ctx.rotate(-0.12);
  ctx.fillStyle = '#b57a4d';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.06;
  roundedRectPath(ctx, -0.3, -0.22, 0.56, 0.58, 0.16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d29a6a';
  roundedRectPath(ctx, -0.3, -0.22, 0.56, 0.22, 0.12);
  ctx.fill();
  ctx.stroke();
  fillCircle(ctx, -0.02, 0.02, 0.06, '#f4cf7a');
  // peeking dumpling in the satchel
  fillCircle(ctx, -0.06, -0.36, 0.16, '#fff0d9');
  ctx.strokeStyle = '#b97d4e';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.arc(-0.06, -0.42, 0.06, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.restore();

  // Strap across tunic
  ctx.save();
  ctx.strokeStyle = '#8a5a3a';
  ctx.lineWidth = 0.105;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.3, -0.34);
  ctx.lineTo(0.36, 0.34);
  ctx.stroke();
  ctx.restore();

  // Boots
  const leftKick = moving ? -step * 0.11 * motion : 0;
  const rightKick = moving ? step * 0.11 * motion : 0;
  for (const [bx, kick] of [[-0.26, leftKick], [0.3, rightKick]]) {
    ctx.save();
    ctx.translate(bx, 0.76 + kick);
    ctx.rotate(kick * 1.1);
    fillEllipse(ctx, 0.05, 0.02, 0.24, 0.16, 0, '#6b4a34');
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.055;
    ellipsePath(ctx, 0.05, 0.02, 0.24, 0.16, 0);
    ctx.stroke();
    fillEllipse(ctx, -0.04, -0.06, 0.12, 0.06, 0, hexToRgba('#ffffff', 0.13));
    ctx.restore();
  }

  // Tunic body
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-0.36, -0.36);
  ctx.quadraticCurveTo(-0.62, -0.14, -0.66, 0.18);
  ctx.quadraticCurveTo(-0.7, 0.54, -0.46, 0.64);
  ctx.lineTo(0.46, 0.64);
  ctx.quadraticCurveTo(0.7, 0.54, 0.66, 0.18);
  ctx.quadraticCurveTo(0.62, -0.14, 0.36, -0.36);
  ctx.closePath();
  const tunic = ctx.createLinearGradient(-0.5, -0.4, 0.55, 0.7);
  tunic.addColorStop(0, '#f58a62');
  tunic.addColorStop(0.55, '#e86a4a');
  tunic.addColorStop(1, '#ce5438');
  ctx.fillStyle = tunic;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.065;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // hem highlight
  ctx.strokeStyle = 'rgba(255, 240, 220, 0.28)';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.5, 0.5);
  ctx.quadraticCurveTo(-0.1, 0.6, 0.42, 0.54);
  ctx.stroke();
  ctx.restore();

  // Belt
  ctx.save();
  ctx.fillStyle = '#f2b84b';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.05;
  roundedRectPath(ctx, -0.63, 0.16, 1.26, 0.16, 0.07);
  ctx.fill();
  ctx.stroke();
  fillCircle(ctx, 0.08, 0.24, 0.075, '#fff1c2');
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.04;
  circlePath(ctx, 0.08, 0.24, 0.075);
  ctx.stroke();
  ctx.restore();

  // Front arm with mitten
  ctx.save();
  ctx.translate(0.42, -0.12);
  ctx.rotate(-0.38 + limbSwing * 0.9);
  ctx.fillStyle = '#dd6042';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.058;
  roundedRectPath(ctx, -0.15, -0.05, 0.3, 0.48, 0.15);
  ctx.fill();
  ctx.stroke();
  fillCircle(ctx, 0.02, 0.44, 0.145, '#ffd9b8');
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.055;
  circlePath(ctx, 0.02, 0.44, 0.145);
  ctx.stroke();
  ctx.restore();

  // Scarf collar
  ctx.save();
  ctx.fillStyle = '#f2b84b';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.055;
  roundedRectPath(ctx, -0.36, -0.46, 0.76, 0.18, 0.09);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Head
  ctx.save();
  fillCircle(ctx, 0.02, -0.76, 0.58, '#ffd9b8');
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.07;
  circlePath(ctx, 0.02, -0.76, 0.58);
  ctx.stroke();
  // Hair and bangs
  ctx.fillStyle = '#6b4630';
  ctx.beginPath();
  ctx.moveTo(-0.56, -0.72);
  ctx.bezierCurveTo(-0.6, -1.06, -0.3, -1.34, 0.06, -1.32);
  ctx.bezierCurveTo(0.4, -1.3, 0.62, -1.06, 0.6, -0.76);
  ctx.quadraticCurveTo(0.44, -0.94, 0.28, -0.88);
  ctx.quadraticCurveTo(0.12, -1.02, -0.06, -0.84);
  ctx.quadraticCurveTo(-0.3, -0.94, -0.56, -0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.06;
  ctx.stroke();

  // face
  const blink = (time % 3.7) > 3.56 && !reducedMotion;
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  if (blink) {
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(0.14, -0.68);
    ctx.lineTo(0.26, -0.68);
    ctx.moveTo(0.4, -0.68);
    ctx.lineTo(0.52, -0.68);
    ctx.stroke();
  } else {
    fillEllipse(ctx, 0.2, -0.68, 0.065, 0.09, 0, INK);
    fillEllipse(ctx, 0.46, -0.68, 0.065, 0.09, 0, INK);
    fillCircle(ctx, 0.18, -0.71, 0.025, '#ffffff');
    fillCircle(ctx, 0.44, -0.71, 0.025, '#ffffff');
  }
  // blush
  fillEllipse(ctx, 0.5, -0.5, 0.115, 0.07, 0, hexToRgba('#f39b96', 0.75));
  fillEllipse(ctx, 0.04, -0.52, 0.09, 0.055, 0, hexToRgba('#f39b96', 0.55));
  // smile
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.048;
  ctx.beginPath();
  ctx.moveTo(0.27, -0.48);
  ctx.quadraticCurveTo(0.34, -0.4, 0.41, -0.48);
  ctx.stroke();
  ctx.restore();

  // Straw hat
  ctx.save();
  ctx.translate(0.0, -1.0);
  ctx.rotate(-0.05);
  const brim = ctx.createLinearGradient(0, -0.2, 0, 0.28);
  brim.addColorStop(0, '#ffe4a3');
  brim.addColorStop(1, '#eec269');
  ellipsePath(ctx, 0, 0.12, 0.96, 0.3, 0, brim);
  ctx.fillStyle = brim;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.065;
  ellipsePath(ctx, 0, 0.12, 0.96, 0.3, 0, brim);
  ctx.stroke();
  // underside shadow line
  ctx.strokeStyle = hexToRgba(INK, 0.22);
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.ellipse(0, 0.14, 0.8, 0.22, 0, 0.15, Math.PI - 0.15);
  ctx.stroke();
  // crown
  ctx.beginPath();
  ctx.moveTo(-0.48, 0.08);
  ctx.quadraticCurveTo(-0.46, -0.42, 0.0, -0.46);
  ctx.quadraticCurveTo(0.46, -0.42, 0.48, 0.08);
  ctx.quadraticCurveTo(0.24, 0.22, 0, 0.22);
  ctx.quadraticCurveTo(-0.24, 0.22, -0.48, 0.08);
  ctx.closePath();
  const crown = ctx.createLinearGradient(-0.3, -0.46, 0.4, 0.2);
  crown.addColorStop(0, '#ffeab5');
  crown.addColorStop(0.6, '#f6d183');
  crown.addColorStop(1, '#e5b55f');
  ctx.fillStyle = crown;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.06;
  ctx.stroke();
  // band
  ctx.strokeStyle = '#c4553c';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(-0.44, 0.02);
  ctx.quadraticCurveTo(0, 0.2, 0.44, 0.02);
  ctx.stroke();
  // weave highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.26, -0.26);
  ctx.quadraticCurveTo(-0.08, -0.38, 0.12, -0.34);
  ctx.stroke();
  // tiny sprout leaf
  ctx.save();
  ctx.translate(0.02, -0.47);
  ctx.rotate(-0.35);
  fillEllipse(ctx, 0.1, 0, 0.16, 0.075, 0, '#7fae54');
  ctx.restore();
  ctx.restore();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Particles & floaters
// ---------------------------------------------------------------------------

function drawParticles(ctx, particles) {
  if (!particles || particles.length === 0) return;
  for (const particle of particles) {
    const ratio = clamp(particle.life / particle.maxLife, 0, 1);
    const elapsed = 1 - ratio;
    ctx.save();
    ctx.globalAlpha = clamp(ratio * 1.2, 0, 1) * (particle.alpha ?? 1);
    if (particle.kind === 'ring') {
      ctx.strokeStyle = particle.color;
      ctx.lineWidth = particle.size * 0.35 * ratio + 1;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * (0.4 + elapsed * 2.1), 0, TAU);
      ctx.stroke();
    } else if (particle.kind === 'star') {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation ?? 0);
      starPath(ctx, 0, 0, particle.size * (0.5 + ratio * 0.6), particle.size * 0.32 * ratio, 4, 0);
      ctx.fillStyle = particle.color;
      ctx.fill();
    } else if (particle.kind === 'confetti') {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation ?? 0);
      ctx.fillStyle = particle.color;
      ctx.fillRect(-particle.size, -particle.size * 0.55, particle.size * 2, particle.size * 1.1);
    } else if (particle.kind === 'spark') {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation ?? 0);
      ctx.fillStyle = particle.color;
      roundedRectPath(ctx, -particle.size, -particle.size * 0.28, particle.size * 2, particle.size * 0.56, particle.size * 0.28);
      ctx.fill();
    } else {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation ?? 0);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, particle.size * (0.6 + ratio * 0.4), particle.size * 0.8 * (0.6 + ratio * 0.4), 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawFloaters(ctx, floaters) {
  if (!floaters || floaters.length === 0) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const floater of floaters) {
    const ratio = clamp(floater.life / floater.maxLife, 0, 1);
    const appear = clamp((1 - ratio) * 7, 0, 1);
    const pop = 1 + (1 - appear) * 0.35;
    const alpha = clamp(ratio * 2.2, 0, 1);
    const size = (floater.size ?? 26) * pop;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${size}px ${FONT_STACK}`;
    ctx.lineWidth = Math.max(4, size * 0.2);
    ctx.strokeStyle = 'rgba(45, 35, 28, 0.82)';
    ctx.strokeText(floater.text, floater.x, floater.y);
    ctx.fillStyle = floater.color ?? '#fff8e8';
    ctx.fillText(floater.text, floater.x, floater.y);
    ctx.restore();
  }
  ctx.restore();
}

function drawAmbient(ctx, ambient, time, view, reducedMotion) {
  if (!ambient) return;
  const { type, items, palette: pal } = ambient;
  const speedScale = reducedMotion ? 0.22 : 1;
  const width = ambient.width;
  const height = ambient.height;
  const margin = 90;
  ctx.save();
  if (type === 'steam') {
    for (const item of items) {
      const progress = ((time * item.speed * 0.018 * speedScale + item.phase) % 1 + 1) % 1;
      const x = ((item.x + Math.sin(time * 0.5 + item.phase) * item.drift + width) % width);
      const y = item.y - progress * 150;
      if (x < view.left - margin || x > view.right + margin || y < view.top - margin || y > view.bottom + margin + 150) continue;
      const alpha = Math.sin(Math.PI * progress) * 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;
      softCircle(ctx, x, y, item.size * (0.7 + progress * 0.5), '#ffffff', 0.9);
      ctx.restore();
    }
  } else if (type === 'leaves') {
    for (const item of items) {
      const x = (((item.x + time * item.speed * speedScale + Math.sin(time * 0.9 + item.phase) * 34) % (width + 160)) + (width + 160)) % (width + 160) - 80;
      const y = (((item.y + time * item.fall * speedScale + Math.sin(time * 1.3 + item.phase) * 22) % (height + 160)) + (height + 160)) % (height + 160) - 80;
      if (x < view.left - margin || x > view.right + margin || y < view.top - margin || y > view.bottom + margin) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * item.spin * speedScale + item.phase);
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, item.size, item.size * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(pal.deep, 0.3);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-item.size * 0.8, 0);
      ctx.lineTo(item.size * 0.8, 0);
      ctx.stroke();
      ctx.restore();
    }
  } else if (type === 'embers') {
    for (const item of items) {
      const progress = ((time * item.speed * 0.025 * speedScale + item.phase) % 1 + 1) % 1;
      const x = (((item.x + progress * item.drift + Math.sin(time * 1.4 + item.phase) * 14) % width) + width) % width;
      const y = (((item.y - progress * 200) % height) + height) % height;
      if (x < view.left - margin || x > view.right + margin || y < view.top - margin || y > view.bottom + margin) continue;
      const flicker = 0.55 + 0.45 * Math.sin(time * 6 + item.phase * 3);
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * progress) * flicker * 0.9;
      softCircle(ctx, x, y, item.size * 4.2, item.color, 0.4);
      fillCircle(ctx, x, y, item.size, item.color);
      ctx.restore();
    }
  } else {
    for (const item of items) {
      const x = ((item.x + Math.sin(time * item.speed * 0.08 * speedScale + item.phase) * item.drift + width) % width);
      const y = ((item.y + Math.cos(time * item.speed * 0.07 * speedScale + item.phase * 1.4) * item.drift * 0.55 + height) % height);
      if (x < view.left - margin || x > view.right + margin || y < view.top - margin || y > view.bottom + margin) continue;
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(time * item.twinkle * (reducedMotion ? 0.4 : 1) + item.phase), 2);
      ctx.save();
      ctx.globalAlpha = (reducedMotion ? 0.45 : 0.28 + 0.6 * pulse);
      softCircle(ctx, x, y, item.size * 4.4, pal.lantern, 0.4);
      fillCircle(ctx, x, y, item.size, '#fffbd6');
      ctx.restore();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.zoom = 1;
    this.camera = { x: 0, y: 0 };
    this._zoneCache = null;
    this.time = 0;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(280, Math.round(rect.width || window.innerWidth || 960));
    const height = Math.max(240, Math.round(rect.height || window.innerHeight || 640));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.zoom = clamp(Math.min(width / 900, height / 640), 0.72, 1.6);
  }

  getViewRect(camera) {
    const halfWidth = this.width / (2 * this.zoom);
    const halfHeight = this.height / (2 * this.zoom);
    return {
      left: camera.x - halfWidth,
      right: camera.x + halfWidth,
      top: camera.y - halfHeight,
      bottom: camera.y + halfHeight,
      halfWidth,
      halfHeight,
    };
  }

  _getZoneCache(zone) {
    const scale = clamp(this.dpr * this.zoom, 1, 2);
    const key = `${zone.id}:${scale.toFixed(2)}`;
    if (!this._zoneCache || this._zoneCache.key !== key) {
      this._zoneCache = buildZoneCache(zone, scale);
    }
    return this._zoneCache;
  }

  _applyWorldTransform(camera) {
    const { ctx, dpr, zoom } = this;
    ctx.setTransform(
      dpr * zoom,
      0,
      0,
      dpr * zoom,
      dpr * (this.width / 2 - camera.x * zoom),
      dpr * (this.height / 2 - camera.y * zoom),
    );
  }

  draw(game) {
    const ctx = this.ctx;
    if (!ctx) return;
    const zone = game.zone;
    const time = game.time ?? 0;
    this.time = time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!zone) {
      ctx.fillStyle = '#fff8e8';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      return;
    }
    const pal = zone.palette;
    ctx.fillStyle = pal.outside;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const camera = game.camera ?? { x: zone.width / 2, y: zone.height / 2 };
    this.camera.x = camera.x;
    this.camera.y = camera.y;
    const reducedMotion = Boolean(game.reducedMotion);
    const cache = this._getZoneCache(zone);
    const view = this.getViewRect(camera);

    this._applyWorldTransform(camera);

    // Soft drop shadow underneath the diorama world.
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
    ctx.shadowBlur = 64;
    ctx.shadowOffsetY = 22;
    roundedRectPath(ctx, 0, 0, zone.width, zone.height, WORLD_CORNER);
    ctx.fillStyle = pal.deep;
    ctx.fill();
    ctx.restore();

    ctx.drawImage(cache.canvas, 0, 0, zone.width, zone.height);

    drawAmbient(ctx, cache.ambient, time, view, reducedMotion);

    // Gates appear on the outer edges, behind characters.
    drawGate(ctx, game, 'left', time, reducedMotion);
    drawGate(ctx, game, 'right', time, reducedMotion);

    // Obstacles
    for (const obstacle of zone.obstacles) {
      const reach = obstacle.r * 3.4;
      if (
        obstacle.x + reach < view.left || obstacle.x - reach > view.right
        || obstacle.y + reach < view.top || obstacle.y - reach * 1.6 > view.bottom
      ) continue;
      drawObstacle(ctx, obstacle, zone, time, reducedMotion);
    }

    // Entities depth-sorted by feet position.
    const entities = [];
    for (const dumpling of game.dumplings ?? []) {
      if (dumpling.captured && (dumpling.captureT ?? 0) >= 1) continue;
      if (
        dumpling.x + 150 < view.left || dumpling.x - 150 > view.right
        || dumpling.y + 170 < view.top || dumpling.y - 220 > view.bottom
      ) continue;
      entities.push({ sortY: dumpling.y + dumpling.radius * 0.8, dumpling });
    }
    if (game.player) {
      entities.push({ sortY: game.player.y + game.player.radius * 0.8, player: game.player });
    }
    entities.sort((a, b) => a.sortY - b.sortY);
    for (const entity of entities) {
      if (entity.dumpling) {
        drawDumpling(ctx, entity.dumpling, time, { reducedMotion, shadowColor: pal.shadow });
      } else {
        drawPlayer(ctx, entity.player, zone, time, reducedMotion, pal.shadow);
      }
    }

    drawParticles(ctx, game.particles);
    drawFloaters(ctx, game.floaters);

    // Screen-space overlays: vignette, dim for title, transitions.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const w = this.width;
    const h = this.height;
    const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, zone.id === 'moonlit-lake' ? 'rgba(6, 10, 28, 0.42)' : 'rgba(24, 20, 12, 0.26)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    if (zone.id === 'moonlit-lake') {
      const moonlight = ctx.createRadialGradient(w * 0.78, h * 0.06, 10, w * 0.78, h * 0.06, Math.max(w, h) * 0.62);
      moonlight.addColorStop(0, 'rgba(170, 225, 255, 0.16)');
      moonlight.addColorStop(0.5, 'rgba(140, 190, 255, 0.05)');
      moonlight.addColorStop(1, 'rgba(140, 190, 255, 0)');
      ctx.fillStyle = moonlight;
      ctx.fillRect(0, 0, w, h);
    }

    if (game.state === 'title') {
      ctx.fillStyle = 'rgba(30, 28, 22, 0.2)';
      ctx.fillRect(0, 0, w, h);
    }

    const fade = clamp(game.fadeAlpha ?? 0, 0, 1);
    if (fade > 0.001) {
      ctx.fillStyle = `rgba(255, 248, 232, ${fade})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

export { drawPlayer as drawPlayerCharacter, drawDumpling };
export const pathHelpers = { buildPathPoints, distanceToPath };
export const zoneLookup = ZONES_BY_ID;
export const assetPaths = { PATH_HALF_WIDTH };
