import { CameraOffset } from './CameraOffset';
import { Confiner } from './Confiner';
import { Decollider } from './Decollider';
import { Deoccluder } from './Deoccluder';
import { FollowZoom } from './FollowZoom';
import { GroupFraming } from './GroupFraming';
import { Lens } from './Lens';
import { Recomposer } from './Recomposer';
import { ShotQualityEvaluator } from './ShotQualityEvaluator';
import { SplineRoll } from './SplineRoll';

/** Extensions adjust the shot around the Body, Aim and Noise; one camera can have several. */
export const Extension = {
  CameraOffset,
  Confiner,
  Decollider,
  Deoccluder,
  FollowZoom,
  GroupFraming,
  Lens,
  Recomposer,
  ShotQualityEvaluator,
  SplineRoll,
};
