import type { Vec3 } from 'math';
import { Quaternion, Vector3 } from 'three';

import * as groupFraming from '../../core/extension/groupFraming';
import type { GroupMember, GroupPositionMode } from '../../core/extension/groupFraming';

import { readTargetExtent } from '../readTargetExtent';

import type { Vector3Like } from '../resolve/resolveVector3';
import { resolveTargetPosition, resolveTargetSize, type Target } from '../resolve/Target';
import type { TargetSlot } from '../resolve/TargetRegistry';

export type TargetGroupMember = {
  target: Target;
  /** Position weight used by `groupAverage`. */
  weight?: number;
  /** Bounding-sphere radius. Ignored when `size` is set. */
  radius?: number;
  /** Bounding-box dimensions. Takes priority over `radius`. */
  size?: Vector3Like;
};

const scratchPosition = new Vector3();
const scratchOffset = new Vector3();
const scratchRotation = new Quaternion();
const scratchCenter: Vec3 = [0, 0, 0];
const noSlots: ReadonlyMap<Target, TargetSlot> = new Map();

/** Slots by target, from the camera that reads the group. Targets without one are read directly. */
export type TargetGroupSlots = ReadonlyMap<Target, TargetSlot>;

/** Combines multiple targets into one position and bound. */
export class TargetGroup {
  members: TargetGroupMember[];
  positionMode: GroupPositionMode;

  private readonly resolved: GroupMember[] = [];

  constructor(members: TargetGroupMember[] = [], positionMode: GroupPositionMode = 'groupCenter') {
    this.members = members;
    this.positionMode = positionMode;
  }

  targetCount = (): number => this.members.length;

  targetAt = (index: number): Target => this.members[index].target;

  resolveMemberSize = (
    outSize: Vector3,
    member: TargetGroupMember,
    dynamicSize = false,
    slots: TargetGroupSlots = noSlots,
  ): boolean =>
    resolveTargetSize(
      outSize,
      member.target,
      member.size,
      member.radius,
      dynamicSize,
      slots.get(member.target) ?? null,
    );

  /** Resolve every member's position and extent for this frame, as plain data for the core. */
  resolveMembers = (dynamicSize = false, slots: TargetGroupSlots = noSlots): readonly GroupMember[] => {
    const count = this.members.length;
    while (this.resolved.length < count) this.resolved.push(groupFraming.createMember());
    this.resolved.length = count;
    for (let i = 0; i < count; i++) {
      const member = this.members[i];
      const out = this.resolved[i];
      const slot = slots.get(member.target) ?? null;
      out.weight = member.weight ?? 1;
      out.resolved = resolveTargetPosition(scratchPosition, member.target, slot);
      if (!out.resolved) continue;
      readTargetExtent(out.extent, member.target, member.size, member.radius, dynamicSize, slot, scratchOffset);
      // A measured member sits where its geometry is, off its origin for a model standing on its base.
      scratchOffset.applyQuaternion(scratchRotation.fromArray(out.extent.rotation));
      scratchPosition.add(scratchOffset).toArray(out.position);
    }
    return this.resolved;
  };

  /** Writes the group position to `outPosition` and returns its enclosing radius, or -1 when no member resolves. */
  computeBounds = (outPosition: Vector3, dynamicSize = false, slots: TargetGroupSlots = noSlots): number => {
    const members = this.resolveMembers(dynamicSize, slots);
    const radius = groupFraming.computeBounds(scratchCenter, members, this.positionMode);
    if (radius >= 0) outPosition.fromArray(scratchCenter);
    return radius;
  };
}
