# klipp benches

Performance benchmarks powered by [`@pmndrs/labs`](https://github.com/pmndrs/labs). Benches import directly from `../src`, so no build step is needed.

## Usage

Run from the repo root:

```sh
pnpm bench                 # run all benches, save results with an automatic name
pnpm bench "@aim"          # filter by tag (@body, @aim, @noise, @impulse, @controller, @controls, @core, @blend, @groups, @targets, @obstacles, @obstacle-frames, @obstacle-trees, @input, @scene)
pnpm bench -n "v1.0.0" -b  # save with a name and set it as the baseline
pnpm bench compare         # compare the latest run against the baseline
pnpm bench --no-save       # run without saving
```

## Layout

The folders follow `src`:

- `core/`: one piece or core step at a time on a `TargetPose`, without three.js (`@body`, `@aim`, `@noise`, `@impulse`,
  `@controller`, `@core`, `@blend`), one `KlippControls` frame (`@controls`), and whole frames of group cameras
  (`@groups`)
- `three/`: target reads through the registry and target extents (`@targets`), `cast` and `blocks` in six scenes with
  `MeshObstaclesThree`, reading the scene for each cast and not (`@obstacles`), camera frames with `Decollider`,
  `Deoccluder` and `ShotQualityEvaluator` in a scene read once or every frame, and whole frames of a `ClearShot` in
  the city (`@obstacle-frames`), and the tree builds (`@obstacle-trees`)
- `input-sources/`: one input source at a time, four events and the frame after them (`@input`)
- `dom/`: a whole `InputControllerDom` frame, from events to axes (`@input`)
- `scenes/`: whole frames of `KlippThree` with 1 to 50 cameras and a blend, also of `KlippControls`, and the 50
  moving targets alone to take away from them (`@scene`)

The scene benches take long enough per iteration to stay above the noise of a busy machine. Use them to spot a regression, then the smaller benches to find where it comes from.

Results are saved to `.labs/` (gitignored). A comparison only reports a change when it is statistically significant.

## Reading the output

`avg`, `p75` and `p99` are the time per call. Compare it with a frame's budget, 16.67 ms at 60 fps or 8.33 ms at 120 fps, to see how many fit in one frame. `heap` is the bytes allocated per call, including numbers V8 boxes: a returned double alone is 16 bytes.

## Writing a bench

Code before `yield` is setup, and the yielded function is measured. Pass the `function*` itself to `bench`: labs times any other function whole, so an arrow that returns a generator measures only creating it. Return a value from the measured function that depends on the work, so it isn't optimized away. Keep the time a bench advances in `makeClock`: a `let` holding a double allocates on every write. Shared moving targets, as `TargetPose` and `Object3D`, live in `targets.ts`, and a fake DOM for input benches in `fakeDom.ts`.
