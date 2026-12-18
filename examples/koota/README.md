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

`trait(follow.schema)` gives each top-level field a column. Call `follow.create()`
once per camera. It supplies the tracker, arrays and JavaScript values such as `Infinity`. The live row
keeps arrays indexable so it can go straight into `follow.update`.

```ts
import { follow } from '@pmndrs/klipp';

import { createScene, Disabled, FollowCamera, Follows, Pose, Shot } from './FollowCamera.ts';

const { world, bodies, frame } = createScene();
const player = world.spawn(Pose);
const body = follow.create({ damping: 0.4 });
const camera = world.spawn(Shot, FollowCamera(body), Follows(player));

frame(1 / 60);
camera.add(Disabled);
follow.activate(bodies.get(camera), { position: [5, 2, 8] });
camera.remove(Disabled);
frame(1 / 60);
world.destroy();
```

- `FollowCamera` holds settings and history. Change settings with `camera.set(FollowCamera, { damping: 0.2 })`.
- `camera.add(Follows(other))` replaces the subject. Removing the relation or losing the pose pauses tracking.
- Query `FollowRunning` to find enabled runs, including cameras waiting for a target.
- `Disabled` excludes a camera from selection and updates. Enabling it starts fresh unless a starting position is still waiting for a pose.
- Call `follow.activate(bodies.get(camera), previousShot)` to inherit a position or omit the shot to restart. A live query row writes scalar fields back to their columns.
- Finish deferred edits before calling `frame`. Each enabled camera updates once per frame.
