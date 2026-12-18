import { clamp, lerp, repeat, vec3, type Vec3 } from 'math';

import { dataSchema, objectSchema, standardSchema, vector } from './dataSchema';

/** How a position along a spline is measured: distance from the start, `0`-`1` of its length, or knot index. */
export type SplinePositionUnits = 'distance' | 'normalized' | 'knot';

/** A centripetal Catmull-Rom curve through `knots`, without `tension` the same as three's default `CatmullRomCurve3`. */
export type Spline = {
  knots: Vec3[];
  closed: boolean;
  /** Per knot: `0` rounds the curve through it, toward `1` the turn tightens into a sharp corner. */
  tension: number[];
  segmentCount: number;
  length: number;
  /** Cubic coefficients per segment: c0-c3 for x, then y, then z. */
  coefficients: number[];
  /** Distance from the start at evenly spaced steps through each segment, plus the end. */
  arcLengths: number[];
};

const samplesPerSegment = 32;

const scratchBefore: Vec3 = [0, 0, 0];
const scratchAfter: Vec3 = [0, 0, 0];
const scratchPrevious: Vec3 = [0, 0, 0];
const scratchCurrent: Vec3 = [0, 0, 0];
const scratchChord: Vec3 = [0, 0, 0];
const scratchToPoint: Vec3 = [0, 0, 0];

export type SplineOptions = {
  /** Whether the curve loops from the last knot back to the first. */
  closed?: boolean;
  /** How sharply the curve turns at each knot: one value for all of them, or one per knot (missing ones are `0`). */
  tension?: number | readonly number[];
};

/** Builds the curve and its length table once; knots changed later need a new `create`. */
export function create(knots: readonly Vec3[] = [], { closed = false, tension = 0 }: SplineOptions = {}): Spline {
  const count = knots.length;
  const segmentCount = count < 2 ? 0 : closed ? count : count - 1;
  const spline: Spline = {
    knots: knots.map((knot) => vec3.clone(knot)),
    closed,
    tension: knots.map((_, index) => (typeof tension === 'number' ? tension : (tension[index] ?? 0))),
    segmentCount,
    length: 0,
    coefficients: new Array<number>(segmentCount * 12).fill(0),
    arcLengths: new Array<number>(segmentCount * samplesPerSegment + 1).fill(0),
  };
  for (let segment = 0; segment < segmentCount; segment++) buildSegment(spline, segment);
  measure(spline);
  return spline;
}

export const optionsSchema = /* @__PURE__ */ standardSchema<SplineOptions>(() =>
  objectSchema({ closed: { type: 'boolean' }, tension: { anyOf: [{ type: 'number' }, numberList()] } }, []),
);
export const schema = /* @__PURE__ */ dataSchema(create, {
  knots: (options) => ({ type: 'array', items: vector(options, 3) }),
  tension: numberList,
  coefficients: numberList,
  arcLengths: numberList,
});

function numberList() {
  return { type: 'array', items: { type: 'number' } };
}

function buildSegment(spline: Spline, segment: number): void {
  const { knots, closed } = spline;
  const count = knots.length;
  const p1 = knots[segment % count];
  const p2 = knots[(segment + 1) % count];
  const scale1 = 1 - spline.tension[segment % count];
  const scale2 = 1 - spline.tension[(segment + 1) % count];
  // An open spline's ends get a mirrored neighbour, so the curve leaves them heading straight at the next knot.
  const p0 = closed || segment > 0 ? knots[(segment - 1 + count) % count] : mirror(scratchBefore, knots[0], knots[1]);
  const p3 =
    closed || segment + 2 < count
      ? knots[(segment + 2) % count]
      : mirror(scratchAfter, knots[count - 1], knots[count - 2]);

  let dt0 = Math.pow(vec3.squaredDistance(p0, p1), 0.25);
  let dt1 = Math.pow(vec3.squaredDistance(p1, p2), 0.25);
  let dt2 = Math.pow(vec3.squaredDistance(p2, p3), 0.25);
  if (dt1 < 1e-4) dt1 = 1;
  if (dt0 < 1e-4) dt0 = dt1;
  if (dt2 < 1e-4) dt2 = dt1;

  for (let axis = 0; axis < 3; axis++) {
    const x0 = p0[axis];
    const x1 = p1[axis];
    const x2 = p2[axis];
    const x3 = p3[axis];
    const t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1 * scale1;
    const t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1 * scale2;
    const offset = segment * 12 + axis * 4;
    spline.coefficients[offset] = x1;
    spline.coefficients[offset + 1] = t1;
    spline.coefficients[offset + 2] = -3 * x1 + 3 * x2 - 2 * t1 - t2;
    spline.coefficients[offset + 3] = 2 * x1 - 2 * x2 + t1 + t2;
  }
}

const mirror = (out: Vec3, end: Vec3, next: Vec3): Vec3 => vec3.subtract(out, vec3.scale(out, end, 2), next);

function measure(spline: Spline): void {
  const { arcLengths, segmentCount } = spline;
  if (segmentCount === 0) return;
  evaluate(scratchPrevious, spline, 0);
  for (let i = 1; i < arcLengths.length; i++) {
    evaluate(scratchCurrent, spline, i / samplesPerSegment);
    arcLengths[i] = arcLengths[i - 1] + vec3.distance(scratchPrevious, scratchCurrent);
    vec3.copy(scratchPrevious, scratchCurrent);
  }
  spline.length = arcLengths[arcLengths.length - 1];
}

/** Point at `knot` in knot units, which must be within `[0, segmentCount]`. */
function evaluate(out: Vec3, spline: Spline, knot: number): Vec3 {
  const segment = Math.min(Math.floor(knot), spline.segmentCount - 1);
  const t = knot - segment;
  const c = spline.coefficients;
  for (let axis = 0; axis < 3; axis++) {
    const o = segment * 12 + axis * 4;
    out[axis] = c[o] + t * (c[o + 1] + t * (c[o + 2] + t * c[o + 3]));
  }
  return out;
}

function derivative(out: Vec3, spline: Spline, knot: number): Vec3 {
  const segment = Math.min(Math.floor(knot), spline.segmentCount - 1);
  const t = knot - segment;
  const c = spline.coefficients;
  for (let axis = 0; axis < 3; axis++) {
    const o = segment * 12 + axis * 4;
    out[axis] = c[o + 1] + t * (2 * c[o + 2] + 3 * t * c[o + 3]);
  }
  return out;
}

/** Knot position at `distance`, which must be within `[0, length]`. */
function distanceToKnot(spline: Spline, distance: number): number {
  const lengths = spline.arcLengths;
  let low = 0;
  let high = lengths.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (lengths[middle] <= distance) low = middle;
    else high = middle - 1;
  }
  const span = lengths[low + 1] - lengths[low];
  return (low + (span > 0 ? (distance - lengths[low]) / span : 0)) / samplesPerSegment;
}

/** Distance at `knot`, which must be within `[0, segmentCount]`. */
function knotToDistance(spline: Spline, knot: number): number {
  const lengths = spline.arcLengths;
  const step = knot * samplesPerSegment;
  const index = Math.min(Math.floor(step), lengths.length - 2);
  return lerp(lengths[index], lengths[index + 1], step - index);
}

/** The end of the spline in `units`: its length, `1`, or its segment count. */
export function maxPosition(spline: Spline, units: SplinePositionUnits): number {
  if (units === 'distance') return spline.length;
  if (units === 'normalized') return 1;
  return spline.segmentCount;
}

/** `position` on the spline: wrapped around a closed one, clamped to the ends of an open one. */
export function standardize(spline: Spline, position: number, units: SplinePositionUnits): number {
  const max = maxPosition(spline, units);
  if (!(max > 0)) return 0;
  if (!spline.closed) return clamp(position, 0, max);
  return repeat(position, max);
}

/** Distance from the start at `position` in `units`. */
export function toDistance(spline: Spline, position: number, units: SplinePositionUnits): number {
  if (spline.segmentCount === 0) return 0;
  const standard = standardize(spline, position, units);
  if (units === 'distance') return standard;
  if (units === 'normalized') return standard * spline.length;
  return knotToDistance(spline, standard);
}

/** Position in `units` at `distance` from the start. */
export function fromDistance(spline: Spline, distance: number, units: SplinePositionUnits): number {
  if (spline.segmentCount === 0) return 0;
  const standard = standardize(spline, distance, 'distance');
  if (units === 'distance') return standard;
  if (units === 'normalized') return spline.length > 0 ? standard / spline.length : 0;
  return distanceToKnot(spline, standard);
}

/** Point at `distance` from the start. */
export function pointAt(out: Vec3, spline: Spline, distance: number): Vec3 {
  if (spline.segmentCount === 0) return spline.knots.length > 0 ? vec3.copy(out, spline.knots[0]) : vec3.zero(out);
  return evaluate(out, spline, distanceToKnot(spline, standardize(spline, distance, 'distance')));
}

/** Unit direction of travel at `distance` from the start, or zero where the curve stands still. */
export function tangentAt(out: Vec3, spline: Spline, distance: number): Vec3 {
  if (spline.segmentCount === 0) return vec3.zero(out);
  derivative(out, spline, distanceToKnot(spline, standardize(spline, distance, 'distance')));
  return vec3.normalize(out, out);
}

let bestKnot = 0;
let bestDistance = Infinity;

function sample(spline: Spline, point: Vec3, knot: number): void {
  const distance = vec3.squaredDistance(evaluate(scratchCurrent, spline, knot), point);
  if (distance < bestDistance) {
    bestDistance = distance;
    bestKnot = knot;
  }
}

/** Tries the foot of `point` on the chord from `knot` to `side` knots away, exact where the curve runs straight. */
function sampleChord(spline: Spline, point: Vec3, knot: number, side: number): void {
  evaluate(scratchPrevious, spline, knot);
  evaluate(scratchCurrent, spline, standardize(spline, knot + side, 'knot'));
  vec3.subtract(scratchChord, scratchCurrent, scratchPrevious);
  const lengthSquared = vec3.squaredLength(scratchChord);
  if (lengthSquared === 0) return;
  const t = clamp(vec3.dot(vec3.subtract(scratchToPoint, point, scratchPrevious), scratchChord) / lengthSquared, 0, 1);
  sample(spline, point, standardize(spline, knot + side * t, 'knot'));
}

/**
 * Distance from the start to the point of the spline nearest to `point`. Samples every segment `resolution` times,
 * then `iterations` times samples more finely around the best sample.
 */
export function nearest(spline: Spline, point: Vec3, resolution = 4, iterations = 2): number {
  const { segmentCount } = spline;
  if (segmentCount === 0) return 0;
  const samples = Math.max(1, Math.round(resolution));
  const refinement = Math.max(2, samples);
  let step = 1 / samples;
  bestKnot = 0;
  bestDistance = Infinity;
  for (let i = 0; i <= segmentCount * samples; i++) sample(spline, point, i * step);
  for (let iteration = 0; iteration < iterations; iteration++) {
    const around = bestKnot;
    step /= refinement;
    for (let i = -refinement; i <= refinement; i++) {
      sample(spline, point, standardize(spline, around + i * step, 'knot'));
    }
  }
  const around = bestKnot;
  sampleChord(spline, point, around, -step);
  sampleChord(spline, point, around, step);
  return knotToDistance(spline, bestKnot);
}
