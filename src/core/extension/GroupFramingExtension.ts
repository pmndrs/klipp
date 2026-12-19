import type { CameraState } from '../cameraState';

import type { DampingConstant } from '../damping/damping';

import * as groupFraming from './groupFraming';
import type {
  GroupFramingFitMode,
  GroupFramingMode,
  GroupFramingParams,
  GroupMember,
  GroupPositionMode,
} from './groupFraming';

export type GroupFramingOptions = Partial<GroupFramingParams>;

/** Keeps a group of members in frame by adjusting distance and view offset. Layers override `readMembers`. */
export class GroupFramingExtension implements GroupFramingParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  /** The members, updated by the caller every frame. */
  members: readonly GroupMember[];

  /** The record `groupFraming` works on: these settings and its history. */
  readonly store: groupFraming.GroupFraming;

  constructor(members: readonly GroupMember[] = [], options?: GroupFramingOptions) {
    this.members = members;
    this.store = groupFraming.create(options);
  }

  get positionMode(): GroupPositionMode {
    return this.store.positionMode;
  }
  set positionMode(value: GroupPositionMode) {
    this.store.positionMode = value;
  }

  get padding(): number {
    return this.store.padding;
  }
  set padding(value: number) {
    this.store.padding = value;
  }

  get aspect(): number {
    return this.store.aspect;
  }
  set aspect(value: number) {
    this.store.aspect = value;
  }

  get freeHeight(): number {
    return this.store.freeHeight;
  }
  set freeHeight(value: number) {
    this.store.freeHeight = value;
  }

  get orthographic(): boolean {
    return this.store.orthographic;
  }
  set orthographic(value: boolean) {
    this.store.orthographic = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
  }

  get screenPosition(): [number, number] {
    return this.store.screenPosition;
  }
  set screenPosition(value: [number, number]) {
    this.store.screenPosition = value;
  }

  get fitMode(): GroupFramingFitMode {
    return this.store.fitMode;
  }
  set fitMode(value: GroupFramingFitMode) {
    this.store.fitMode = value;
  }

  get minDistance(): number {
    return this.store.minDistance;
  }
  set minDistance(value: number) {
    this.store.minDistance = value;
  }

  get maxDistance(): number | null {
    return this.store.maxDistance;
  }
  set maxDistance(value: number | null) {
    this.store.maxDistance = value;
  }

  get minOrthographicSize(): number {
    return this.store.minOrthographicSize;
  }
  set minOrthographicSize(value: number) {
    this.store.minOrthographicSize = value;
  }

  get maxOrthographicSize(): number | null {
    return this.store.maxOrthographicSize;
  }
  set maxOrthographicSize(value: number | null) {
    this.store.maxOrthographicSize = value;
  }

  get framingMode(): GroupFramingMode {
    return this.store.framingMode;
  }
  set framingMode(value: GroupFramingMode) {
    this.store.framingMode = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => groupFraming.start(this.store, from);
  reset = (): void => groupFraming.reset(this.store);
  stop = (): void => groupFraming.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    const members = this.readMembers();
    return groupFraming.update(out, this.store, members, dt);
  };

  /** This frame's members. */
  protected readMembers(): readonly GroupMember[] {
    return this.members;
  }
}
