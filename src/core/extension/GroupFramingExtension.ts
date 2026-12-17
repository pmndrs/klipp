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
  declare positionMode: GroupPositionMode;
  declare padding: number;
  declare aspect: number;
  declare freeHeight: number;
  declare orthographic: boolean;
  declare damping: DampingConstant;
  declare maxSpeed: number;
  declare screenPosition: [number, number];
  declare fitMode: GroupFramingFitMode;
  declare minDistance: number;
  declare maxDistance: number;
  declare minOrthographicSize: number;
  declare maxOrthographicSize: number;
  declare framingMode: GroupFramingMode;

  readonly state = groupFraming.createState();

  constructor(members: readonly GroupMember[] = [], options?: GroupFramingOptions) {
    this.members = members;
    Object.assign(this, groupFraming.createParams(options));
  }

  update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    const members = this.readMembers();
    if (justActivated) groupFraming.activate(this.state);
    return groupFraming.update(out, this.state, this, members, dt);
  };

  /** This frame's members. */
  protected readMembers(): readonly GroupMember[] {
    return this.members;
  }
}
