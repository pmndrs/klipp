# Klipp 📹

[![Version](https://badgen.net/npm/v/@pmndrs/klipp)](https://www.npmjs.com/package/@pmndrs/klipp)
[![Examples](https://img.shields.io/static/v1?message=Examples&style=flat&colorA=000000&colorB=000000&label=&logo=threedotjs&logoColor=ffffff)](https://pmndrs.github.io/klipp/examples/)
[![Docs](https://img.shields.io/static/v1?message=Docs&style=flat&colorA=000000&colorB=000000&label=&logo=googledocs&logoColor=ffffff)](https://pmndrs.github.io/klipp/docs/)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A camera toolkit for the web, inspired by Unity Cinemachine. Describe the shots you want, and Klipp picks the right one and blends between them.

The core runs anywhere, with no renderer or framework attached. Integrations are thin layers on top: three.js, React Three Fiber and PixiJS 3D today, with more to come, like TresJS.

```bash
npm install @pmndrs/klipp
```

⚠️ Early-stage, experimental - the API may change.

## Core

```ts
import { Klipp, FollowBody, HardLookAtAim, VirtualCamera, targetPose } from '@pmndrs/klipp';

const klipp = new Klipp();
const player = targetPose.create(); // keep player.position up to date

const follow = new VirtualCamera('follow', { priority: 10 });
klipp.add(follow);
follow.body = new FollowBody(player, { offset: [0, 3, 8], damping: 0.5 });
follow.aim = new HardLookAtAim(player);

// every frame
klipp.update(dt);
engineCamera.setPosition(klipp.shot.position);
engineCamera.setRotation(klipp.shot.quaternion);
```

## React Three Fiber

```tsx
import { Klipp, VirtualCamera, Body, Aim } from '@pmndrs/klipp/react';

<Klipp>
  <VirtualCamera name="follow" priority={10}>
    <Body.Follow target={playerRef} offset={[0, 3, 8]} damping={0.5} />
    <Aim.HardLookAt target={playerRef} />
  </VirtualCamera>

  <VirtualCamera name="cutscene" priority={20} active={isCutscene}>
    <Body.HardLockToTarget target={[10, 2, 0]} />
    <Aim.HardLookAt target={playerRef} />
  </VirtualCamera>
</Klipp>;
```

## What's inside

- **[Virtual cameras](https://pmndrs.github.io/klipp/docs/getting-started/core-concepts)** with priorities, and **[blending](https://pmndrs.github.io/klipp/docs/blending/introduction)** between them.
- **[KlippControls](https://pmndrs.github.io/klipp/docs/controls/klipp-controls)**: orbit, pan and zoom with the mouse or touch, in perspective and orthographic views.
- **[Groups](https://pmndrs.github.io/klipp/docs/groups/introduction)**: play shots in a sequence, mix several cameras by weight, or cut to the clearest shot.
- **[Body](https://pmndrs.github.io/klipp/docs/body/introduction)** and **[Aim](https://pmndrs.github.io/klipp/docs/aim/introduction)**: follow, frame or look at targets, or let the user orbit and look around.
- **[Extension](https://pmndrs.github.io/klipp/docs/extension/introduction)**: lens, group framing, camera offset, follow zoom, confiner, recomposer, spline roll, deoccluder,
  decollider and shot quality evaluator.
- **[Obstacles](https://pmndrs.github.io/klipp/docs/advanced/obstacles)**: keep the target in view and the camera out of walls, with three.js meshes or your own collision world.
- **[Input](https://pmndrs.github.io/klipp/docs/input/introduction)**: drive any camera with the mouse, touch and wheel, or with your own data.
- **[Noise](https://pmndrs.github.io/klipp/docs/noise/introduction)** and **[Impulse](https://pmndrs.github.io/klipp/docs/impulse/introduction)**: camera shake.
- **Perspective** and **orthographic** cameras.
- **[Custom pieces](https://pmndrs.github.io/klipp/docs/advanced/custom-components)**: write your own Body, Aim, Extension or Noise.
- **[Debugging](https://pmndrs.github.io/klipp/docs/debugging/introduction)**: framing zones and camera frustums.

Coding agents: add the skill, or start with `dist/docs/AGENTS.md` in the package, the docs of the installed version.

```bash
npx skills add pmndrs/klipp --skill klipp
```

## Packages

| Entry point           | For                                                          |
| --------------------- | ------------------------------------------------------------ |
| `@pmndrs/klipp`       | The core, built on [`math`](https://github.com/pmndrs/math). |
| `@pmndrs/klipp/three` | three.js classes, ending in `Three`.                         |
| `@pmndrs/klipp/react` | React Three Fiber components.                                |
| `@pmndrs/klipp/pixi`  | PixiJS 3D: drives a `Camera3D` and tracks `Container3D`s.    |
| `@pmndrs/klipp/dom`   | Mouse, touch and wheel input and debug overlays.             |

## Links

- [Documentation](https://pmndrs.github.io/klipp/docs/)
- [Examples](https://pmndrs.github.io/klipp/examples/)
