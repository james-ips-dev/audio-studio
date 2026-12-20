import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FftBandEnergy, SongState } from '../state/types';

export interface Stage3DProps {
  visuals: SongState['visuals'];
  isPlaying: boolean;
  bpm: number;
  readFftEnergy: (out: FftBandEnergy) => void;
}

const Stage3D: React.FC<Stage3DProps> = ({
  visuals,
  isPlaying,
  bpm,
  readFftEnergy,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Keep latest props in refs so the imperative 60fps loop never restarts or triggers React renders
  const visualsRef = useRef(visuals);
  const isPlayingRef = useRef(isPlaying);
  const bpmRef = useRef(bpm);
  const readFftRef = useRef(readFftEnergy);

  useEffect(() => {
    visualsRef.current = visuals;
  }, [visuals]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    readFftRef.current = readFftEnergy;
  }, [readFftEnergy]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglUnavailable(true));
      return;
    }

    const initWidth = Math.max(1, container.clientWidth);
    const initHeight = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initWidth, initHeight);
    renderer.setClearColor(0x05070d, 1);
    renderer.domElement.className = 'vs-stage-canvas block w-full h-full';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05070d, 0.036);

    const camera = new THREE.PerspectiveCamera(58, initWidth / initHeight, 0.1, 120);
    camera.position.set(0, 3.2, 9.5);

    const currentPrimary = new THREE.Color(visualsRef.current.primaryColor);
    const currentSecondary = new THREE.Color(visualsRef.current.secondaryColor);
    const targetPrimary = new THREE.Color(visualsRef.current.primaryColor);
    const targetSecondary = new THREE.Color(visualsRef.current.secondaryColor);

    // Ambient + dual audio-colored point lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambientLight);

    const keyLight = new THREE.PointLight(currentPrimary, 3.2, 38);
    keyLight.position.set(4, 6, 6);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(currentSecondary, 2.8, 38);
    rimLight.position.set(-5, -3, -4);
    scene.add(rimLight);

    /* ========================================================================
       SHARED AMBIENT STARFIELD DUST
       ======================================================================== */
    const starCount = 460;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 48;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 30;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: currentSecondary,
      size: 0.11,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    /* ========================================================================
       1. NEON HORIZON GRID (neonGrid)
       ======================================================================== */
    const gridGroup = new THREE.Group();
    const planeGeo = new THREE.PlaneGeometry(34, 30, 40, 34);
    planeGeo.rotateX(-Math.PI / 2);
    const baseGridPos = new Float32Array(
      (planeGeo.attributes.position as THREE.BufferAttribute).array
    );

    const gridMat = new THREE.MeshBasicMaterial({
      color: currentPrimary,
      wireframe: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    });
    const terrainMesh = new THREE.Mesh(planeGeo, gridMat);
    terrainMesh.position.y = -2.2;
    gridGroup.add(terrainMesh);

    const sunRingGeo = new THREE.TorusGeometry(3.4, 0.09, 14, 64);
    const sunRingMat = new THREE.MeshBasicMaterial({
      color: currentSecondary,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const sunRing = new THREE.Mesh(sunRingGeo, sunRingMat);
    sunRing.position.set(0, 1.8, -11);
    gridGroup.add(sunRing);

    const sunCoreGeo = new THREE.CircleGeometry(2.7, 48);
    const sunCoreMat = new THREE.MeshBasicMaterial({
      color: currentPrimary,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const sunCore = new THREE.Mesh(sunCoreGeo, sunCoreMat);
    sunCore.position.set(0, 1.8, -11.1);
    gridGroup.add(sunCore);
    scene.add(gridGroup);

    /* ========================================================================
       2. CYBER SPHERE REACTOR (cyberSphere)
       ======================================================================== */
    const sphereGroup = new THREE.Group();
    const outerSphereGeo = new THREE.IcosahedronGeometry(2.35, 3);
    const baseSpherePos = new Float32Array(
      (outerSphereGeo.attributes.position as THREE.BufferAttribute).array
    );
    const outerSphereMat = new THREE.MeshStandardMaterial({
      color: currentPrimary,
      emissive: currentPrimary,
      emissiveIntensity: 0.55,
      wireframe: true,
      roughness: 0.25,
      metalness: 0.7,
    });
    const outerSphere = new THREE.Mesh(outerSphereGeo, outerSphereMat);
    sphereGroup.add(outerSphere);

    const innerCoreGeo = new THREE.IcosahedronGeometry(1.2, 1);
    const innerCoreMat = new THREE.MeshStandardMaterial({
      color: currentSecondary,
      emissive: currentSecondary,
      emissiveIntensity: 0.8,
      flatShading: true,
      roughness: 0.2,
      metalness: 0.5,
    });
    const innerCore = new THREE.Mesh(innerCoreGeo, innerCoreMat);
    sphereGroup.add(innerCore);

    const eqBars: THREE.Mesh[] = [];
    const barGeo = new THREE.BoxGeometry(0.14, 0.7, 0.14);
    const barMat = new THREE.MeshBasicMaterial({
      color: currentSecondary,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const eqCount = 24;
    for (let i = 0; i < eqCount; i++) {
      const angle = (i / eqCount) * Math.PI * 2;
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(Math.cos(angle) * 3.8, 0, Math.sin(angle) * 3.8);
      bar.lookAt(0, 0, 0);
      sphereGroup.add(bar);
      eqBars.push(bar);
    }
    scene.add(sphereGroup);

    /* ========================================================================
       3. CRYSTAL GYRO RINGS (crystalRings)
       ======================================================================== */
    const ringsGroup = new THREE.Group();
    const gyroRings: THREE.Mesh[] = [];
    const ringMatPrimary = new THREE.MeshStandardMaterial({
      color: currentPrimary,
      emissive: currentPrimary,
      emissiveIntensity: 0.5,
      roughness: 0.15,
      metalness: 0.85,
    });
    const ringMatSecondary = new THREE.MeshStandardMaterial({
      color: currentSecondary,
      emissive: currentSecondary,
      emissiveIntensity: 0.5,
      roughness: 0.15,
      metalness: 0.85,
    });

    for (let i = 0; i < 5; i++) {
      const radius = 1.35 + i * 0.62;
      const rGeo = new THREE.TorusGeometry(radius, 0.055, 12, 72);
      const ring = new THREE.Mesh(
        rGeo,
        i % 2 === 0 ? ringMatPrimary : ringMatSecondary
      );
      ring.rotation.x = i * 0.55;
      ring.rotation.y = i * 0.42;
      ringsGroup.add(ring);
      gyroRings.push(ring);
    }

    const crystals: THREE.Mesh[] = [];
    const crystalGeo = new THREE.OctahedronGeometry(0.28, 0);
    for (let i = 0; i < 12; i++) {
      const crystal = new THREE.Mesh(
        crystalGeo,
        i % 2 === 0 ? ringMatSecondary : ringMatPrimary
      );
      ringsGroup.add(crystal);
      crystals.push(crystal);
    }
    scene.add(ringsGroup);

    /* ========================================================================
       4. HYPERSPACE STAR TUNNEL (starTunnel)
       ======================================================================== */
    const tunnelGroup = new THREE.Group();
    const portalFrames: THREE.Mesh[] = [];
    const portalCount = 18;
    const portalGeo = new THREE.TorusGeometry(3.2, 0.06, 8, 6);
    const portalMatA = new THREE.MeshBasicMaterial({
      color: currentPrimary,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const portalMatB = new THREE.MeshBasicMaterial({
      color: currentSecondary,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
    });

    for (let i = 0; i < portalCount; i++) {
      const frame = new THREE.Mesh(
        portalGeo,
        i % 2 === 0 ? portalMatA : portalMatB
      );
      frame.position.z = -i * 2.1 + 4;
      frame.rotation.z = i * 0.18;
      tunnelGroup.add(frame);
      portalFrames.push(frame);
    }
    scene.add(tunnelGroup);

    /* ========================================================================
       RESIZE OBSERVER
       ======================================================================== */
    const handleResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    /* ========================================================================
       IMPERATIVE 60FPS ANIMATION LOOP
       ======================================================================== */
    const fft: FftBandEnergy = { subBass: 0, mid: 0, high: 0, rms: 0 };
    const camTargetPos = new THREE.Vector3(0, 3.2, 9.5);
    const lookTarget = new THREE.Vector3(0, 0, 0);
    let camRoll = 0;
    let elapsed = 0;
    let lastNow = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const vis = visualsRef.current;
      const tempoFactor = bpmRef.current / 120;
      const speed = (isPlayingRef.current ? 1.0 : 0.25) * tempoFactor;
      elapsed += dt * speed;

      readFftRef.current(fft);
      const react = vis.reactivity;
      const bloom = vis.bloomIntensity;
      const bassKick = fft.subBass * react;
      const midEnergy = fft.mid * react;
      const highSpark = fft.high * react;

      // Smoothly lerp palette colors across all materials & lights
      targetPrimary.set(vis.primaryColor);
      targetSecondary.set(vis.secondaryColor);
      currentPrimary.lerp(targetPrimary, 0.06);
      currentSecondary.lerp(targetSecondary, 0.06);

      keyLight.color.copy(currentPrimary);
      keyLight.intensity = 2.6 + bassKick * 3.0 + bloom * 1.4;
      rimLight.color.copy(currentSecondary);
      rimLight.intensity = 2.2 + midEnergy * 2.5 + bloom * 1.2;

      starMat.color.copy(currentSecondary);
      starMat.size = 0.09 + highSpark * 0.08 + bloom * 0.03;
      starField.rotation.y += dt * 0.035;
      starField.rotation.x = Math.sin(elapsed * 0.2) * 0.08;

      // Toggle active geometry group cleanly
      gridGroup.visible = vis.geometry === 'neonGrid';
      sphereGroup.visible = vis.geometry === 'cyberSphere';
      ringsGroup.visible = vis.geometry === 'crystalRings';
      tunnelGroup.visible = vis.geometry === 'starTunnel';

      if (gridGroup.visible) {
        gridMat.color.copy(currentPrimary);
        gridMat.opacity = Math.min(1, 0.58 + bloom * 0.25 + midEnergy * 0.2);
        sunRingMat.color.copy(currentSecondary);
        sunCoreMat.color.copy(currentPrimary);
        sunCoreMat.opacity = Math.min(0.65, 0.16 + bassKick * 0.22 + bloom * 0.12);

        const sunScale = 1 + bassKick * 0.26;
        sunRing.scale.set(sunScale, sunScale, 1);
        sunCore.scale.set(sunScale * 0.96, sunScale * 0.96, 1);

        const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const scroll = elapsed * 4.2;
        for (let i = 0; i < posAttr.count; i++) {
          const bx = baseGridPos[i * 3];
          const bz = baseGridPos[i * 3 + 2];
          // Valley corridor in center, mountains on left/right + audio wave ripples
          const canyon = Math.min(1.6, Math.pow(Math.abs(bx) / 7.5, 1.8));
          const wave =
            Math.sin(bx * 0.45 + elapsed * 1.6) *
            Math.cos((bz + scroll) * 0.42);
          const ripple =
            Math.sin(Math.hypot(bx, bz + 2) * 0.85 - elapsed * 5.0) *
            bassKick *
            0.85;
          arr[i * 3 + 1] =
            wave * (0.45 + canyon * (0.8 + midEnergy * 0.9)) + ripple;
        }
        posAttr.needsUpdate = true;
      } else if (sphereGroup.visible) {
        outerSphereMat.color.copy(currentPrimary);
        outerSphereMat.emissive.copy(currentPrimary);
        outerSphereMat.emissiveIntensity = 0.35 + bloom * 0.5 + bassKick * 0.5;

        innerCoreMat.color.copy(currentSecondary);
        innerCoreMat.emissive.copy(currentSecondary);
        innerCoreMat.emissiveIntensity = 0.45 + bloom * 0.6 + midEnergy * 0.6;
        barMat.color.copy(currentSecondary);

        const posAttr = outerSphereGeo.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < posAttr.count; i++) {
          const bx = baseSpherePos[i * 3];
          const by = baseSpherePos[i * 3 + 1];
          const bz = baseSpherePos[i * 3 + 2];
          const disp =
            1 +
            bassKick * 0.22 +
            Math.sin(bx * 2.4 + elapsed * 3.2) *
              Math.cos(by * 2.4 - elapsed * 2.6) *
              (0.08 + midEnergy * 0.24);
          arr[i * 3] = bx * disp;
          arr[i * 3 + 1] = by * disp;
          arr[i * 3 + 2] = bz * disp;
        }
        posAttr.needsUpdate = true;

        outerSphere.rotation.y += dt * (0.35 + midEnergy * 0.5);
        outerSphere.rotation.x += dt * 0.18;

        const coreScale = 0.88 + bassKick * 0.42;
        innerCore.scale.setScalar(coreScale);
        innerCore.rotation.y -= dt * 0.6;

        for (let i = 0; i < eqBars.length; i++) {
          const bar = eqBars[i];
          const phase = (i / eqBars.length) * Math.PI * 4 + elapsed * 4;
          const hScale =
            0.45 +
            (i % 2 === 0 ? midEnergy : highSpark) * 2.2 +
            Math.abs(Math.sin(phase)) * bassKick * 1.1;
          bar.scale.y = hScale;
        }
        sphereGroup.rotation.y += dt * 0.22;
      } else if (ringsGroup.visible) {
        ringMatPrimary.color.copy(currentPrimary);
        ringMatPrimary.emissive.copy(currentPrimary);
        ringMatPrimary.emissiveIntensity = 0.35 + bloom * 0.55 + bassKick * 0.45;

        ringMatSecondary.color.copy(currentSecondary);
        ringMatSecondary.emissive.copy(currentSecondary);
        ringMatSecondary.emissiveIntensity = 0.35 + bloom * 0.55 + highSpark * 0.55;

        for (let i = 0; i < gyroRings.length; i++) {
          const ring = gyroRings[i];
          const dir = i % 2 === 0 ? 1 : -1;
          ring.rotation.x += dt * dir * (0.35 + i * 0.1 + midEnergy * 0.65);
          ring.rotation.y += dt * -dir * (0.28 + i * 0.08 + highSpark * 0.5);
          const s = 1 + bassKick * (0.18 - i * 0.02);
          ring.scale.setScalar(Math.max(0.85, s));
        }

        for (let i = 0; i < crystals.length; i++) {
          const c = crystals[i];
          const angle = (i / crystals.length) * Math.PI * 2 + elapsed * 0.65;
          const rad = 4.5 + Math.sin(elapsed * 2 + i) * (0.35 + bassKick * 0.6);
          c.position.set(
            Math.cos(angle) * rad,
            Math.sin(elapsed * 1.8 + i * 0.9) * (1.2 + midEnergy * 0.8),
            Math.sin(angle) * rad
          );
          c.rotation.x += dt * 1.4;
          c.rotation.y += dt * 1.8;
          c.scale.setScalar(0.85 + highSpark * 0.75);
        }
      } else if (tunnelGroup.visible) {
        portalMatA.color.copy(currentPrimary);
        portalMatB.color.copy(currentSecondary);
        portalMatA.opacity = Math.min(1, 0.55 + bloom * 0.3 + bassKick * 0.2);
        portalMatB.opacity = Math.min(1, 0.5 + bloom * 0.3 + highSpark * 0.25);

        const tunnelSpan = portalCount * 2.1;
        const forwardStep = dt * (5.5 + bassKick * 8.5) * speed;
        for (let i = 0; i < portalFrames.length; i++) {
          const frame = portalFrames[i];
          frame.position.z += forwardStep;
          if (frame.position.z > 6.5) {
            frame.position.z -= tunnelSpan;
          }
          frame.rotation.z += dt * (i % 2 === 0 ? 0.45 : -0.45) * (1 + midEnergy);
          const pulse = 1 + bassKick * 0.22 + Math.sin(elapsed * 3 + i * 0.5) * 0.06;
          frame.scale.setScalar(pulse);
        }
      }

      /* ======================================================================
         CAMERA TRAJECTORY MODES (orbit, pulse, flythrough, kaleidoscope)
         ====================================================================== */
      if (vis.cameraMode === 'orbit') {
        const orbitAngle = elapsed * 0.38;
        const radius = 8.6 - bassKick * 0.7;
        camTargetPos.set(
          Math.sin(orbitAngle) * radius,
          2.2 + Math.sin(elapsed * 0.5) * 1.2,
          Math.cos(orbitAngle) * radius
        );
        lookTarget.set(0, 0, 0);
        camRoll += (0 - camRoll) * 0.08;
      } else if (vis.cameraMode === 'pulse') {
        const zDist = 8.4 - bassKick * 2.1;
        camTargetPos.set(
          Math.sin(elapsed * 0.7) * 1.4,
          1.4 + midEnergy * 0.9,
          Math.max(4.2, zDist)
        );
        lookTarget.set(0, 0, 0);
        camRoll += (Math.sin(elapsed * 1.5) * 0.06 * bassKick - camRoll) * 0.12;
      } else if (vis.cameraMode === 'flythrough') {
        camTargetPos.set(
          Math.sin(elapsed * 0.55) * 2.1,
          1.35 + Math.cos(elapsed * 0.45) * 0.65,
          6.8 - bassKick * 0.9
        );
        lookTarget.set(Math.sin(elapsed * 0.35) * 0.8, 0.2, -8);
        camRoll += (Math.sin(elapsed * 0.55) * -0.14 - camRoll) * 0.08;
      } else {
        // kaleidoscope
        camTargetPos.set(
          Math.sin(elapsed * 0.3) * 1.2,
          Math.cos(elapsed * 0.3) * 1.2,
          7.4 - bassKick * 1.3
        );
        lookTarget.set(0, 0, -4);
        camRoll += dt * (0.42 + highSpark * 0.65);
      }

      camera.position.lerp(camTargetPos, 0.08);
      camera.up.set(Math.sin(camRoll), Math.cos(camRoll), 0);
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    /* ========================================================================
       DETERMINISTIC GPU & WEBGL TEARDOWN ON UNMOUNT / INSTRUMENT SWITCH
       ======================================================================== */
    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) m.dispose();
          } else {
            obj.material?.dispose();
          }
        }
      });
      scene.clear();

      try {
        renderer.dispose();
      } catch {
        // Ignore if context was already lost
      }

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="vs-stage-wrap absolute inset-0 w-full h-full overflow-hidden"
    >
      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center font-studio-mono text-xs text-gray-400">
          3D WebGL stage is unavailable on this device — audio synthesizer remains active.
        </div>
      )}
    </div>
  );
};

export default Stage3D;
