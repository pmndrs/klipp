import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as klipp from '@pmndrs/klipp';
import { cameraState, follow, targetPose, tracker } from '@pmndrs/klipp';
import { createWorld, trait, type Trait } from 'koota';

import { Disabled, FollowCamera, FollowRunning, Follows, Shot, Pose, createScene } from './FollowCamera.ts';

const dt = 1 / 60;
const Lens = trait(klipp.lens.schema);

test('attaching and detaching FollowCamera starts and ends its run', () => {
  const { world, frame } = createScene();
  const camera = world.spawn(Shot(cameraState.create()), FollowCamera(follow.create()));
  assert.ok(camera.has(FollowRunning));
  for (const key of ['phase', 'source', 'primed']) assert.equal(Object.hasOwn(camera.get(FollowCamera)!, key), false);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  const target = world.spawn(Pose(targetPose.create()));
  camera.add(Follows(target));
  frame(dt);
  assert.ok(world.query(FollowRunning).has(camera));
  camera.remove(FollowCamera);
  assert.ok(!camera.has(FollowRunning));
  assert.equal(camera.targetFor(Follows), target);
  camera.add(FollowCamera(follow.create()));
  assert.ok(camera.has(FollowRunning));
  camera.destroy();
  assert.equal(world.query(FollowRunning).length, 0);
  world.destroy();
});

test('restoring a running plain record preserves damping and the original target binding', () => {
  const { world, frame } = createScene();
  const pose = targetPose.create();
  pose.hasRotation = true;
  const body = follow.create({ damping: 0.5, bindingMode: 'lockToTargetOnAssign' });
  const out = cameraState.create();
  for (const x of [0, 15, 30]) {
    pose.position[0] = x;
    follow.update(out, body, pose, dt);
  }
  pose.rotation = [0, 1, 0, 0];
  const packet = JSON.parse(JSON.stringify({ pose, body, out }));
  const target = world.spawn(Pose(packet.pose));
  const camera = world.spawn(Shot(packet.out), FollowCamera(packet.body), Follows(target));
  assert.deepEqual(camera.get(FollowCamera), body);
  for (let i = 0; i < 30; i++) {
    frame(dt);
    follow.update(out, body, pose, dt);
    assert.deepEqual(camera.get(Shot), out);
    assert.deepEqual(camera.get(FollowCamera), body);
  }
  world.destroy();
});

test('last start wins even when deferred and the original shot mutates', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn();
  const camera = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create({ damping: 0.4 })),
    Follows(target),
  );
  const start = cameraState.create();
  world.defer(() => {
    start.position[0] = 20;
    follow.start(bodies.get(camera), start);
    start.position[0] = 40;
    follow.start(bodies.get(camera), start);
    start.position[0] = 90;
  });
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  assert.deepEqual(camera.get(FollowCamera)!.initialPosition, [40, 0, 0]);
  frame(dt);
  frame(dt);
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  target.add(Pose(targetPose.create()));
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.ok(!camera.get(FollowCamera)!.hasInitialPosition);
  const x = camera.get(Shot)!.position[0];
  assert.ok(x < 40 && x > 39);
  frame(dt);
  assert.ok(camera.get(Shot)!.position[0] < x);
  follow.start(bodies.get(camera), start);
  follow.stop(bodies.get(camera));
  assert.ok(camera.has(FollowRunning));
  assert.ok(!camera.get(FollowCamera)!.hasInitialPosition);
  frame(dt);
  assert.equal(camera.get(Shot)!.position[0], 0);
  world.destroy();
});

test('restart clears history before a pose exists, retains settings and tracker storage', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create({ damping: 0.6, bindingMode: 'lockToTargetOnAssign' })),
    Follows(target),
  );
  frame(dt);
  const mem = camera.get(FollowCamera)!.tracker;
  assert.equal(mem.assigned, true);
  target.remove(Pose);
  follow.stop(bodies.get(camera));
  assert.equal(camera.get(FollowCamera)!.tracker, mem);
  assert.deepEqual(mem, tracker.createState());
  assert.equal(camera.get(FollowCamera)!.damping, 0.6);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  world.destroy();
});

test('changing target preserves damping, losing a target preserves history and pending inheritance', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const other = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create({ damping: 0.4 })),
    Follows(target),
  );
  frame(dt);
  world.query(Pose).get(other).position[0] = 100;
  camera.add(Follows(other));
  frame(dt);
  const x = camera.get(Shot)!.position[0];
  assert.ok(x > 0 && x < 1);
  other.destroy();
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.equal(camera.get(Shot)!.hasTarget, false);
  follow.start(bodies.get(camera), { position: [20, 0, 10] });
  frame(dt);
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  camera.add(Follows(target));
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.ok(camera.get(Shot)!.position[0] > 19);
  world.destroy();
});

test('replacing the exclusive target recaptures only that camera’s binding', () => {
  const { world, frame } = createScene();
  const player = world.spawn(Pose(targetPose.create()));
  const other = world.spawn(Pose(targetPose.create()));
  const pose = world.query(Pose).get(other);
  pose.hasRotation = true;
  pose.rotation = [0, 1, 0, 0];
  const a = world.spawn(
    Shot(cameraState.create()),
    Follows(player),
    FollowCamera(follow.create({ bindingMode: 'lockToTargetOnAssign' })),
  );
  const b = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create({ bindingMode: 'lockToTargetOnAssign' })),
    Follows(player),
  );
  frame(dt);
  assert.equal(a.get(Shot)!.position[2], 10);
  world.defer(() => a.add(Follows(other)));
  assert.equal(a.targetFor(Follows), other);
  assert.equal(b.targetFor(Follows), player);
  assert.ok(!a.get(FollowCamera)!.tracker.assigned);
  assert.ok(b.get(FollowCamera)!.tracker.assigned);
  frame(dt);
  assert.equal(a.get(Shot)!.position[2], -10);
  assert.equal(b.get(Shot)!.position[2], 10);
  world.destroy();
});

test('class, standalone and live rows agree across missing inputs, repeated starts and a stop', () => {
  const { world, bodies, poses, frame } = createScene();
  const camera = world.spawn(Shot(cameraState.create()), FollowCamera(follow.create({ damping: 0.4 })));
  const target = world.spawn(Pose(targetPose.create()));
  const body = follow.create({ damping: 0.4 });
  const out = cameraState.create();
  const classBody = new klipp.FollowBody<klipp.TargetPose | null>(null, { damping: 0.4 });
  const classShot = cameraState.create();
  camera.add(Follows(target));
  for (let i = 0; i < 120; i++) {
    if (i === 4 || i === 24) target.remove(Pose);
    if (i === 13 || i === 29) target.add(Pose(targetPose.create()));
    if (i === 43) camera.remove(Follows(target));
    if (i === 49) camera.add(Follows(target));
    const pose = camera.targetFor(Follows) === target && poses.has(target) ? poses.get(target) : null;
    if (pose) pose.position[0] = i;
    classBody.target = pose;
    if (i === 5 || i === 7 || i === 26 || i === 50 || i === 70) {
      const source = cameraState.create();
      source.position[0] = i * 3;
      if (i === 70) {
        follow.stop(bodies.get(camera));
        follow.stop(body);
        classBody.stop();
      } else {
        follow.start(bodies.get(camera), source);
        follow.start(body, source);
        classBody.start(source);
      }
      source.position[0] = -10000;
    }
    out.hasTarget = false;
    classShot.hasTarget = false;
    const step = i === 13 ? 0 : dt;
    follow.update(out, body, pose, step);
    classBody.update(classShot, step);
    frame(step);
    if (i === 13) assert.equal(out.position[0], 21);
    assert.deepEqual(camera.get(Shot), out);
    assert.deepEqual(classShot, out);
    assert.deepEqual(camera.get(FollowCamera), body);
    if (!pose) assert.equal(out.hasTarget, false);
  }
  world.destroy();
});

test('deferred removal and re-addition starts a fresh run, keeping the target', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(Shot(cameraState.create()), FollowCamera(follow.create()), Follows(target));
  frame(dt);
  follow.start(bodies.get(camera), { position: [20, 0, 10] });
  world.defer(() => {
    camera.remove(FollowCamera);
    camera.add(FollowCamera(follow.create({ damping: 0.4 })));
  });
  assert.ok(camera.has(FollowRunning));
  assert.equal(camera.targetFor(Follows), target);
  assert.ok(!camera.get(FollowCamera)!.hasInitialPosition);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.equal(camera.get(Shot)!.position[0], 0);
  world.destroy();
});

test('Disabled removes a camera from selection and simulation, and restarts only a running piece once', () => {
  const { world, frame, eligible } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create({ damping: 0.4 })),
    Follows(target),
  );
  const second = world.spawn(Shot(cameraState.create()), FollowCamera(follow.create()), Follows(target));
  frame(dt);
  world.query(Pose).get(target).position[0] = 20;
  frame(dt);
  const shot = structuredClone(camera.get(Shot)!);
  let ends = 0;
  world.onRemove(FollowRunning, () => ends++);
  camera.add(Disabled);
  assert.ok(!eligible.has(camera));
  assert.ok(eligible.has(second));
  assert.ok(!camera.has(FollowRunning));
  world.query(Pose).get(target).position[0] = 50;
  frame(dt);
  frame(dt);
  frame(dt);
  assert.equal(ends, 1);
  assert.deepEqual(camera.get(Shot), shot);
  assert.equal(second.get(Shot)!.position[0], 50);
  assert.equal(camera.targetFor(Follows), target);
  camera.remove(Disabled);
  assert.ok(eligible.has(camera));
  frame(dt);
  assert.equal(camera.get(Shot)!.position[0], 50);
  assert.ok(camera.has(FollowRunning));
  assert.equal(camera.get(FollowCamera)!.damping, 0.4);
  world.destroy();
});

test('born disabled can receive inheritance before the first update', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(
    Shot(cameraState.create()),
    Disabled,
    FollowCamera(follow.create({ damping: 0.4 })),
    Follows(target),
  );
  assert.ok(!camera.has(FollowRunning));
  follow.start(bodies.get(camera), { position: [40, 0, 10] });
  frame(dt);
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  assert.equal(camera.get(Shot)!.position[0], 0);
  camera.remove(Disabled);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.ok(camera.get(Shot)!.position[0] > 39);
  world.destroy();
});

for (const first of [true, false])
  test(
    'deferred ' +
      (first ? 'disable then inherit' : 'inherit then disable') +
      ' keeps the starting position through a missing pose',
    () => {
      const { world, bodies, frame } = createScene();
      const target = world.spawn(Pose(targetPose.create()));
      const camera = world.spawn(
        Shot(cameraState.create()),
        FollowCamera(follow.create({ damping: 0.4 })),
        Follows(target),
      );
      frame(dt);
      world.defer(() => {
        if (first) camera.add(Disabled);
        follow.start(bodies.get(camera), { position: [40, 0, 10] });
        if (!first) camera.add(Disabled);
      });
      assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
      frame(dt);
      target.remove(Pose);
      camera.remove(Disabled);
      frame(dt);
      assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
      target.add(Pose(targetPose.create()));
      frame(dt);
      const x = camera.get(Shot)!.position[0];
      assert.ok(camera.has(FollowRunning));
      assert.ok(x > 39 && x < 40);
      frame(dt);
      assert.ok(camera.get(Shot)!.position[0] < x);
      world.destroy();
    },
  );

test('one deferred batch does not restart a camera whose disable was cancelled', () => {
  const { world, frame } = createScene();
  const camera = world.spawn(
    Shot(cameraState.create()),
    FollowCamera(follow.create()),
    Follows(world.spawn(Pose(targetPose.create()))),
  );
  frame(dt);
  let ends = 0;
  world.onRemove(FollowRunning, () => ends++);
  world.defer(() => {
    camera.add(Disabled);
    camera.remove(Disabled);
  });
  assert.equal(ends, 0);
  assert.ok(camera.has(FollowRunning));
  world.destroy();
});

test('disabled unrelated entities never start a run, removed pieces stay removed', () => {
  const { world, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const camera = world.spawn(Shot(cameraState.create()), FollowCamera(follow.create()), Follows(target));
  frame(dt);
  world.defer(() => {
    target.add(Disabled);
    camera.add(Disabled);
    camera.remove(FollowCamera);
  });
  assert.ok(!target.has(FollowRunning));
  assert.ok(!camera.has(FollowRunning));
  world.destroy();
});

test('disable a group at once and keep the inherited start of just one member', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose(targetPose.create()));
  const cams = Array.from({ length: 10 }, () =>
    world.spawn(Shot(cameraState.create()), FollowCamera(follow.create()), Follows(target)),
  );
  frame(dt);
  world.defer(() => {
    for (const e of cams) e.add(Disabled);
    follow.start(bodies.get(cams[2]), { position: [100, 0, 0] });
  });
  assert.deepEqual(
    cams.filter((c) => c.get(FollowCamera)!.hasInitialPosition),
    [cams[2]],
  );
  assert.equal(world.query(FollowRunning).length, 0);
  world.destroy();
});

test('the schema supplies scalar defaults and keeps live vectors in their own column', () => {
  const world = createWorld();
  const { bindingMode, ...data } = follow.create({ damping: { into: 0.2, from: 0.6 } });
  const camera = world.spawn(FollowCamera(data));
  const bodies = world.query(FollowCamera);
  const [[columns]] = bodies.tables();
  assert.deepEqual(Object.keys(columns), Object.keys(follow.create()));
  assert.equal(columns.bindingMode[0], bindingMode);
  assert.equal(columns.offset[0], data.offset);
  assert.equal(columns.tracker[0], data.tracker);
  const body = bodies.get(camera);
  body.offset[1] = 9;
  assert.equal(camera.get(FollowCamera)!.offset[1], 9);
  assert.deepEqual(body.damping, data.damping);
  world.destroy();
});

test('changing a camera offset or tracker leaves other cameras and future rows alone', () => {
  const world = createWorld();
  const a = world.spawn(FollowCamera(follow.create())).get(FollowCamera)!;
  const b = world.spawn(FollowCamera(follow.create())).get(FollowCamera)!;
  a.offset[0] = 7;
  a.tracker.trackedPoint[0] = 11;
  assert.deepEqual(b, follow.create());
  assert.equal(b.offset[0], 0);
  assert.equal(b.tracker.trackedPoint[0], 0);
  world.destroy();
});

test('Koota stores shots and poses in columns and writes through live rows', () => {
  const { world, poses } = createScene();
  const first = world.spawn(Shot(cameraState.create()), Pose(targetPose.create()));
  const other = world.spawn(Shot(cameraState.create()), Pose(targetPose.create()));
  const shots = world.query(Shot);
  const [[shotColumns]] = shots.tables();
  const [[poseColumns]] = poses.tables();
  assert.deepEqual(Object.keys(shotColumns), Object.keys(cameraState.create()));
  assert.deepEqual(Object.keys(poseColumns), Object.keys(targetPose.create()));
  poses.get(first).hasRotation = true;
  poses.get(first).extent.size[0] = 8;
  shots.get(first).fov = 37;
  shots.get(first).position[0] = 3;
  assert.equal(first.get(Pose)!.hasRotation, true);
  assert.equal(first.get(Shot)!.fov, 37);
  assert.deepEqual(other.get(Pose), targetPose.create());
  assert.deepEqual(other.get(Shot), cameraState.create());
  world.destroy();
});

test('Koota instantiates each record schema with the standalone defaults', () => {
  type StoreName = {
    [K in keyof typeof klipp]: (typeof klipp)[K] extends { schema: object; create: unknown } ? K : never;
  }[keyof typeof klipp];
  const stores: Record<StoreName, [Trait, () => object]> = {
    basicMultiChannelPerlin: [trait(klipp.basicMultiChannelPerlin.schema), klipp.basicMultiChannelPerlin.create],
    blend: [trait(klipp.blend.schema), klipp.blend.create],
    cameraOffset: [trait(klipp.cameraOffset.schema), klipp.cameraOffset.create],
    cameraState: [Shot, klipp.cameraState.create],
    confiner: [trait(klipp.confiner.schema), klipp.confiner.create],
    consumedInput: [trait(klipp.consumedInput.schema), klipp.consumedInput.create],
    decollider: [trait(klipp.decollider.schema), klipp.decollider.create],
    deoccluder: [trait(klipp.deoccluder.schema), klipp.deoccluder.create],
    follow: [FollowCamera, klipp.follow.create],
    followZoom: [trait(klipp.followZoom.schema), klipp.followZoom.create],
    groupFraming: [trait(klipp.groupFraming.schema), klipp.groupFraming.create],
    hardLockToTarget: [trait(klipp.hardLockToTarget.schema), klipp.hardLockToTarget.create],
    hardLookAt: [trait(klipp.hardLookAt.schema), klipp.hardLookAt.create],
    impulseListener: [trait(klipp.impulseListener.schema), klipp.impulseListener.create],
    inputAxis: [trait(klipp.inputAxis.schema), klipp.inputAxis.create],
    lens: [Lens, klipp.lens.create],
    orbitFollow: [trait(klipp.orbitFollow.schema), klipp.orbitFollow.create],
    panTilt: [trait(klipp.panTilt.schema), klipp.panTilt.create],
    positionComposer: [trait(klipp.positionComposer.schema), klipp.positionComposer.create],
    predictor: [trait(klipp.predictor.schema), klipp.predictor.create],
    recomposer: [trait(klipp.recomposer.schema), klipp.recomposer.create],
    rotateWithFollowTarget: [trait(klipp.rotateWithFollowTarget.schema), klipp.rotateWithFollowTarget.create],
    rotationComposer: [trait(klipp.rotationComposer.schema), klipp.rotationComposer.create],
    shotQualityEvaluator: [trait(klipp.shotQualityEvaluator.schema), klipp.shotQualityEvaluator.create],
    spline: [trait(klipp.spline.schema), klipp.spline.create],
    splineDolly: [trait(klipp.splineDolly.schema), klipp.splineDolly.create],
    splineDollyLookAtTargets: [trait(klipp.splineDollyLookAtTargets.schema), klipp.splineDollyLookAtTargets.create],
    splineRoll: [trait(klipp.splineRoll.schema), klipp.splineRoll.create],
    targetExtent: [trait(klipp.targetExtent.schema), klipp.targetExtent.create],
    targetPose: [Pose, klipp.targetPose.create],
  };
  // Records with no `create()`: each schema is named after the factory it pairs with.
  const halves: [Trait, () => object][] = [
    [trait(klipp.clearShot.stateSchema), klipp.clearShot.createState],
    [trait(klipp.controls.paramsSchema), klipp.controls.createParams],
    [trait(klipp.damping.stateSchema), klipp.damping.createState],
    [trait(klipp.mixing.stateSchema), klipp.mixing.createState],
    [trait(klipp.sequencer.stateSchema), klipp.sequencer.createState],
    [trait(klipp.threeRing.stateSchema), klipp.threeRing.createState],
    [trait(klipp.tracker.stateSchema), klipp.tracker.createState],
  ];

  const world = createWorld();
  for (const [name, [Component, create]] of [...Object.entries(stores), ...halves.entries()]) {
    const entity = world.spawn(Component(create()));
    assert.deepEqual(entity.get(Component), create(), String(name));
  }
  world.destroy();
});

test('a live row writes scalar history and resets only the selected camera', () => {
  const world = createWorld();
  const a = world.spawn(Shot(cameraState.create()), Lens(klipp.lens.create({ fov: 45, fovDamping: 0.5 })));
  const b = world.spawn(Shot(cameraState.create()), Lens(klipp.lens.create({ fov: 60, fovDamping: 0.5 })));
  world.query(Shot, Lens).each((shot, lens) => {
    klipp.lens.start(lens, { fov: 30 });
    klipp.lens.update(shot, lens, dt);
  });
  const lenses = world.query(Lens);
  const before = b.get(Lens)!.currentFov;
  assert.ok(before > 30 && before < 60);
  assert.equal(a.get(Lens)!.currentFov, a.get(Shot)!.fov);
  klipp.lens.stop(lenses.get(a));
  assert.equal(a.get(Lens)!.currentFov, 0);
  assert.equal(a.get(Lens)!.fov, 45);
  assert.equal(b.get(Lens)!.currentFov, before);
  world.destroy();
});
