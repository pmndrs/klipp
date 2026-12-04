import type { ShotQualityEvaluatorExtension } from '@pmndrs/klipp';
import { Aim, Body, Extension, Klipp, VirtualCamera } from '@pmndrs/klipp/react';
import { MeshObstaclesThree, type VirtualCameraThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { useControls } from 'leva';
import { useCallback, useRef, useState } from 'react';
import { Vector3, type Group, type Mesh } from 'three';

import { CanvasOverlay } from '../../scene/CanvasOverlay';
import { framingSize, useOrthographicSize } from '../../scene/projection';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';
import { SpinningSubject } from '../../scene/SpinningSubject';

const tripod: [number, number, number] = [0, 3, 14];
/** Half-widths of the loop the subject walks, along x and z, and how far back its center is. */
const loop = [7, 6, -2];
const pillars = [-4.5, -1.5, 1.5, 4.5];
const cameraPosition = new Vector3();

export function ShotQualityEvaluator() {
  const subjectRef = useRef<Mesh>(null);
  const cameraRef = useRef<VirtualCameraThree>(null);
  const evaluatorRef = useRef<ShotQualityEvaluatorExtension>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const walked = useRef(0);
  const [obstacles, setObstacles] = useState<MeshObstaclesThree | null>(null);
  const obstaclesRef = useCallback((group: Group | null) => {
    if (!group) return setObstacles(null);
    const created = new MeshObstaclesThree([group]);
    created.autoUpdate = false;
    setObstacles(created);
  }, []);
  const { walk, lookAway, ...settings } = useControls('ShotQualityEvaluator', {
    walk: true,
    lookAway: { value: 0, min: -60, max: 60, step: 1 },
    optimalDistance: { value: 12, min: 0, max: 30, step: 0.5 },
    nearLimit: { value: 5, min: 0, max: 30, step: 0.5 },
    farLimit: { value: 30, min: 0, max: 60, step: 0.5 },
    maxQualityBoost: { value: 0.2, min: 0, max: 1, step: 0.05 },
    cameraRadius: { value: 0, min: 0, max: 1, step: 0.05 },
    minimumDistanceFromTarget: { value: 0.2, min: 0, max: 3, step: 0.1 },
  });
  const orthographicSize = useOrthographicSize('ShotQualityEvaluator', framingSize(16));

  useFrame((_, delta) => {
    const subject = subjectRef.current;
    if (!subject || !walk) return;
    walked.current += delta * 0.3;
    subject.position.set(Math.sin(walked.current) * loop[0], 1.2, Math.cos(walked.current) * loop[1] + loop[2]);
  }, -1);

  useFrame(() => {
    const hud = hudRef.current;
    const subject = subjectRef.current;
    const camera = cameraRef.current;
    const judged = evaluatorRef.current?.state;
    if (!hud || !subject || !camera || !judged) return;
    const distance = cameraPosition.fromArray(camera.state.position).distanceTo(subject.position);
    hud.textContent = [
      `occluded ${judged.occluded ? 'yes' : 'no'}, off screen ${judged.offScreen ? 'yes' : 'no'}`,
      `distance: ${distance.toFixed(1)}`,
      `shot quality: ${camera.state.shotQuality.toFixed(2)}`,
    ].join('\n');
  });

  return (
    <>
      <SpinningSubject ref={subjectRef} position={[0, 1.2, loop[1] + loop[2]]} />

      <group ref={obstaclesRef}>
        {pillars.map((x) => (
          <mesh key={x} position={[x, 2, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 4, 16]} />
            <meshStandardMaterial color="#8a8f9c" />
          </mesh>
        ))}
      </group>

      <Klipp obstacles={obstacles}>
        <VirtualCamera ref={cameraRef} name="shot-quality-evaluator-demo" priority={10}>
          <Body.HardLockToTarget target={tripod} />
          <Aim.HardLookAt target={subjectRef} />
          <Extension.Recomposer pan={lookAway} />
          <Extension.ShotQualityEvaluator ref={evaluatorRef} {...settings} />
          <Extension.Lens orthographicSize={orthographicSize} />
          <SpectatorFrustum />
        </VirtualCamera>
      </Klipp>

      <CanvasOverlay>
        <div ref={hudRef} className="pan-tilt-hud" />
      </CanvasOverlay>
    </>
  );
}
