import { BlendCurves, type ClearShot as ClearShotCore } from '@pmndrs/klipp';
import { Aim, Body, ClearShot as Coverage, Extension, Klipp, MeshObstacles, VirtualCamera } from '@pmndrs/klipp/react';
import type { VirtualCameraThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { useControls } from 'leva';
import { useRef } from 'react';
import type { Group } from 'three';

import { CanvasOverlay } from '../../scene/CanvasOverlay';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';

import { Car, Pylons, Road } from './RaceTrack';
import { edgeAt, lapLength, placeOnTrack, roadHalfWidth, yaw } from './track';

const cameraCount = 8;
/** How far from the middle of the road the cameras stand, on either side in turn. */
const cameraSide = 12;

const cameras = Array.from({ length: cameraCount }, (_, i) => {
  const distance = (i / cameraCount) * lapLength;
  const side = i % 2 === 0 ? cameraSide : -cameraSide;
  const [x, , z] = edgeAt(distance, side);
  return { name: `camera ${i + 1}`, distance, side, position: [x, 4, z] as [number, number, number] };
});

/** A billboard between the road and cameras 2, 5 and 7, which hides the car from them as it goes by. */
const billboards = [1, 4, 6].map((i) => {
  const { distance, side } = cameras[i];
  const [x, , z] = edgeAt(distance, Math.sign(side) * (roadHalfWidth + 2.5));
  return { position: [x, 1.5, z] as [number, number, number], rotation: yaw() };
});

function Billboards() {
  return billboards.map(({ position, rotation }, i) => (
    <mesh key={i} position={position} rotation={[0, rotation, 0]}>
      <boxGeometry args={[0.4, 3, 14]} />
      <meshStandardMaterial color="#5a6ee0" />
    </mesh>
  ));
}

export function ClearShot() {
  const car = useRef<Group>(null);
  const center = useRef<Group>(null);
  const group = useRef<ClearShotCore>(null);
  const shots = useRef<Record<string, VirtualCameraThree | null>>({});
  const hudRef = useRef<HTMLDivElement>(null);
  const distance = useRef(0);
  const { speed, showBillboards, followZoom, blendTime, ...timing } = useControls('ClearShot', {
    speed: { value: 18, min: 0, max: 40, step: 0.5 },
    showBillboards: { value: true, label: 'billboards' },
    followZoom: { value: true, label: 'follow zoom' },
    activateAfter: { value: 0.2, min: 0, max: 2, step: 0.05 },
    minDuration: { value: 1, min: 0, max: 5, step: 0.1 },
    blendTime: { value: 0, min: 0, max: 2, step: 0.1 },
  });

  // Priority -1 moves the car before <Klipp> updates, so the cameras see where it is this frame.
  useFrame((_, delta) => {
    if (!car.current) return;
    distance.current += speed * delta;
    placeOnTrack(car.current, distance.current);
  }, -1);

  useFrame(() => {
    const hud = hudRef.current;
    const children = group.current?.children;
    if (!hud || !children) return;
    hud.textContent = cameras
      .map(({ name }) => {
        const quality = shots.current[name]?.state.shotQuality ?? 0;
        return `${children.isActive(name) ? '▶' : '  '} ${name}  ${quality.toFixed(2)}`;
      })
      .join('\n');
  });

  return (
    <>
      <Road />
      <Pylons />
      <Car body={car}>
        <group ref={center} position={[0, 0.8, 0]} />
      </Car>

      <Klipp>
        {showBillboards && (
          <MeshObstacles autoUpdate={false}>
            <Billboards />
          </MeshObstacles>
        )}

        <Coverage
          ref={group}
          name="coverage"
          defaultBlend={{ curve: BlendCurves.easeInOut, time: blendTime }}
          {...timing}>
          {cameras.map(({ name, position }) => (
            <VirtualCamera
              key={name}
              name={name}
              ref={(camera) => {
                shots.current[name] = camera;
              }}>
              <Body.HardLockToTarget target={position} />
              <Aim.HardLookAt target={center} />
              {followZoom && <Extension.FollowZoom target={center} width={10} fovRange={[5, 60]} damping={0.3} />}
              <Extension.ShotQualityEvaluator optimalDistance={15} nearLimit={5} farLimit={45} maxQualityBoost={0.5} />
              <SpectatorFrustum />
            </VirtualCamera>
          ))}
        </Coverage>
      </Klipp>

      <CanvasOverlay>
        <div ref={hudRef} className="pan-tilt-hud" />
      </CanvasOverlay>
    </>
  );
}
