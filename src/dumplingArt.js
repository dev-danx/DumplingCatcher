import { TAU, clamp, hexToRgba, mixHex, smoothstep } from './utils.js';

const INK = '#3a2a22';
const FACE_OFFSETS = {
  bao: 0.08,
  round: 0.08,
  soup: 0.16,
  gyoza: 0.12,
  crystal: 0.08,
  wonton: 0.1,
  golden: 0.08,
};

const MARK_POSITIONS = {
  bao: [0.42, -0.5],
  round: [0.4, -0.5],
  soup: [0.5, -0.3],
  gyoza: [0.5, -0.12],
  crystal: [0.52, -0.48],
  wonton: [0.42, -0.48],
  golden: [0.42, -0.5],
};

function ellipsePath(ctx, x, y, rx, ry, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, TAU);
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

function shapePath(ctx, shape) {
  switch (shape) {
    case 'round':
      ctx.beginPath();
      ctx.moveTo(-0.94, 0.08);
      ctx.bezierCurveTo(-0.95, -0.5, -0.5, -0.86, 0, -0.86);
      ctx.bezierCurveTo(0.5, -0.86, 0.95, -0.5, 0.94, 0.08);
      ctx.bezierCurveTo(0.93, 0.62, 0.5, 0.84, 0, 0.84);
      ctx.bezierCurveTo(-0.5, 0.84, -0.93, 0.62, -0.94, 0.08);
      ctx.closePath();
      break;
    case 'soup':
      ctx.beginPath();
      ctx.moveTo(-0.12, -0.94);
      ctx.bezierCurveTo(-0.34, -0.86, -0.42, -0.6, -0.58, -0.42);
      ctx.bezierCurveTo(-0.96, -0.08, -0.98, 0.44, -0.6, 0.72);
      ctx.bezierCurveTo(-0.34, 0.9, 0.34, 0.9, 0.6, 0.72);
      ctx.bezierCurveTo(0.98, 0.44, 0.96, -0.08, 0.58, -0.42);
      ctx.bezierCurveTo(0.42, -0.6, 0.34, -0.86, 0.12, -0.94);
      ctx.bezierCurveTo(0.06, -0.8, -0.06, -0.8, -0.12, -0.94);
      ctx.closePath();
      break;
    case 'gyoza':
      ctx.beginPath();
      ctx.moveTo(-0.98, 0.12);
      ctx.bezierCurveTo(-0.82, -0.34, -0.4, -0.62, 0, -0.6);
      ctx.bezierCurveTo(0.4, -0.62, 0.82, -0.34, 0.98, 0.12);
      ctx.bezierCurveTo(0.9, 0.66, 0.46, 0.86, 0, 0.86);
      ctx.bezierCurveTo(-0.46, 0.86, -0.9, 0.66, -0.98, 0.12);
      ctx.closePath();
      break;
    case 'crystal':
      ctx.beginPath();
      ctx.moveTo(-0.72, -0.48);
      ctx.quadraticCurveTo(-0.2, -0.8, 0.12, -0.94);
      ctx.quadraticCurveTo(0.5, -0.78, 0.78, -0.42);
      ctx.quadraticCurveTo(1.0, 0.0, 0.82, 0.42);
      ctx.quadraticCurveTo(0.5, 0.84, 0.04, 0.86);
      ctx.quadraticCurveTo(-0.46, 0.86, -0.78, 0.46);
      ctx.quadraticCurveTo(-0.98, 0.0, -0.72, -0.48);
      ctx.closePath();
      break;
    case 'wonton':
      ctx.beginPath();
      ctx.moveTo(-0.28, -0.68);
      ctx.bezierCurveTo(-0.05, -0.86, 0.25, -0.84, 0.42, -0.62);
      ctx.bezierCurveTo(0.78, -0.66, 1.02, -0.3, 0.88, 0.05);
      ctx.bezierCurveTo(1.04, 0.42, 0.74, 0.78, 0.38, 0.68);
      ctx.bezierCurveTo(0.1, 0.9, -0.3, 0.86, -0.5, 0.64);
      ctx.bezierCurveTo(-0.9, 0.68, -1.04, 0.28, -0.86, -0.06);
      ctx.bezierCurveTo(-0.96, -0.42, -0.66, -0.66, -0.28, -0.68);
      ctx.closePath();
      break;
    case 'golden':
      ctx.beginPath();
      ctx.moveTo(-0.9, 0.5);
      ctx.bezierCurveTo(-1.08, 0.14, -0.9, -0.46, -0.38, -0.74);
      ctx.bezierCurveTo(-0.2, -0.86, -0.06, -0.96, 0.04, -1.0);
      ctx.bezierCurveTo(0.18, -0.92, 0.28, -0.82, 0.44, -0.72);
      ctx.bezierCurveTo(0.9, -0.44, 1.08, 0.14, 0.9, 0.5);
      ctx.bezierCurveTo(0.7, 0.88, -0.7, 0.88, -0.9, 0.5);
      ctx.closePath();
      break;
    case 'bao':
    default:
      ctx.beginPath();
      ctx.moveTo(-0.86, 0.52);
      ctx.bezierCurveTo(-1.06, 0.18, -0.86, -0.48, -0.36, -0.74);
      ctx.bezierCurveTo(-0.2, -0.84, -0.1, -0.94, 0.02, -0.98);
      ctx.bezierCurveTo(0.16, -0.9, 0.26, -0.82, 0.42, -0.72);
      ctx.bezierCurveTo(0.88, -0.46, 1.06, 0.18, 0.86, 0.52);
      ctx.bezierCurveTo(0.68, 0.86, -0.68, 0.86, -0.86, 0.52);
      ctx.closePath();
      break;
  }
}

function fillBody(ctx, palette, options = {}) {
  const { translucent = false } = options;
  ctx.save();
  if (translucent) ctx.globalAlpha *= 0.91;
  const gradient = ctx.createRadialGradient(-0.36, -0.46, 0.06, 0, 0.16, 1.26);
  gradient.addColorStop(0, mixHex(palette.body, '#ffffff', 0.55));
  gradient.addColorStop(0.42, palette.body);
  gradient.addColorStop(1, palette.shade);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
}

function strokeBody(ctx, palette, width = 0.065, alpha = 0.82) {
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hexToRgba(palette.pleat, alpha);
  ctx.stroke();
}

function drawHighlight(ctx, x, y, rx, ry, rotation, alpha = 0.34) {
  ctx.save();
  ellipsePath(ctx, x, y, rx, ry, rotation);
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.fill();
  ctx.restore();
}

function drawPleats(ctx, shape, palette) {
  ctx.save();
  ctx.strokeStyle = hexToRgba(palette.pleat, 0.55);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.055;

  if (shape === 'bao' || shape === 'golden') {
    const top = shape === 'golden' ? [0.04, -0.8] : [0.02, -0.78];
    ctx.beginPath();
    ctx.moveTo(top[0], top[1]);
    ctx.quadraticCurveTo(-0.34, -0.62, -0.58, -0.22);
    ctx.moveTo(top[0], top[1]);
    ctx.quadraticCurveTo(-0.12, -0.42, -0.24, -0.14);
    ctx.moveTo(top[0], top[1]);
    ctx.quadraticCurveTo(0.14, -0.42, 0.26, -0.14);
    ctx.moveTo(top[0], top[1]);
    ctx.quadraticCurveTo(0.36, -0.62, 0.58, -0.22);
    ctx.stroke();
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.86);
    ctx.quadraticCurveTo(0.1, -1.04, 0.25, -0.9);
    ctx.stroke();
    drawHighlight(ctx, -0.46, -0.34, 0.22, 0.12, -0.58, 0.38);
    if (shape === 'golden') {
      drawHighlight(ctx, 0.52, 0.1, 0.1, 0.2, 0.35, 0.26);
      drawHighlight(ctx, -0.6, 0.22, 0.07, 0.16, 0.25, 0.2);
    }
  } else if (shape === 'round') {
    ctx.beginPath();
    ctx.moveTo(0.02, -0.72);
    ctx.quadraticCurveTo(-0.3, -0.58, -0.48, -0.28);
    ctx.moveTo(0.02, -0.72);
    ctx.quadraticCurveTo(-0.1, -0.38, -0.18, -0.16);
    ctx.moveTo(0.02, -0.72);
    ctx.quadraticCurveTo(0.14, -0.38, 0.22, -0.16);
    ctx.moveTo(0.02, -0.72);
    ctx.quadraticCurveTo(0.34, -0.56, 0.5, -0.26);
    ctx.stroke();
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-0.1, -0.8);
    ctx.quadraticCurveTo(0.06, -0.96, 0.22, -0.82);
    ctx.stroke();
    drawHighlight(ctx, -0.42, -0.32, 0.24, 0.13, -0.55, 0.4);
  } else if (shape === 'soup') {
    ctx.beginPath();
    ctx.moveTo(-0.06, -0.72);
    ctx.quadraticCurveTo(-0.3, -0.58, -0.46, -0.22);
    ctx.moveTo(-0.06, -0.72);
    ctx.quadraticCurveTo(-0.1, -0.4, -0.16, -0.16);
    ctx.moveTo(-0.06, -0.72);
    ctx.quadraticCurveTo(0.08, -0.4, 0.16, -0.16);
    ctx.moveTo(-0.06, -0.72);
    ctx.quadraticCurveTo(0.24, -0.56, 0.42, -0.22);
    ctx.stroke();
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-0.14, -0.82);
    ctx.quadraticCurveTo(0.02, -0.98, 0.18, -0.84);
    ctx.stroke();
    drawHighlight(ctx, -0.46, -0.18, 0.2, 0.28, 0.35, 0.36);
    drawHighlight(ctx, 0.42, 0.48, 0.18, 0.08, -0.5, 0.26);
    ellipsePath(ctx, 0.0, 0.58, 0.34, 0.14);
    ctx.fillStyle = hexToRgba(palette.accent, 0.35);
    ctx.fill();
  } else if (shape === 'gyoza') {
    ctx.beginPath();
    ctx.moveTo(-0.76, 0.1);
    ctx.quadraticCurveTo(-0.42, -0.4, 0, -0.44);
    ctx.quadraticCurveTo(0.42, -0.4, 0.76, 0.1);
    ctx.stroke();
    for (let index = -2; index <= 2; index += 1) {
      const t = index * 0.27;
      const ridgeY = -0.52 + t * t * 2.4;
      ctx.beginPath();
      ctx.moveTo(t - 0.02, ridgeY + 0.03);
      ctx.lineTo(t + 0.05, ridgeY + 0.17);
      ctx.stroke();
    }
    drawHighlight(ctx, -0.5, 0.3, 0.22, 0.1, -0.35, 0.34);
    drawHighlight(ctx, 0.48, 0.3, 0.16, 0.08, 0.3, 0.25);
  } else if (shape === 'crystal') {
    ctx.strokeStyle = hexToRgba('#ffffff', 0.55);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(0.1, -0.9);
    ctx.lineTo(-0.26, -0.1);
    ctx.lineTo(0.02, 0.82);
    ctx.moveTo(-0.72, -0.42);
    ctx.lineTo(-0.26, -0.1);
    ctx.moveTo(0.76, -0.4);
    ctx.lineTo(0.3, -0.04);
    ctx.lineTo(0.62, 0.56);
    ctx.moveTo(0.3, -0.04);
    ctx.lineTo(-0.08, 0.86);
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-0.66, -0.44);
    ctx.lineTo(-0.26, -0.1);
    ctx.lineTo(0.06, -0.82);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fill();
    ctx.restore();
    drawHighlight(ctx, -0.5, 0.12, 0.1, 0.22, 0.45, 0.32);
  } else if (shape === 'wonton') {
    ctx.beginPath();
    ctx.moveTo(-0.72, -0.2);
    ctx.quadraticCurveTo(-0.44, -0.08, -0.32, 0.16);
    ctx.moveTo(-0.5, 0.54);
    ctx.quadraticCurveTo(-0.26, 0.3, -0.08, 0.44);
    ctx.moveTo(0.62, -0.26);
    ctx.quadraticCurveTo(0.42, -0.04, 0.5, 0.2);
    ctx.moveTo(0.7, 0.38);
    ctx.quadraticCurveTo(0.44, 0.34, 0.34, 0.52);
    ctx.stroke();
    drawHighlight(ctx, -0.4, -0.36, 0.22, 0.12, -0.45, 0.35);
    drawHighlight(ctx, -0.62, 0.18, 0.08, 0.16, 0.25, 0.24);
  }
  ctx.restore();
}

function drawStarMark(ctx, x, y, outer, color, alpha = 1, rotation = 0) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  starPath(ctx, x, y, outer, outer * 0.42, 4, rotation);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawLeaf(ctx, x, y, palette, rotation = -0.45, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  const leafColor = mixHex(palette.accent, '#3d7f4d', 0.55);
  ellipsePath(ctx, -0.06, 0, 0.16, 0.085, 0.45);
  ctx.fillStyle = leafColor;
  ctx.fill();
  ellipsePath(ctx, 0.08, -0.02, 0.17, 0.09, -0.4);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.16, 0.06);
  ctx.lineTo(0.16, -0.05);
  ctx.strokeStyle = hexToRgba('#ffffff', 0.55);
  ctx.lineWidth = 0.03;
  ctx.stroke();
  ctx.restore();
}

function drawChili(ctx, x, y, scale, rotation = -0.35) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-0.2, -0.08);
  ctx.quadraticCurveTo(0.08, -0.2, 0.24, 0.02);
  ctx.quadraticCurveTo(0.1, 0.2, -0.18, 0.09);
  ctx.quadraticCurveTo(-0.26, 0.01, -0.2, -0.08);
  ctx.closePath();
  ctx.fillStyle = '#d94a37';
  ctx.fill();
  ctx.lineWidth = 0.04;
  ctx.strokeStyle = '#982f25';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.2, -0.04);
  ctx.quadraticCurveTo(-0.3, -0.12, -0.26, -0.2);
  ctx.lineWidth = 0.055;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#4f8a54';
  ctx.stroke();
  ellipsePath(ctx, -0.02, -0.05, 0.07, 0.025, -0.2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.restore();
}

function drawMark(ctx, species, shape, time, reducedMotion) {
  const position = MARK_POSITIONS[shape] ?? MARK_POSITIONS.bao;
  const palette = species.palette;
  const mark = species.mark;
  if (!mark) return;

  if (mark === 'leaf') {
    drawLeaf(ctx, position[0], position[1], palette, -0.55, 1.05);
  } else if (mark === 'sparkle') {
    const twinkle = reducedMotion ? 1 : 0.75 + Math.sin(time * 3 + (species.seed ?? 0)) * 0.25;
    drawStarMark(ctx, position[0], position[1], 0.15 * twinkle, '#ffffff', 0.95, time * 0.4);
    drawStarMark(ctx, position[0] + 0.22, position[1] + 0.2, 0.09, palette.accent, 0.9, -time * 0.3);
  } else if (mark === 'spark') {
    drawStarMark(ctx, position[0], position[1], 0.15, '#fff6cf', 0.95, 0.3);
    drawStarMark(ctx, position[0] - 0.24, position[1] + 0.12, 0.08, '#ffe1a1', 0.85, -0.4);
  } else if (mark === 'star') {
    ctx.save();
    starPath(ctx, position[0], position[1], 0.17, 0.075, 5, 0.25);
    ctx.fillStyle = '#fff6c2';
    ctx.fill();
    ctx.lineWidth = 0.035;
    ctx.strokeStyle = hexToRgba(palette.pleat, 0.65);
    ctx.stroke();
    ctx.restore();
  } else if (mark === 'chili') {
    drawChili(ctx, position[0] - 0.04, position[1] - 0.04, 1.05, -0.4);
  } else if (mark === 'broth') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(position[0], position[1] - 0.16);
    ctx.bezierCurveTo(position[0] + 0.1, position[1] - 0.02, position[0] + 0.08, position[1] + 0.09, position[0], position[1] + 0.09);
    ctx.bezierCurveTo(position[0] - 0.08, position[1] + 0.09, position[0] - 0.1, position[1] - 0.02, position[0], position[1] - 0.16);
    ctx.closePath();
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.lineWidth = 0.03;
    ctx.strokeStyle = hexToRgba('#ffffff', 0.6);
    ctx.stroke();
    ellipsePath(ctx, position[0] - 0.02, position[1] + 0.01, 0.025, 0.045, 0.2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
    ctx.restore();
  } else if (mark === 'crisp') {
    ctx.save();
    ctx.fillStyle = hexToRgba('#a5622f', 0.55);
    ellipsePath(ctx, -0.4, 0.36, 0.13, 0.06, -0.4);
    ctx.fill();
    ellipsePath(ctx, 0.36, 0.4, 0.11, 0.05, 0.3);
    ctx.fill();
    ellipsePath(ctx, -0.08, 0.56, 0.08, 0.04, 0.1);
    ctx.fill();
    ctx.restore();
  }
}

function drawFace(ctx, palette, options) {
  const { shape, facing, blink, captured, windup = 0 } = options;
  const faceY = FACE_OFFSETS[shape] ?? 0.08;
  const look = facing * 0.045;
  const eyeY = faceY - 0.11;
  const leftEyeX = -0.25 + look;
  const rightEyeX = 0.25 + look;
  const blushY = faceY + 0.1;

  ctx.save();
  ellipsePath(ctx, -0.45 + look * 0.5, blushY, 0.15, 0.085, 0);
  ctx.fillStyle = hexToRgba(palette.cheek, 0.55);
  ctx.fill();
  ellipsePath(ctx, 0.45 + look * 0.5, blushY, 0.15, 0.085, 0);
  ctx.fillStyle = hexToRgba(palette.cheek, 0.55);
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (captured) {
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 0.09, eyeY - 0.09);
    ctx.lineTo(leftEyeX + 0.05, eyeY);
    ctx.lineTo(leftEyeX - 0.09, eyeY + 0.09);
    ctx.moveTo(rightEyeX + 0.09, eyeY - 0.09);
    ctx.lineTo(rightEyeX - 0.05, eyeY);
    ctx.lineTo(rightEyeX + 0.09, eyeY + 0.09);
    ctx.stroke();
    ellipsePath(ctx, look * 0.6, faceY + 0.19, 0.075, 0.095, 0);
    ctx.fillStyle = INK;
    ctx.fill();
    ellipsePath(ctx, look * 0.6, faceY + 0.215, 0.042, 0.042, 0);
    ctx.fillStyle = '#f08d8d';
    ctx.fill();
  } else if (blink) {
    ctx.lineWidth = 0.052;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 0.085, eyeY);
    ctx.quadraticCurveTo(leftEyeX, eyeY + 0.07, leftEyeX + 0.085, eyeY);
    ctx.moveTo(rightEyeX - 0.085, eyeY);
    ctx.quadraticCurveTo(rightEyeX, eyeY + 0.07, rightEyeX + 0.085, eyeY);
    ctx.stroke();
    ctx.lineWidth = 0.048;
    ctx.beginPath();
    ctx.moveTo(look * 0.5 - 0.075, faceY + 0.18);
    ctx.quadraticCurveTo(look * 0.5, faceY + 0.25, look * 0.5 + 0.075, faceY + 0.18);
    ctx.stroke();
  } else if (windup > 0) {
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 0.09, eyeY - 0.14);
    ctx.lineTo(leftEyeX + 0.07, eyeY - 0.07);
    ctx.moveTo(rightEyeX + 0.09, eyeY - 0.14);
    ctx.lineTo(rightEyeX - 0.07, eyeY - 0.07);
    ctx.stroke();
    ellipsePath(ctx, leftEyeX, eyeY, 0.07, 0.09, 0);
    ctx.fill();
    ellipsePath(ctx, rightEyeX, eyeY, 0.07, 0.09, 0);
    ctx.fill();
    ellipsePath(ctx, look * 0.5, faceY + 0.2, 0.055, 0.065, 0);
    ctx.fill();
  } else {
    ellipsePath(ctx, leftEyeX, eyeY, 0.072, 0.102, 0);
    ctx.fill();
    ellipsePath(ctx, rightEyeX, eyeY, 0.072, 0.102, 0);
    ctx.fill();
    ellipsePath(ctx, leftEyeX - 0.025, eyeY - 0.035, 0.026, 0.03, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ellipsePath(ctx, rightEyeX - 0.025, eyeY - 0.035, 0.026, 0.03, 0);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.lineWidth = 0.048;
    ctx.beginPath();
    ctx.moveTo(look * 0.5 - 0.08, faceY + 0.18);
    ctx.quadraticCurveTo(look * 0.5, faceY + 0.265, look * 0.5 + 0.08, faceY + 0.18);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSteam(ctx, x, y, radius, time, phase, reducedMotion) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let index = 0; index < 2; index += 1) {
    const offset = index === 0 ? -0.32 : 0.32;
    const rise = reducedMotion ? 0 : ((time * 0.35 + phase + index * 0.5) % 1);
    const alpha = reducedMotion ? 0.32 : 0.42 * Math.sin(Math.PI * clamp(rise, 0.05, 0.95));
    const startX = x + offset * radius;
    const startY = y - radius * 1.28 - rise * radius * 0.9;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(
      startX - radius * 0.28, startY - radius * 0.26,
      startX + radius * 0.3, startY - radius * 0.44,
      startX + radius * 0.05, startY - radius * 0.68,
    );
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0, alpha)})`;
    ctx.lineWidth = Math.max(1.2, radius * 0.085);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSweatDrop(ctx, x, y, radius) {
  ctx.save();
  ctx.translate(x + radius * 0.92, y - radius * 1.05);
  ctx.beginPath();
  ctx.moveTo(0, -radius * 0.38);
  ctx.bezierCurveTo(radius * 0.25, -radius * 0.05, radius * 0.22, radius * 0.2, 0, radius * 0.24);
  ctx.bezierCurveTo(-radius * 0.22, radius * 0.2, -radius * 0.25, -radius * 0.05, 0, -radius * 0.38);
  ctx.closePath();
  ctx.fillStyle = '#bfe9ff';
  ctx.fill();
  ctx.lineWidth = Math.max(1, radius * 0.06);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();
  ctx.restore();
}

export function drawDumpling(ctx, dumpling, time = 0, options = {}) {
  if (!dumpling) return;
  const species = dumpling.species;
  const palette = species.palette;
  const radius = dumpling.radius;
  const shape = species.shape;
  const reducedMotion = Boolean(options.reducedMotion);
  const { captured = dumpling.captured, captureT = dumpling.captureT ?? 0 } = dumpling;
  const behavior = dumpling.behavior;
  const phase = dumpling.phase ?? 0;
  const seed = dumpling.seed ?? 0;

  let scaleX = 1;
  let scaleY = 1;
  let alpha = 1;
  let lift = 0;
  let shakeX = 0;

  if (captured) {
    const t = clamp(captureT, 0, 1);
    if (t < 0.35) {
      const k = t / 0.35;
      const eased = 1 - (1 - k) * (1 - k);
      scaleX = 1 + 0.34 * eased;
      scaleY = 1 - 0.36 * eased;
    } else {
      const k = (t - 0.35) / 0.65;
      const eased = 1 - (1 - k) * (1 - k);
      scaleX = 1.34 - 0.48 * eased;
      scaleY = 0.64 + 0.24 * eased;
      lift = -radius * 0.5 * eased;
      alpha = 1 - smoothstep(k);
    }
  } else {
    if (!reducedMotion) {
      const breathe = Math.sin(time * 2.3 + phase) * 0.028;
      scaleX += breathe;
      scaleY -= breathe * 0.8;
    }
    if (behavior?.kind === 'hop' && behavior.hopping) {
      const progress = clamp(1 - behavior.timer / Math.max(0.01, behavior.hopDuration), 0, 1);
      lift = Math.sin(progress * Math.PI) * radius * 0.58;
      const squash = Math.sin(progress * Math.PI);
      scaleX += squash * 0.05;
      scaleY -= squash * 0.05;
    } else if (behavior?.kind === 'hop') {
      const restPulse = Math.max(0, Math.sin(time * 3 + phase)) * 0.02;
      scaleY -= restPulse;
      scaleX += restPulse;
    }
    if (dumpling.windup > 0) {
      const windup = dumpling.windup;
      shakeX = Math.sin(time * 68 + seed) * radius * 0.075 * windup;
      if (!reducedMotion) {
        scaleX += Math.sin(time * 32 + seed) * 0.035 * windup;
        scaleY -= Math.sin(time * 32 + seed) * 0.03 * windup;
      }
    }
    if (behavior?.kind === 'skittish' && dumpling.fleeing) {
      scaleX += 0.04;
      scaleY -= 0.04;
    }
    const speed = Math.hypot(dumpling.vx, dumpling.vy);
    if (speed > 20 && species.behavior !== 'skittish') {
      const stretch = Math.min(0.075, (speed / Math.max(1, species.speed)) * 0.065);
      scaleX += stretch;
      scaleY -= stretch * 0.6;
    }
  }

  ctx.save();
  ctx.globalAlpha *= alpha;

  if (species.glow && !captured) {
    const pulse = reducedMotion ? 0.85 : 0.78 + Math.sin(time * 3 + phase) * 0.22;
    const glowRadius = radius * 2.25;
    const glow = ctx.createRadialGradient(dumpling.x, dumpling.y, radius * 0.2, dumpling.x, dumpling.y, glowRadius);
    glow.addColorStop(0, hexToRgba(species.glow, 0.45 * pulse));
    glow.addColorStop(0.55, hexToRgba(species.glow, 0.2 * pulse));
    glow.addColorStop(1, hexToRgba(species.glow, 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(dumpling.x, dumpling.y, glowRadius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (behavior?.kind === 'dash' && behavior.mode === 'dash' && !captured) {
    const angle = Math.atan2(dumpling.vy, dumpling.vx);
    const perpendicularX = -Math.sin(angle);
    const perpendicularY = Math.cos(angle);
    ctx.save();
    ctx.strokeStyle = hexToRgba(palette.accent, 0.55);
    ctx.lineWidth = Math.max(2, radius * 0.1);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const startX = dumpling.x - Math.cos(angle) * radius * 1.15 + perpendicularX * side * radius * 0.45;
      const startY = dumpling.y - Math.sin(angle) * radius * 1.15 + perpendicularY * side * radius * 0.45;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(startX - Math.cos(angle) * radius * 0.75, startY - Math.sin(angle) * radius * 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  const shadowScale = 1 - clamp(lift / (radius * 2.2), 0, 0.35);
  ctx.save();
  ctx.fillStyle = options.shadowColor ?? 'rgba(25, 30, 22, 0.22)';
  ellipsePath(ctx, dumpling.x + shakeX * 0.3, dumpling.y + radius * 0.82, radius * 0.92 * shadowScale, radius * 0.31 * shadowScale, 0);
  ctx.fill();
  ctx.restore();

  const bob = captured ? 0 : (reducedMotion ? 0 : Math.sin(time * 2.4 + phase) * 1.2);
  const tilt = behavior?.kind === 'hop' && behavior.hopping
    ? Math.sin(clamp(1 - behavior.timer / Math.max(0.01, behavior.hopDuration), 0, 1) * Math.PI) * 0.1
    : 0;

  ctx.save();
  ctx.translate(dumpling.x + shakeX, dumpling.y + bob + lift);
  ctx.rotate(tilt);
  ctx.scale(radius * scaleX, radius * scaleY);

  shapePath(ctx, shape);
  fillBody(ctx, palette, { translucent: shape === 'crystal' });

  if (shape === 'crystal') {
    const innerGlow = ctx.createLinearGradient(-0.6, -0.8, 0.6, 0.8);
    innerGlow.addColorStop(0, hexToRgba('#ffffff', 0.35));
    innerGlow.addColorStop(0.5, hexToRgba(palette.body, 0.05));
    innerGlow.addColorStop(1, hexToRgba(palette.accent, 0.32));
    ctx.fillStyle = innerGlow;
    ctx.fill();
  }

  drawPleats(ctx, shape, palette);
  drawMark(ctx, { ...species, seed }, shape, time, reducedMotion);
  drawFace(ctx, palette, {
    shape,
    facing: dumpling.facing ?? 1,
    blink: dumpling.blink > 0,
    captured,
    windup: captured ? 0 : dumpling.windup,
  });

  shapePath(ctx, shape);
  strokeBody(ctx, palette, shape === 'crystal' ? 0.055 : 0.065, shape === 'crystal' ? 0.62 : 0.82);

  if (captured) {
    shapePath(ctx, shape);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();
  }
  ctx.restore();

  if (dumpling.windup > 0 && !captured) {
    const bubbleX = dumpling.x + radius * 0.82 + shakeX;
    const bubbleY = dumpling.y - radius * 1.85;
    const bubbleRadius = radius * 0.42;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bubbleX, bubbleY, bubbleRadius, 0, TAU);
    ctx.fillStyle = '#fff8e8';
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, radius * 0.075);
    ctx.strokeStyle = hexToRgba(palette.pleat, 0.85);
    ctx.stroke();
    ctx.fillStyle = palette.pleat;
    ctx.font = `800 ${Math.round(radius * 0.62)}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', bubbleX, bubbleY + radius * 0.03);
    ctx.restore();
  }

  if (behavior?.kind === 'skittish' && dumpling.fleeing && !captured) {
    drawSweatDrop(ctx, dumpling.x, dumpling.y, radius);
  }

  if (species.glow && !captured) {
    const sparkleCount = 3;
    ctx.save();
    for (let index = 0; index < sparkleCount; index += 1) {
      const angle = (reducedMotion ? index * 2.1 : time * 1.15 + index * (TAU / sparkleCount)) + seed * 0.3;
      const orbitRadius = radius * (1.2 + Math.sin(time * 1.8 + index) * 0.08);
      const sx = dumpling.x + Math.cos(angle) * orbitRadius;
      const sy = dumpling.y + Math.sin(angle) * orbitRadius * 0.82 - radius * 0.15;
      const twinkle = 0.65 + Math.sin(time * 4 + index * 1.7 + seed) * 0.35;
      drawStarMark(ctx, sx, sy, radius * 0.15 * twinkle, '#fff4b8', 0.9, angle);
    }
    ctx.restore();
  }

  if (!captured && ['pork-bao', 'soup-dumpling', 'molten-bao', 'golden-dumpling'].includes(species.id)) {
    drawSteam(ctx, dumpling.x, dumpling.y + bob * 0.5, radius, time, phase, reducedMotion);
  }

  ctx.restore();
}
