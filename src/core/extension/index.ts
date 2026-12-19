export * as cameraOffset from './cameraOffset';
export type { CameraOffsetParams } from './cameraOffset';
export { CameraOffsetExtension, type CameraOffsetOptions } from './CameraOffsetExtension';

export * as confiner from './confiner';
export type { ConfinerBounds, ConfinerParams } from './confiner';
export { ConfinerExtension, type ConfinerOptions } from './ConfinerExtension';

export * as decollider from './decollider';
export type {
  Decollider,
  DecolliderDecollision,
  DecolliderParams,
  DecolliderSettings,
  DecolliderState,
  DecolliderTerrainResolution,
} from './decollider';
export { DecolliderExtension, type DecolliderOptions } from './DecolliderExtension';

export * as deoccluder from './deoccluder';
export type { Deoccluder, DeoccluderParams, DeoccluderState } from './deoccluder';
export { DeoccluderExtension, type DeoccluderOptions } from './DeoccluderExtension';

export * as followZoom from './followZoom';
export type { FollowZoom, FollowZoomParams, FollowZoomState } from './followZoom';
export { FollowZoomExtension, type FollowZoomOptions } from './FollowZoomExtension';

export * as groupFraming from './groupFraming';
export type {
  GroupFraming,
  GroupFramingFitMode,
  GroupFramingMode,
  GroupFramingParams,
  GroupFramingState,
  GroupMember,
  GroupPositionMode,
} from './groupFraming';
export { GroupFramingExtension, type GroupFramingOptions } from './GroupFramingExtension';

export * as lens from './lens';
export type { Lens, LensParams, LensState } from './lens';
export { LensExtension, type LensOptions } from './LensExtension';

export * as recomposer from './recomposer';
export type { RecomposerParams } from './recomposer';
export { RecomposerExtension, type RecomposerOptions } from './RecomposerExtension';

export * as shotQualityEvaluator from './shotQualityEvaluator';
export type {
  ShotQualityEvaluator,
  ShotQualityEvaluatorParams,
  ShotQualityEvaluatorState,
} from './shotQualityEvaluator';
export { ShotQualityEvaluatorExtension, type ShotQualityEvaluatorOptions } from './ShotQualityEvaluatorExtension';

export * as splineRoll from './splineRoll';
export type { SplineRollParams, SplineRollPoint } from './splineRoll';
export { SplineRollExtension, type SplineRollOptions } from './SplineRollExtension';
