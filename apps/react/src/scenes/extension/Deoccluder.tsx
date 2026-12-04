import type { DeoccluderExtension } from '@pmndrs/klipp';
import { Extension, Klipp, KlippControls } from '@pmndrs/klipp/react';
import { MeshObstaclesThree, type KlippControlsThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { useControls } from 'leva';
import { useCallback, useRef, useState } from 'react';
import { Matrix4, type Group, type InstancedMesh, type Mesh } from 'three';

import { CanvasOverlay } from '../../scene/CanvasOverlay';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';
import { SpinningSubject } from '../../scene/SpinningSubject';

const stone = '#8a8f9c';
const darkStone = '#6d7383';
/** Half-widths of the loop the subject walks, along x and z. */
const loop = [5, 4];
const pillars = [-4, -2, 0, 2, 4];
const crates: [number, number, number][] = [
  [-8, 0.5, -1.2],
  [-8, 0.5, 0],
  [-8, 1.5, -0.6],
  [-7.6, 0.5, 1.4],
  [-8.8, 0.5, 2.2],
  [-7.2, 0.5, -2.6],
];

/** Sets each crate's matrix once: the crates never move. */
function placeCrates(mesh: InstancedMesh | null) {
  if (!mesh) return;
  const matrix = new Matrix4();
  crates.forEach((position, i) => mesh.setMatrixAt(i, matrix.makeTranslation(...position)));
}

export function Deoccluder() {
  const subjectRef = useRef<Mesh>(null);
  const controlsRef = useRef<KlippControlsThree>(null);
  const deoccluderRef = useRef<DeoccluderExtension>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const walked = useRef(0);
  const [obstacles, setObstacles] = useState<MeshObstaclesThree | null>(null);
  const obstaclesRef = useCallback((group: Group | null) => {
    if (!group) return setObstacles(null);
    const created = new MeshObstaclesThree([group]);
    created.autoUpdate = false;
    setObstacles(created);
  }, []);
  const settings = useControls('Deoccluder', {
    deoccluder: true,
    walk: true,
    autoMove: false,
    cameraRadius: { value: 0.4, min: 0, max: 1, step: 0.05 },
    minimumDistanceFromTarget: { value: 0.2, min: 0, max: 3, step: 0.1 },
    minimumOcclusionTime: { value: 0, min: 0, max: 2, step: 0.05 },
    smoothingTime: { value: 0.5, min: 0, max: 2, step: 0.05 },
    dampingWhenOccluded: { value: 0.05, min: 0, max: 1, step: 0.05 },
    damping: { value: 0.4, min: 0, max: 2, step: 0.05 },
  });
  const { deoccluder, walk, autoMove, ...deoccluderSettings } = settings;

  useFrame((_, delta) => {
    const subject = subjectRef.current;
    if (!subject || !walk) return;
    walked.current += delta * 0.3;
    subject.position.set(Math.sin(walked.current) * loop[0], 1.2, Math.cos(walked.current) * loop[1]);
  }, -1);

  useFrame(() => {
    const hud = hudRef.current;
    const state = deoccluderRef.current?.state;
    const controls = controlsRef.current;
    if (!hud || !controls) return;
    const deoccluded = state
      ? `occluded: ${state.occluded ? 'yes' : 'no'}  moved in: ${state.displacement.toFixed(2)}`
      : 'deoccluder off';
    hud.textContent = `${deoccluded}  shot quality: ${controls.state.shotQuality.toFixed(2)}`;
  });

  return (
    <>
      <SpinningSubject ref={subjectRef} position={[0, 1.2, loop[1]]} />

      <group ref={obstaclesRef}>
        <mesh visible={false} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[60, 60]} />
        </mesh>
        {pillars.map((x) => (
          <mesh key={x} position={[x, 2, -6.5]}>
            <cylinderGeometry args={[0.35, 0.35, 4, 16]} />
            <meshStandardMaterial color={stone} />
          </mesh>
        ))}
        <mesh position={[0, 1.5, 7.5]}>
          <boxGeometry args={[6, 3, 0.3]} />
          <meshStandardMaterial color={darkStone} />
        </mesh>
        <mesh position={[7, 1.5, 6]} rotation={[0, Math.PI / 4, 0]}>
          <boxGeometry args={[4, 3, 0.3]} />
          <meshStandardMaterial color={darkStone} />
        </mesh>
        <mesh position={[9, 0.4, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[6, 0.8, 0.3]} />
          <meshStandardMaterial color={stone} />
        </mesh>
        <mesh position={[3.4, 1.5, 0]}>
          <boxGeometry args={[0.4, 3, 0.4]} />
          <meshStandardMaterial color={darkStone} />
        </mesh>
        <mesh position={[6.6, 1.5, 0]}>
          <boxGeometry args={[0.4, 3, 0.4]} />
          <meshStandardMaterial color={darkStone} />
        </mesh>
        <mesh position={[5, 3.2, 0]}>
          <boxGeometry args={[3.6, 0.4, 0.4]} />
          <meshStandardMaterial color={darkStone} />
        </mesh>
        <instancedMesh ref={placeCrates} args={[undefined, undefined, crates.length]}>
          <boxGeometry />
          <meshStandardMaterial color="#a0886a" />
        </instancedMesh>
      </group>

      <Klipp obstacles={obstacles}>
        <KlippControls
          ref={controlsRef}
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
