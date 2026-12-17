import { TOTAL_SENTENCES } from './petalCoordinates.js';

function createRng(seed = 20261218) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstepJS(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalize3(x, y, z, fx = 1, fy = 0, fz = 0) {
  const len = Math.hypot(x, y, z);
  if (len < 1e-5 || !Number.isFinite(len)) {
    return [fx, fy, fz];
  }
  return [x / len, y / len, z / len];
}

function cross3(ax, ay, az, bx, by, bz) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

function orthoFrame(rx, ry, rz, ux, uy, uz) {
  const r = normalize3(rx, ry, rz, 1, 0, 0);
  const u0 = normalize3(ux, uy, uz, 0, 1, 0);
  let n = cross3(r[0], r[1], r[2], u0[0], u0[1], u0[2]);
  if (Math.hypot(n[0], n[1], n[2]) < 1e-4) {
    const alt = Math.abs(r[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    n = cross3(r[0], r[1], r[2], alt[0], alt[1], alt[2]);
  }
  n = normalize3(n[0], n[1], n[2], 0, 0, 1);
  const u = normalize3(
    ...cross3(n[0], n[1], n[2], r[0], r[1], r[2]),
    0,
    1,
    0
  );
  return { right: r, up: u };
}

function sampleSurface(evalFn, u, v, du = 0.008, dv = 0.012) {
  const pos = evalFn(u, v);
  const uMinus = evalFn(Math.max(0.001, u - du), v);
  const uPlus = evalFn(Math.min(0.999, u + du), v);
  const vMinus = evalFn(u, v - dv);
  const vPlus = evalFn(u, v + dv);

  const rx = vPlus[0] - vMinus[0];
  const ry = vPlus[1] - vMinus[1];
  const rz = vPlus[2] - vMinus[2];

  const ux = uPlus[0] - uMinus[0];
  const uy = uPlus[1] - uMinus[1];
  const uz = uPlus[2] - uMinus[2];

  const frame = orthoFrame(rx, ry, rz, ux, uy, uz);
  return { pos, right: frame.right, up: frame.up };
}

function peonyStemCurve(y) {
  const t = clamp((-0.04 - y) / 3.81, 0, 1);
  return {
    x: Math.sin(t * Math.PI * 1.05) * 0.19 - t * 0.06,
    z: Math.cos(t * Math.PI * 0.78) * 0.09 - 0.09,
  };
}

function allocateCounts(weights, total) {
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (w / sumW) * total);
  const counts = raw.map((v) => Math.max(1, Math.floor(v)));
  let diff = total - counts.reduce((a, b) => a + b, 0);

  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v), w: weights[i] }))
    .sort((a, b) => (diff > 0 ? b.frac - a.frac : b.w - a.w));

  let cursor = 0;
  while (diff !== 0) {
    const idx = order[cursor % order.length].i;
    if (diff > 0) {
      counts[idx]++;
      diff--;
    } else if (counts[idx] > 1) {
      counts[idx]--;
      diff++;
    }
    cursor++;
  }
  return counts;
}

/**
 * Generates exact 22,186 structured, surface-aligned 3D word instances
 * for a botanically authentic Peony (Paeonia lactiflora):
 *  - Closed Bud: compact marble/marshmallow sphere (r ≈ 0.56) wrapped 78% by overlapping green sepals
 *  - Open Bloom: plump, pillowy rounded hemispherical globe (aspect ~1.55:1, NO sharp UFO corners)
 *  - Closed companion side-bud wrapped in green sepal casing
 */
export function generatePeonyData(numLanguages, aspects, uvSpans) {
  const rng = createRng(22186064);

  const scatterPos = new Float32Array(TOTAL_SENTENCES * 3);
  const budPos = new Float32Array(TOTAL_SENTENCES * 3);
  const budRight = new Float32Array(TOTAL_SENTENCES * 3);
  const budUp = new Float32Array(TOTAL_SENTENCES * 3);
  const bloomPos = new Float32Array(TOTAL_SENTENCES * 3);
  const bloomRight = new Float32Array(TOTAL_SENTENCES * 3);
  const bloomUp = new Float32Array(TOTAL_SENTENCES * 3);
  const colors = new Float32Array(TOTAL_SENTENCES * 3);
  const sizes = new Float32Array(TOTAL_SENTENCES * 2);
  const meta = new Float32Array(TOTAL_SENTENCES * 4);
  const anim = new Float32Array(TOTAL_SENTENCES * 3);

  let idx = 0;

  const makeScatter = (tx, ty, tz) => {
    const side = rng() < 0.5 ? -1 : 1;
    const sx = side * (3.8 + rng() * 11.7);
    const sy = ty + (rng() - 0.5) * 5.8;
    const sz = tz + (rng() - 0.5) * 11.0;
    return [sx, sy, sz];
  };

  const pushWord = ({
    sPos,
    bPos,
    bRight,
    bUp,
    fPos,
    fRight,
    fUp,
    r,
    g,
    b,
    wordH,
    langIdx,
    delay,
    kind,
    layerT = 0.5,
    rimFactor = 0.5,
  }) => {
    if (idx >= TOTAL_SENTENCES) return;
    const i3 = idx * 3;
    const i2 = idx * 2;
    const i4 = idx * 4;

    scatterPos[i3] = sPos[0];
    scatterPos[i3 + 1] = sPos[1];
    scatterPos[i3 + 2] = sPos[2];

    budPos[i3] = bPos[0];
    budPos[i3 + 1] = bPos[1];
    budPos[i3 + 2] = bPos[2];

    budRight[i3] = bRight[0];
    budRight[i3 + 1] = bRight[1];
    budRight[i3 + 2] = bRight[2];

    budUp[i3] = bUp[0];
    budUp[i3 + 1] = bUp[1];
    budUp[i3 + 2] = bUp[2];

    bloomPos[i3] = fPos[0];
    bloomPos[i3 + 1] = fPos[1];
    bloomPos[i3 + 2] = fPos[2];

    bloomRight[i3] = fRight[0];
    bloomRight[i3 + 1] = fRight[1];
    bloomRight[i3 + 2] = fRight[2];

    bloomUp[i3] = fUp[0];
    bloomUp[i3 + 1] = fUp[1];
    bloomUp[i3 + 2] = fUp[2];

    colors[i3] = clamp(r, 0, 1);
    colors[i3 + 1] = clamp(g, 0, 1);
    colors[i3 + 2] = clamp(b, 0, 1);

    const aspect = aspects[langIdx] || 3.2;
    sizes[i2] = wordH * aspect;
    sizes[i2 + 1] = wordH;

    meta[i4] = langIdx;
    meta[i4 + 1] = uvSpans[langIdx] || 0.7;
    meta[i4 + 2] = clamp(delay, 0, 1);
    meta[i4 + 3] = kind;

    anim[i3] = clamp(layerT, 0, 1);
    anim[i3 + 1] = rng();
    anim[i3 + 2] = clamp(rimFactor, 0, 1);

    idx++;
  };

  const nextLang = () => Math.floor(rng() * numLanguages);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  // =========================================================================
  // A. SOFT SAGE-GOLD PISTIL CORE (kind = 2, 120 words)
  // =========================================================================
  const pistilCount = 120;
  for (let i = 0; i < pistilCount; i++) {
    const t = (i + 0.5) / pistilCount;
    const phi = Math.acos(1 - 2 * t * 0.65);
    const theta = i * goldenAngle;
    const radius = 0.16 * (0.8 + 0.2 * (i % 3 === 0 ? 1 : 0.88));

    const nx = Math.sin(phi) * Math.cos(theta);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(theta);

    const px = nx * radius;
    const py = 0.24 + ny * radius * 0.92;
    const pz = nz * radius;

    const tangentR = normalize3(-nz, 0, nx, 1, 0, 0);
    const tangentU = normalize3(
      ...cross3(nx, ny, nz, tangentR[0], tangentR[1], tangentR[2]),
      0,
      1,
      0
    );

    const shade = 0.9 + rng() * 0.14;
    pushWord({
      sPos: makeScatter(px, py, pz),
      bPos: [px, py, pz],
      bRight: tangentR,
      bUp: tangentU,
      fPos: [px, py, pz],
      fRight: tangentR,
      fUp: tangentU,
      r: 0.45 * shade,
      g: 0.96 * shade,
      b: 0.62 * shade,
      wordH: 0.034,
      langIdx: nextLang(),
      delay: 0.15 + t * 0.25,
      kind: 2,
      layerT: 0,
      rimFactor: 0.2,
    });
  }

  // =========================================================================
  // B. RADIANT BUTTER-GOLD STAMEN CROWN (kind = 3, 320 words)
  // =========================================================================
  const stamenCount = 320;
  for (let i = 0; i < stamenCount; i++) {
    const t = (i + 0.5) / stamenCount;
    const theta = i * goldenAngle + 0.25;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const tier = (i % 5) / 4;

    // Compact inside closed marble bud, expanding cleanly inside open bloom heart
    const budR = lerp(0.1, 0.18, tier);
    const budY = lerp(0.35, 0.52, tier);
    const bloomR = lerp(0.2, 0.68, tier) + (rng() - 0.5) * 0.04;
    const bloomY = lerp(0.35, 0.92, tier) + Math.sin(theta * 4.0) * 0.03;

    const bx = cosT * budR;
    const bz = sinT * budR;
    const fx = cosT * bloomR;
    const fz = sinT * bloomR;

    const frame = orthoFrame(-sinT, 0, cosT, cosT * 0.45, 0.88, sinT * 0.45);

    pushWord({
      sPos: makeScatter(fx, bloomY, fz),
      bPos: [bx, budY, bz],
      bRight: frame.right,
      bUp: frame.up,
      fPos: [fx, bloomY, fz],
      fRight: frame.right,
      fUp: frame.up,
      r: 1.0,
      g: lerp(0.84, 0.64, tier),
      b: lerp(0.26, 0.12, tier),
      wordH: 0.036,
      langIdx: nextLang(),
      delay: 0.16 + t * 0.34,
      kind: 3,
      layerT: 0.05,
      rimFactor: 0.3 + tier * 0.35,
    });
  }

  // =========================================================================
  // C. SMOOTH THORNLESS HERBACEOUS MAIN STEM (kind = 1, 576 words)
  // =========================================================================
  const stemBands = 96;
  const wordsPerBand = 6; // 96 * 6 = 576 exact
  for (let band = 0; band < stemBands; band++) {
    const t = band / (stemBands - 1);
    const yFull = lerp(-0.04, -3.85, t);
    const yBud = lerp(-0.04, -3.4, t);

    const cFull = peonyStemCurve(yFull);
    const cNext = peonyStemCurve(yFull - 0.05);
    const stemUp = normalize3(cFull.x - cNext.x, 0.05, cFull.z - cNext.z, 0, 1, 0);

    const cBud = peonyStemCurve(yBud);
    const radiusFull = 0.085 + 0.023 * Math.exp(-t * 3.6) + 0.006 * Math.sin(t * Math.PI);
    const radiusBud = radiusFull * 0.86;

    for (let w = 0; w < wordsPerBand; w++) {
      const angle = ((w + (band % 2) * 0.5) / wordsPerBand) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const bx = cBud.x + cosA * radiusBud;
      const bz = cBud.z + sinA * radiusBud;
      const fx = cFull.x + cosA * radiusFull;
      const fz = cFull.z + sinA * radiusFull;

      const rawR = [sinA, 0, -cosA];
      const frame = orthoFrame(rawR[0], rawR[1], rawR[2], stemUp[0], stemUp[1], stemUp[2]);

      const shade = 0.9 + rng() * 0.14;
      const neckBlush = smoothstepJS(0.08, 0.0, t);
      const r = lerp(0.18 * shade, 0.54, neckBlush * 0.7);
      const g = lerp(0.94 * shade, 0.74, neckBlush * 0.5);
      const b = lerp(0.54 * shade, 0.5, neckBlush * 0.35);

      pushWord({
        sPos: makeScatter(fx, yFull, fz),
        bPos: [bx, yBud, bz],
        bRight: frame.right,
        bUp: frame.up,
        fPos: [fx, yFull, fz],
        fRight: frame.right,
        fUp: frame.up,
        r,
        g,
        b,
        wordH: 0.05,
        langIdx: nextLang(),
        delay: 0.05 + t * 0.35 + rng() * 0.05,
        kind: 1,
        layerT: t,
        rimFactor: 0.14 + t * 0.1,
      });
    }
  }

  // =========================================================================
  // D. COMPANION MARBLE SIDE-BUD: STALK (140) + GREEN SEPAL CASING (180) + BLUSH CORE (360) = 680
  // =========================================================================
  const sideAttachY = -1.75;
  const sideAnchor = peonyStemCurve(sideAttachY);
  const sideTargetBloom = [2.15, -0.68, 0.22];
  const sideTargetBud = [sideAnchor.x + 0.45, -1.1, sideAnchor.z + 0.1];

  const evalSideStalkCenter = (t, isBloom) => {
    const end = isBloom ? sideTargetBloom : sideTargetBud;
    const ctrlX = lerp(sideAnchor.x, end[0], 0.58);
    const ctrlY = lerp(sideAttachY, end[1], 0.28);
    const ctrlZ = lerp(sideAnchor.z, end[2], 0.5);
    const omt = 1 - t;
    return [
      omt * omt * sideAnchor.x + 2 * omt * t * ctrlX + t * t * end[0],
      omt * omt * sideAttachY + 2 * omt * t * ctrlY + t * t * end[1],
      omt * omt * sideAnchor.z + 2 * omt * t * ctrlZ + t * t * end[2],
    ];
  };

  // Side stalk: 28 bands x 5 words = 140 words
  for (let band = 0; band < 28; band++) {
    const t = band / 27;
    const pBud = evalSideStalkCenter(t, false);
    const pBloom = evalSideStalkCenter(t, true);
    const pNext = evalSideStalkCenter(Math.min(1, t + 0.03), true);
    const upDir = normalize3(
      pNext[0] - pBloom[0],
      pNext[1] - pBloom[1],
      pNext[2] - pBloom[2],
      0.65,
      0.76,
      0
    );
    const rad = lerp(0.052, 0.04, t);

    for (let w = 0; w < 5; w++) {
      const a = ((w + (band % 2) * 0.5) / 5) * Math.PI * 2;
      const ox = Math.cos(a) * rad * 0.7;
      const oz = Math.sin(a) * rad;
      const frame = orthoFrame(Math.sin(a), 0, -Math.cos(a), upDir[0], upDir[1], upDir[2]);
      const shade = 0.9 + rng() * 0.14;

      pushWord({
        sPos: makeScatter(pBloom[0] + ox, pBloom[1], pBloom[2] + oz),
        bPos: [pBud[0] + ox * 0.8, pBud[1], pBud[2] + oz * 0.8],
        bRight: frame.right,
        bUp: frame.up,
        fPos: [pBloom[0] + ox, pBloom[1], pBloom[2] + oz],
        fRight: frame.right,
        fUp: frame.up,
        r: 0.18 * shade,
        g: 0.95 * shade,
        b: 0.56 * shade,
        wordH: 0.04,
        langIdx: nextLang(),
        delay: 0.15 + t * 0.35,
        kind: 1,
        layerT: t,
        rimFactor: 0.25 + t * 0.35,
      });
    }
  }

  // Green marble sepal casing around companion side-bud: 5 overlapping sepals x 36 words = 180 words
  const sideSepalCenterBloom = [2.15, -0.34, 0.22];
  const sideBudCenterBloom = [2.15, -0.3, 0.22];
  const sideCenterBud = [sideAnchor.x + 0.45, -0.92, sideAnchor.z + 0.1];

  for (let s = 0; s < 5; s++) {
    const yaw = (s / 5) * Math.PI * 2 + 0.2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const makeEvalMiniSepal = (isBloom) => (u, v) => {
      const center = isBloom ? sideSepalCenterBloom : sideCenterBud;
      const scale = isBloom ? 1.0 : 0.52;
      // Wrap 75% up the sides of the round companion marble bud
      const phi = lerp(0.08, 2.26, u);
      const radial = (0.04 + Math.sin(phi) * 0.39) * scale;
      const height = -Math.cos(phi) * 0.39 * scale;
      const halfW = 0.28 * Math.sin(u * Math.PI * 0.92) * scale;
      const lx = radial;
      const lz = v * halfW;
      return [
        center[0] + lx * cosY - lz * sinY,
        center[1] + height,
        center[2] + lx * sinY + lz * cosY,
      ];
    };

    const evalBudMS = makeEvalMiniSepal(false);
    const evalBloomMS = makeEvalMiniSepal(true);

    for (let i = 0; i < 36; i++) {
      const rIdx = Math.floor(i / 4);
      const cIdx = i % 4;
      const u = lerp(0.08, 0.94, rIdx / 8);
      const v = lerp(-0.8, 0.8, cIdx / 3);
      const bSample = sampleSurface(evalBudMS, u, v);
      const fSample = sampleSurface(evalBloomMS, u, v);

      // Deep emerald with subtle reddish-burgundy anthocyanin edge tips
      const antho = smoothstepJS(0.76, 0.96, u);
      const r = lerp(0.18, 0.52, antho);
      const g = lerp(0.92, 0.54, antho);
      const b = lerp(0.52, 0.44, antho);

      pushWord({
        sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
        bPos: bSample.pos,
        bRight: bSample.right,
        bUp: bSample.up,
        fPos: fSample.pos,
        fRight: fSample.right,
        fUp: fSample.up,
        r,
        g,
        b,
        wordH: 0.032,
        langIdx: nextLang(),
        delay: 0.2 + u * 0.28,
        kind: 1,
        layerT: 0.4,
        rimFactor: 0.3 + u * 0.25,
      });
    }
  }

  // Marshmallow blush core peeking softly out the top of the companion sepal cup: 9 mini-petals x 40 = 360 words
  for (let p = 0; p < 9; p++) {
    const pT = p / 8;
    const theta = p * goldenAngle + 0.7;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const makeEvalMiniBudPetal = (isBloom) => (u, v) => {
      const center = isBloom ? sideBudCenterBloom : sideCenterBud;
      const rMax = isBloom ? lerp(0.14, 0.35, pT) : lerp(0.08, 0.18, pT);
      const phi = lerp(0.14, Math.PI * 0.92, u);
      const radial = rMax * Math.sin(phi) + 0.02;
      const height = -Math.cos(phi) * rMax;
      const halfArc = lerp(1.25, 0.92, pT) * (0.45 + 0.55 * Math.sin(u * Math.PI * 0.92));
      const cupAngle = v * halfArc;
      const arcX = Math.cos(cupAngle) * radial;
      const arcZ = Math.sin(cupAngle) * radial;
      return [
        center[0] + arcX * cosT - arcZ * sinT,
        center[1] + height,
        center[2] + arcX * sinT + arcZ * cosT,
      ];
    };

    const evalBudMP = makeEvalMiniBudPetal(false);
    const evalBloomMP = makeEvalMiniBudPetal(true);

    for (let i = 0; i < 40; i++) {
      const rIdx = Math.floor(i / 4);
      const cIdx = i % 4;
      const u = lerp(0.08, 0.95, rIdx / 9);
      const v = lerp(-0.82, 0.82, cIdx / 3);
      const bSample = sampleSurface(evalBudMP, u, v);
      const fSample = sampleSurface(evalBloomMP, u, v);

      const tipMix = smoothstepJS(0.55, 0.96, u);
      const r = 1.0;
      const g = lerp(0.4, 0.86, tipMix * 0.8 + (1 - pT) * 0.15);
      const b = lerp(0.5, 0.88, tipMix * 0.8 + (1 - pT) * 0.15);

      pushWord({
        sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
        bPos: bSample.pos,
        bRight: bSample.right,
        bUp: bSample.up,
        fPos: fSample.pos,
        fRight: fSample.right,
        fUp: fSample.up,
        r,
        g,
        b,
        wordH: 0.034,
        langIdx: nextLang(),
        delay: 0.15 + u * 0.25,
        kind: 4,
        layerT: 0.85,
        rimFactor: 0.35 + u * 0.3,
      });
    }
  }

  // =========================================================================
  // E. TWO LUSH, DENSE, FRONT-TILTED 5-LEAFLET PEONY BRANCHES (kind = 1, 1,000 words)
  // =========================================================================
  const branchConfigs = [
    // Left branch (510 words)
    {
      attachY: -1.42,
      dirX: -1,
      baseYaw: 0.14,
      leaflets: [
        { total: 154, offsetFrac: 0.0, yawOff: 0.0, archUp: 0.42, droop: 0.36, length: 1.88, maxWidth: 0.56 },
        { total: 98, offsetFrac: 0.42, yawOff: -0.5, archUp: 0.28, droop: 0.24, length: 1.24, maxWidth: 0.38 },
        { total: 94, offsetFrac: 0.44, yawOff: 0.52, archUp: 0.22, droop: 0.26, length: 1.18, maxWidth: 0.36 },
        { total: 84, offsetFrac: 0.18, yawOff: -0.84, archUp: 0.2, droop: 0.2, length: 0.96, maxWidth: 0.32 },
        { total: 80, offsetFrac: 0.2, yawOff: 0.86, archUp: 0.16, droop: 0.22, length: 0.92, maxWidth: 0.3 },
      ],
    },
    // Right branch (490 words)
    {
      attachY: -2.28,
      dirX: 1,
      baseYaw: -0.18,
      leaflets: [
        { total: 148, offsetFrac: 0.0, yawOff: 0.0, archUp: 0.38, droop: 0.34, length: 1.8, maxWidth: 0.54 },
        { total: 94, offsetFrac: 0.42, yawOff: 0.5, archUp: 0.26, droop: 0.22, length: 1.2, maxWidth: 0.36 },
        { total: 90, offsetFrac: 0.44, yawOff: -0.52, archUp: 0.2, droop: 0.24, length: 1.14, maxWidth: 0.34 },
        { total: 82, offsetFrac: 0.18, yawOff: 0.84, archUp: 0.18, droop: 0.2, length: 0.92, maxWidth: 0.3 },
        { total: 76, offsetFrac: 0.2, yawOff: -0.86, archUp: 0.16, droop: 0.22, length: 0.88, maxWidth: 0.28 },
      ],
    },
  ];

  const leafRoll = 0.38;
  const sinRoll = Math.sin(leafRoll);
  const cosRoll = Math.cos(leafRoll);

  for (const branch of branchConfigs) {
    const stemAnchor = peonyStemCurve(branch.attachY);
    const cosB = Math.cos(branch.baseYaw);
    const sinB = Math.sin(branch.baseYaw);

    for (const leaflet of branch.leaflets) {
      const yaw = branch.baseYaw + leaflet.yawOff;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const petioleDist = leaflet.offsetFrac * branch.leaflets[0].length;
      const petioleX = branch.dirX * petioleDist * cosB;
      const petioleZ = branch.dirX * petioleDist * sinB;
      const petioleY = leaflet.offsetFrac > 0 ? 0.1 : 0.0;

      const leafProfile = (u) =>
        Math.sin(Math.pow(u, 0.72) * Math.PI) * (0.28 + 0.72 * (1 - Math.pow(u, 1.5)));

      const makeEvalLeaflet = (isUnfurled) => (u, v) => {
        const scaleLen = isUnfurled ? 1.0 : 0.4;
        const halfW = leaflet.maxWidth * 0.5 * leafProfile(u) * (isUnfurled ? 1.0 : 0.5);
        const lx = branch.dirX * (u * leaflet.length * scaleLen);
        const lz = v * halfW;

        let ly, worldOffsetX, worldOffsetZ;
        if (isUnfurled) {
          const arch = Math.sin(u * Math.PI * 0.85) * leaflet.archUp - Math.pow(u, 2.2) * leaflet.droop;
          const midribFold = Math.abs(v) * 0.065 * Math.sin(u * Math.PI);
          const rawY = arch + midribFold;

          ly = rawY + lz * sinRoll;
          const tiltedZ = lz * cosRoll;

          const rx = lx * cosY - tiltedZ * sinY;
          const rz = lx * sinY + tiltedZ * cosY;
          worldOffsetX = petioleX + rx;
          worldOffsetZ = petioleZ + rz;
        } else {
          const foldedOut = lx * 0.22;
          ly = u * leaflet.length * 0.4 * 0.94;
          const rx = foldedOut * cosY - lz * sinY;
          const rz = foldedOut * sinY + lz * cosY;
          worldOffsetX = petioleX * 0.3 + rx;
          worldOffsetZ = petioleZ * 0.3 + rz;
        }

        return [
          stemAnchor.x + worldOffsetX,
          branch.attachY + (isUnfurled ? petioleY : petioleY * 0.45) + ly,
          stemAnchor.z + worldOffsetZ,
        ];
      };

      const evalFolded = makeEvalLeaflet(false);
      const evalUnfurled = makeEvalLeaflet(true);

      const numRows = leaflet.total >= 140 ? 20 : 16;
      const rowU = [];
      const rowWeights = [];
      for (let r = 0; r < numRows; r++) {
        const u = lerp(0.06, 0.95, r / (numRows - 1));
        rowU.push(u);
        rowWeights.push(Math.max(0.2, leafProfile(u)));
      }
      const rowCounts = allocateCounts(rowWeights, leaflet.total);

      for (let r = 0; r < numRows; r++) {
        const u = rowU[r];
        const count = rowCounts[r];
        const physWidth = Math.max(0.16, leaflet.maxWidth * leafProfile(u));

        const rowLangs = [];
        let totalAspect = 0;
        for (let c = 0; c < count; c++) {
          const l = nextLang();
          rowLangs.push(l);
          totalAspect += aspects[l] || 3.2;
        }
        const wordH = clamp(
          Math.min(0.058, (physWidth * 0.95) / Math.max(0.45, totalAspect * 1.0)),
          0.04,
          0.058
        );

        for (let c = 0; c < count; c++) {
          const v = count === 1 ? 0 : lerp(-0.86, 0.86, c / (count - 1));
          const bSample = sampleSurface(evalFolded, u, v);
          const fSample = sampleSurface(evalUnfurled, u, v);

          const midribGlow = Math.abs(v) < 0.16 ? 0.2 : 0.0;
          const edgeMix = Math.max(Math.abs(v) * 0.72, u * 0.35);
          const shade = 0.88 + edgeMix * 0.18 + midribGlow;

          pushWord({
            sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
            bPos: bSample.pos,
            bRight: bSample.right,
            bUp: bSample.up,
            fPos: fSample.pos,
            fRight: fSample.right,
            fUp: fSample.up,
            r: 0.18 * shade,
            g: 0.96 * shade,
            b: 0.56 * shade,
            wordH,
            langIdx: rowLangs[c],
            delay: 0.16 + u * 0.3,
            kind: 1,
            layerT: u,
            rimFactor: u,
          });
        }
      }
    }
  }

  // =========================================================================
  // F. MAIN 56-PETAL COMPACT MARBLE BUD -> PLUMP ROUNDED HEMISPHERE (18,930 words)
  // (Drawn before calyx sepals so closed-bud green sepals cleanly wrap the bud!)
  // =========================================================================
  const sepalTotalWords = 5 * 112; // 560 exact
  const petalTotalWords = TOTAL_SENTENCES - idx - sepalTotalWords; // 18,930 exact
  const numPetals = 56;

  const petalMeta = [];
  for (let p = 0; p < numPetals; p++) {
    const layerT = p / (numPetals - 1);
    const bloomLen = lerp(2.25, 2.55, Math.pow(layerT, 0.72));
    const arcScale = lerp(0.95, 2.35, Math.pow(layerT, 0.75));
    petalMeta.push({
      p,
      layerT,
      bloomLen,
      area: bloomLen * arcScale,
    });
  }

  const petalCounts = allocateCounts(
    petalMeta.map((m) => m.area),
    petalTotalWords
  );

  for (let p = 0; p < numPetals; p++) {
    const { layerT } = petalMeta[p];
    const count = petalCounts[p];
    const theta = p * goldenAngle;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const pJitter = Math.sin(p * 12.9898) * 0.065;

    const widthProfile = (u) =>
      Math.sin(Math.pow(u, 0.48) * Math.PI * 0.96) * (0.4 + 0.6 * Math.pow(u, 0.25));

    const makeEvalPetal = (isBloom) => (u, v) => {
      const wFactor = widthProfile(u);
      let radial, height, halfArcAngle;

      if (!isBloom) {
        // Compact marble/marshmallow sphere encased 78% by green sepals
        const budRMax = lerp(0.22, 0.56, Math.pow(layerT, 0.75));
        const phi = lerp(0.16, Math.PI * 0.92, u);
        radial = budRMax * Math.sin(phi) + 0.03;
        height = 0.58 - Math.cos(phi) * lerp(0.44, 0.59, Math.pow(layerT, 0.75));
        halfArcAngle = lerp(1.35, 0.96, layerT) * (0.45 + 0.55 * wFactor);
      } else {
        // Plump, pillowy, rounded hemispherical double peony (no UFO corners!)
        const maxR = lerp(0.56, 2.02, Math.pow(layerT, 0.72)) * (1.0 + pJitter * 0.45);
        const maxY = lerp(2.38, 1.92, Math.pow(layerT, 0.92)) * (1.0 + pJitter * 0.35);
        const arcSpanPhi = lerp(2.22, 1.88, layerT);
        const phi = u * arcSpanPhi;
        const baseY = lerp(0.24, 0.0, layerT);
        const ruffleAmp = lerp(0.085, 0.055, layerT);
        const scallop = Math.sin(v * Math.PI * 3.0 + p * 2.1) * ruffleAmp * Math.pow(u, 1.5);

        radial =
          lerp(0.1, 0.22, layerT) +
          Math.sin(Math.min(phi, Math.PI * 0.88)) * maxR +
          scallop * 0.3;
        height =
          baseY +
          (1.0 - Math.cos(Math.min(phi, Math.PI * 0.68))) * (maxY * 0.72) +
          Math.sin(u * Math.PI * 0.55) * (maxY * 0.34) +
          scallop;
        halfArcAngle = lerp(1.34, 0.84, layerT) * (0.48 + 0.52 * wFactor);
      }

      const cupAngle = v * halfArcAngle;
      const bowlBulge =
        (1 - v * v) * lerp(0.14, 0.24, layerT) * Math.sin(u * Math.PI);
      const rShell = radial + bowlBulge;
      const arcX = Math.cos(cupAngle) * rShell;
      const arcZ = Math.sin(cupAngle) * rShell;

      const x = arcX * cosT - arcZ * sinT;
      const z = arcX * sinT + arcZ * cosT;
      return [x, height, z];
    };

    const evalBudPetal = makeEvalPetal(false);
    const evalBloomPetal = makeEvalPetal(true);

    const numRows = Math.round(lerp(18, 26, layerT));
    const rowU = [];
    const rowWeights = [];
    for (let r = 0; r < numRows; r++) {
      const u = lerp(0.05, 0.97, r / (numRows - 1));
      rowU.push(u);
      rowWeights.push(Math.max(0.22, widthProfile(u)));
    }
    const rowCounts = allocateCounts(rowWeights, count);

    const baseRowWordH = clamp((2.25 / numRows) * 0.9, 0.052, 0.088);

    for (let r = 0; r < numRows; r++) {
      const u = rowU[r];
      const rCount = rowCounts[r];

      const pts = [
        evalBloomPetal(u, -0.92),
        evalBloomPetal(u, -0.46),
        evalBloomPetal(u, 0),
        evalBloomPetal(u, 0.46),
        evalBloomPetal(u, 0.92),
      ];
      let arcSpan = 0;
      for (let k = 0; k < 4; k++) {
        arcSpan += Math.hypot(
          pts[k + 1][0] - pts[k][0],
          pts[k + 1][1] - pts[k][1],
          pts[k + 1][2] - pts[k][2]
        );
      }

      const rowLangs = [];
      let totalAspect = 0;
      for (let c = 0; c < rCount; c++) {
        const l = nextLang();
        rowLangs.push(l);
        totalAspect += aspects[l] || 3.2;
      }

      const maxFitH = (arcSpan * 0.96) / Math.max(0.5, totalAspect * 1.05);
      const wordH = clamp(Math.min(baseRowWordH, maxFitH), 0.04, 0.088);

      const phraseWidths = rowLangs.map((l) => (aspects[l] || 3.2) * wordH);
      const sumPW = phraseWidths.reduce((a, b) => a + b, 0) || 1;

      let accum = 0;
      for (let c = 0; c < rCount; c++) {
        const pw = phraseWidths[c];
        const centerFrac = (accum + pw * 0.5) / sumPW;
        accum += pw;

        const v = rCount === 1 ? 0 : lerp(-0.92, 0.92, centerFrac);

        const bSample = sampleSurface(evalBudPetal, u, v);
        const fSample = sampleSurface(evalBloomPetal, u, v);

        const heartR = lerp(0.96, 0.98, layerT);
        const heartG = lerp(0.28, 0.42, layerT);
        const heartB = lerp(0.44, 0.54, layerT);

        const midMix = smoothstepJS(0.12, 0.62, u);
        let red = lerp(heartR, 1.0, midMix);
        let green = lerp(heartG, lerp(0.56, 0.72, layerT), midMix);
        let blue = lerp(heartB, lerp(0.66, 0.78, layerT), midMix);

        const vein = Math.sin(v * Math.PI * 5.0) * 0.04 * Math.sin(u * Math.PI);
        red += vein;
        green += vein * 0.85;
        blue += vein * 0.85;

        const rimFactor = Math.max(
          smoothstepJS(0.76, 0.98, u),
          smoothstepJS(0.76, 0.97, Math.abs(v)) * 0.55
        );
        red = lerp(red, 1.0, rimFactor * 0.7);
        green = lerp(green, 0.9, rimFactor * 0.7);
        blue = lerp(blue, 0.92, rimFactor * 0.7);

        pushWord({
          sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
          bPos: bSample.pos,
          bRight: bSample.right,
          bUp: bSample.up,
          fPos: fSample.pos,
          fRight: fSample.right,
          fUp: fSample.up,
          r: red,
          g: green,
          b: blue,
          wordH,
          langIdx: rowLangs[c],
          delay: (1 - layerT) * 0.16 + u * 0.24 + rng() * 0.18,
          kind: 0,
          layerT,
          rimFactor,
        });
      }
    }
  }

  // =========================================================================
  // G. FIVE THICK OVERLAPPING BUD-WRAPPING CALYX SEPALS (kind = 5, 560 words, 112 each)
  // =========================================================================
  const sepalCount = 5;
  const wordsPerSepal = 112;
  for (let s = 0; s < sepalCount; s++) {
    const yaw = (s / sepalCount) * Math.PI * 2 + 0.35;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const sepalProfile = (u) => Math.sin(Math.pow(u, 0.62) * Math.PI * 0.95);

    const makeEvalSepal = (isBloom) => (u, v) => {
      const halfW = (isBloom ? 0.38 : 0.58) * sepalProfile(u);
      let radial, height;
      if (!isBloom) {
        // Wrap tightly 78% up around the compact marble bud
        const phi = lerp(0.08, 2.34, u);
        radial = 0.06 + Math.sin(phi) * 0.65;
        height = 0.58 - Math.cos(phi) * 0.65;
      } else {
        // Calyx release: peel back and curl neatly under rounded bowl base
        radial = 0.2 + u * 1.05;
        height = -0.06 + u * 0.24 - Math.pow(u, 2.0) * 0.34;
      }
      const lx = radial;
      const lz = v * halfW;
      return [lx * cosY - lz * sinY, height, lx * sinY + lz * cosY];
    };

    const evalBudSepal = makeEvalSepal(false);
    const evalBloomSepal = makeEvalSepal(true);

    const numRows = 16;
    const rowU = [];
    const rowWeights = [];
    for (let r = 0; r < numRows; r++) {
      const u = lerp(0.06, 0.94, r / (numRows - 1));
      rowU.push(u);
      rowWeights.push(Math.max(0.18, sepalProfile(u)));
    }
    const rowCounts = allocateCounts(rowWeights, wordsPerSepal);

    for (let r = 0; r < numRows; r++) {
      const u = rowU[r];
      const count = rowCounts[r];
      const physWidth = Math.max(0.18, 1.08 * sepalProfile(u));

      const rowLangs = [];
      let totalAspect = 0;
      for (let c = 0; c < count; c++) {
        const l = nextLang();
        rowLangs.push(l);
        totalAspect += aspects[l] || 3.2;
      }
      const wordH = clamp(
        Math.min(0.05, (physWidth * 0.92) / Math.max(0.4, totalAspect * 1.0)),
        0.034,
        0.05
      );

      for (let c = 0; c < count; c++) {
        const v = count === 1 ? 0 : lerp(-0.85, 0.85, c / (count - 1));
        const bSample = sampleSurface(evalBudSepal, u, v);
        const fSample = sampleSurface(evalBloomSepal, u, v);

        // Deep emerald green with subtle reddish-burgundy anthocyanin edge tips
        const antho = smoothstepJS(0.76, 0.96, u);
        const r = lerp(0.18, 0.6, antho);
        const g = lerp(0.95, 0.48, antho);
        const b = lerp(0.54, 0.44, antho);

        pushWord({
          sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
          bPos: bSample.pos,
          bRight: bSample.right,
          bUp: bSample.up,
          fPos: fSample.pos,
          fRight: fSample.right,
          fUp: fSample.up,
          r,
          g,
          b,
          wordH,
          langIdx: rowLangs[c],
          delay: 0.14 + u * 0.26,
          kind: 5,
          layerT: 0.4,
          rimFactor: u * 0.6,
        });
      }
    }
  }

  return {
    count: idx,
    scatterPos,
    budPos,
    budRight,
    budUp,
    bloomPos,
    bloomRight,
    bloomUp,
    colors,
    sizes,
    meta,
    anim,
  };
}
