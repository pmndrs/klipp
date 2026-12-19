# Piece lifecycle

A piece can use its own history only from the current run. It can use another piece’s output only if that piece supplied it this frame. Stopping a warm piece must leave it like a new one with the same settings and persistent values, so both give the same trajectory from the same starting shot and future inputs.

## One record, one lifetime owner

`follow.create()` returns a flat record of settings and memory. Each field has a distinct key. The host owns the lifetime and creates one record per camera.

Plain core records expose [Standard JSON Schema](https://standardschema.dev/json-schema). The input describes what a host must supply. The output describes a complete record, including nested objects, list elements and fixed-length vectors. Every schema is named after its factory: `create()` has `schema` and `createX()` has `xSchema`, such as `groupFraming.memberSchema` for `createMember()` or `follow.paramsSchema` for a piece's settings alone. A schema with no factory describes an argument, such as `decollider.settingsSchema`.

```ts
const body = follow.create({ damping: 0.4 });
follow.start(body, previousShot);
follow.update(shot, body, target, dt);
```

Plain JavaScript and ECS hosts use the same record. A class keeps the record as `store` and exposes each setting through an accessor. It forwards `start`, `reset`, `stop` and `update` to the namespace with `this.store`.

| Event         | Action                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Create        | Call `create()`. The first update begins the run.                                                       |
| Resume        | Pass a saved store to `update` with the next frame’s inputs.                                            |
| Inherit       | Call `start(store, shot)` to clear history in place and keep a snapshot of the fields the solver needs. |
| Pause         | Call `reset(store)` to clear history in place. A snapshot that is still waiting stays.                  |
| End           | Call `stop(store)` to clear history in place and drop a waiting snapshot. The store is like a new one.  |
| Missing input | Keep the snapshot until the input is usable.                                                            |
| Usable input  | Call `update` once. It consumes any snapshot, even at zero elapsed time.                                |

The three verbs differ only in what happens to the snapshot: `start` replaces it, `reset` keeps it, `stop` drops it. A store needs no call before its first update, so `start` always carries a shot.

Capture fields before clearing history because the shot may alias it. A new start always replaces the previous request, even when the caller reuses a vector or quaternion. Each solver infers first use from its own history. A dolly keeps its damping history through a gap in tracking. Only `hasPlacement` tells an Aim or Extension that the distance is valid this frame. A follow camera keeps an initial position only while `hasInitialPosition` is true.

Plain stores can be cloned mid-run or while waiting. If a duration dolly uses a curve function, keep that callback outside the snapshot and reapply it after cloning.

## Data in a packet

Compose the output schemas of the records you send. For a shot with a subject, use `cameraState.schema` and `targetPose.schema`. If the receiver needs to continue damping, include the full `follow.schema` record. Send only `follow.paramsSchema` when the receiver owns the history.

Default records round-trip through JSON. Unbounded limits and unset numeric history use `null`. Timed blends accept a curve name, such as `'easeInOut'`. Custom callbacks, live mixer lookups and geometry acceleration structures stay local. Use the impulse options to generate an event with a local shape.

## What survives the end of a run

| Data                                                          | Rule                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| Settings, including damping, offsets and seed                 | Preserve                                             |
| Controls, held input, axis goals and Perlin phases            | Preserve explicitly. Restart the orbit recenter wait |
| Target binding, springs, prediction, playback and diagnostics | Restore factory defaults in place                    |
| Inherited fields                                              | Drop. Only `reset` keeps the ones still waiting      |
| Pose, scene up, obstacle queries, impulse field and time      | Borrow for the call                                  |

[The shared helper](../src/core/piece.ts) derives reset operations from memory defaults. It keeps nested objects and tuples in place so references remain valid. New fields reset unless explicitly preserved.

Each solver checks its own inputs before consuming a start. For example, a composer needs a target and a usable view. A nearest-point dolly needs a nonempty path and a target. Orbit controls can advance without a target while the binding and starting position wait.

Resolve inherited world directions in the receiving camera’s frame once the Body supplies its up vector. A later absolute command replaces the inherited value on that axis. Relative input adds to it, and a damped move eases from it.

Changing the logical subject calls `retarget` where applicable. It invalidates the captured binding or prediction and preserves damping and any pending start. Inspecting the orbit or testing which inputs are needed cannot claim a binding.

## Camera scheduling

| Question                               | Signal                                                          |
| -------------------------------------- | --------------------------------------------------------------- |
| Can this camera be selected?           | The camera’s `active` flag.                                     |
| Which camera did the mixer select?     | The `activated` event and the piece hook `onCameraActivated()`. |
| Has the outgoing camera left the shot? | The `deactivated` event.                                        |
| When can a piece use its history?      | From its first `update(out, dt)` of the run through the last.   |
| When does a piece's run end?           | The piece hook `stop()`.                                        |

- A piece occupies one slot on one camera. Moving it ends the old attachment, including its run. The old cleanup cannot remove a newer attachment. Initial fields apply to pieces present before the camera's first frame.
- `VirtualCamera` keeps one state per piece and changes it in four places:

  | Transition | From → to                      | When                                                      | Hook                                 |
  | ---------- | ------------------------------ | --------------------------------------------------------- | ------------------------------------ |
  | begin      | `idle` → `running` or `paused` | The camera hands it a shot, or its first enabled frame    | `start(from)` with a shot, else none |
  | pause      | `running` → `paused`           | First frame the piece is skipped as disabled              | `reset()`                            |
  | resume     | `paused` → `running`           | First frame it is enabled again                           | None                                 |
  | end        | `running` or `paused` → `idle` | Removed, moved, the camera is released or inherits a shot | `stop()`, or `reset()` without one   |

- An `idle` piece is like a new one: `end` left it that way, so `begin` has nothing to clear. The camera calls `start` only to hand over a shot, in two cases: the shot it inherits on selection, and its `initialState` until its first frame. A disabled piece takes the shot with the others and keeps it until enabled.
- Inheriting a shot ends every run before any begins from that shot. A release ends every run and the frame under way.
- Every run that began ends with one `stop`. A piece that never ran or took a shot gets no call when removed.
- A `start` called on an `idle` piece from outside stays until the piece runs, unless the camera hands it a shot first.
- A start that arrives during a pause waits in the solver, and so does one the piece had not used yet.
- Standby, blending out and rejoining before release keep the current run. Releasing a group ends participating child runs recursively. Direct group updates preserve history between frames. The next run after release starts fresh.
- A camera can be selected repeatedly during one run. A timed or fixed-speed dolly restarts playback on selection with `reset`. Inheriting a shot starts a new run from the current blend. Playback cannot erase that start.
- The Body writes position and the Aim writes rotation. Their pose carries over. Only targets published this frame are valid. Late extensions and noise affect only the output shot.

## Koota

The [runnable example](../examples/koota/README.md) defines the shot, pose and follow traits with `trait(namespace.schema)` and supplies a fresh `namespace.create()` per entity. Each top-level field gets a column. An exclusive `Follows` relation points to the entity with the pose. Replacing the relation retargets that camera. The shot and relation survive removal of the trait.

Koota owns scheduling. `FollowRunning` marks an enabled run even when its target is absent. `Disabled` gates both selection and evaluation. Once deferred changes settle, the system calls `follow.reset` on disable, which keeps a starting position that is still waiting for a target. Attaching a record preserves its history. Removing the old relation invalidates its binding. One pass updates every enabled camera once.

## Verification

[Contract tests](../test/core/pieceContract.test.ts) exercise independent storage, the laws of `start`, `reset` and `stop`, cloning, JSON continuation and schema coverage. [Composition tests](../test/core/composition.test.ts) compare the namespaces with the class pipeline. [Koota tests](../examples/koota/FollowCamera.test.ts) exercise the built package with real traits, relations, deferred changes and queryable tags.
