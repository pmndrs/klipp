import { useFrame } from '@react-three/fiber';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { Vector3 } from 'three';

import * as debugZones from '../../core/debug/debugZones';
import * as groupFraming from '../../core/extension/groupFraming';
import type { CameraState } from '../../core/cameraState';
import type { GroupPositionMode } from '../../core/extension/groupFraming';

import {
  GroupFramingExtensionThree,
  type GroupFramingThreeOptions,
} from '../../three/extension/GroupFramingExtensionThree';
import { TargetGroup, type TargetGroupMember } from '../../three/extension/TargetGroup';

import { assignChanged } from '../assignChanged';
import { DebugZoneOverlay } from '../DebugZoneOverlay';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

const scratchGroupPosition = new Vector3();
const scratchCameraPosition = new Vector3();
const scratchBox: [number, number] = [0, 0];
/** Minimum visible change for the debug overlay. */
const DEBUG_BOX_EPSILON = 0.002;

export type GroupFramingProps = Omit<GroupFramingThreeOptions, 'aspect' | 'freeHeight' | 'orthographic'> & {
  /** Targets to keep in frame. */
  members: TargetGroupMember[];
  /** Strategy used to compute the group's position. */
  positionMode?: GroupPositionMode;
  /** Draws the padding boundary. */
  debug?: boolean;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<GroupFramingExtensionThree>;
};

/** Keeps a target group framed within the camera. */
export function GroupFraming({
  members,
  positionMode = 'groupCenter',
  debug = false,
  enabled = true,
  ref,
  ...settings
}: GroupFramingProps) {
  const camera = useVirtualCamera();
  const params = withoutCameraFields(groupFraming.createParams({ ...settings, positionMode }));
  const [group] = useState(() => new TargetGroup(members, positionMode));
  const [extension] = useState(() => new GroupFramingExtensionThree(group, params));

  assignChanged(group, { positionMode }, { members });
  assignChanged(extension, { ...params, enabled });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return debug ? <GroupFramingDebug extension={extension} cameraState={camera.state} /> : null;
}

/** Draws the padding box in its own component, so its updates don't render `GroupFraming` again. */
function GroupFramingDebug({
  extension,
  cameraState,
}: {
  extension: GroupFramingExtensionThree;
  cameraState: CameraState;
}) {
  const [paddingBox, setPaddingBox] = useState<[number, number] | null>(null);

  useFrame(() => {
    const boundsRadius = extension.group.computeBounds(scratchGroupPosition);
    if (boundsRadius <= 0) {
      setPaddingBox((previous) => (previous === null ? previous : null));
      return;
    }
    const distance = scratchCameraPosition.fromArray(cameraState.position).distanceTo(scratchGroupPosition);
    const next = debugZones.groupFramingPaddingBox(scratchBox, extension, cameraState, distance);
    setPaddingBox((previous) =>
      previous &&
      Math.abs(previous[0] - next[0]) < DEBUG_BOX_EPSILON &&
      Math.abs(previous[1] - next[1]) < DEBUG_BOX_EPSILON
        ? previous
        : [next[0], next[1]],
    );
  });

  if (!paddingBox) return null;
  return (
    <DebugZoneOverlay zones={[{ screenPosition: extension.screenPosition, size: paddingBox, kind: 'groupFraming' }]} />
  );
}
