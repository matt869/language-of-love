export const TOTAL_SENTENCES = 22186;

function createRng(seed = 20261217) {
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

function stemCurve(y) {
  const t = clamp((-0.05 - y) / 4.1, 0, 1);
  return {
    x: Math.sin(t * Math.PI * 1.15) * 0.22 - t * 0.08,
    z: Math.cos(t * Math.PI * 0.85) * 0.1 - 0.1,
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
 * Generates exact 22,186 structured, surface-aligned 3D word instances:
 *  - Emerald center pistil (160)
 *  - Shimmering rose-gold stamen halo (120)
 *  - Slender S-curved stem + 4 curved rose thorns (744)
 *  - Two compound 3-leaflet rose branches (782)
 *  - Five delicate calyx sepals (380)
 *  - 34 layered broad cupped rose petals (20,000)
 */
export function generateRoseData(numLanguages, aspects, uvSpans) {
  const rng = createRng(11722186);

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
  // A. CENTER EMERALD PISTIL CORE (kind = 2, 160 words)
  // =========================================================================
  const pistilCount = 160;
  for (let i = 0; i < pistilCount; i++) {
    const t = (i + 0.5) / pistilCount;
    const phi = Math.acos(1 - 2 * t * 0.68);
    const theta = i * goldenAngle;
    const radius = 0.15 * (0.78 + 0.22 * (i % 3 === 0 ? 1 : 0.85));

    const nx = Math.sin(phi) * Math.cos(theta);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(theta);

    const px = nx * radius;
    const py = 0.18 + ny * radius * 0.92;
    const pz = nz * radius;

    const tangentR = normalize3(-nz, 0, nx, 1, 0, 0);
    const tangentU = normalize3(
      ...cross3(nx, ny, nz, tangentR[0], tangentR[1], tangentR[2]),
      0,
      1,
      0
    );

    const langIdx = nextLang();
    const shade = 0.9 + rng() * 0.14;
    pushWord({
      sPos: makeScatter(px, py, pz),
      bPos: [px, py, pz],
      bRight: tangentR,
      bUp: tangentU,
      fPos: [px, py, pz],
      fRight: tangentR,
      fUp: tangentU,
      r: 0.22 * shade,
      g: 0.98 * shade,
      b: 0.6 * shade,
      wordH: 0.032,
      langIdx,
      delay: 0.15 + t * 0.25,
      kind: 2,
      layerT: 0,
      rimFactor: 0.2,
    });
  }

  // =========================================================================
  // B. SHIMMERING ROSE-GOLD STAMEN FILAMENT HALO (kind = 3, 120 words)
  // =========================================================================
  const stamenCount = 120;
  for (let i = 0; i < stamenCount; i++) {
    const t = (i + 0.5) / stamenCount;
    const theta = i * goldenAngle + 0.4;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const u = (i % 3) / 2; // 0 = base filament, 1 = glowing pollen tip

    const budR = lerp(0.14, 0.19, u);
    const budY = lerp(0.24, 0.44, u);
    const bloomR = lerp(0.2, 0.42, u) + (rng() - 0.5) * 0.03;
    const bloomY = lerp(0.26, 0.56, u) + Math.sin(theta * 3.0) * 0.02;

    const bx = cosT * budR;
    const bz = sinT * budR;
    const fx = cosT * bloomR;
    const fz = sinT * bloomR;

    const frame = orthoFrame(-sinT, 0, cosT, cosT * 0.4, 0.9, sinT * 0.4);
    const langIdx = nextLang();

    const goldMix = 0.4 + 0.6 * u;
    pushWord({
      sPos: makeScatter(fx, bloomY, fz),
      bPos: [bx, budY, bz],
      bRight: frame.right,
      bUp: frame.up,
      fPos: [fx, bloomY, fz],
      fRight: frame.right,
      fUp: frame.up,
      r: 1.0,
      g: lerp(0.72, 0.86, goldMix),
      b: lerp(0.82, 0.56, goldMix),
      wordH: 0.03,
      langIdx,
      delay: 0.2 + t * 0.3,
      kind: 3,
      layerT: 0.05,
      rimFactor: 0.35 + u * 0.3,
    });
  }

  // =========================================================================
  // C. SLENDER S-CURVED STEM (680) + 4 CURVED ROSE THORNS (64) (kind = 1, 744 words)
  // =========================================================================
  const stemBands = 113;
  const wordsPerBand = 6;
  for (let band = 0; band < stemBands; band++) {
    const t = band / (stemBands - 1);
    const yFull = lerp(-0.05, -4.15, t);
    const yBud = lerp(-0.05, -3.55, t);

    const cFull = stemCurve(yFull);
    const cNext = stemCurve(yFull - 0.05);
    const stemUp = normalize3(cFull.x - cNext.x, 0.05, cFull.z - cNext.z, 0, 1, 0);

    const cBud = stemCurve(yBud);
    const radiusFull = 0.068 + 0.018 * Math.exp(-t * 4.0) + 0.006 * Math.sin(t * Math.PI);
    const radiusBud = radiusFull * 0.84;

    const bandCount = band === 0 ? 8 : wordsPerBand; // 112*6 + 8 = 680 exact
    for (let w = 0; w < bandCount; w++) {
      const angle = ((w + (band % 2) * 0.5) / bandCount) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const bx = cBud.x + cosA * radiusBud;
      const bz = cBud.z + sinA * radiusBud;
      const fx = cFull.x + cosA * radiusFull;
      const fz = cFull.z + sinA * radiusFull;

      const rawR = [sinA, 0, -cosA];
      const frame = orthoFrame(rawR[0], rawR[1], rawR[2], stemUp[0], stemUp[1], stemUp[2]);

      const langIdx = nextLang();
      const shade = 0.88 + rng() * 0.18;
      pushWord({
        sPos: makeScatter(fx, yFull, fz),
        bPos: [bx, yBud, bz],
        bRight: frame.right,
        bUp: frame.up,
        fPos: [fx, yFull, fz],
        fRight: frame.right,
        fUp: frame.up,
        r: 0.2 * shade,
        g: 0.94 * shade,
        b: 0.52 * shade,
        wordH: 0.046,
        langIdx,
        delay: 0.05 + t * 0.35 + rng() * 0.05,
        kind: 1,
        layerT: t,
        rimFactor: 0.15 + t * 0.1,
      });
    }
  }

  // 4 Curved Rose Thorns (16 words each = 64 words)
  const thornSpecs = [
    { attachY: -0.95, yaw: 0.5 },
    { attachY: -1.55, yaw: -2.4 },
    { attachY: -2.25, yaw: 1.9 },
    { attachY: -3.15, yaw: -0.8 },
  ];

  for (const thorn of thornSpecs) {
    const base = stemCurve(thorn.attachY);
    const cosY = Math.cos(thorn.yaw);
    const sinY = Math.sin(thorn.yaw);

    const makeEvalThorn = (isOut) => (u, v) => {
      const len = isOut ? 0.24 : 0.04;
      const halfW = (1 - u * 0.88) * 0.055;
      const lx = 0.065 + u * len;
      const ly = -Math.pow(u, 1.7) * (isOut ? 0.12 : 0.02);
      const lz = v * halfW;
      return [
        base.x + lx * cosY - lz * sinY,
        thorn.attachY + ly,
        base.z + lx * sinY + lz * cosY,
      ];
    };

    const evalBudThorn = makeEvalThorn(false);
    const evalBloomThorn = makeEvalThorn(true);

    for (let i = 0; i < 16; i++) {
      const row = Math.floor(i / 2);
      const u = lerp(0.08, 0.94, row / 7);
      const v = i % 2 === 0 ? -0.55 : 0.55;

      const bSample = sampleSurface(evalBudThorn, u, v);
      const fSample = sampleSurface(evalBloomThorn, u, v);
      const tipMix = smoothstepJS(0.35, 0.95, u);

      pushWord({
        sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
        bPos: bSample.pos,
        bRight: bSample.right,
        bUp: bSample.up,
        fPos: fSample.pos,
        fRight: fSample.right,
        fUp: fSample.up,
        r: lerp(0.45, 0.84, tipMix),
        g: lerp(0.84, 0.36, tipMix),
        b: lerp(0.48, 0.54, tipMix),
        wordH: lerp(0.032, 0.022, u),
        langIdx: nextLang(),
        delay: 0.2 + u * 0.35,
        kind: 1,
        layerT: 0.5,
        rimFactor: 0.2 + u * 0.3,
      });
    }
  }

  // =========================================================================
  // D. TWO COMPOUND 3-LEAFLET ROSE BRANCHES (kind = 1, 782 words total)
  // =========================================================================
  const branchConfigs = [
    {
      attachY: -1.68,
      dirX: -1,
      baseYaw: 0.18,
      leaflets: [
        { total: 240, offsetFrac: 0.0, yawOff: 0.0, archUp: 0.44, droop: 0.36, length: 1.68, maxWidth: 0.66 },
        { total: 80, offsetFrac: 0.34, yawOff: -0.62, archUp: 0.28, droop: 0.22, length: 0.86, maxWidth: 0.36 },
        { total: 76, offsetFrac: 0.36, yawOff: 0.64, archUp: 0.22, droop: 0.26, length: 0.82, maxWidth: 0.34 },
      ],
    },
    {
      attachY: -2.42,
      dirX: 1,
      baseYaw: -0.22,
      leaflets: [
        { total: 234, offsetFrac: 0.0, yawOff: 0.0, archUp: 0.4, droop: 0.34, length: 1.6, maxWidth: 0.62 },
        { total: 78, offsetFrac: 0.34, yawOff: 0.6, archUp: 0.26, droop: 0.22, length: 0.82, maxWidth: 0.34 },
        { total: 74, offsetFrac: 0.36, yawOff: -0.62, archUp: 0.2, droop: 0.24, length: 0.78, maxWidth: 0.32 },
      ],
    },
  ];

  for (const branch of branchConfigs) {
    const stemAnchor = stemCurve(branch.attachY);
    const cosB = Math.cos(branch.baseYaw);
    const sinB = Math.sin(branch.baseYaw);

    for (const leaflet of branch.leaflets) {
      const yaw = branch.baseYaw + leaflet.yawOff;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      // Lateral leaflets attach partway along main branch petiole
      const petioleDist = leaflet.offsetFrac * branch.leaflets[0].length;
      const petioleX = branch.dirX * petioleDist * cosB;
      const petioleZ = branch.dirX * petioleDist * sinB;
      const petioleY = leaflet.offsetFrac > 0 ? 0.14 : 0.0;

      const leafProfile = (u) =>
        Math.sin(Math.pow(u, 0.72) * Math.PI) * (0.28 + 0.72 * (1 - Math.pow(u, 1.8)));

      const makeEvalLeaflet = (isUnfurled) => (u, v) => {
        const scaleLen = isUnfurled ? 1.0 : 0.42;
        const halfW = leaflet.maxWidth * 0.5 * leafProfile(u) * (isUnfurled ? 1.0 : 0.55);
        const lx = branch.dirX * (u * leaflet.length * scaleLen);
        const lz = v * halfW;

        let ly, worldOffsetX, worldOffsetZ;
        if (isUnfurled) {
          const arch = Math.sin(u * Math.PI * 0.85) * leaflet.archUp - Math.pow(u, 2.2) * leaflet.droop;
          const midribFold = Math.abs(v) * 0.08 * Math.sin(u * Math.PI);
          ly = arch + midribFold;
          const rx = lx * cosY - lz * sinY;
          const rz = lx * sinY + lz * cosY;
          worldOffsetX = petioleX + rx;
          worldOffsetZ = petioleZ + rz;
        } else {
          // Folded tightly upward alongside the stem before unfurling
          const foldedOut = lx * 0.25;
          ly = u * leaflet.length * 0.42 * 0.92;
          const rx = foldedOut * cosY - lz * sinY;
          const rz = foldedOut * sinY + lz * cosY;
          worldOffsetX = petioleX * 0.35 + rx;
          worldOffsetZ = petioleZ * 0.35 + rz;
        }

        return [
          stemAnchor.x + worldOffsetX,
          branch.attachY + (isUnfurled ? petioleY : petioleY * 0.5) + ly,
          stemAnchor.z + worldOffsetZ,
        ];
      };

      const evalFolded = makeEvalLeaflet(false);
      const evalUnfurled = makeEvalLeaflet(true);

      const numRows = leaflet.total > 150 ? 20 : 12;
      const rowU = [];
      const rowWeights = [];
      for (let r = 0; r < numRows; r++) {
        const u = lerp(0.06, 0.95, r / (numRows - 1));
        rowU.push(u);
        rowWeights.push(Math.max(0.18, leafProfile(u)));
      }
      const rowCounts = allocateCounts(rowWeights, leaflet.total);

      for (let r = 0; r < numRows; r++) {
        const u = rowU[r];
        const count = rowCounts[r];
        const physWidth = Math.max(0.14, leaflet.maxWidth * leafProfile(u));

        const rowLangs = [];
        let totalAspect = 0;
        for (let c = 0; c < count; c++) {
          const l = nextLang();
          rowLangs.push(l);
          totalAspect += aspects[l] || 3.2;
        }
        const wordH = clamp(
          Math.min(0.056, (physWidth * 0.94) / Math.max(0.45, totalAspect * 1.02)),
          0.036,
          0.056
        );

        for (let c = 0; c < count; c++) {
          const v = count === 1 ? 0 : lerp(-0.88, 0.88, c / (count - 1));
          const bSample = sampleSurface(evalFolded, u, v);
          const fSample = sampleSurface(evalUnfurled, u, v);

          const midribGlow = Math.abs(v) < 0.14 ? 0.2 : 0.0;
          const edgeMix = Math.max(Math.abs(v) * 0.78, u * 0.35);
          const shade = 0.9 + edgeMix * 0.18 + midribGlow;

          pushWord({
            sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
            bPos: bSample.pos,
            bRight: bSample.right,
            bUp: bSample.up,
            fPos: fSample.pos,
            fRight: fSample.right,
            fUp: fSample.up,
            r: 0.2 * shade,
            g: 0.96 * shade,
            b: 0.54 * shade,
            wordH,
            langIdx: rowLangs[c],
            delay: 0.18 + u * 0.32,
            kind: 1,
            layerT: u,
            rimFactor: u,
          });
        }
      }
    }
  }

  // =========================================================================
  // E. FIVE DELICATE CALYX SEPALS (kind = 1, 380 words total, 76 each)
  // =========================================================================
  const sepalCount = 5;
  const wordsPerSepal = 76;
  for (let s = 0; s < sepalCount; s++) {
    const yaw = (s / sepalCount) * Math.PI * 2 + 0.35;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const sepalProfile = (u) => (1 - Math.pow(u, 1.3)) * Math.sin(Math.pow(u, 0.45) * Math.PI * 0.88);

    const makeEvalSepal = (isBloom) => (u, v) => {
      const halfW = 0.21 * sepalProfile(u);
      const radial = isBloom ? 0.14 + u * 0.85 : 0.16 + u * 0.44;
      const height = isBloom
        ? -0.1 + u * 0.18 - Math.pow(u, 1.8) * 0.42
        : -0.1 + u * 0.8 - Math.pow(u, 2.2) * 0.14;
      const lx = radial;
      const lz = v * halfW;
      return [lx * cosY - lz * sinY, height, lx * sinY + lz * cosY];
    };

    const evalBudSepal = makeEvalSepal(false);
    const evalBloomSepal = makeEvalSepal(true);

    const numRows = 12;
    const rowU = [];
    const rowWeights = [];
    for (let r = 0; r < numRows; r++) {
      const u = lerp(0.06, 0.92, r / (numRows - 1));
      rowU.push(u);
      rowWeights.push(Math.max(0.15, sepalProfile(u)));
    }
    const rowCounts = allocateCounts(rowWeights, wordsPerSepal);

    for (let r = 0; r < numRows; r++) {
      const u = rowU[r];
      const count = rowCounts[r];
      const physWidth = Math.max(0.1, 0.42 * sepalProfile(u));

      const rowLangs = [];
      let totalAspect = 0;
      for (let c = 0; c < count; c++) {
        const l = nextLang();
        rowLangs.push(l);
        totalAspect += aspects[l] || 3.2;
      }
      const wordH = clamp(
        Math.min(0.042, (physWidth * 0.92) / Math.max(0.4, totalAspect * 1.05)),
        0.026,
        0.042
      );

      for (let c = 0; c < count; c++) {
        const v = count === 1 ? 0 : lerp(-0.85, 0.85, c / (count - 1));
        const bSample = sampleSurface(evalBudSepal, u, v);
        const fSample = sampleSurface(evalBloomSepal, u, v);
        const shade = 0.86 + (1 - u) * 0.18;

        pushWord({
          sPos: makeScatter(fSample.pos[0], fSample.pos[1], fSample.pos[2]),
          bPos: bSample.pos,
          bRight: bSample.right,
          bUp: bSample.up,
          fPos: fSample.pos,
          fRight: fSample.right,
          fUp: fSample.up,
          r: 0.2 * shade,
          g: 0.95 * shade,
          b: 0.52 * shade,
          wordH,
          langIdx: rowLangs[c],
          delay: 0.14 + u * 0.26,
          kind: 1,
          layerT: 0.4,
          rimFactor: u * 0.65,
        });
      }
    }
  }

  // =========================================================================
  // F. 34 LAYERED BROAD CUPPED ROSE PETALS (kind = 0, exact 20,000 words)
  // =========================================================================
  const petalTotalWords = TOTAL_SENTENCES - idx; // 20,000
  const numPetals = 34;

  const petalMeta = [];
  for (let p = 0; p < numPetals; p++) {
    const layerT = p / (numPetals - 1);
    const bloomLen = lerp(2.15, 2.95, Math.pow(layerT, 0.75));
    const arcScale = lerp(0.95, 2.6, Math.pow(layerT, 0.78));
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
    const { layerT, bloomLen } = petalMeta[p];
    const count = petalCounts[p];
    const theta = p * goldenAngle;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const widthProfile = (u) =>
      Math.sin(Math.pow(u, 0.52) * Math.PI * 0.96) * (0.34 + 0.66 * Math.pow(u, 0.28));

    const makeEvalPetal = (isBloom) => (u, v) => {
      const wFactor = widthProfile(u);
      let radial, height, halfArcAngle;

      if (!isBloom) {
        const budH = lerp(1.85, 2.55, layerT);
        const baseR = lerp(0.1, 0.42, Math.pow(layerT, 1.0));
        const maxR = lerp(0.32, 1.08, Math.pow(layerT, 0.85));
        radial = baseR + Math.sin(Math.pow(u, 0.85) * Math.PI * 0.78) * maxR;
        height = lerp(0.15, -0.05, layerT) + u * budH;
        halfArcAngle = lerp(1.45, 1.05, layerT) * (0.45 + 0.55 * wFactor);
      } else {
        // High-centered sculpted ruby-crimson spiral goblet with pointed reflexed rose-petal tips
        const baseR = lerp(0.14, 0.68, Math.pow(layerT, 1.05));
        const tilt = lerp(0.14, 1.15, Math.pow(layerT, 0.85));
        radial =
          baseR +
          Math.sin(tilt) * (u * bloomLen) +
          Math.pow(u, 3.0) * lerp(0.04, 0.62, layerT);
        const cupLift =
          Math.sin(u * Math.PI * 0.86) *
          lerp(0.22, 0.48, layerT) *
          (1 - v * v * 0.65);
        const pointBoost =
          layerT > 0.25
            ? (1 - v * v) * 0.18 * Math.pow(u, 2.0) * smoothstepJS(0.25, 0.8, layerT)
            : 0;
        const ruffle =
          Math.sin(v * Math.PI * 2.2 + p * 1.9) *
          0.09 *
          Math.pow(u, 1.9) *
          layerT;
        height =
          lerp(0.24, -0.1, layerT) +
          Math.cos(tilt) * (u * bloomLen) +
          cupLift +
          pointBoost -
          Math.pow(u, 3.2) * 0.28 * layerT +
          ruffle;
        halfArcAngle = lerp(1.38, 0.92, layerT) * (0.42 + 0.58 * wFactor);
      }

      const cupAngle = v * halfArcAngle;
      const bowlBulge =
        (1 - v * v) * lerp(0.1, 0.24, layerT) * Math.sin(u * Math.PI);
      const rShell = radial + bowlBulge;
      const arcX = Math.cos(cupAngle) * rShell;
      const arcZ = Math.sin(cupAngle) * rShell;

      const x = arcX * cosT - arcZ * sinT;
      const z = arcX * sinT + arcZ * cosT;
      return [x, height, z];
    };

    const evalBudPetal = makeEvalPetal(false);
    const evalBloomPetal = makeEvalPetal(true);

    const numRows = Math.round(lerp(22, 34, layerT));
    const rowU = [];
    const rowWeights = [];
    for (let r = 0; r < numRows; r++) {
      const u = lerp(0.04, 0.97, r / (numRows - 1));
      rowU.push(u);
      rowWeights.push(Math.max(0.2, widthProfile(u)));
    }
    const rowCounts = allocateCounts(rowWeights, count);

    const baseRowWordH = clamp((bloomLen / numRows) * 0.92, 0.056, 0.094);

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
      const wordH = clamp(Math.min(baseRowWordH, maxFitH), 0.042, 0.094);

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

        // Deep velvety ruby-crimson heart -> vibrant berry-magenta body -> rose-pink rim
        const baseR = lerp(0.58, 0.78, layerT);
        const baseG = lerp(0.04, 0.1, layerT);
        const baseB = lerp(0.18, 0.3, layerT);

        const midMix = smoothstepJS(0.1, 0.64, u);
        let red = lerp(baseR, lerp(0.88, 0.94, layerT), midMix);
        let green = lerp(baseG, lerp(0.15, 0.24, layerT), midMix);
        let blue = lerp(baseB, lerp(0.42, 0.52, layerT), midMix);

        // Subtle longitudinal petal veining
        const vein = Math.sin(v * Math.PI * 5.0) * 0.055 * Math.sin(u * Math.PI);
        red += vein;
        green += vein * 0.45;
        blue += vein * 0.65;

        const rimFactor = Math.max(
          smoothstepJS(0.72, 0.97, u),
          smoothstepJS(0.72, 0.96, Math.abs(v)) * 0.8
        );
        red = lerp(red, 1.0, rimFactor * 0.72);
        green = lerp(green, 0.64, rimFactor * 0.68);
        blue = lerp(blue, 0.82, rimFactor * 0.72);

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
