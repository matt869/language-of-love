import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import languageData from './languageData.json';
import { generateRoseData, TOTAL_SENTENCES } from './petalCoordinates.js';
import { generatePeonyData } from './peonyCoordinates.js';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  createLanguageAtlas,
  wordFragmentShader,
  wordVertexShader,
} from './wordShaders.js';
import {
  createFloatingWhispers,
  createStardustSystem,
} from './ambientParticles.js';

const TOTAL_DURATION = 24.0;

const PHASES = [
  { id: 'bud', label: 'bud', startTime: 0.0 },
  { id: 'stem', label: 'stem', startTime: 3.8 },
  { id: 'bloom', label: 'bloom', startTime: 6.0 },
  { id: 'quote', label: 'quote', startTime: 18.5 },
];

function getInitialFlower() {
  if (typeof window === 'undefined') return 'rose';
  const param = new URLSearchParams(window.location.search).get('flower');
  return param === 'peony' ? 'peony' : 'rose';
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpVec3(out, a, b, t) {
  out.set(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  );
}

function formatTimer(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(whole / 60)).padStart(2, '0');
  const secs = String(whole % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function App() {
  const mountRef = useRef(null);
  const progressBarRef = useRef(null);

  const [flowerType, setFlowerType] = useState(getInitialFlower);
  const [sentenceCount, setSentenceCount] = useState(0);
  const [activePhase, setActivePhase] = useState('bud');
  const [showQuote, setShowQuote] = useState(false);
  const [manualCamera, setManualCamera] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [featuredIndex, setFeaturedIndex] = useState(0);

  const playbackRef = useRef({
    elapsed: 0,
    manualCamera: false,
    jumpToTime: null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isPeony = flowerType === 'peony';

    let disposed = false;
    let animId = 0;
    let renderer = null;
    let controls = null;
    let onControlStart = null;
    let onResize = null;
    let onPointerMove = null;
    let baseQuad = null;
    let instancedGeo = null;
    let material = null;
    let atlasTexture = null;
    let glowTex = null;
    let glowMat = null;
    let stardust = null;
    let whispers = null;

    const init = async () => {
      const fontReady = document.fonts ? document.fonts.ready : Promise.resolve();
      await Promise.race([
        fontReady,
        new Promise((resolve) => setTimeout(resolve, 450)),
      ]);
      if (disposed) return;

      const width = container.clientWidth;
      const height = container.clientHeight;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(46, width / height, 0.08, 100);
      camera.position.set(0, isPeony ? -0.35 : -0.2, isPeony ? 8.2 : 9.2);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.appendChild(renderer.domElement);

      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.055;
      controls.minDistance = 0.7;
      controls.maxDistance = 18;
      controls.target.set(0, isPeony ? -0.65 : -0.5, 0);

      onControlStart = () => {
        playbackRef.current.manualCamera = true;
        setManualCamera(true);
      };
      controls.addEventListener('start', onControlStart);

      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const atlas = createLanguageAtlas(languageData, maxAniso);
      atlasTexture = atlas.texture;

      const flowerData = isPeony
        ? generatePeonyData(languageData.length, atlas.aspects, atlas.uvSpans)
        : generateRoseData(languageData.length, atlas.aspects, atlas.uvSpans);

      baseQuad = new THREE.PlaneGeometry(1, 1);
      instancedGeo = new THREE.InstancedBufferGeometry();
      instancedGeo.index = baseQuad.index;
      instancedGeo.attributes.position = baseQuad.attributes.position;
      instancedGeo.attributes.uv = baseQuad.attributes.uv;
      instancedGeo.instanceCount = flowerData.count;

      instancedGeo.setAttribute(
        'aScatterPos',
        new THREE.InstancedBufferAttribute(flowerData.scatterPos, 3)
      );
      instancedGeo.setAttribute(
        'aBudPos',
        new THREE.InstancedBufferAttribute(flowerData.budPos, 3)
      );
      instancedGeo.setAttribute(
        'aBudRight',
        new THREE.InstancedBufferAttribute(flowerData.budRight, 3)
      );
      instancedGeo.setAttribute(
        'aBudUp',
        new THREE.InstancedBufferAttribute(flowerData.budUp, 3)
      );
      instancedGeo.setAttribute(
        'aBloomPos',
        new THREE.InstancedBufferAttribute(flowerData.bloomPos, 3)
      );
      instancedGeo.setAttribute(
        'aBloomRight',
        new THREE.InstancedBufferAttribute(flowerData.bloomRight, 3)
      );
      instancedGeo.setAttribute(
        'aBloomUp',
        new THREE.InstancedBufferAttribute(flowerData.bloomUp, 3)
      );
      instancedGeo.setAttribute(
        'aColor',
        new THREE.InstancedBufferAttribute(flowerData.colors, 3)
      );
      instancedGeo.setAttribute(
        'aSize',
        new THREE.InstancedBufferAttribute(flowerData.sizes, 2)
      );
      instancedGeo.setAttribute(
        'aMeta',
        new THREE.InstancedBufferAttribute(flowerData.meta, 4)
      );
      instancedGeo.setAttribute(
        'aAnim',
        new THREE.InstancedBufferAttribute(flowerData.anim, 3)
      );

      const pointerTarget = new THREE.Vector2(0, 0);
      const pointerSmooth = new THREE.Vector2(0, 0);

      onPointerMove = (e) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        pointerTarget.set((e.clientX / w) * 2 - 1, -((e.clientY / h) * 2 - 1));
      };
      window.addEventListener('pointermove', onPointerMove, { passive: true });

      const uniforms = {
        uTime: { value: 0 },
        uAssemble: { value: 0.16 },
        uStemGrow: { value: 0 },
        uBloom: { value: 0 },
        uStemHighlight: { value: 0 },
        uFlowerMode: { value: isPeony ? 1.0 : 0.0 },
        uPointer: { value: pointerSmooth },
        uAtlas: { value: atlasTexture },
        uCols: { value: ATLAS_COLS },
        uRows: { value: ATLAS_ROWS },
      };

      material = new THREE.ShaderMaterial({
        vertexShader: wordVertexShader,
        fragmentShader: wordFragmentShader,
        uniforms,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });

      const flowerMesh = new THREE.Mesh(instancedGeo, material);
      flowerMesh.frustumCulled = false;
      scene.add(flowerMesh);

      stardust = createStardustSystem(200, flowerType);
      scene.add(stardust.mesh);

      whispers = createFloatingWhispers(atlas, languageData.length, 44, flowerType);
      scene.add(whispers.mesh);

      // Subtle core glow sprite with bud heartbeat pulse
      const glowCanvas = document.createElement('canvas');
      glowCanvas.width = 256;
      glowCanvas.height = 256;
      const gCtx = glowCanvas.getContext('2d');
      const grad = gCtx.createRadialGradient(128, 128, 6, 128, 128, 128);
      if (isPeony) {
        grad.addColorStop(0, 'rgba(255, 150, 135, 0.48)');
        grad.addColorStop(0.45, 'rgba(255, 210, 140, 0.16)');
      } else {
        grad.addColorStop(0, 'rgba(244, 63, 142, 0.52)');
        grad.addColorStop(0.45, 'rgba(190, 24, 93, 0.16)');
      }
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      gCtx.fillStyle = grad;
      gCtx.fillRect(0, 0, 256, 256);
      glowTex = new THREE.CanvasTexture(glowCanvas);
      glowMat = new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
      });
      const glowSprite = new THREE.Sprite(glowMat);
      glowSprite.position.set(0, isPeony ? 0.95 : 0.65, -0.4);
      glowSprite.scale.set(7.2, 7.2, 1);
      scene.add(glowSprite);

      const desiredPos = new THREE.Vector3();
      const desiredTarget = new THREE.Vector3();

      // Flower-tuned bud, macro & hero camera keyframes
      const budStart = isPeony ? [0.0, -0.35, 8.2] : [0.0, -0.2, 9.2];
      const budEnd = isPeony ? [0.2, -0.25, 7.2] : [0.2, -0.1, 8.2];
      const budTarget = isPeony ? [0, -0.65, 0] : [0, -0.5, 0];
      const macroA = isPeony ? [0.5, 2.75, 2.25] : [0.45, 2.35, 2.35];
      const macroB = isPeony ? [-0.6, 2.6, 2.35] : [-0.65, 2.15, 2.45];
      const macroTarget = isPeony ? [0, 1.25, -0.2] : [0, 1.05, -0.35];
      const heroPos = isPeony ? [0.65, 1.45, 12.6] : [0.8, 2.05, 9.6];
      const heroTarget = isPeony ? [0, -0.62, 0] : [0, -1.15, 0];

      let lastTimestamp = performance.now();
      let lastReportedCount = -1;
      let lastReportedPhase = '';
      let lastReportedQuote = false;
      let lastReportedSec = -1;
      let lastReportedFeatured = -1;

      const animate = (now) => {
        if (disposed) return;
        animId = requestAnimationFrame(animate);
        const dt = Math.min((now - lastTimestamp) / 1000, 0.05);
        lastTimestamp = now;

        const pb = playbackRef.current;
        if (pb.jumpToTime !== null) {
          pb.elapsed = pb.jumpToTime;
          pb.jumpToTime = null;
        } else {
          pb.elapsed += dt;
        }

        const t = pb.elapsed;

        pointerSmooth.lerp(pointerTarget, 0.06);

        const assemble = 0.16 + 0.84 * smoothstep(0.0, 3.6, t);
        const stemGrow = smoothstep(2.6, 6.1, t);
        const stemHighlight = Math.sin(smoothstep(3.4, 6.4, t) * Math.PI);
        const bloom = smoothstep(5.4, 14.2, t);

        uniforms.uTime.value = t;
        uniforms.uAssemble.value = assemble;
        uniforms.uStemGrow.value = stemGrow;
        uniforms.uStemHighlight.value = stemHighlight;
        uniforms.uBloom.value = bloom;

        const budPulse = 0.48 + 0.08 * Math.sin(t * 3.0);
        glowMat.opacity = budPulse + (0.18 - budPulse) * bloom;

        stardust.uniforms.uTime.value = t;
        stardust.uniforms.uPointer.value.copy(pointerSmooth);
        whispers.uniforms.uTime.value = t;
        whispers.uniforms.uVisibility.value = smoothstep(2.0, 5.5, t);
        whispers.uniforms.uPointer.value.copy(pointerSmooth);

        flowerMesh.rotation.y = t * 0.13;

        if (progressBarRef.current) {
          const pct = clamp(t / TOTAL_DURATION, 0, 1) * 100;
          progressBarRef.current.style.width = `${pct.toFixed(2)}%`;
        }

        const countProgress = 1 - Math.pow(1 - clamp(t / 10.0, 0, 1), 3.1);
        const currentCount = Math.round(TOTAL_SENTENCES * countProgress);
        if (currentCount !== lastReportedCount) {
          lastReportedCount = currentCount;
          setSentenceCount(currentCount);
        }

        const currentSec = Math.floor(t);
        if (currentSec !== lastReportedSec) {
          lastReportedSec = currentSec;
          setElapsedSeconds(currentSec);
        }

        const nextFeatured = Math.floor(t / 2.4) % languageData.length;
        if (nextFeatured !== lastReportedFeatured) {
          lastReportedFeatured = nextFeatured;
          setFeaturedIndex(nextFeatured);
        }

        let phase = 'bud';
        if (t >= 18.5) phase = 'quote';
        else if (t >= 6.0) phase = 'bloom';
        else if (t >= 3.8) phase = 'stem';

        if (phase !== lastReportedPhase) {
          lastReportedPhase = phase;
          setActivePhase(phase);
        }

        const quoteVis = t >= 18.5;
        if (quoteVis !== lastReportedQuote) {
          lastReportedQuote = quoteVis;
          setShowQuote(quoteVis);
        }

        if (!pb.manualCamera) {
          if (t < 3.8) {
            const p = smoothstep(0.0, 3.8, t);
            lerpVec3(desiredPos, budStart, budEnd, p);
            desiredTarget.set(budTarget[0], budTarget[1], budTarget[2]);
          } else if (t < 6.0) {
            const p = smoothstep(3.8, 6.0, t);
            lerpVec3(desiredPos, budEnd, [1.0, -0.3, 7.8], p);
            lerpVec3(desiredTarget, budTarget, [0, -0.85, 0], p);
          } else if (t < 9.8) {
            const p = smoothstep(6.0, 9.8, t);
            lerpVec3(desiredPos, [1.0, -0.3, 7.8], [0.5, 4.8, 4.6], p);
            lerpVec3(desiredTarget, [0, -0.85, 0], [0, 0.55, 0], p);
          } else if (t < 11.8) {
            const p = smoothstep(9.8, 11.8, t);
            lerpVec3(desiredPos, [0.5, 4.8, 4.6], macroA, p);
            lerpVec3(desiredTarget, [0, 0.55, 0], macroTarget, p);
          } else if (t < 14.5) {
            const p = smoothstep(11.8, 14.5, t);
            lerpVec3(desiredPos, macroA, macroB, p);
            desiredTarget.set(macroTarget[0], macroTarget[1], macroTarget[2]);
          } else if (t < 16.5) {
            const p = smoothstep(14.5, 16.5, t);
            lerpVec3(desiredPos, macroB, [1.4, 3.4, 7.6], p);
            lerpVec3(desiredTarget, macroTarget, [0, -0.6, 0], p);
          } else if (t < 18.5) {
            const p = smoothstep(16.5, 18.5, t);
            lerpVec3(desiredPos, [1.4, 3.4, 7.6], heroPos, p);
            lerpVec3(desiredTarget, [0, -0.6, 0], heroTarget, p);
          } else {
            const orbitT = (t - 18.5) * 0.11;
            const baseAngle = Math.atan2(heroPos[0], heroPos[2]);
            const radius = Math.hypot(heroPos[0], heroPos[2]);
            desiredPos.set(
              Math.sin(baseAngle + orbitT) * radius,
              heroPos[1] + Math.sin(orbitT * 0.65) * 0.3,
              Math.cos(baseAngle + orbitT) * radius
            );
            desiredTarget.set(heroTarget[0], heroTarget[1], heroTarget[2]);
          }

          camera.position.lerp(desiredPos, 0.065);
          controls.target.lerp(desiredTarget, 0.065);
        }

        controls.update();
        renderer.render(scene, camera);
      };

      animId = requestAnimationFrame(animate);

      onResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        const pr = Math.min(window.devicePixelRatio, 2);
        renderer.setPixelRatio(pr);
        stardust.uniforms.uPixelRatio.value = pr;
      };
      window.addEventListener('resize', onResize);
    };

    init();

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      if (onResize) window.removeEventListener('resize', onResize);
      if (onPointerMove) window.removeEventListener('pointermove', onPointerMove);
      if (controls && onControlStart) {
        controls.removeEventListener('start', onControlStart);
      }
      if (controls) controls.dispose();
      if (baseQuad) baseQuad.dispose();
      if (instancedGeo) instancedGeo.dispose();
      if (material) material.dispose();
      if (atlasTexture) atlasTexture.dispose();
      if (stardust) stardust.dispose();
      if (whispers) whispers.dispose();
      if (glowTex) glowTex.dispose();
      if (glowMat) glowMat.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, [flowerType]);

  const handleSwitchFlower = (nextType) => {
    if (nextType === flowerType) return;
    window.history.replaceState(null, '', `?flower=${nextType}`);
    playbackRef.current.elapsed = 0;
    playbackRef.current.jumpToTime = 0;
    playbackRef.current.manualCamera = false;
    setManualCamera(false);
    setShowQuote(false);
    setActivePhase('bud');
    setSentenceCount(0);
    setElapsedSeconds(0);
    setFlowerType(nextType);
  };

  const handleJumpPhase = (phase) => {
    playbackRef.current.jumpToTime = phase.startTime;
    playbackRef.current.manualCamera = false;
    setManualCamera(false);
  };

  const handleResumeTour = () => {
    playbackRef.current.manualCamera = false;
    setManualCamera(false);
  };

  const handleReplay = () => {
    playbackRef.current.jumpToTime = 0;
    playbackRef.current.manualCamera = false;
    setManualCamera(false);
  };

  const handleScrub = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    playbackRef.current.jumpToTime = frac * TOTAL_DURATION;
    playbackRef.current.manualCamera = false;
    setManualCamera(false);
  };

  const currentLang = languageData[featuredIndex] || languageData[0];

  return (
    <div className="app-root">
      <div ref={mountRef} className="canvas-container" />

      <header className="hud-top-bar">
        <span className="title-pill">
          Language_of_Love · {flowerType === 'peony' ? 'Peony' : 'Rose'} — React · Three.js
        </span>
        <div className="hud-top-actions">
          <div className="flower-switcher" role="group" aria-label="Flower selector">
            <button
              type="button"
              className={`flower-tab ${flowerType === 'rose' ? 'active' : ''}`}
              onClick={() => handleSwitchFlower('rose')}
            >
              Rose
            </button>
            <button
              type="button"
              className={`flower-tab peony ${flowerType === 'peony' ? 'active' : ''}`}
              onClick={() => handleSwitchFlower('peony')}
            >
              Peony
            </button>
          </div>

          {manualCamera && (
            <button
              type="button"
              className="action-btn"
              onClick={handleResumeTour}
            >
              resume tour
            </button>
          )}
          <button type="button" className="action-btn" onClick={handleReplay}>
            replay
          </button>
        </div>
      </header>

      <div className="hud-top-left">
        <div className="stat-block">
          <span className="stat-label">Sentences</span>
          <div className="stat-value-row">
            <span className="stat-value">
              {sentenceCount.toLocaleString()}
            </span>
            <span className="stat-total">
              / {TOTAL_SENTENCES.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="stat-block">
          <span className="stat-label">Languages</span>
          <div className="stat-value-row">
            <span className="stat-value">{languageData.length}</span>
            <span className="stat-total">/ {languageData.length}</span>
          </div>
        </div>

        <div key={featuredIndex} className="whisper-ticker" aria-live="polite">
          <span className="whisper-lang">{currentLang.lang}</span>
          <span className="whisper-sep">·</span>
          <span className="whisper-phrase">{currentLang.text}</span>
        </div>
      </div>

      <div className={`quote-overlay ${showQuote ? 'visible' : ''}`}>
        <p className="quote-text">
          Love has no language,
          <br />
          yet every language knows how to express it.
        </p>
      </div>

      <footer className="bottom-bar">
        <div
          className="timeline-track"
          role="slider"
          aria-label="Animation timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={TOTAL_DURATION}
          aria-valuenow={Math.min(elapsedSeconds, TOTAL_DURATION)}
          onClick={handleScrub}
        >
          <div className="timeline-rail">
            <div
              ref={progressBarRef}
              className={`timeline-fill ${flowerType === 'peony' ? 'peony' : ''}`}
            />
          </div>
        </div>

        <nav className="phase-bar" aria-label="Animation phases">
          {PHASES.map((phase) => (
            <button
              key={phase.id}
              type="button"
              data-phase={phase.id}
              className={`phase-btn ${activePhase === phase.id ? 'active' : ''}`}
              onClick={() => handleJumpPhase(phase)}
            >
              <span className="phase-dot" />
              <span>{phase.label}</span>
            </button>
          ))}
        </nav>
        <div className="timer-readout" aria-label="Elapsed time">
          {formatTimer(elapsedSeconds)}
        </div>
      </footer>
    </div>
  );
}
