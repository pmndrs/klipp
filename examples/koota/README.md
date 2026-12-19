# A follow camera in Koota

[FollowCamera.ts](FollowCamera.ts) uses the published Koota canary and the local Klipp build.
Run from the repository root with Node 24, pnpm and the workspace dependencies installed.

```sh
pnpm run build
cd examples/koota
npm install --ignore-scripts --no-package-lock
npm run typecheck
npm test
```

`Shot`, `Pose` and `FollowCamera` use `trait(cameraState.schema)`, `trait(targetPose.schema)` and
`trait(follow.schema)`. Each top-level field gets one column. Pass a fresh `create()` result per entity
so it owns its vectors, extent and tracker. `Disabled` and `FollowRunning` are tags.

```ts
import { cameraState, follow, targetPose } from '@pmndrs/klipp';

import { createScene, Disabled, FollowCamera, Follows, Pose, Shot } from './FollowCamera.ts';

const { world, bodies, frame } = createScene();
const player = world.spawn(Pose(targetPose.create()));
const body = follow.create({ damping: 0.4 });
const camera = world.spawn(Shot(cameraState.create()), FollowCamera(body), Follows(player));

frame(1 / 60);
camera.add(Disabled);
follow.start(bodies.get(camera), { position: [5, 2, 8] });
camera.remove(Disabled);
frame(1 / 60);
world.destroy();
```

- Write through `query.each` or `query.get(entity)`. The scalar fields in `entity.get(Trait)` are a snapshot.
- To resume a saved camera, spawn `Shot(saved.shot)`, `FollowCamera(saved.body)` and `Follows(player)` together. The next frame continues damping with the saved binding. Call `follow.retarget` if the player has changed.
- `FollowCamera` holds settings and history. Change settings with `camera.set(FollowCamera, { damping: 0.2 })`.
- `camera.add(Follows(other))` replaces the subject. Removing the relation or losing the pose pauses tracking.
- Query `FollowRunning` to find enabled runs, including cameras waiting for a target.
- `Disabled` excludes a camera from selection and updates. A settled disable calls `follow.reset`, which clears history and keeps a starting position that is still waiting for a pose.
- Call `follow.start(bodies.get(camera), previousShot)` to inherit a position, or `follow.stop(bodies.get(camera))` to leave the camera like a new one. A live query row writes scalar fields back to their columns.
- Finish deferred edits before calling `frame`. Each enabled camera updates once per frame.
