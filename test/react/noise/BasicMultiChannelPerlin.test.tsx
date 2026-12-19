import { vec3 } from 'math';
import { createRef, type RefObject } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { BasicMultiChannelPerlinNoiseThree } from '../../../src/three/noise/BasicMultiChannelPerlinNoiseThree';

import type { BasicMultiChannelPerlinProps } from '../../../src/react/noise/BasicMultiChannelPerlin';
import { Noise } from '../../../src/react/noise/Noise';

import { expectPropsReachInstance, expectRefChangesKept, mountInCamera } from '../wiring';

describe('Noise.BasicMultiChannelPerlin', () => {
  it('registers a noise that runs every frame, stacking with other noise', async () => {
    const mounted = await mountInCamera(
      <>
        <Noise.BasicMultiChannelPerlin positionAmplitude={[3, 0, 0]} seed={1} />
        <Noise.BasicMultiChannelPerlin positionAmplitude={[0, 3, 0]} seed={2} />
      </>,
    );
    await mounted.frame();
    expect(mounted.state.position[0]).not.toBe(0);
    expect(mounted.state.position[1]).not.toBe(0);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<BasicMultiChannelPerlinNoiseThree | null>) => (
      <Noise.BasicMultiChannelPerlin ref={ref} {...props} />
    );
    const props = () => ({ positionAmplitude: [1, 1, 1], amplitudeGain: 0.5, enabled: true });
    const amplitude = { ref: [9, 9, 9], prop: [2, 2, 2], default: [0, 0, 0] };
    await expectRefChangesKept(render, props, 'positionAmplitude', amplitude);
    await expectRefChangesKept(render, props, 'amplitudeGain', { ref: 3, prop: 2, default: 1 });
    await expectRefChangesKept(render, props, 'enabled', { ref: false, prop: false, default: true });
  });

  it('passes every prop to the same noise, on mount and when props change', async () => {
    await expectPropsReachInstance<BasicMultiChannelPerlinProps, BasicMultiChannelPerlinNoiseThree>(
      (props, ref) => <Noise.BasicMultiChannelPerlin ref={ref} {...props} />,
      {
        positionAmplitude: [1, 2, 3],
        positionFrequency: [2, 2, 2],
        rotationAmplitude: [4, 5, 6],
        rotationFrequency: [3, 3, 3],
        amplitudeGain: 0.5,
        frequencyGain: 2,
        amplitudeDamping: 0.3,
        seed: 3,
      },
      {
        positionAmplitude: [3, 2, 1],
        positionFrequency: [1, 1, 1],
        rotationAmplitude: [6, 5, 4],
        rotationFrequency: [1, 2, 3],
        amplitudeGain: 1,
        frequencyGain: 0.5,
        amplitudeDamping: { into: 0.2, from: 1 },
        seed: 9,
      },
    );
  });

  it('keeps the seed it picked for itself when it renders again without one', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const ref = createRef<BasicMultiChannelPerlinNoiseThree>();
    const mounted = await mountInCamera(<Noise.BasicMultiChannelPerlin ref={ref} positionAmplitude={[1, 1, 1]} />);
    random.mockRestore();
    expect(ref.current!.seed).toBe(5000);

    await mounted.update(<Noise.BasicMultiChannelPerlin ref={ref} positionAmplitude={[2, 2, 2]} />);

    expect(ref.current!.positionAmplitude).toEqual([2, 2, 2]);
    expect(ref.current!.seed).toBe(5000);
  });

  it('stops shaking the camera once unmounted', async () => {
    const mounted = await mountInCamera(<Noise.BasicMultiChannelPerlin positionAmplitude={[5, 5, 5]} seed={1} />);
    await mounted.frame();
    await mounted.update(null);
    await mounted.frame();
    const before = vec3.clone(mounted.state.position);

    await mounted.frame();

    expect(mounted.state.position).toEqual(before);
  });
});
