import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as klipp from '@pmndrs/klipp';
import { cameraState, follow, tracker } from '@pmndrs/klipp';
import { createWorld, trait, type Trait } from 'koota';

import { Disabled, FollowCamera, FollowRunning, Follows, Shot, Pose, createScene } from './FollowCamera.ts';

const dt = 1 / 60;
const Lens = trait(klipp.lens.schema);

test('attaching and detaching FollowCamera starts and ends its run', () => {
  const { world, frame } = createScene();
  const camera = world.spawn(Shot, FollowCamera(follow.create()));
  assert.ok(camera.has(FollowRunning));
  for (const key of ['phase', 'source', 'primed']) assert.equal(Object.hasOwn(camera.get(FollowCamera)!, key), false);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  const target = world.spawn(Pose);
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

test('last start wins even when deferred and the original shot mutates', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn();
  const camera = world.spawn(Shot, FollowCamera(follow.create({ damping: 0.4 })), Follows(target));
  const start = cameraState.create();
  world.defer(() => {
    start.position[0] = 20;
    follow.activate(bodies.get(camera), start);
    start.position[0] = 40;
    follow.activate(bodies.get(camera), start);
    start.position[0] = 90;
  });
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  assert.deepEqual(camera.get(FollowCamera)!.initialPosition, [40, 0, 0]);
  frame(dt);
  frame(dt);
  assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
  target.add(Pose);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.ok(!camera.get(FollowCamera)!.hasInitialPosition);
  const x = camera.get(Shot)!.position[0];
  assert.ok(x < 40 && x > 39);
  frame(dt);
  assert.ok(camera.get(Shot)!.position[0] < x);
  follow.activate(bodies.get(camera), start);
  follow.activate(bodies.get(camera));
  assert.ok(camera.has(FollowRunning));
  assert.ok(!camera.get(FollowCamera)!.hasInitialPosition);
  frame(dt);
  assert.equal(camera.get(Shot)!.position[0], 0);
  world.destroy();
});

test('restart clears history before a pose exists, retains settings and tracker storage', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose);
  const camera = world.spawn(
    Shot,
    FollowCamera(follow.create({ damping: 0.6, bindingMode: 'lockToTargetOnAssign' })),
    Follows(target),
  );
  frame(dt);
  const mem = camera.get(FollowCamera)!.tracker;
  assert.equal(mem.assigned, true);
  target.remove(Pose);
  follow.activate(bodies.get(camera));
  assert.equal(camera.get(FollowCamera)!.tracker, mem);
  assert.deepEqual(mem, tracker.createState());
  assert.equal(camera.get(FollowCamera)!.damping, 0.6);
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  world.destroy();
});

test('changing target preserves damping, losing a target preserves history and pending inheritance', () => {
  const { world, bodies, frame } = createScene();
  const target = world.spawn(Pose);
  const other = world.spawn(Pose);
  const camera = world.spawn(Shot, FollowCamera(follow.create({ damping: 0.4 })), Follows(target));
  frame(dt);
  other.get(Pose)!.position[0] = 100;
  camera.add(Follows(other));
  frame(dt);
  const x = camera.get(Shot)!.position[0];
  assert.ok(x > 0 && x < 1);
  other.destroy();
  frame(dt);
  assert.ok(camera.has(FollowRunning));
  assert.equal(camera.get(Shot)!.hasTarget, false);
  follow.activate(bodies.get(camera), { position: [20, 0, 10] });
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
  const player = world.spawn(Pose);
  const other = world.spawn(Pose);
  const pose = other.get(Pose)!;
  pose.hasRotation = true;
  pose.rotation = [0, 1, 0, 0];
  const a = world.spawn(Shot, Follows(player), FollowCamera(follow.create({ bindingMode: 'lockToTargetOnAssign' })));
  const b = world.spawn(Shot, FollowCamera(follow.create({ bindingMode: 'lockToTargetOnAssign' })), Follows(player));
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

test('class, standalone and live rows agree across missing inputs and repeated starts', () => {
  const { world, bodies, frame } = createScene();
  const camera = world.spawn(Shot, FollowCamera(follow.create({ damping: 0.4 })));
  const target = world.spawn(Pose);
  const body = follow.create({ damping: 0.4 });
  const out = cameraState.create();
  const classBody = new klipp.FollowBody<klipp.TargetPose | null>(null, { damping: 0.4 });
  const classShot = cameraState.create();
  camera.add(Follows(target));
  for (let i = 0; i < 120; i++) {
    if (i === 4 || i === 24) target.remove(Pose);
    if (i === 13 || i === 29) target.add(Pose);
    if (i === 43) camera.remove(Follows(target));
    if (i === 49) camera.add(Follows(target));
    const pose = camera.targetFor(Follows)?.get(Pose) ?? null;
    if (pose) pose.position[0] = i;
    classBody.target = pose;
    if (i === 5 || i === 7 || i === 26 || i === 50 || i === 70) {
      const source = cameraState.create();
      source.position[0] = i * 3;
      const from = i === 70 ? undefined : source;
      follow.activate(bodies.get(camera), from);
      follow.activate(body, from);
      classBody.activate(from);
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
  const target = world.spawn(Pose);
  const camera = world.spawn(Shot, FollowCamera(follow.create()), Follows(target));
  frame(dt);
  follow.activate(bodies.get(camera), { position: [20, 0, 10] });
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
  const target = world.spawn(Pose);
  const camera = world.spawn(Shot, FollowCamera(follow.create({ damping: 0.4 })), Follows(target));
  const second = world.spawn(Shot, FollowCamera(follow.create()), Follows(target));
  frame(dt);
  target.get(Pose)!.position[0] = 20;
  frame(dt);
  const shot = structuredClone(camera.get(Shot)!);
  let ends = 0;
  world.onRemove(FollowRunning, () => ends++);
  camera.add(Disabled);
  assert.ok(!eligible.has(camera));
  assert.ok(eligible.has(second));
  assert.ok(!camera.has(FollowRunning));
  target.get(Pose)!.position[0] = 50;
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
  const target = world.spawn(Pose);
  const camera = world.spawn(Shot, Disabled, FollowCamera(follow.create({ damping: 0.4 })), Follows(target));
  assert.ok(!camera.has(FollowRunning));
  follow.activate(bodies.get(camera), { position: [40, 0, 10] });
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
    'deferred ' + (first ? 'disable then inherit' : 'inherit then disable') + ' retains source through a missing pose',
    () => {
      const { world, bodies, frame } = createScene();
      const target = world.spawn(Pose);
      const camera = world.spawn(Shot, FollowCamera(follow.create({ damping: 0.4 })), Follows(target));
      frame(dt);
      world.defer(() => {
        if (first) camera.add(Disabled);
        follow.activate(bodies.get(camera), { position: [40, 0, 10] });
        if (!first) camera.add(Disabled);
      });
      assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
      frame(dt);
      target.remove(Pose);
      camera.remove(Disabled);
      frame(dt);
      assert.ok(camera.get(FollowCamera)!.hasInitialPosition);
      target.add(Pose);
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
  const camera = world.spawn(Shot, FollowCamera(follow.create()), Follows(world.spawn(Pose)));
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
  const target = world.spawn(Pose);
  const camera = world.spawn(Shot, FollowCamera(follow.create()), Follows(target));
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
  const target = world.spawn(Pose);
  const cams = Array.from({ length: 10 }, () => world.spawn(Shot, FollowCamera(follow.create()), Follows(target)));
  frame(dt);
  world.defer(() => {
    for (const e of cams) e.add(Disabled);
    follow.activate(bodies.get(cams[2]), { position: [100, 0, 0] });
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

test('Koota instantiates every piece schema with the standalone defaults', () => {
  type PieceName = {
    [K in keyof typeof klipp]: (typeof klipp)[K] extends { schema: object } ? K : never;
  }[keyof typeof klipp];
  const components: Record<PieceName, Trait> = {
    basicMultiChannelPerlin: trait(klipp.basicMultiChannelPerlin.schema),
    cameraOffset: trait(klipp.cameraOffset.schema),
    confiner: trait(klipp.confiner.schema),
    decollider: trait(klipp.decollider.schema),
    deoccluder: trait(klipp.deoccluder.schema),
    follow: FollowCamera,
    followZoom: trait(klipp.followZoom.schema),
    groupFraming: trait(klipp.groupFraming.schema),
    hardLockToTarget: trait(klipp.hardLockToTarget.schema),
    hardLookAt: trait(klipp.hardLookAt.schema),
    impulseListener: trait(klipp.impulseListener.schema),
    lens: Lens,
    orbitFollow: trait(klipp.orbitFollow.schema),
    panTilt: trait(klipp.panTilt.schema),
    positionComposer: trait(klipp.positionComposer.schema),
    recomposer: trait(klipp.recomposer.schema),
    rotateWithFollowTarget: trait(klipp.rotateWithFollowTarget.schema),
    rotationComposer: trait(klipp.rotationComposer.schema),
    shotQualityEvaluator: trait(klipp.shotQualityEvaluator.schema),
    splineDolly: trait(klipp.splineDolly.schema),
    splineDollyLookAtTargets: trait(klipp.splineDollyLookAtTargets.schema),
    splineRoll: trait(klipp.splineRoll.schema),
  };

  const world = createWorld();
  for (const name of Object.keys(components) as PieceName[]) {
    const piece = klipp[name];
    const Component = components[name];
    const entity = world.spawn(Component(piece.create()));
    assert.deepEqual(entity.get(Component), piece.create(), name);
  }
  world.destroy();
});

test('a live row writes scalar history and resets only the selected camera', () => {
  const world = createWorld();
  const a = world.spawn(Shot, Lens(klipp.lens.create({ fov: 45, fovDamping: 0.5 })));
  const b = world.spawn(Shot, Lens(klipp.lens.create({ fov: 60, fovDamping: 0.5 })));
  world.query(Shot, Lens).each((shot, lens) => {
    klipp.lens.activate(lens, { fov: 30 });
    klipp.lens.update(shot, lens, dt);
  });
  const lenses = world.query(Lens);
  const before = b.get(Lens)!.currentFov;
  assert.ok(before > 30 && before < 60);
  assert.equal(a.get(Lens)!.currentFov, a.get(Shot)!.fov);
  klipp.lens.activate(lenses.get(a));
  assert.equal(a.get(Lens)!.currentFov, 0);
  assert.equal(a.get(Lens)!.fov, 45);
  assert.equal(b.get(Lens)!.currentFov, before);
  world.destroy();
});
