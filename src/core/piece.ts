import { quat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from './basis';
import type { CameraState } from './cameraState';
import { withDefaults } from './params';

// Class adapters keep history on their state. A plain store or ECS row carries it directly.
export const pieceState = Symbol('pieceState');
export type PieceInput<P, S> = P & (S | { readonly [pieceState]: S });

type Shot = Readonly<Partial<CameraState>>;

export type PositionStart = { initialPosition: Vec3; hasInitialPosition: boolean };

export const positionStart = {
  create: (): PositionStart => ({ initialPosition: [0, 0, 0], hasInitialPosition: false }),
  keep: ['initialPosition', 'hasInitialPosition'] as const,
  capture(state: PositionStart, from?: Shot) {
    state.hasInitialPosition = !!from?.position;
    if (from?.position) vec3.copy(state.initialPosition, from.position);
    else vec3.set(state.initialPosition, 0, 0, 0);
  },
  take(state: PositionStart) {
    if (!state.hasInitialPosition) return;
    state.hasInitialPosition = false;
    return state.initialPosition;
  },
};

export type RotationStart = { initialRotation: Quat; hasInitialRotation: boolean };

export const rotationStart = {
  create: (): RotationStart => ({ initialRotation: [0, 0, 0, 1], hasInitialRotation: false }),
  keep: ['initialRotation', 'hasInitialRotation'] as const,
  capture(state: RotationStart, from?: Shot, referenceUp?: Vec3) {
    if (referenceUp) vec3.copy(referenceUp, from?.referenceUp ?? basis.up);
    state.hasInitialRotation = !!from?.quaternion;
    if (from?.quaternion) quat.copy(state.initialRotation, from.quaternion);
    else quat.identity(state.initialRotation);
  },
  take(state: RotationStart) {
    if (!state.hasInitialRotation) return;
    state.hasInitialRotation = false;
    return state.initialRotation;
  },
};

// A disabled piece and a direct activation must write to the same snapshot.
export type PendingStart = {
  capture: (from?: Shot) => void;
  read: () => Shot | undefined;
};

export function pendingPosition(state: PositionStart): PendingStart {
  const shot = { position: state.initialPosition };
  return {
    capture: (from) => positionStart.capture(state, from),
    read: () => (state.hasInitialPosition ? shot : undefined),
  };
}

export function pendingRotation(state: RotationStart, referenceUp?: Vec3): PendingStart {
  const shot = { quaternion: state.initialRotation, referenceUp };
  return {
    capture: (from) => rotationStart.capture(state, from, referenceUp),
    read: () => (state.hasInitialRotation ? shot : undefined),
  };
}

// Compile the fixed shape once. Only history fields are visited, even on a flat ECS row.
function restorer<T extends object>(defaults: T, keep: readonly (keyof T)[] = []): (out: T) => void {
  const writes: ((out: T) => void)[] = [];
  for (const key in defaults) {
    if (keep.includes(key)) continue;
    const value = defaults[key];
    if (value !== null && typeof value === 'object') {
      const restore = restorer<object>(value);
      writes.push((out) => restore(out[key] as object));
    } else {
      writes.push((out) => {
        out[key] = value;
      });
    }
  }
  return (out) => {
    for (let i = 0; i < writes.length; i++) writes[i](out);
  };
}

export function defineSettings<P extends object>(defaults: () => P) {
  function create(overrides?: Partial<P>): P {
    return withDefaults(defaults(), overrides);
  }
  return { create, createParams: create };
}

export function definePiece<P extends object, S extends object>(
  settings: () => P,
  memory: () => S & Record<Extract<keyof S, keyof P>, never>,
  options: {
    capture?: (state: S, from?: Shot) => void;
    keep?: readonly (keyof S)[];
    onReset?: (state: S) => void;
  } = {},
) {
  const { createParams } = defineSettings(settings);
  const restore = restorer<S>(memory(), options.keep);

  function stateOf(input: PieceInput<P, S>): S {
    return pieceState in input ? input[pieceState] : input;
  }

  function createState(): S {
    return memory();
  }

  function create(overrides?: Partial<P>): P & S {
    return Object.assign(createParams(overrides), createState());
  }

  function activate(state: S, from?: Shot): void {
    // The inherited shot may alias the history we're about to clear.
    options.capture?.(state, from);
    restore(state);
    options.onReset?.(state);
  }

  return { createParams, createState, create, activate, stateOf };
}
