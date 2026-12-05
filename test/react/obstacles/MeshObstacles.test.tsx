import { create } from '@react-three/test-renderer';
import { createRef, useEffect } from 'react';
import type { Mesh } from 'three';
import { describe, expect, it } from 'vitest';

import type { Obstacles } from '../../../src/core/Obstacles';

import type { KlippThree } from '../../../src/three/KlippThree';
import type { MeshObstaclesThree } from '../../../src/three/obstacles/MeshObstaclesThree';

import { Klipp } from '../../../src/react/Klipp';
import { useKlipp } from '../../../src/react/KlippContext';
import { MeshObstacles, type MeshObstaclesProps } from '../../../src/react/obstacles/MeshObstacles';

function Reader({ onRead }: { onRead: (klipp: KlippThree) => void }) {
  const klipp = useKlipp();
  useEffect(() => {
    onRead(klipp);
  });
  return null;
}

/** A wall across the way from the origin to `[0, 0, -10]`, halfway along it. */
const Wall = ({ ref }: { ref?: React.Ref<Mesh> }) => (
  <mesh ref={ref} position={[0, 0, -5]}>
    <boxGeometry args={[2, 2, 0.5]} />
  </mesh>
);

const castThrough = (obstacles: Obstacles | null) => {
  obstacles?.update?.();
  return obstacles?.cast([0, 0, 0], [0, 0, -10], 0) ?? 1;
};

async function mount(children: (props: Partial<MeshObstaclesProps>) => React.ReactNode, props = {}) {
  let klipp: KlippThree | undefined;
  const scene = (next: Partial<MeshObstaclesProps>) => (
    <Klipp>
      <Reader onRead={(read) => (klipp = read)} />
      {children(next)}
    </Klipp>
  );
  const renderer = await create(scene(props));
  return {
    get klipp() {
      return klipp!;
    },
    update: (next: Partial<MeshObstaclesProps>) => renderer.update(scene(next)),
    renderer,
  };
}

describe('MeshObstacles', () => {
  it('adds the meshes of its children to the obstacles of the <Klipp> around it', async () => {
    const ref = createRef<MeshObstaclesThree>();
    const mounted = await mount(() => (
      <MeshObstacles ref={ref}>
        <Wall />
      </MeshObstacles>
    ));
    expect(mounted.klipp.obstacles).toBe(ref.current);
    expect(castThrough(mounted.klipp.obstacles)).toBeCloseTo(0.475, 3);
  });

  it('stays out of <Klipp> with register={false}, and is reachable through ref', async () => {
    const ref = createRef<MeshObstaclesThree>();
    const mounted = await mount((props) => (
      <MeshObstacles ref={ref} register={props.register ?? false}>
        <Wall />
      </MeshObstacles>
    ));
    expect(mounted.klipp.obstacles).toBeNull();
    expect(castThrough(ref.current)).toBeCloseTo(0.475, 3);

    await mounted.update({ register: true });
    expect(mounted.klipp.obstacles).toBe(ref.current);
  });

  it('works without a <Klipp> around it, through ref', async () => {
    const ref = createRef<MeshObstaclesThree>();
    await create(
      <MeshObstacles ref={ref}>
        <Wall />
      </MeshObstacles>,
    );
    expect(castThrough(ref.current)).toBeCloseTo(0.475, 3);
  });

  it('combines with the obstacles prop and other MeshObstacles: the nearest hit, and every update', async () => {
    let updates = 0;
    const far: Obstacles = { cast: () => 0.9, update: () => void updates++ };
    let klipp: KlippThree | undefined;
    const scene = (withWall: boolean) => (
      <Klipp obstacles={far}>
        <Reader onRead={(read) => (klipp = read)} />
        {withWall && (
          <MeshObstacles>
            <Wall />
          </MeshObstacles>
        )}
        <MeshObstacles />
      </Klipp>
    );
    const renderer = await create(scene(true));
    expect(castThrough(klipp!.obstacles)).toBeCloseTo(0.475, 3);
    expect(updates).toBe(1);

    await renderer.update(scene(false));
    expect(castThrough(klipp!.obstacles)).toBe(0.9);
  });

  it('leaves out what `ignore` names, refs included', async () => {
    const wall = createRef<Mesh>();
    const ref = createRef<MeshObstaclesThree>();
    await mount(() => (
      <MeshObstacles ref={ref} ignore={[wall]}>
        <Wall ref={wall} />
      </MeshObstacles>
    ));
    expect(castThrough(ref.current)).toBe(1);
  });

  it('passes autoUpdate and caster to the same obstacles when they change, back to the default caster', async () => {
    const ref = createRef<MeshObstaclesThree>();
    const caster = { cast: () => 0.5 };
    const mounted = await mount((props) => (
      <MeshObstacles ref={ref} autoUpdate={props.autoUpdate} caster={props.caster} />
    ));
    const first = ref.current!;
    const defaultCaster = first.caster;
    expect(first.autoUpdate).toBe(true);

    await mounted.update({ autoUpdate: false, caster });
    expect(ref.current).toBe(first);
    expect(first.autoUpdate).toBe(false);
    expect(first.caster).toBe(caster);

    await mounted.update({});
    expect(first.caster).toBe(defaultCaster);
  });
});
