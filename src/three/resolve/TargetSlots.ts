import { isVector3Like } from './resolveVector3';
import type { Target } from './Target';
import {
  slottedTargets,
  targetSlot,
  type RegisteredTarget,
  type SlottedTargets,
  type TargetRegistry,
  type TargetSlot,
} from './TargetRegistry';

/** Reads one target, from its slot once the `KlippThree` on top gave it one. */
type TargetReader = { target: Target; [targetSlot]: TargetSlot | null };

const isRegistrable = (target: Target): target is RegisteredTarget => target != null && !isVector3Like(target);
const reads = (value: object): value is TargetReader => targetSlot in value;
const severalOf = (value: object): SlottedTargets | null =>
  slottedTargets in value ? (value as { [slottedTargets]: SlottedTargets })[slottedTargets] : null;

/** Points the targets of one camera and its pieces at their slots in the registry of a `KlippThree`. */
export class TargetSlots {
  private readonly registry: TargetRegistry;
  private readonly slots = new Map<TargetReader, Target>();
  private readonly slotted = new Map<SlottedTargets, RegisteredTarget[]>();

  constructor(registry: TargetRegistry) {
    this.registry = registry;
  }

  /** Gives `camera` and each of its `pieces` that reads targets the slots of its current ones. */
  sync(camera: object, pieces: Iterable<object>): void {
    this.syncPiece(camera);
    for (const piece of pieces) this.syncPiece(piece);
  }

  /** Releases every slot `piece` holds. */
  release(piece: object): void {
    if (reads(piece)) {
      const target = this.slots.get(piece);
      if (target !== undefined) {
        if (isRegistrable(target)) this.registry.release(target);
        this.slots.delete(piece);
      }
      piece[targetSlot] = null;
    }
    const several = severalOf(piece);
    if (several) this.releaseSlotted(several);
  }

  releaseAll(): void {
    for (const [reader, target] of this.slots) {
      if (isRegistrable(target)) this.registry.release(target);
      reader[targetSlot] = null;
    }
    this.slots.clear();
    for (const several of [...this.slotted.keys()]) this.releaseSlotted(several);
  }

  private syncPiece(piece: object): void {
    if (reads(piece)) this.syncReader(piece);
    const several = severalOf(piece);
    if (several) this.syncSlotted(several);
  }

  private syncReader(reader: TargetReader): void {
    const { target } = reader;
    const previous = this.slots.get(reader);
    if (previous === target && (target !== undefined || this.slots.has(reader))) return;
    if (isRegistrable(previous)) this.registry.release(previous);
    this.slots.set(reader, target);
    reader[targetSlot] = isRegistrable(target) ? this.registry.acquire(target) : null;
  }

  private syncSlotted(several: SlottedTargets): void {
    const previous = this.slotted.get(several);
    const count = several.count();
    let registrable = 0;
    let changed = previous === undefined;
    for (let i = 0; i < count; i++) {
      const target = several.at(i);
      if (!isRegistrable(target)) continue;
      if (!changed && previous![registrable] !== target) changed = true;
      registrable++;
    }
    if (!changed && previous!.length === registrable) return;

    this.releaseSlotted(several);
    const targets: RegisteredTarget[] = [];
    const slots = new Map<Target, TargetSlot>();
    for (let i = 0; i < count; i++) {
      const target = several.at(i);
      if (!isRegistrable(target)) continue;
      targets.push(target);
      slots.set(target, this.registry.acquire(target));
    }
    this.slotted.set(several, targets);
    several.slots = slots;
  }

  private releaseSlotted(several: SlottedTargets): void {
    const previous = this.slotted.get(several);
    if (!previous) return;
    for (const target of previous) this.registry.release(target);
    this.slotted.delete(several);
    several.slots = new Map();
  }
}
