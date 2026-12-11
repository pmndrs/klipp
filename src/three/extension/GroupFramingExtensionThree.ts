import type { GroupMember } from '../../core/extension/groupFraming';
import { GroupFramingExtension, type GroupFramingOptions } from '../../core/extension/GroupFramingExtension';

import type { Target } from '../resolve/Target';
import { slottedTargets, type SlottedTargets } from '../resolve/TargetRegistry';

import type { TargetGroup } from './TargetGroup';

export type GroupFramingThreeOptions = Omit<GroupFramingOptions, 'positionMode'>;

/** Keeps a `TargetGroup` of `Object3D`s, refs and points inside the camera frame. */
export class GroupFramingExtensionThree extends GroupFramingExtension {
  group: TargetGroup;
  readonly [slottedTargets]: SlottedTargets = {
    count: (): number => this.group.members.length,
    at: (index: number): Target => this.group.members[index].target,
    slots: new Map(),
  };
  private forceSizeRecalculation = false;

  constructor(group: TargetGroup, options?: GroupFramingThreeOptions) {
    super([], { ...options, positionMode: group.positionMode });
    this.group = group;
  }

  /** Re-measure member sizes on the next update. */
  recalculateSize(): void {
    this.forceSizeRecalculation = true;
  }

  protected override readMembers(): readonly GroupMember[] {
    this.positionMode = this.group.positionMode;
    const members = this.group.resolveMembers(this.forceSizeRecalculation, this[slottedTargets].slots);
    this.forceSizeRecalculation = false;
    return members;
  }
}
