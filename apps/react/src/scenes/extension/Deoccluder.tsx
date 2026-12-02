import type { DeoccluderExtension } from '@pmndrs/klipp';
import { Extension, Klipp, KlippControls } from '@pmndrs/klipp/react';
import { MeshObstaclesThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { useControls } from 'leva';
import { useCallback, useRef, useState } from 'react';
import type { Group, Mesh } from 'three';

import { CanvasOverlay } from '../../scene/CanvasOverlay';
import { GroundClutter } from '../../scene/GroundClutter';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';
import { SpinningSubject } from '../../scene/SpinningSubject';

const pillars = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2 + 0.3);
const walls = [Math.PI * 0.55, Math.PI * 1.45];

export function Deoccluder() {
  const subjectRef = useRef<Mesh>(null);
  const deoccluderRef = useRef<DeoccluderExtension>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const [obstacles, setObstacles] = useState<MeshObstaclesThree | null>(null);
  const obstaclesRef = useCallback((group: Group | null) => setObstacles(group && new MeshObstaclesThree([group])), []);
  const settings = useControls('Deoccluder', {
    deoccluder: true,
    autoMove: true,
    cameraRadius: { value: 0.4, min: 0, max: 1, step: 0.05 },
    minimumDistanceFromTarget: { value: 0.3, min: 0, max: 3, step: 0.1 },
    minimumOcclusionTime: { value: 0, min: 0, max: 2, step: 0.05 },
    smoothingTime: { value: 0, min: 0, max: 2, step: 0.05 },
    dampingWhenOccluded: { value: 0.2, min: 0, max: 1, step: 0.05 },
    damping: { value: 0.4, min: 0, max: 2, step: 0.05 },
  });
  const { deoccluder, autoMove, ...deoccluderSettings } = settings;

  useFrame(() => {
    const hud = hudRef.current;
    const state = deoccluderRef.current?.state;
    if (!hud) return;
    hud.textContent = state
      ? `occluded: ${state.occluded ? 'yes' : 'no'}  moved in: ${state.displacement.toFixed(2)}`
      : 'deoccluder off';
  });

  return (
    <>
      <GroundClutter layout="standard" />
      <SpinningSubject ref={subjectRef} position={[0, 1.5, 0]} />

      <group ref={obstaclesRef}>
        {pillars.map((angle) => (
          <mesh key={angle} position={[Math.sin(angle) * 4.5, 2, Math.cos(angle) * 4.5]}>
            <cylinderGeometry args={[0.35, 0.35, 4, 16]} />
            <meshStandardMaterial color="#8a8f9c" />
          </mesh>
        ))}
        {walls.map((angle) => (
          <mesh key={angle} position={[Math.sin(angle) * 6.5, 1.5, Math.cos(angle) * 6.5]} rotation={[0, angle, 0]}>
            <boxGeometry args={[4, 3, 0.3]} />
            <meshStandardMaterial color="#6d7383" />
          </mesh>
        ))}
      </group>

      <Klipp obstacles={obstacles}>
        <KlippControls
          name="deoccluder-demo"
          priority={10}
          target={subjectRef}
          distance={9}
          vertical={{ center: 15 }}
          horizontal={{ autoMove: { enabled: autoMove, speed: 20 } }}>
          {deoccluder && <Extension.Deoccluder ref={deoccluderRef} {...deoccluderSettings} />}
          <SpectatorFrustum />
        </KlippControls>
      </Klipp>

      <CanvasOverlay>
        <div className="pan-tilt-hud">
          {'drag: orbit  wheel: zoom'}
          <div ref={hudRef} />
        </div>
      </CanvasOverlay>
    </>
  );
}
