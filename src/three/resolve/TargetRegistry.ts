import type { Quat, Vec3 } from 'math';
import { Quaternion, Vector3, type Object3D } from 'three';

import type { RefLike, Target } from './Target';

/** The slot a piece reads its `target` through, given by the `KlippThree` on top. */
export const targetSlot = Symbol('targetSlot');
/** The targets a piece reads several of, each through its own slot. */
export const slottedTargets = Symbol('slottedTargets');
/** The registry of a `KlippThree`. */
export const targetRegistry = Symbol('targetRegistry');

/** A target whose world transform comes from the scene graph. */
export type RegisteredTarget = Object3D | RefLike<Object3D | null>;

/** A target's world transform for the current frame, through `readSlot`. `valid` is false while a ref is empty. */
export type TargetSlot = {
  position: Vec3;
  rotation: Quat;
  scale: Vec3;
  valid: boolean;
};

/** Several targets of one piece, each read through its own slot in the registry of the `KlippThree` on top. */
export type SlottedTargets = {
  count(): number;
  at(index: number): Target;
  /** Slots by target, kept up to date by the `KlippThree`. Targets without one are read directly. */
  slots: ReadonlyMap<Target, TargetSlot>;
};

type Entry = TargetSlot & { target: RegisteredTarget; count: number; stale: boolean };

const scratchPosition = new Vector3();
const scratchRotation = new Quaternion();
const scratchScale = new Vector3();

/** `slot` with this frame's world transform, read from the scene on its first use in the frame. */
export function readSlot(slot: TargetSlot): TargetSlot {
  if ((slot as Entry).stale) read(slot as Entry);
  return slot;
}

function read(entry: Entry): void {
  entry.stale = false;
  const object = 'current' in entry.target ? entry.target.current : entry.target;
  entry.valid = object != null;
  if (!object) return;
  object.updateWorldMatrix(true, false);
  object.matrixWorld.decompose(scratchPosition, scratchRotation, scratchScale);
  scratchPosition.toArray(entry.position);
  scratchRotation.toArray(entry.rotation);
  scratchScale.toArray(entry.scale);
}

/**
 * Resolves each registered target at most once per frame, however many stages and cameras read it, and not at all in
 * a frame where nothing reads it.
 * Two different refs to the same object get two slots.
 */
export class TargetRegistry {
  private readonly entries: Entry[] = [];
  private readonly byTarget = new Map<RegisteredTarget, Entry>();

  /** Register a reader of `target` and return its slot. The same target shares one slot. */
  acquire(target: RegisteredTarget): TargetSlot {
    let entry = this.byTarget.get(target);
    if (!entry) {
      entry = {
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
        valid: false,
        target,
        count: 0,
        stale: true,
      };
      this.byTarget.set(target, entry);
      this.entries.push(entry);
    }
    entry.count++;
    return entry;
  }

  /** Unregister a reader. Unused entries are dropped on the next `refresh()`, so a re-`acquire` keeps the slot. */
  release(target: RegisteredTarget): void {
    const entry = this.byTarget.get(target);
    if (entry && entry.count > 0) entry.count--;
  }

  has(target: RegisteredTarget): boolean {
    return this.byTarget.has(target);
  }

  /** Drop unused entries, and have every other target read again on its first use this frame. Call once per frame. */
  refresh(): void {
    let kept = 0;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.count === 0) {
        this.byTarget.delete(entry.target);
        continue;
      }
      entry.stale = true;
      this.entries[kept++] = entry;
    }
    this.entries.length = kept;
  }
}
