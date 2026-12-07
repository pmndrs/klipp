import { clamp, vec3, type Quat, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import { withDefaults } from '../params';

import * as cameraSpace from '../aim/cameraSpace';
import * as damping from '../damping/damping';
import { lookRotation } from '../aim/lookRotation';
import type { DamperState, DampingConstant } from '../damping/damping';

import * as lineOfSight from './lineOfSight';
import * as obstacleDistance from './obstacleDistance';
import type { ObstacleDistanceState } from './obstacleDistance';

export type DecolliderDecollision = {
  enabled: boolean;
  /** Response time for moving back once the camera is clear of obstacles. */
  damping: DampingConstant;
  /** Seconds the camera stays at least as near as obstacles last moved it, so obstacles in a row don't bounce it. */
  smoothingTime: number;
};

export type DecolliderTerrainResolution = {
  enabled: boolean;
  /** How far above the camera, or above its target when the camera is lower, to look for the ground, in world units. */
  maximumRaycast: number;
  /** Response time for coming back down once the ground falls away. */
  damping: DampingConstant;
};

export type DecolliderParams = {
  /** Distance the camera keeps from obstacles and the ground, in world units. */
  cameraRadius: number;
  /** Keeps the camera out of obstacles, on its target's side. */
  decollision: DecolliderDecollision;
  /** Keeps the camera above the ground. */
  terrainResolution: DecolliderTerrainResolution;
};

/** Settings of a Decollider. `decollision` and `terrainResolution` fill in the fields left out. */
export type DecolliderSettings = Partial<Pick<DecolliderParams, 'cameraRadius'>> & {
  decollision?: Partial<DecolliderDecollision>;
  terrainResolution?: Partial<DecolliderTerrainResolution>;
};

/** Every setting from `settings`, or its default. */
export const createParams = ({
  cameraRadius = 0.4,
  decollision,
  terrainResolution,
}: DecolliderSettings = {}): DecolliderParams => ({
  cameraRadius,
  decollision: withDefaults({ enabled: true, damping: 0.5, smoothingTime: 0 }, decollision),
  terrainResolution: withDefaults({ enabled: true, maximumRaycast: 10, damping: 0.5 }, terrainResolution),
});

export type DecolliderState = ObstacleDistanceState & {
  /** Whether the camera ran into an obstacle that still stands between it and its target. */
  colliding: boolean;
  /** Where the camera was before the push last frame. */
  previous: Vec3;
  /** How far the camera was lifted above the ground this frame. */
  lift: number;
  /** Height of the camera along `referenceUp` before the lift this frame. */
  heightBeforeLift: number;
  liftDamper: DamperState;
};

export const createState = (): DecolliderState => ({
  ...obstacleDistance.createState(),
  colliding: false,
  previous: [0, 0, 0],
  lift: 0,
  heightBeforeLift: 0,
  liftDamper: damping.createState(),
});

const scratchUp: Vec3 = [0, 0, 0];
const scratchAbove: Vec3 = [0, 0, 0];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchAhead: Vec3 = [0, 0, 0];
const scratchWay: Vec3 = [0, 0, 0];
const scratchLocal: Vec3 = [0, 0, 0];
const scratchLook: Quat = [0, 0, 0, 1];

function forget(state: DecolliderState): void {
  obstacleDistance.reset(state);
  state.colliding = false;
  state.lift = 0;
  damping.reset(state.liftDamper);
}

/** How far to lift `position` along `referenceUp` to stand `radius` above the ground, looking from `height` above. */
function groundLift(terrain: Obstacles, position: Vec3, point: Vec3 | null, radius: number, height: number): number {
  if (height <= 0) return 0;
  // The target stands above the ground, so looking from above it finds the ground over a camera far below it.
  const reach = height + (point ? Math.max(0, vec3.dot(vec3.subtract(scratchAbove, point, position), scratchUp)) : 0);
  const above = vec3.scaleAndAdd(scratchAbove, position, scratchUp, reach);
  const fraction = clamp(terrain.cast(above, position, radius), 0, 1);
  return fraction < 1 ? (1 - fraction) * reach + lineOfSight.PRECISION : 0;
}

/** Lowers the lift from last frame's toward `needed`, never below it. */
function settleLift(state: DecolliderState, needed: number, rise: number, time: DampingConstant, dt: number): number {
  const damper = state.liftDamper;
  if (needed >= state.lift || damping.isInstant(time)) {
    damping.reset(damper);
    return needed;
  }
  if (!damper.hasUpdated) damping.start(damper);
  // A camera that rises on its own keeps its height, so the lift never carries it higher.
  damper.value = Math.max(needed, state.lift - Math.max(rise, 0));
  return Math.max(damping.damp(damper, needed, time, dt).value, needed);
}

/** Whether a sphere of `radius` at `position` touches an obstacle: a cast that starts on one gets nowhere. */
function touches(obstacles: Obstacles, position: Vec3, radius: number): boolean {
  const ahead = vec3.scaleAndAdd(scratchAhead, position, scratchDirection, -lineOfSight.PRECISION);
  return obstacles.cast(position, ahead, radius) <= 0;
}

/** Whether the camera touches an obstacle at `position`, or passed into or through one on its way from `previous`. */
function runsInto(obstacles: Obstacles, previous: Vec3 | null, position: Vec3, radius: number): boolean {
  // A sphere swept clear from last frame's spot neither touches nor passes anything.
  if (previous && obstacles.cast(previous, position, radius) >= 1) return false;
  return touches(obstacles, position, radius) || (previous !== null && obstacles.cast(previous, position, 0) < 1);
}

/** How far a sphere of `radius` gets from `distance` off `point` toward the camera out to `position`: `1` all the way. */
function wayBack(obstacles: Obstacles, point: Vec3, distance: number, position: Vec3, radius: number): number {
  return obstacles.cast(vec3.scaleAndAdd(scratchWay, point, scratchDirection, distance), position, radius);
}

/**
 * Lifts `out` above the `terrain` and keeps it out of `obstacles`, on its target's side, keeping the target where it
 * was on screen. Returns `true` while the camera moves.
 */
export function update(
  out: CameraState,
  state: DecolliderState,
  params: DecolliderParams,
  obstacles: Obstacles | null,
  terrain: Obstacles | null,
  dt: number,
  justActivated: boolean,
): boolean {
  if (justActivated) forget(state);
  const held = state.colliding;
  state.colliding = false;
  const { decollision, terrainResolution } = params;
  const radius = Math.max(params.cameraRadius, 0);
  const ground = terrainResolution.enabled ? terrain : null;
  const height = terrainResolution.maximumRaycast;
  const point = lineOfSight.target(out);
  if (point) cameraSpace.fromWorld(scratchLocal, out.position, out.quaternion, point);
  vec3.normalize(scratchUp, out.referenceUp);

  const heightBeforeLift = vec3.dot(out.position, scratchUp);
  const needed = ground ? groundLift(ground, out.position, point, radius, height) : 0;
  state.lift = settleLift(state, needed, heightBeforeLift - state.heightBeforeLift, terrainResolution.damping, dt);
  state.heightBeforeLift = heightBeforeLift;
  let moving = state.lift !== needed;
  let moved = state.lift > 0;
  vec3.scaleAndAdd(out.position, out.position, scratchUp, state.lift);

  const walls = decollision.enabled ? obstacles : null;
  const distance = point ? vec3.length(vec3.subtract(scratchDirection, out.position, point)) : 0;
  if (walls && point && distance >= lineOfSight.ON_TARGET) {
    vec3.scale(scratchDirection, scratchDirection, 1 / distance);
    const returning = state.displacement > 0 && state.distance < distance;
    let back = returning && !held ? wayBack(walls, point, state.distance, out.position, radius) : 1;
    // Swept clear on its way back, the camera neither touches nor passes anything.
    const ranInto =
      held ||
      ((!returning || back < 1) && runsInto(walls, state.hasPrevious ? state.previous : null, out.position, radius));
    vec3.copy(state.previous, out.position);
    let goal = distance;
    // An obstacle it ran into keeps the camera on its target's side until nothing stands between them.
    if (ranInto) {
      const fraction = lineOfSight.cast(walls, point, out.position, radius);
      state.colliding = fraction < 1;
      if (state.colliding) goal = Math.max(0, fraction * distance - lineOfSight.PRECISION);
    }
    if (!state.colliding && returning) {
      // On its way back the camera stops before what it meets.
      if (held) back = wayBack(walls, point, state.distance, out.position, radius);
      if (back < 1) goal = state.distance + Math.max(0, back * (distance - state.distance) - lineOfSight.PRECISION);
    }
    moving =
      obstacleDistance.update(state, distance, goal, decollision.smoothingTime, 0, decollision.damping, dt) || moving;
    if (state.displacement > 0) {
      moved = true;
      vec3.scaleAndAdd(out.position, point, scratchDirection, state.distance);
      // Pushed toward the target, the camera can sink into the ground, which lifts it again at once.
      const again = ground ? groundLift(ground, out.position, point, radius, height) : 0;
      if (again > 0) {
        vec3.scaleAndAdd(out.position, out.position, scratchUp, again);
        state.lift = 0;
      }
    }
  } else {
    obstacleDistance.reset(state);
  }

  if (point && moved && scratchLocal[2] < 0) {
    lookRotation(scratchLook, out.position, point, out.referenceUp, out.quaternion);
    cameraSpace.rotateToDirection(out.quaternion, scratchLook, scratchLocal);
  }
  return moving;
}
