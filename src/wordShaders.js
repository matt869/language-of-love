import * as THREE from 'three';

export const ATLAS_COLS = 11;
export const ATLAS_ROWS = 11;
export const CELL_WIDTH = 372;
export const CELL_HEIGHT = 186;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Builds a high-resolution tight-cropped serif CanvasTexture atlas
 * containing all 117 "I love you" phrases along with per-language
 * UV spans and true width-to-height aspect ratios.
 */
export function createLanguageAtlas(languages, maxAnisotropy = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * CELL_WIDTH;
  canvas.height = ATLAS_ROWS * CELL_HEIGHT;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const fontStack =
    '"Georgia", "Cormorant Garamond", "Times New Roman", "Noto Serif", "Nirmala UI", "Malgun Gothic", "Yu Mincho", "PingFang SC", serif';

  const uvSpans = new Float32Array(languages.length);
  const aspects = new Float32Array(languages.length);
  const maxW = CELL_WIDTH * 0.92;

  languages.forEach((item, index) => {
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    const cx = col * CELL_WIDTH + CELL_WIDTH * 0.5;
    const cy = row * CELL_HEIGHT + CELL_HEIGHT * 0.5;

    let fontSize = 84;
    ctx.font = `600 ${fontSize}px ${fontStack}`;
    let textWidth = ctx.measureText(item.text).width;

    while (textWidth > maxW && fontSize > 34) {
      fontSize -= 2;
      ctx.font = `600 ${fontSize}px ${fontStack}`;
      textWidth = ctx.measureText(item.text).width;
    }

    const uvSpan = clamp((textWidth + 16) / CELL_WIDTH, 0.16, 0.96);
    uvSpans[index] = uvSpan;
    aspects[index] = (uvSpan * CELL_WIDTH) / (0.78 * CELL_HEIGHT);

    ctx.save();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.18)';
    ctx.shadowBlur = 1.5;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(item.text, cx, cy);
    ctx.restore();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  return { texture, uvSpans, aspects };
}

export const wordVertexShader = /* glsl */ `
  attribute vec3 aScatterPos;
  attribute vec3 aBudPos;
  attribute vec3 aBudRight;
  attribute vec3 aBudUp;
  attribute vec3 aBloomPos;
  attribute vec3 aBloomRight;
  attribute vec3 aBloomUp;
  attribute vec3 aColor;
  attribute vec2 aSize;
  attribute vec4 aMeta; // x = langIndex, y = uvSpan, z = delay, w = kind (0=petal, 1=stem/leaf/thorn/sepal, 2=pistil, 3=stamen)
  attribute vec3 aAnim; // x = layerT, y = phaseSeed, z = rimFactor

  uniform float uTime;
  uniform float uAssemble;
  uniform float uStemGrow;
  uniform float uBloom;
  uniform float uStemHighlight;
  uniform float uFlowerMode;
  uniform vec2 uPointer;
  uniform float uCols;
  uniform float uRows;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;

  float easeOutCubic(float x) {
    float t = clamp(x, 0.0, 1.0);
    return 1.0 - pow(1.0 - t, 3.0);
  }

  float easeInOutCubic(float x) {
    float t = clamp(x, 0.0, 1.0);
    return t < 0.5
      ? 4.0 * t * t * t
      : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  float easeOutBackSoft(float x) {
    float t = clamp(x, 0.0, 1.0);
    float c1 = 0.45;
    float c3 = c1 + 1.0;
    float u = t - 1.0;
    return 1.0 + c3 * u * u * u + c1 * u * u;
  }

  vec3 safeNormalize(vec3 v, vec3 fallback) {
    float len = length(v);
    return len > 1e-4 ? v / len : fallback;
  }

  void main() {
    float langIndex = aMeta.x;
    float uvSpan = aMeta.y;
    float delay = aMeta.z;
    float kind = aMeta.w;

    float layerT = aAnim.x;
    float phaseSeed = aAnim.y;
    float rimFactor = aAnim.z;

    // 1. Vortex assembly from scatter cloud -> bud/folded state
    float assembleLocal = easeOutCubic(uAssemble * 1.48 - delay * 0.48);

    // 2. Stage-specific botanical morph (stem/leaf/side-bud unfurl -> outer-to-inner petal bloom & calyx release)
    float morphT;
    if ((kind > 0.5 && kind < 1.5) || kind > 3.5 && kind < 4.5) {
      morphT = easeInOutCubic(uStemGrow * 1.45 - delay * 0.45);
    } else if (kind < 0.5) {
      float cascadeDelay = (1.0 - layerT) * 0.42 + delay * 0.16;
      float rawBloom = clamp((uBloom * 1.58) - cascadeDelay, 0.0, 1.0);
      morphT = easeOutBackSoft(rawBloom);
    } else {
      // kind 2 (pistil), kind 3 (stamens), kind 5 (peony calyx release during bloom)
      morphT = easeInOutCubic(uBloom * 1.3 - delay * 0.3);
    }

    vec3 targetPos = mix(aBudPos, aBloomPos, morphT);
    vec3 centerPos = mix(aScatterPos, targetPos, assembleLocal);

    // 3D helical vortex swirl while flying in
    float swirlAngle = pow(1.0 - assembleLocal, 1.65) * 2.2 * (phaseSeed > 0.5 ? 1.0 : -1.0);
    float sSin = sin(swirlAngle);
    float sCos = cos(swirlAngle);
    centerPos.xz = vec2(
      centerPos.x * sCos - centerPos.z * sSin,
      centerPos.x * sSin + centerPos.z * sCos
    );

    // Graceful sweep arc during assembly
    float flyArc = sin(assembleLocal * 3.14159265) * (1.0 - assembleLocal) * 0.55;
    centerPos.y += flyArc * (kind < 0.5 ? 1.0 : -0.35);

    // Living wind breeze + mouse parallax anchored at stem base
    float heightFlex = clamp((centerPos.y + 4.15) / 6.5, 0.0, 1.0);
    vec2 breeze = vec2(
      sin(uTime * 0.75 + centerPos.y * 0.35) * 0.055 + uPointer.x * 0.14,
      cos(uTime * 0.6 + centerPos.x * 0.4) * 0.045 + uPointer.y * 0.08
    );
    centerPos.xz += breeze * heightFlex * (0.35 + 0.65 * rimFactor) * assembleLocal;

    // Subtle petal breathing & peony tip flutter
    float clampedMorph = clamp(morphT, 0.0, 1.0);
    if (kind < 0.5) {
      float breathScale = 1.0 + sin(uTime * 1.15 - layerT * 2.2) * 0.018 * rimFactor * clampedMorph;
      centerPos.xz *= breathScale;
      centerPos.y += sin(uTime * 1.45 + phaseSeed * 10.0) * 0.018 * rimFactor * clampedMorph * uFlowerMode;
    }

    // Interpolate surface tangent frame between bud/folded and bloom/unfurled
    vec3 rawRight = mix(aBudRight, aBloomRight, clampedMorph);
    vec3 surfRight = safeNormalize(rawRight, safeNormalize(aBloomRight, vec3(1.0, 0.0, 0.0)));

    vec3 rawUp = mix(aBudUp, aBloomUp, clampedMorph);
    vec3 surfUp = safeNormalize(rawUp, safeNormalize(aBloomUp, vec3(0.0, 1.0, 0.0)));

    vec3 surfNormal = safeNormalize(cross(surfRight, surfUp), vec3(0.0, 0.0, 1.0));
    surfUp = safeNormalize(cross(surfNormal, surfRight), surfUp);

    // Camera-facing basis in object space
    vec3 camRightObj = safeNormalize(vec3(modelViewMatrix[0][0], modelViewMatrix[1][0], modelViewMatrix[2][0]), vec3(1.0, 0.0, 0.0));
    vec3 camUpObj = safeNormalize(vec3(modelViewMatrix[0][1], modelViewMatrix[1][1], modelViewMatrix[2][1]), vec3(0.0, 1.0, 0.0));

    if (dot(camRightObj, surfRight) < 0.0 && assembleLocal < 0.94) {
      camRightObj = dot(camRightObj, surfRight) < -0.95 ? surfRight : camRightObj;
    }

    float orientT = smoothstep(0.28, 0.94, assembleLocal);
    vec3 blendedRight = mix(camRightObj, surfRight, orientT);
    if (length(blendedRight) < 1e-4) blendedRight = surfRight;
    vec3 finalRight = normalize(blendedRight);

    vec3 blendedUp = mix(camUpObj, surfUp, orientT);
    if (length(blendedUp) < 1e-4) blendedUp = surfUp;
    vec3 finalNormal = safeNormalize(cross(finalRight, blendedUp), surfNormal);
    vec3 finalUp = safeNormalize(cross(finalNormal, finalRight), surfUp);

    // Auto-correct upside-down & mirrored text while staying flush on the 3D surface
    vec3 viewRight = (modelViewMatrix * vec4(finalRight, 0.0)).xyz;
    vec3 viewUp = (modelViewMatrix * vec4(finalUp, 0.0)).xyz;
    if (viewRight.x < 0.0) finalRight = -finalRight;
    if (viewUp.y < 0.0) finalUp = -finalUp;

    float flyScale = mix(2.35, 1.0, easeOutCubic(assembleLocal));

    vec3 vertexObjPos =
      centerPos +
      finalRight * (position.x * aSize.x * flyScale) +
      finalUp * (position.y * aSize.y * flyScale);

    vec4 mvPosition = modelViewMatrix * vec4(vertexObjPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Tight UV crop around the phrase within its 11x11 atlas cell
    float col = mod(langIndex, uCols);
    float row = floor(langIndex / uCols);
    float uCenter = (col + 0.5) / uCols;
    float uOffset = (uv.x - 0.5) * (uvSpan / uCols);
    float vBottom = 1.0 - (row + 1.0) / uRows;
    vUv = vec2(uCenter + uOffset, vBottom + (0.11 + uv.y * 0.78) / uRows);

    // Luminous 3D surface lighting + Fresnel rim glow
    vec3 viewNormal = safeNormalize(normalMatrix * surfNormal, vec3(0.0, 0.0, 1.0));
    float keyLight = abs(dot(viewNormal, normalize(vec3(0.3, 0.7, 0.65))));
    float fresnel = pow(1.0 - abs(viewNormal.z), 2.0) * 0.25;
    float shade = 0.78 + 0.48 * keyLight + fresnel * 1.4;

    vec3 colOut = aColor * shade;

    // Hot-magenta (rose) or blush-coral (peony) emissive core in bud + pearlescent shimmer on petals
    if (kind < 0.5) {
      float budGlow = (1.0 - smoothstep(0.0, 0.35, uBloom)) * exp(-length(centerPos.xz) * 1.1) * 0.42;
      vec3 budTint = mix(vec3(0.95, 0.28, 0.62), vec3(1.0, 0.58, 0.74), uFlowerMode);
      colOut += budTint * budGlow;

      float angle = atan(centerPos.z, centerPos.x);
      float shimmer = pow(0.5 + 0.5 * sin(uTime * 1.65 - length(centerPos.xz) * 2.2 + angle * 2.0 + phaseSeed * 1.5), 4.0) * 0.24 * clampedMorph;
      vec3 shimmerTint = mix(vec3(1.0, 0.82, 0.92), vec3(1.0, 0.92, 0.86), uFlowerMode);
      colOut += shimmerTint * shimmer;
    }

    // Stem / thorns / compound leaves / sepals emerald growth wave (kind 1 or kind 5 calyx)
    if ((kind > 0.5 && kind < 1.5) || kind > 4.5) {
      float stemPulseWave = 0.5 + 0.5 * sin(centerPos.y * 2.5 - uTime * 4.5);
      colOut *= (1.28 + uStemHighlight * (0.25 + 0.38 * stemPulseWave));
    }

    // Center emerald pistil sparkle
    if (kind > 1.5 && kind < 2.5) {
      colOut *= 1.45;
    }

    // Shimmering rose-gold / butter-gold stamen halo
    if (kind > 2.5 && kind < 3.5) {
      float stamenBase = mix(1.35, 1.45, uFlowerMode);
      colOut *= (stamenBase + 0.35 * sin(uTime * 3.2 + phaseSeed * 12.0));
    }

    vColor = colOut;

    // Crisp readability close-up, luminous translucent lace from afar
    float dist = -mvPosition.z;
    float nearFade = smoothstep(0.18, 0.55, dist);
    float farFade = smoothstep(32.0, 6.0, dist);
    float closeBoost = mix(0.98, 0.90, smoothstep(2.0, 9.0, dist));
    float alpha = assembleLocal * closeBoost * nearFade * farFade;
    vAlpha = clamp(alpha, 0.0, 0.98);
  }
`;

export const wordFragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    float glyphAlpha = smoothstep(0.04, 0.52, tex.a);
    float alpha = glyphAlpha * vAlpha;
    if (alpha < 0.04) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;
