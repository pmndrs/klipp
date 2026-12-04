import { bench, group } from '@pmndrs/labs';
import { Vector3 } from 'three';

import * as cameraState from '../../src/core/cameraState';

import { HardLookAtAimThree } from '../../src/three/aim/HardLookAtAimThree';
import { FollowBodyThree } from '../../src/three/body/FollowBodyThree';
import { TargetRegistry } from '../../src/three/resolve/TargetRegistry';

import { makeNestedTarget } from '../targets';

/** Two cameras, each Follow + HardLookAt on the same target, with or without registry slots. */
function twoCamerasOnSharedTarget(depth: number, withRegistry: boolean) {
  const { object, step } = makeNestedTarget(depth);
  const registry = new TargetRegistry();
  const cameras = [new Vector3(0, 3, 8), new Vector3(5, 2, 0)].map((offset) => {
    const follow = new FollowBodyThree(object, { offset, damping: 0.5 });
    const look = new HardLookAtAimThree(object);
    if (withRegistry) follow.targetSlot = look.targetSlot = registry.acquire(object);
    return { follow, look, out: cameraState.create() };
  });
  return () => {
    step();
    if (withRegistry) registry.refresh();
    for (const { follow, look, out } of cameras) {
      follow.update(out, 0.016, false);
      look.update(out);
    }
    return cameras[0].out.position[0];
  };
}

group('Target reads, two cameras on one target @targets', () => {
  bench('depth 2, each stage resolves', function* () {
    yield twoCamerasOnSharedTarget(2, false);
  });

  bench('depth 2, registry slots', function* () {
    yield twoCamerasOnSharedTarget(2, true);
  });

  bench('depth 10, each stage resolves', function* () {
    yield twoCamerasOnSharedTarget(10, false);
  });

  bench('depth 10, registry slots', function* () {
    yield twoCamerasOnSharedTarget(10, true);
  });
});

/** One running camera among `count` registered targets, like the active camera of a scene whose others stand by. */
function oneReaderAmong(count: number) {
  const registry = new TargetRegistry();
  const targets = Array.from({ length: count }, () => makeNestedTarget(2));
  for (const { object } of targets) registry.acquire(object);
  const follow = new FollowBodyThree(targets[0].object, { offset: [0, 3, 8], damping: 0.5 });
  follow.targetSlot = registry.acquire(targets[0].object);
  const out = cameraState.create();
  return () => {
    for (const { step } of targets) step();
    registry.refresh();
    follow.update(out, 0.016, false);
    return out.position[0];
  };
}

group('Target reads, one reader among registered targets @targets', () => {
  bench('10 targets', function* () {
    yield oneReaderAmong(10);
  });

  bench('50 targets', function* () {
    yield oneReaderAmong(50);
  });
});
