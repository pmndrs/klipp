import { use, useCallback, useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';
import type { Group } from 'three';

import { MeshObstaclesThree, type MeshObstaclesThreeOptions } from '../../three/obstacles/MeshObstaclesThree';

import { ObstaclesContext } from '../KlippContext';
import { useInvalidateOnRender } from '../useInvalidateOnRender';

export type MeshObstaclesProps = MeshObstaclesThreeOptions & {
  children?: ReactNode;
  /** Read the meshes again every frame. Turn it off for meshes that stay put. */
  autoUpdate?: boolean;
  /** Add them to the obstacles of the `<Klipp>` around them. Otherwise they are only reachable through `ref`. */
  register?: boolean;
  ref?: Ref<MeshObstaclesThree>;
};

/** Obstacles from the meshes of its children. */
export function MeshObstacles({
  children,
  autoUpdate = true,
  ignore,
  caster,
  register = true,
  ref,
}: MeshObstaclesProps) {
  const add = use(ObstaclesContext);
  const [obstacles] = useState(() => new MeshObstaclesThree());
  const [defaults] = useState(() => ({ ignore: obstacles.ignore, caster: obstacles.caster }));
  obstacles.autoUpdate = autoUpdate;
  obstacles.ignore = ignore ?? defaults.ignore;
  obstacles.caster = caster ?? defaults.caster;

  const group = useCallback(
    (group: Group | null) => {
      obstacles.objects = group ? [group] : [];
      obstacles.needsUpdate = true;
      // Before the first render three hasn't placed the meshes yet, and the first frame casts before it.
      group?.updateWorldMatrix(true, true);
    },
    [obstacles],
  );

  useImperativeHandle(ref, () => obstacles, [obstacles]);
  useInvalidateOnRender();
  useEffect(() => (register && add ? add(obstacles) : undefined), [add, register, obstacles]);

  return <group ref={group}>{children}</group>;
}
