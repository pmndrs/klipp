import type { MixingCamera as MixingCameraCore } from '@pmndrs/klipp';
import { Aim, Body, Extension, Klipp, MixingCamera, Noise, VirtualCamera } from '@pmndrs/klipp/react';
import { useFrame } from '@react-three/fiber';
import { useControls } from 'leva';
import { useRef, useState, type RefObject } from 'react';
import type { Group } from 'three';

import { framingSize } from '../../scene/projection';
import { SpectatorFrustum } from '../../scene/SpectatorFrustum';

import { MixShares } from './MixShares';
import { Car, Pylons, Road } from './RaceTrack';
import { placeOnTrack } from './track';

const minSpeed = 4;
const maxSpeed = 30;
/** Above this speed the `shake` camera mixes in, and takes over from `fast` by `maxSpeed`. */
const shakeFromSpeed = 25;

const colors = { calm: '#21a9e0', fast: '#ff6b4a', shake: '#ffd23f' };

/** The low, close shot of `fast`, which `shake` adds its noise to. */
function FastShot({ car, ahead }: { car: RefObject<Group | null>; ahead: RefObject<Group | null> }) {
  return (
    <>
      <Body.Follow
        target={car}
        offset={[0, 1.3, 3]}
        bindingMode="lockToTargetWithWorldUp"
        damping={0.15}
        rotationDamping={0.25}
      />
      <Aim.HardLookAt target={ahead} />
      <Extension.Lens fov={90} orthographicSize={Math.hypot(0, 1.3, 3)} />
    </>
  );
}

export function MixingCameraSpeed() {
  const car = useRef<Group>(null);
  const ahead = useRef<Group>(null);
  const mix = useRef<MixingCameraCore>(null);
  const distance = useRef(0);
  const speed = useRef(minSpeed);
  const time = useRef(0);
  const [weights] = useState(() => ({ calm: 1, fast: 0, shake: 0 }));
  const controls = useControls('MixingCamera: Speed', {
    autoSpeed: true,
    speed: { value: 10, min: minSpeed, max: maxSpeed, step: 0.5 },
  });

  // Priority -1 moves the car before <Klipp> updates, so the cameras see where it is this frame.
  useFrame((_, delta) => {
    const body = car.current;
    const current = mix.current?.weights;
    if (!body || !current) return;
    if (controls.autoSpeed) time.current += delta;
    speed.current = controls.autoSpeed
      ? minSpeed + (maxSpeed - minSpeed) * (0.5 - 0.5 * Math.cos(time.current * 0.35))
      : controls.speed;
    distance.current += speed.current * delta;
    placeOnTrack(body, distance.current);

    const fast = (speed.current - minSpeed) / (maxSpeed - minSpeed);
    const shake = Math.max(0, (speed.current - shakeFromSpeed) / (maxSpeed - shakeFromSpeed));
    current.calm = 1 - fast;
    current.fast = fast * (1 - shake);
    current.shake = fast * shake;
  }, -1);

  return (
    <>
      <Road />
      <Pylons />
      <Car body={car}>
        <group ref={ahead} position={[0, 1, -6]} />
      </Car>

      <Klipp>
        <MixShares mix={mix} colors={colors} status={() => `speed: ${speed.current.toFixed(1)} m/s`} />

        <MixingCamera ref={mix} name="chase" weights={weights}>
          <VirtualCamera name="calm">
            <Body.Follow
              target={car}
              offset={[0, 3.5, 10]}
              bindingMode="lockToTargetWithWorldUp"
              damping={0.3}
              rotationDamping={0.4}
            />
            <Aim.HardLookAt target={car} />
            <Extension.Lens fov={50} orthographicSize={framingSize(Math.hypot(0, 3.5, 10))} />
            <SpectatorFrustum color={colors.calm} />
          </VirtualCamera>
          <VirtualCamera name="fast">
            <FastShot car={car} ahead={ahead} />
            <SpectatorFrustum color={colors.fast} />
          </VirtualCamera>
          <VirtualCamera name="shake">
            <FastShot car={car} ahead={ahead} />
            <Noise.BasicMultiChannelPerlin positionAmplitude={0.15} positionFrequency={5} />
            <SpectatorFrustum color={colors.shake} />
          </VirtualCamera>
        </MixingCamera>
      </Klipp>
    </>
  );
}
