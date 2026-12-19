import assert from 'node:assert/strict';
import path from 'node:path';

import { build, normalizePath } from 'vite';

async function bundledModules(source) {
  const entry = 'consumer.js';
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'consumer',
        resolveId: (id) => (id === entry ? entry : null),
        load: (id) => (id === entry ? source : null),
      },
    ],
    build: {
      write: false,
      rolldownOptions: {
        input: entry,
        external: ['react', 'react/jsx-runtime', '@react-three/fiber', 'three'],
      },
    },
  });

  return new Set(
    output
      .flatMap((chunk) => (chunk.type === 'chunk' ? Object.entries(chunk.modules) : []))
      .filter(([, module]) => module.renderedLength > 0)
      .map(([id]) => normalizePath(path.relative('dist', id))),
  );
}

const core = await bundledModules(`
  import { cameraState, follow } from '@pmndrs/klipp';
  console.log(cameraState.create(), follow.createParams());
`);
assert(core.has('core/cameraState.js') && core.has('core/body/follow.js'));
assert(!core.has('core/body/tracker.js'), 'Creating follow params pulled in tracking');
assert(!core.has('core/blend/lerpCameraState.js'), 'Creating camera state pulled in blending');

const grouped = await bundledModules(`
  import { Aim, Body, Extension, Noise } from '@pmndrs/klipp/react';
  console.log(Aim.HardLookAt, Body.Follow, Extension.Lens, Noise.BasicMultiChannelPerlin);
`);
const named = await bundledModules(`
  import { HardLookAt, Follow, Lens, BasicMultiChannelPerlin } from '@pmndrs/klipp/react';
  console.log(HardLookAt, Follow, Lens, BasicMultiChannelPerlin);
`);
assert.deepEqual(grouped, named, 'Grouped React imports should bundle the same modules as named imports');
