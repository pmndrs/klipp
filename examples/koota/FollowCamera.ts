import { cameraState, follow, targetPose } from '@pmndrs/klipp';
import { createQuery, createWorld, Not, relation, Self, trait, whenSettled, type Entity } from 'koota';

export const Shot = trait(cameraState.schema);
export const Pose = trait(targetPose.schema);
export const Disabled = trait();
export const FollowCamera = trait(follow.schema);
export const Follows = relation({ exclusive: true });
export const FollowRunning = trait();

const ready = createQuery(Self, FollowCamera, Not(Disabled), Not(FollowRunning));
const stopping = createQuery(Self, FollowCamera, FollowRunning, Disabled);

export function createScene() {
  const world = createWorld();
  const poses = world.query(Pose);
  const bodies = world.query(FollowCamera);
  const incoming = world.query(ready);
  const outgoing = world.query(stopping);
  const eligible = world.query(Shot, Not(Disabled));
  const cameras = world.query(Self, Shot, FollowCamera, FollowRunning, Not(Disabled));

  function end(camera: Entity) {
    if (camera.has(FollowRunning)) camera.remove(FollowRunning);
  }

  // A deferred batch may cancel a disable or provide a new starting shot.
  world.onEnter(
    ready,
    whenSettled(() => incoming.each((camera) => camera.add(FollowRunning))),
  );
  world.onEnter(
    stopping,
    whenSettled(() => {
      outgoing.each((camera, body) => {
        if (!body.hasInitialPosition) follow.start(body);
        end(camera);
      });
    }),
  );
  world.onRemove(FollowCamera, end);
  // Restoring a relation keeps its binding. Losing the old subject invalidates it.
  world.onRemove(Follows, (camera) => {
    if (bodies.has(camera)) follow.retarget(bodies.get(camera));
  });

  function frame(dt: number) {
    cameras.each((camera, shot, body) => {
      shot.hasTarget = false;
      const target = camera.targetFor(Follows);
      const pose = target !== undefined && poses.has(target) ? poses.get(target) : null;
      follow.update(shot, body, pose, dt);
    });
  }

  return { world, poses, bodies, frame, eligible };
}
