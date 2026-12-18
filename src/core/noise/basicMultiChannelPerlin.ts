import { degreesToRadians, EulerOrder, quat, vec3, type Euler, type Quat, type Vec3 } from 'math';
import { perlin2d } from 'math/noise';

import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

export type BasicMultiChannelPerlinParams = {
  /** Per-axis positional shake amplitude in camera-local space. */
  positionAmplitude: Vec3;
  /** Per-axis oscillation speed for position noise. */
  positionFrequency: Vec3;
  /** Per-axis rotational shake amplitude in degrees. */
  rotationAmplitude: Vec3;
  /** Per-axis oscillation speed for rotation noise. */
  rotationFrequency: Vec3;
  /** Multiplies every amplitude at once. */
  amplitudeGain: number;
  /** Multiplies every channel's frequency. */
  frequencyGain: number;
  /** Response time for changes to `amplitudeGain`. */
  amplitudeDamping: DampingConstant;
  /** Where in the noise field the six channels read. Layers with different seeds shake differently. */
  seed: number;
};

export type BasicMultiChannelPerlinState = {
  amplitudeGainDamper: DamperState;
  effectiveAmplitudeGain: number;
  positionPhase: Vec3;
  rotationPhase: Vec3;
};

export type BasicMultiChannelPerlin = BasicMultiChannelPerlinParams & BasicMultiChannelPerlinState;
type Input = PieceInput<BasicMultiChannelPerlinParams, BasicMultiChannelPerlinState>;
const piece = /* @__PURE__ */ definePiece<BasicMultiChannelPerlinParams, BasicMultiChannelPerlinState>(
  () => ({
    positionAmplitude: [0, 0, 0],
    positionFrequency: [1, 1, 1],
    rotationAmplitude: [0, 0, 0],
    rotationFrequency: [1, 1, 1],
    amplitudeGain: 1,
    frequencyGain: 1,
    amplitudeDamping: 0,
    seed: 0,
  }),
  () => ({
    amplitudeGainDamper: damping.createState(),
    effectiveAmplitudeGain: 1,
    positionPhase: [0, 0, 0],
    rotationPhase: [0, 0, 0],
  }),
  { keep: ['positionPhase', 'rotationPhase'] },
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, { amplitudeDamping: 'damping' });
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

// One fixed noise field for every layer. A seed says where in it a layer reads, so a layer holds no tables.
const field = /* @__PURE__ */ perlin2d.create(0);

// A channel reads along a row of the field, mid-cell and so off the lattice lines, where the gradients can become
// degenerate. The rows of a layer are two cells apart, so that no two of its channels share a gradient.
const ROW_SPACING = 2;
// The field repeats after 256 cells, which leaves 128 such rows for a seed to start from.
const ROWS = 128;
// Turns of the golden ratio spread seeds evenly over those rows, whole seeds and fractions alike.
const SEED_TURN = 0.6180339887498949;
// Cells a seed slides a layer along its rows. No small multiple of it is a multiple of the 256.
const SEED_SLIDE = 37.13;

/** One channel's noise at `phase`: channels 0 to 2 move the position, 3 to 5 the rotation. */
function sample(seed: number, channel: number, phase: number): number {
  const row = Math.floor(((seed * SEED_TURN) % 1) * ROWS) + channel;
  return perlin2d.sample(field, phase + seed * SEED_SLIDE, row * ROW_SPACING + 0.5);
}

const scratchOffset: Vec3 = [0, 0, 0];
const scratchEuler: Euler = [0, 0, 0, EulerOrder.XYZ];
const scratchRotation: Quat = [0, 0, 0, 1];

/** Adds Perlin position and rotation noise to `out`, in camera-local space. */
export function update(out: CameraState, params: Input, dt: number): void {
  const state = piece.stateOf(params);
  const { positionPhase, rotationPhase } = state;
  const frequencyStep = dt * params.frequencyGain;
  positionPhase[0] += frequencyStep * params.positionFrequency[0];
  positionPhase[1] += frequencyStep * params.positionFrequency[1];
  positionPhase[2] += frequencyStep * params.positionFrequency[2];
  rotationPhase[0] += frequencyStep * params.rotationFrequency[0];
  rotationPhase[1] += frequencyStep * params.rotationFrequency[1];
  rotationPhase[2] += frequencyStep * params.rotationFrequency[2];

  if (damping.isInstant(params.amplitudeDamping)) {
    state.effectiveAmplitudeGain = params.amplitudeGain;
  } else {
    state.amplitudeGainDamper.value = state.effectiveAmplitudeGain;
    state.effectiveAmplitudeGain = damping.damp(
      state.amplitudeGainDamper,
      params.amplitudeGain,
      params.amplitudeDamping,
      dt,
    ).value;
  }
  const gain = state.effectiveAmplitudeGain;
  const { positionAmplitude, rotationAmplitude, seed } = params;

  // A part with no amplitude adds nothing, so skip sampling it.
  if (positionAmplitude[0] !== 0 || positionAmplitude[1] !== 0 || positionAmplitude[2] !== 0) {
    vec3.set(
      scratchOffset,
      sample(seed, 0, positionPhase[0]) * positionAmplitude[0],
      sample(seed, 1, positionPhase[1]) * positionAmplitude[1],
      sample(seed, 2, positionPhase[2]) * positionAmplitude[2],
    );
    vec3.scale(scratchOffset, scratchOffset, gain);
    vec3.transformQuat(scratchOffset, scratchOffset, out.quaternion);
    vec3.add(out.position, out.position, scratchOffset);
  }

  if (rotationAmplitude[0] !== 0 || rotationAmplitude[1] !== 0 || rotationAmplitude[2] !== 0) {
    scratchEuler[0] = degreesToRadians(sample(seed, 3, rotationPhase[0]) * rotationAmplitude[0]) * gain;
    scratchEuler[1] = degreesToRadians(sample(seed, 4, rotationPhase[1]) * rotationAmplitude[1]) * gain;
    scratchEuler[2] = degreesToRadians(sample(seed, 5, rotationPhase[2]) * rotationAmplitude[2]) * gain;
    quat.multiply(out.quaternion, out.quaternion, quat.fromEuler(scratchRotation, scratchEuler));
  }
}
