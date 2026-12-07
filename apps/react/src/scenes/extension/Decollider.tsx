import type { DecolliderExtension } from '@pmndrs/klipp';
import { Extension, Klipp, KlippControls, MeshObstacles } from '@pmndrs/klipp/react';
import type { MeshObstaclesThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { folder, useControls } from 'leva';
import { useRef, useState } from 'react';
import { PlaneGeometry, type Mesh } from 'three';

import { CanvasOverlay } from '../../scene/CanvasOverlay';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';
import { SpinningSubject } from '../../scene/SpinningSubject';

const size = 50;
const loop = 5;
const rocks: [x: number, z: number, width: number, height: number][] = [
  [0, 0, 3.5, 2.4],
  [-11, -3, 4.5, 2.8],
  [6, 10, 4, 2.5],
];
const walls: [x: number, z: number, length: number, rotation: number][] = [
  [0, -11, 16, 0],
  [11, 2, 12, Math.PI / 2],
  [-8, 8, 10, -Math.PI / 4],
];
const wallTop = 6;

const height = (x: number, z: number) =>
  0.05 + 1.2 * (1 + Math.sin(x * 0.25) * Math.cos(z * 0.22)) + 0.4 * (1 + Math.sin(x * 0.5 + z * 0.4));

function createTerrain(): PlaneGeometry {
  const geometry = new PlaneGeometry(size, size, 100, 100);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) position.setY(i, height(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  return geometry;
}

export function Decollider() {
  const subjectRef = useRef<Mesh>(null);
  const terrainRef = useRef<MeshObstaclesThree>(null);
  const decolliderRef = useRef<DecolliderExtension>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const walked = useRef(0);
  const [terrain] = useState(createTerrain);
  const settings = useControls('Decollider', {
    decollider: true,
    walk: true,
    cameraRadius: { value: 0.4, min: 0, max: 1, step: 0.05 },
    Decollision: folder({
      decollision: true,
      minimumDistanceFromTarget: { value: 0, min: 0, max: 3, step: 0.05 },
      damping: { value: 0.5, min: 0, max: 2, step: 0.05 },
      smoothingTime: { value: 0, min: 0, max: 2, step: 0.05 },
    }),
    TerrainResolution: folder({
      terrainResolution: true,
      maximumRaycast: { value: 10, min: 0, max: 20, step: 0.5 },
      terrainDamping: { value: 0.5, min: 0, max: 2, step: 0.05 },
    }),
  });

  useFrame((_, delta) => {
    const subject = subjectRef.current;
    if (!subject || !settings.walk) return;
    walked.current += delta * 0.25;
    const x = Math.sin(walked.current) * loop;
    const z = Math.cos(walked.current) * loop;
    subject.position.set(x, height(x, z) + 1.2, z);
  }, -1);

  useFrame(() => {
    const hud = hudRef.current;
    if (!hud) return;
    const state = decolliderRef.current?.state;
    hud.textContent = state
      ? `lifted: ${state.lift.toFixed(2)}  colliding: ${state.colliding ? 'yes' : 'no'}  pushed in: ${state.displacement.toFixed(2)}`
      : 'decollider off';
  });

  return (
    <>
      <SpinningSubject ref={subjectRef} position={[0, height(0, loop) + 1.2, loop]} />

      <Klipp>
        <MeshObstacles ref={terrainRef} register={false} autoUpdate={false}>
          <mesh geometry={terrain}>
            <meshStandardMaterial color="#7d9a6b" flatShading />
          </mesh>
        </MeshObstacles>
        <MeshObstacles autoUpdate={false}>
          {rocks.map(([x, z, width, tall]) => (
            <mesh key={`${x},${z}`} position={[x, height(x, z) + tall * 0.15, z]} scale={[width, tall, width]}>
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial color="#8a8f9c" flatShading />
            </mesh>
          ))}
          {walls.map(([x, z, length, rotation]) => (
            <mesh key={`${x},${z}`} position={[x, (wallTop - 1) / 2, z]} rotation-y={rotation}>
              <boxGeometry args={[length, wallTop + 1, 0.6]} />
              <meshStandardMaterial color="#6d7383" />
            </mesh>
          ))}
        </MeshObstacles>

        <KlippControls
          name="decollider-demo"
          priority={10}
          target={subjectRef}
          distance={7}
          vertical={{ center: 5, range: [-30, 80] }}>
          {settings.decollider && (
            <Extension.Decollider
              ref={decolliderRef}
              terrain={terrainRef}
              cameraRadius={settings.cameraRadius}
              decollision={{
                enabled: settings.decollision,
                minimumDistanceFromTarget: settings.minimumDistanceFromTarget,
                damping: settings.damping,
                smoothingTime: settings.smoothingTime,
              }}
              terrainResolution={{
                enabled: settings.terrainResolution,
                maximumRaycast: settings.maximumRaycast,
                damping: settings.terrainDamping,
              }}
            />
          )}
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
