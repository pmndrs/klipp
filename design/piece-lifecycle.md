# Piece lifecycle

A piece can use its own history only from the current run. It can use another piece’s output only if that piece supplied it this frame. Restarting a warm piece must give the same trajectory as starting a fresh piece with the same settings, persistent values, starting shot and future inputs.

## One record, one lifetime owner

`follow.create()` returns a flat record of settings and memory. Each field has a distinct key. The host owns the lifetime and creates one record per camera.

Plain core records expose [Standard JSON Schema](https://standardschema.dev/json-schema). The input describes what a host must supply. The output describes a complete record, including nested objects, list elements and fixed-length vectors. A piece with separate settings and memory exposes the same fields through `paramsSchema` and `stateSchema`. Other records follow their factory names, such as `groupFraming.memberSchema` for `createMember()`.

```ts
const body = follow.create({ damping: 0.4 });
follow.start(body, previousShot);
follow.update(shot, body, target, dt);
```

Plain JavaScript and ECS hosts use the same record. A class keeps settings on its public fields and memory in `state`. It forwards `start` and `update` to the namespace.

| Event         | Action                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Create        | Call `create()`. The first update starts automatically.                                                |
| Resume        | Pass a saved store to `update` with the next frame’s inputs.                                           |
| Restart       | Call `start(store)` to clear history in place.                                                         |
| Inherit       | Call `start(store, shot)` to replace any prior request with a snapshot of the fields the solver needs. |
| Missing input | Keep the snapshot until the input is usable.                                                           |
| Usable input  | Call `update` once. It consumes any snapshot, even at zero elapsed time.                               |

Capture fields before clearing history because the shot may alias it. A new start always replaces the previous request, even when the caller reuses a vector or quaternion. Each solver infers first use from its own history. A dolly keeps its damping history through a gap in tracking. Only `hasPlacement` tells an Aim or Extension that the distance is valid this frame. A follow camera keeps an initial position only while `hasInitialPosition` is true.

Plain stores can be cloned mid-run or while waiting. If a duration dolly uses a curve function, keep that callback outside the snapshot and reapply it after cloning.

## Data in a packet

Compose the output schemas of the records you send. For a shot with a subject, use `cameraState.schema` and `targetPose.schema`. If the receiver needs to continue damping, include the full `follow.schema` record. Send only `follow.paramsSchema` when the receiver owns the history.

Default records round-trip through JSON. Unbounded limits and unset numeric history use `null`. Timed blends accept a curve name, such as `'easeInOut'`. Custom callbacks, live mixer lookups and geometry acceleration structures stay local. Use the impulse options to generate an event with a local shape.

## What survives a restart

| Data                                                          | Rule                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| Settings, including damping, offsets and seed                 | Preserve                                             |
| Controls, held input, axis goals and Perlin phases            | Preserve explicitly. Restart the orbit recenter wait |
| Target binding, springs, prediction, playback and diagnostics | Restore factory defaults in place                    |
| Inherited fields                                              | Replace and consume once                             |
| Pose, scene up, obstacle queries, impulse field and time      | Borrow for the call                                  |

[The shared helper](../src/core/piece.ts) derives reset operations from memory defaults. It keeps nested objects and tuples in place so references remain valid. New fields reset unless explicitly preserved.

Each solver checks its own inputs before consuming a start. For example, a composer needs a target and a usable view. A nearest-point dolly needs a nonempty path and a target. Orbit controls can advance without a target while the binding and starting position wait.

Resolve inherited world directions in the receiving camera’s frame once the Body supplies its up vector. A later absolute command replaces the inherited value on that axis. Relative input adds to it, and a damped move eases from it.

Changing the logical subject calls `retarget` where applicable. It invalidates the captured binding or prediction and preserves damping and any pending start. Inspecting the orbit or testing which inputs are needed cannot claim a binding.

## Camera scheduling

| Question                               | Signal                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------- |
| Can this camera be selected?           | The camera’s `active` flag.                                             |
| Which camera did the mixer select?     | The `activated` event and the piece hook `onCameraActivated()`.         |
| Has the outgoing camera left the shot? | The `deactivated` event.                                                |
| When can a piece use its history?      | From `start(from?)` through the last `update(out, dt)` before `stop()`. |

- A piece occupies one slot on one camera. Moving it ends the old attachment, including its run. The old cleanup cannot remove a newer attachment. Attaching an enabled piece starts a run. Initial fields apply to pieces present before the camera's first frame.
- A run ends on disable, removal, restart or camera release. The camera calls an optional `stop()` once for cleanup. Re-enabling starts fresh unless `pendingStart.isPending()` reports a prepared start. In that case the camera resumes without replaying the request or losing later input.
- Standby, blending out and rejoining before release keep the current run. Releasing a group ends participating child runs recursively. Direct group updates preserve history between frames. The next run after release starts fresh.
- A camera can be selected repeatedly during one run. A timed or fixed-speed dolly restarts playback on selection. Inheriting a shot starts a new run from the current blend. Playback cannot erase that start.
- The Body writes position and the Aim writes rotation. Their pose carries over. Only targets published this frame are valid. Late extensions and noise affect only the output shot.

## Koota

The [runnable example](../examples/koota/README.md) defines the shot, pose and follow traits with `trait(namespace.schema)` and supplies a fresh `namespace.create()` per entity. Each top-level field gets a column. An exclusive `Follows` relation points to the entity with the pose. Replacing the relation retargets that camera. The shot and relation survive removal of the trait.

Koota owns scheduling. `FollowRunning` marks an enabled run even when its target is absent. `Disabled` gates both selection and evaluation. Once deferred changes settle, the system resets history on disable unless a starting position is still waiting for a target. Attaching a record preserves its history. Removing the old relation invalidates its binding. One pass updates every enabled camera once.

## Verification

[Contract tests](../test/core/pieceContract.test.ts) exercise independent storage, restart equivalence, cloning, JSON continuation and schema coverage. [Composition tests](../test/core/composition.test.ts) compare the namespaces with the class pipeline. [Koota tests](../examples/koota/FollowCamera.test.ts) exercise the built package with real traits, relations, deferred changes and queryable tags.
