export { readCameraState, writeCameraLens, writeCameraState, writeCameraTransform } from './camera';
export { CameraFrustumHelperThree } from './CameraFrustumHelperThree';
export { createSpline, type SplineSource } from './createSpline';
export { KlippThree, type KlippThreeOptions } from './KlippThree';
export { MeshObstaclesThree, type MeshObstaclesThreeOptions } from './obstacles/MeshObstaclesThree';
export { readTargetExtent } from './readTargetExtent';
export { readTargetPose, readTargetRotation } from './readTargetPose';
export { VirtualCameraThree, type InitialCameraState, type VirtualCameraThreeOptions } from './VirtualCameraThree';

export { HardLookAtAimThree } from './aim/HardLookAtAimThree';
export { PanTiltAimThree } from './aim/PanTiltAimThree';
export { RotateWithFollowTargetAimThree } from './aim/RotateWithFollowTargetAimThree';
export { RotationComposerAimThree, type RotationComposerThreeOptions } from './aim/RotationComposerAimThree';
export { SplineDollyLookAtTargetsAimThree } from './aim/SplineDollyLookAtTargetsAimThree';

export { FollowBodyThree, type FollowThreeOptions } from './body/FollowBodyThree';
export { HardLockToTargetBodyThree } from './body/HardLockToTargetBodyThree';
export { OrbitFollowBodyThree, type OrbitFollowThreeOptions } from './body/OrbitFollowBodyThree';
export { OrbitFollowHelperThree } from './body/OrbitFollowHelperThree';
export { PositionComposerBodyThree, type PositionComposerThreeOptions } from './body/PositionComposerBodyThree';
export { SplineDollyBodyThree, type SplineDollyThreeOptions } from './body/SplineDollyBodyThree';
export { SplineHelperThree } from './body/SplineHelperThree';

export { KlippControlsThree, type KlippControlsThreeOptions } from './controls/KlippControlsThree';

export { Predictor } from './damping/Predictor';
export { QuaternionDamper } from './damping/QuaternionDamper';
export { Vector3Damper } from './damping/Vector3Damper';

export { CameraOffsetExtensionThree, type CameraOffsetThreeOptions } from './extension/CameraOffsetExtensionThree';
export { ConfinerExtensionThree } from './extension/ConfinerExtensionThree';
export { FollowZoomExtensionThree } from './extension/FollowZoomExtensionThree';
export { GroupFramingExtensionThree, type GroupFramingThreeOptions } from './extension/GroupFramingExtensionThree';
export { SplineRollHelperThree } from './extension/SplineRollHelperThree';
export { TargetGroup, type TargetGroupMember } from './extension/TargetGroup';

export {
  BasicMultiChannelPerlinNoiseThree,
  type BasicMultiChannelPerlinThreeOptions,
} from './noise/BasicMultiChannelPerlinNoiseThree';

export type { ConfinerBoundsThree } from './resolve/resolveConfinerBounds';
export { resolveVector3, type Vector3Like } from './resolve/resolveVector3';
export { resolveTargetPosition, resolveTargetRotation, type RefLike, type Target } from './resolve/Target';
export { readSlot, TargetRegistry, type RegisteredTarget, type TargetSlot } from './resolve/TargetRegistry';
