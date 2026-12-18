import { clamp, vec3, type Quat, type Vec3 } from 'math';

import * as cameraSpace from '../cameraSpace';
import type { CameraState } from '../cameraState';
import { dataSchema, objectSchema, selectSchema, standardSchema } from '../dataSchema';
import type { Obstacles } from '../Obstacles';
import { withDefaults } from '../params';
import { definePiece, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import { lookRotation } from '../aim/lookRotation';
import type { DamperState, DampingConstant } from '../damping/damping';
import { blocks } from '../obstacles/blocks';

import * as lineOfSight from './lineOfSight';
import * as obstacleDistance from './obstacleDistance';
import type { ObstacleDistanceState } from './obstacleDistance';

export type DecolliderDecollision = {
  enabled: boolean;
  /** Distance past `cameraRadius` the camera keeps from its target, in world units, up to an obstacle in between. */
  minimumDistanceFromTarget: number;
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

export type Decollider = DecolliderParams & DecolliderState;
type Input = PieceInput<DecolliderParams, DecolliderState>;
const createMemory = (): DecolliderState => ({
  ...obstacleDistance.createState(),
  colliding: false,
  previous: [0, 0, 0],
  lift: 0,
  heightBeforeLift: 0,
  liftDamper: damping.createState(),
});

const piece = /* @__PURE__ */ definePiece<DecolliderParams, DecolliderState>(
  () => ({
    cameraRadius: 0.4,
    decollision: { enabled: true, minimumDistanceFromTarget: 0, damping: 0.5, smoothingTime: 0 },
    terrainResolution: { enabled: true, maximumRaycast: 10, damping: 0.5 },
  }),
  createMemory,
);
export const { createState, reset, start, stop } = piece;

export function createParams(settings: DecolliderSettings = {}): DecolliderParams {
  const defaults = piece.createParams();
  return {
    cameraRadius: settings.cameraRadius ?? defaults.cameraRadius,
    decollision: withDefaults(defaults.decollision, settings.decollision),
    terrainResolution: withDefaults(defaults.terrainResolution, settings.terrainResolution),
  };
}

export function create(settings?: DecolliderSettings) {
  return Object.assign(createParams(settings), createState());
}

export const decollisionSchema = /* @__PURE__ */ dataSchema(() => createParams().decollision, { damping: 'damping' });
export const terrainResolutionSchema = /* @__PURE__ */ dataSchema(() => createParams().terrainResolution, {
  damping: 'damping',
});
export const schema = /* @__PURE__ */ dataSchema(create, {
  heldTime: 'nullableNumber',
  decollision: decollisionSchema,
  terrainResolution: terrainResolutionSchema,
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);
export const settingsSchema = /* @__PURE__ */ standardSchema<DecolliderSettings>((options) =>
  objectSchema(
    {
      cameraRadius: { type: 'number' },
      decollision: { ...decollisionSchema['~standard'].jsonSchema.output(options), required: [] },
      terrainResolution: { ...terrainResolutionSchema['~standard'].jsonSchema.output(options), required: [] },
    },
    [],
  ),
);

const scratchUp: Vec3 = [0, 0, 0];
const scratchAbove: Vec3 = [0, 0, 0];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchAhead: Vec3 = [0, 0, 0];
const scratchWay: Vec3 = [0, 0, 0];
const scratchLocal: Vec3 = [0, 0, 0];
const scratchLook: Quat = [0, 0, 0, 1];
const scratchStart: Vec3 = [0, 0, 0];
const scratchMoved: Vec3 = [0, 0, 0];
const scratchFramed: Vec3 = [0, 0, 0];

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
  // A sphere swept clear from last frame's spot neither touches nor passes anything. A standing one has no sweep.
  if (previous && !vec3.equals(previous, position) && !blocks(obstacles, previous, position, radius)) return false;
  return touches(obstacles, position, radius) || (previous !== null && blocks(obstacles, previous, position, 0));
}

/** How far from its target an obstacle holds the camera: `nearest` at least, unless the line meets it first. */
function heldAt(
  walls: Obstacles,
  point: Vec3,
  position: Vec3,
  clear: number,
  distance: number,
  nearest: number,
): number {
  const stop = clear - lineOfSight.PRECISION;
  if (stop >= nearest) return stop;
  const line = clamp(walls.cast(point, position, 0), 0, 1);
  const reach = line < 1 ? line * distance - lineOfSight.PRECISION : distance;
  return Math.max(stop, Math.min(nearest, reach), 0);
}

/** The point the camera hangs from: the Body's target, or the Aim's when the camera stands on the Body's. */
function anchorOf(out: CameraState): Vec3 | null {
  const onTarget = vec3.squaredDistance(out.target, out.position) <= lineOfSight.ON_TARGET * lineOfSight.ON_TARGET;
  if (out.hasTarget && !onTarget) return out.target;
  return out.hasLookAtTarget ? out.lookAtTarget : null;
}

/**
 * Lifts `out` above the `terrain` and keeps it out of `obstacles`, on the side of the target it hangs from, keeping
 * the target it looks at where it was on screen. Returns `true` while the camera moves.
 */
export function update(
  out: CameraState,
  params: Input,
  obstacles: Obstacles | null,
  terrain: Obstacles | null,
  dt: number,
): boolean {
  const state = piece.stateOf(params);
  const held = state.colliding;
  state.colliding = false;
  const { decollision, terrainResolution } = params;
  const radius = Math.max(params.cameraRadius, 0);
  const ground = terrainResolution.enabled ? terrain : null;
  const height = terrainResolution.maximumRaycast;
  const point = anchorOf(out);
  const framed = lineOfSight.target(out);
  if (framed) cameraSpace.fromWorld(scratchLocal, out.position, out.quaternion, framed);
  vec3.copy(scratchStart, out.position);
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
  const nearest = Math.max(decollision.minimumDistanceFromTarget, 0) + radius + lineOfSight.PRECISION;
  if (walls && point && distance >= lineOfSight.ON_TARGET) {
    vec3.scale(scratchDirection, scratchDirection, 1 / distance);
    const ranInto = held || runsInto(walls, state.hasPrevious ? state.previous : null, out.position, radius);
    vec3.copy(state.previous, out.position);
    let goal = distance;
    // An obstacle it ran into keeps the camera on its target's side until nothing stands between them.
    if (ranInto) {
      const fraction = lineOfSight.cast(walls, point, out.position, radius);
      state.colliding = fraction < 1;
      if (state.colliding) goal = heldAt(walls, point, out.position, fraction * distance, distance, nearest);
    }
    if (!state.colliding && state.displacement > 0) {
      // On its way back the camera stops before what it meets.
      const from = Math.min(state.distance, distance);
      const way = vec3.scaleAndAdd(scratchWay, point, scratchDirection, from);
      const back = lineOfSight.cast(walls, way, out.position, radius);
      if (back < 1) goal = from + Math.max(0, back * (distance - from) - lineOfSight.PRECISION);
    }
    moving =
      obstacleDistance.update(state, distance, goal, decollision.smoothingTime, 0, decollision.damping, dt) || moving;
    if (state.displacement > 0) {
      moved = true;
      vec3.scaleAndAdd(out.position, point, scratchDirection, state.distance);
      // Pushed toward the target, the camera can sink into the ground, which lifts it again at once.
      const again = ground ? groundLift(ground, out.position, point, radius, height) : 0;
      if (again > 0) vec3.scaleAndAdd(out.position, out.position, scratchUp, again);
    }
  } else {
    obstacleDistance.reset(state);
  }

  if (framed && moved && scratchLocal[2] < 0) {
    // A point the camera moved up to or past is framed from further along its line, ahead of the camera.
    const toFramed = vec3.subtract(scratchFramed, framed, scratchStart);
    const depth = vec3.length(toFramed);
    const ahead = vec3.dot(vec3.subtract(scratchMoved, out.position, scratchStart), toFramed) / depth + nearest;
    vec3.scaleAndAdd(scratchFramed, scratchStart, toFramed, Math.max(1, ahead / depth));
    lookRotation(scratchLook, out.position, scratchFramed, out.referenceUp, out.quaternion);
    cameraSpace.rotateToDirection(out.quaternion, scratchLook, scratchLocal, out.referenceUp);
  }
  return moving;
}
