import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS } from './wordShaders.js';

function createRng(seed = 909117) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates a soft bokeh stardust particle halo drifting upward around the rose.
 */
export function createStardustSystem(count = 200, flowerType = 'rose') {
  const rng = createRng(44117);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 4); // size, speed, phase, driftRadius

  const palette =
    flowerType === 'peony'
      ? [
          [1.0, 0.55, 0.55], // warm coral-peach #ff8b8b
          [1.0, 0.95, 0.9],  // creamy ivory #fff3e6
          [1.0, 0.84, 0.4],  // butter-gold #ffd666
          [0.29, 0.87, 0.5], // jade-mint #4ade80
        ]
      : [
          [1.0, 0.42, 0.66], // rose-pink #ff6aa8
          [1.0, 0.83, 0.9],  // blush #ffd4e6
          [1.0, 0.85, 0.6],  // champagne-gold #ffd99a
          [0.31, 0.95, 0.63], // soft mint #4ef2a1
        ];

  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 1.2 + Math.pow(rng(), 0.7) * 8.3;
    const y = (rng() * 2 - 1) * 4.5;

    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(angle) * radius;

    const c = palette[Math.floor(rng() * palette.length)];
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];

    meta[i * 4] = 14.0 + rng() * 24.0;
    meta[i * 4 + 1] = 0.08 + rng() * 0.2;
    meta[i * 4 + 2] = rng() * Math.PI * 2;
    meta[i * 4 + 3] = 0.15 + rng() * 0.35;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));

  const uniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec4 aMeta; // size, speed, phase, driftRadius

      uniform float uTime;
      uniform vec2 uPointer;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float size = aMeta.x;
        float speed = aMeta.y;
        float phase = aMeta.z;
        float driftR = aMeta.w;

        vec3 pos = position;
        // Continuous gentle upward drift wrapping smoothly in [-4.5, 4.5]
        float span = 9.0;
        pos.y = mod(pos.y + 4.5 + uTime * speed, span) - 4.5;
        pos.x += sin(uTime * 0.45 + phase) * driftR + uPointer.x * 0.28;
        pos.z += cos(uTime * 0.4 + phase * 1.3) * driftR + uPointer.y * 0.18;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = size * uPixelRatio * (5.5 / dist);

        // Soft fade at top/bottom bounds + gentle twinkle
        float edgeFade = smoothstep(-4.5, -3.2, pos.y) * (1.0 - smoothstep(3.2, 4.5, pos.y));
        float twinkle = 0.52 + 0.48 * sin(uTime * 2.1 + phase * 3.0);
        vColor = aColor;
        vAlpha = edgeFade * twinkle * 0.55;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float bokeh = pow(1.0 - r, 2.2);
        gl_FragColor = vec4(vColor, bokeh * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Points(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Creates 44 distant softly drifting multilingual "I love you" whisper phrases
 * floating in parallax space around the rose.
 */
export function createFloatingWhispers(atlas, numLanguages, count = 44, flowerType = 'rose') {
  const rng = createRng(882117);
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;
  geo.instanceCount = count;

  const basePositions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count * 2);
  const meta = new Float32Array(count * 4); // langIndex, uvSpan, speed, phase
  const opacities = new Float32Array(count);

  const tints =
    flowerType === 'peony'
      ? [
          [1.0, 0.95, 0.9],
          [1.0, 0.68, 0.64],
          [1.0, 0.86, 0.48],
        ]
      : [
          [1.0, 0.7, 0.84],
          [1.0, 0.86, 0.92],
          [1.0, 0.88, 0.68],
        ];

  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 5.0 + rng() * 5.5;
    const x = Math.cos(angle) * radius;
    const y = -4.2 + rng() * 8.6;
    const z = Math.sin(angle) * radius;

    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    const tint = tints[Math.floor(rng() * tints.length)];
    colors[i * 3] = tint[0];
    colors[i * 3 + 1] = tint[1];
    colors[i * 3 + 2] = tint[2];

    const langIdx = Math.floor(rng() * numLanguages);
    const wordH = 0.08 + rng() * 0.055;
    const aspect = atlas.aspects[langIdx] || 3.2;
    sizes[i * 2] = wordH * aspect;
    sizes[i * 2 + 1] = wordH;

    meta[i * 4] = langIdx;
    meta[i * 4 + 1] = atlas.uvSpans[langIdx] || 0.7;
    meta[i * 4 + 2] = 0.06 + rng() * 0.12;
    meta[i * 4 + 3] = rng() * Math.PI * 2;

    opacities[i] = 0.1 + rng() * 0.14;
  }

  geo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(basePositions, 3));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 2));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 4));
  geo.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(opacities, 1));

  const uniforms = {
    uTime: { value: 0 },
    uVisibility: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uAtlas: { value: atlas.texture },
    uCols: { value: ATLAS_COLS },
    uRows: { value: ATLAS_ROWS },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aBasePos;
      attribute vec3 aColor;
      attribute vec2 aSize;
      attribute vec4 aMeta;
      attribute float aOpacity;

      uniform float uTime;
      uniform float uVisibility;
      uniform vec2 uPointer;
      uniform float uCols;
      uniform float uRows;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float langIndex = aMeta.x;
        float uvSpan = aMeta.y;
        float speed = aMeta.z;
        float phase = aMeta.w;

        vec3 pos = aBasePos;
        float spanY = 8.6;
        pos.y = mod(pos.y + 4.2 + uTime * speed, spanY) - 4.2;
        pos.x += sin(uTime * 0.35 + phase) * 0.32 + uPointer.x * 0.22;
        pos.z += cos(uTime * 0.3 + phase) * 0.24 + uPointer.y * 0.14;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        mvPosition.xy += position.xy * aSize;
        gl_Position = projectionMatrix * mvPosition;

        float col = mod(langIndex, uCols);
        float row = floor(langIndex / uCols);
        float uCenter = (col + 0.5) / uCols;
        float uOffset = (uv.x - 0.5) * (uvSpan / uCols);
        float vBottom = 1.0 - (row + 1.0) / uRows;
        vUv = vec2(uCenter + uOffset, vBottom + (0.11 + uv.y * 0.78) / uRows);

        float edgeFade = smoothstep(-4.2, -2.5, pos.y) * (1.0 - smoothstep(2.6, 4.4, pos.y));
        float distFade = smoothstep(24.0, 6.0, -mvPosition.z) * smoothstep(2.2, 4.5, -mvPosition.z);

        vColor = aColor;
        vAlpha = aOpacity * uVisibility * edgeFade * distFade;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 tex = texture2D(uAtlas, vUv);
        float glyphAlpha = smoothstep(0.04, 0.52, tex.a);
        float alpha = glyphAlpha * vAlpha;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose: () => {
      baseQuad.dispose();
      geo.dispose();
      material.dispose();
    },
  };
}
