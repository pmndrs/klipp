import { create } from '@react-three/test-renderer';
import { createRef, type RefObject } from 'react';
import { describe, expect, it } from 'vitest';

import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import type { ClearShot as ClearShotCore } from '../../../src/core/groups/ClearShot';

import type { KlippThree } from '../../../src/three/KlippThree';

import * as Body from '../../../src/react/body/Body';
import { ClearShot } from '../../../src/react/groups/ClearShot';
import { Klipp } from '../../../src/react/Klipp';
import { useKlipp } from '../../../src/react/KlippContext';
import { VirtualCamera } from '../../../src/react/VirtualCamera';

import { expectRefChangesKept } from '../wiring';

function CoreReader({ onRead }: { onRead: (core: KlippThree) => void }) {
  onRead(useKlipp());
  return null;
}

describe('ClearShot (React wrapper)', () => {
  it('puts its <VirtualCamera>s in the group, and is one camera to <Klipp>', async () => {
    let klipp: KlippThree | undefined;
    const ref = createRef<ClearShotCore>();
    const renderer = await create(
      <Klipp>
        <CoreReader onRead={(value) => (klipp = value)} />
        <ClearShot ref={ref} name="coverage">
          <VirtualCamera name="a">
            <Body.HardLockToTarget target={[3, 0, 0]} />
          </VirtualCamera>
          <VirtualCamera name="b">
            <Body.HardLockToTarget target={[5, 0, 0]} />
          </VirtualCamera>
        </ClearShot>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.1);

    expect([...klipp!.state.cameras.keys()]).toEqual(['coverage']);
    expect(ref.current!.children.liveCameraName).toBe('a');
    expect(klipp!.shot.position[0]).toBe(3);
  });

  it('passes its props to the instance on every render', async () => {
    const ref = createRef<ClearShotCore>();
    const linear = { curve: BlendCurves.linear, time: 1 };
    const scene = (time: number) => (
      <Klipp>
        <ClearShot ref={ref} name="coverage" activateAfter={time} minDuration={time * 2} defaultBlend={linear} />
      </Klipp>
    );
    const renderer = await create(scene(0));
    await renderer.update(scene(1));

    expect(ref.current!.activateAfter).toBe(1);
    expect(ref.current!.minDuration).toBe(2);
    expect(ref.current!.defaultBlend).toBe(linear);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<ClearShotCore | null>) => (
      <ClearShot ref={ref} name="shot" {...props} />
    );
    const props = () => ({ activateAfter: 0.5, standbyUpdate: 'always' });
    await expectRefChangesKept(render, props, 'activateAfter', { ref: 3, prop: 1, default: 0 });
    const standby = { ref: 'never', prop: 'never', default: 'roundRobin' };
    await expectRefChangesKept(render, props, 'standbyUpdate', standby);
  });
});
