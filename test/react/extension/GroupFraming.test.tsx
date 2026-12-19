import { create } from '@react-three/test-renderer';
import { act, createRef, type RefObject } from 'react';
import { Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import type { GroupFramingExtensionThree } from '../../../src/three/extension/GroupFramingExtensionThree';

import * as Extension from '../../../src/react/extension/Extension';
import type { GroupFramingProps } from '../../../src/react/extension/GroupFraming';
import { Klipp } from '../../../src/react/Klipp';
import { VirtualCamera } from '../../../src/react/VirtualCamera';

import { expectRefChangesKept, mountInCamera } from '../wiring';

afterEach(() => {
  document.body.replaceChildren();
});

describe('Extension.GroupFraming', () => {
  it('registers an extension that frames the group every frame', async () => {
    const mounted = await mountInCamera(
      <Extension.GroupFraming members={[{ target: new Vector3(0, 0, -10), radius: 1 }]} fitMode="rigid" />,
    );
    await mounted.frame();
    const fovRadians = (mounted.state.fov * Math.PI) / 180;
    // rigid fit of a unit sphere along the view axis, for the default vertical fov
    expect(vec3Distance(mounted.state.position, [0, 0, -10])).toBeCloseTo(1 / Math.sin(fovRadians / 2), 3);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<GroupFramingExtensionThree | null>) => (
      <Extension.GroupFraming ref={ref} {...(props as GroupFramingProps)} />
    );
    const props = () => ({ members: [{ target: new Vector3(), radius: 1 }], padding: 1, screenPosition: [0.1, 0] });
    await expectRefChangesKept(render, props, 'padding', { ref: 3, prop: 2, default: 0 });
    await expectRefChangesKept(render, props, 'screenPosition', { ref: [0.3, 0.3], prop: [0.2, 0], default: [0, 0] });
  });

  it('passes every prop to the same extension and its group, on mount and when props change', async () => {
    const ref = createRef<GroupFramingExtensionThree>();
    const scene = (props: GroupFramingProps) => <Extension.GroupFraming ref={ref} {...props} />;
    const first: GroupFramingProps = {
      members: [{ target: new Vector3(), radius: 1 }],
      positionMode: 'groupCenter',
      padding: 1,
      damping: 0.5,
      maxSpeed: 4,
      screenPosition: [0.1, 0],
      fitMode: 'ceiling',
      minDistance: 1,
      maxDistance: 50,
      minOrthographicSize: 1,
      maxOrthographicSize: 30,
      framingMode: 'horizontal',
    };
    const second: GroupFramingProps = {
      members: [{ target: new Vector3(1, 0, 0), radius: 2 }],
      positionMode: 'groupAverage',
      padding: 2,
      damping: { into: 0.2, from: 1 },
      maxSpeed: 8,
      screenPosition: [0, -0.2],
      fitMode: 'rigid',
      minDistance: 2,
      maxDistance: 20,
      minOrthographicSize: 2,
      maxOrthographicSize: 10,
      framingMode: 'vertical',
    };
    const check = (props: GroupFramingProps) => {
      const { members, positionMode, ...fields } = props;
      expect(extension.group).toMatchObject({ members, positionMode });
      expect(extension).toMatchObject(fields);
    };

    const mounted = await mountInCamera(scene(first));
    const extension = ref.current!;
    check(first);

    await mounted.update(scene(second));
    expect(ref.current).toBe(extension);
    check(second);
  });

  it('keeps the aspect and freeHeight the camera set through a render (1280x800 with insets)', async () => {
    const ref = createRef<GroupFramingExtensionThree>();
    const scene = (padding: number) => (
      <Klipp insets={{ left: 320, bottom: 400 }}>
        <VirtualCamera name="a" priority={10}>
          <Extension.GroupFraming ref={ref} members={[{ target: new Vector3(), radius: 1 }]} padding={padding} />
        </VirtualCamera>
      </Klipp>
    );
    const renderer = await create(scene(1));
    await renderer.advanceFrames(1, 0.1);
    expect(ref.current).toMatchObject({ aspect: 2.4, freeHeight: 0.5 });

    await renderer.update(scene(2));
    expect(ref.current).toMatchObject({ aspect: 2.4, freeHeight: 0.5, padding: 2 });
  });

  it('stops moving the camera once unmounted', async () => {
    const target: [number, number, number] = [0, 0, -10];
    const member = { target, radius: 1 };
    const mounted = await mountInCamera(<Extension.GroupFraming members={[member]} fitMode="rigid" />);
    await mounted.frame();
    await mounted.update(null);
    await mounted.frame();
    const before = [...mounted.state.position];

    member.radius = 5;
    await mounted.frame();

    expect(mounted.state.position).toEqual(before);
  });

  it('draws the padding box with debug, once a member resolves', async () => {
    const boxes = () => document.querySelector('canvas')?.parentElement?.querySelector('div')?.children.length ?? 0;
    const draw = async (members: GroupFramingProps['members'], debug: boolean) => {
      const renderer = await create(
        <Klipp>
          <VirtualCamera name="a" priority={10}>
            <Extension.GroupFraming members={members} padding={1} debug={debug} />
          </VirtualCamera>
        </Klipp>,
        { beforeReturn: (canvas: HTMLCanvasElement) => document.body.appendChild(canvas) },
      );
      await renderer.advanceFrames(2, 0.1);
      const count = boxes();
      await renderer.unmount();
      document.body.replaceChildren();
      return count;
    };
    const member = [{ target: new Vector3(0, 0, -10), radius: 1 }];

    expect(await draw(member, false)).toBe(0);
    expect(await draw([], true)).toBe(0);
    expect(await draw(member, true)).toBe(1);
  });

  it('keeps a field set through the ref while the debug box follows it', async () => {
    const ref = createRef<GroupFramingExtensionThree>();
    const member = { target: new Vector3(0, 0, -10), radius: 1 };
    const mounted = await mountInCamera(<Extension.GroupFraming ref={ref} members={[member]} padding={1} debug />);
    await mounted.frame();
    ref.current!.padding = 3;
    // The box follows the new padding, which renders what draws it.
    await act(() => mounted.frame());
    expect(ref.current!.padding).toBe(3);
  });
});

function vec3Distance(a: readonly number[], b: readonly number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
