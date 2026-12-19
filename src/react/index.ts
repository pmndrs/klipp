export { CameraFrustumHelper, type CameraFrustumHelperProps } from './CameraFrustumHelper';
export { Klipp, type KlippProps } from './Klipp';
export { useKlipp } from './KlippContext';
export type { CameraTransitionEventProps } from './useCameraEvent';
export { useWhileOnScreen } from './useWhileOnScreen';
export { VirtualCamera, type VirtualCameraProps, type WhileOnScreenProps } from './VirtualCamera';
export { useIsActiveVirtualCamera, useIsLiveVirtualCamera, useVirtualCamera } from './VirtualCameraContext';

/** Aim components control a `<VirtualCamera>`'s rotation. Use at most one per camera. */
export * as Aim from './aim/Aim';
export * from './aim/Aim';

/** Body components control a `<VirtualCamera>`'s position. Use at most one per camera. */
export * as Body from './body/Body';
export * from './body/Body';

export { KlippControls, type KlippControlsEventProps, type KlippControlsProps } from './controls/KlippControls';

/** Extensions adjust the shot around the Body, Aim and Noise; one camera can have several. */
export * as Extension from './extension/Extension';
export * from './extension/Extension';

export { ClearShot, type ClearShotProps } from './groups/ClearShot';
export { MixingCamera, type MixingCameraProps } from './groups/MixingCamera';
export { SequencerCamera, type SequencerCameraProps } from './groups/SequencerCamera';

export { InputController, type InputControllerProps } from './input/InputController';

/** Noise components add position and rotation offsets to a virtual camera. Multiple noise components can stack. */
export * as Noise from './noise/Noise';
export * from './noise/Noise';

export { MeshObstacles, type MeshObstaclesProps } from './obstacles/MeshObstacles';
