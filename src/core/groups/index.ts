export { CameraManager, type CameraManagerOptions } from './CameraManager';

export * as clearShot from './shotChoice';
export type { ClearShotCandidate, ClearShotParams, ClearShotState } from './shotChoice';
export { ClearShot, type ClearShotOptions } from './ClearShot';

export * as mixing from './mixing';
export type { MixedCamera, MixingParams, MixingState } from './mixing';
export { MixingCamera, type MixingCameraOptions } from './MixingCamera';

export * as sequencer from './sequencer';
export type { SequencerInstruction, SequencerParams, SequencerState } from './sequencer';
export { SequencerCamera, type SequencerCameraOptions } from './SequencerCamera';
