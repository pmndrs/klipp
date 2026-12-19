import { createRef, type RefObject } from 'react';
import { describe, expect, it } from 'vitest';

import type { CameraOffsetExtensionThree } from '../../../src/three/extension/CameraOffsetExtensionThree';

import * as Extension from '../../../src/react/extension/Extension';
import type { CameraOffsetProps } from '../../../src/react/extension/CameraOffset';

import { expectPropsReachInstance, expectRefChangesKept, mountInCamera } from '../wiring';

describe('Extension.CameraOffset', () => {
  it('registers an extension that moves the camera in its own space every frame', async () => {
    const mounted = await mountInCamera(<Extension.CameraOffset offset={[1, 2, 3]} />, { position: [0, 0, 0] });
    await mounted.frame();
    expect(mounted.state.position).toEqual([1, 2, 3]);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<CameraOffsetExtensionThree | null>) => (
      <Extension.CameraOffset ref={ref} {...props} />
    );
    const props = () => ({ offset: [0, 1, 0] });
    await expectRefChangesKept(render, props, 'offset', { ref: [9, 9, 9], prop: [1, 2, 3], default: [0, 0, 0] });
  });

  it('passes every prop to the same extension, on mount and when props change', async () => {
    await expectPropsReachInstance<CameraOffsetProps, CameraOffsetExtensionThree>(
      (props, ref) => <Extension.CameraOffset ref={ref} {...props} />,
      { offset: [1, 0, 0], preserveComposition: false },
      { offset: [0, 2, 0], preserveComposition: true },
    );
  });

  it('keeps its place before a later Extension while enabled toggles', async () => {
    const scene = (enabled: boolean) => (
      <>
        <Extension.CameraOffset enabled={enabled} offset={[1, 0, 0]} />
        <Extension.Recomposer pan={90} />
      </>
    );
    const mounted = await mountInCamera(scene(false), { position: [0, 0, 0] });
    await mounted.frame();
    expect(mounted.state.position).toEqual([0, 0, 0]);

    await mounted.update(scene(true));
    await mounted.frame();
    expect(mounted.state.position).toEqual([1, 0, 0]);
  });

  it('stops moving the camera once unmounted', async () => {
    const ref = createRef<CameraOffsetExtensionThree>();
    const mounted = await mountInCamera(<Extension.CameraOffset ref={ref} offset={[1, 0, 0]} />);
    await mounted.frame();
    const extension = ref.current!;
    await mounted.update(null);
    await mounted.frame();
    const before = [...mounted.state.position];

    extension.offset[0] = 5;
    await mounted.frame();

    expect(mounted.state.position).toEqual(before);
  });
});
