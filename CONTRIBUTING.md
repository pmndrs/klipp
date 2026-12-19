# Contributing

This project uses [Conventional Commits](https://www.conventionalcommits.org/) and semver.

This repo is the library itself (`src/`, built with Vite into `dist/`). [`apps/`](apps) holds Vite apps used as
live testbeds while developing: [`apps/react/`](apps/react) has the showcase and the examples, and
[`apps/vue/`](apps/vue) is a TresJS playground. They resolve `@pmndrs/klipp` straight to `src/` via a Vite alias, so
there's no build step in the loop while iterating.

## Setup

```bash
pnpm install
pnpm run dev:react # or pnpm run dev:vue
```

## Scripts (run at the repo root)

- `pnpm run build` - builds `src/` to `dist/` with Vite, one file per source file, and the declarations with `tsc`.
- `pnpm run test` - the unit suite (`vitest`), including the golden trajectory tests.
- `pnpm run lint` - `oxlint`, which also enforces the layer boundaries below.
- `pnpm run typecheck` - `tsc` over `src/`, the config files, `test/` and `benches/`.
- `pnpm run format` - `prettier`.
- `pnpm run bench` - the performance benchmarks in [`benches/`](benches) (`@pmndrs/labs`).

## Releases

Both workflows use [npm trusted publishing (OIDC)](https://docs.npmjs.com/trusted-publishers/).
In the npm settings for `@pmndrs/klipp`, configure two GitHub Actions trusted publishers with organization
`pmndrs`, repository `klipp`, and workflow filenames `canary.yml` and `release.yml`. Leave the environment
name blank and allow direct publishing with `npm publish` for both. GitHub supplies the publishing
credentials; no `NPM_TOKEN` secret is needed.

The workflows install npm 11.13.0 on Node 24 for OIDC support and publish with provenance. Each new
trusted publisher must complete its first successful publish within two days of configuration, or it
expires and must be recreated.

Every push to `main`, including a merged pull request, runs the checks and publishes a canary to npm.
Canary versions follow [React's format](https://react.dev/community/versioning-policy#canary-channel):
`<version>-canary-<8-character commit SHA>-YYYYMMDD`, for example `0.14.0-canary-abc12345-20261016`.
The base version comes from `package.json`; the date comes from the commit so reruns produce the same
version. The version changes only in the runner's checkout. A rerun skips a version that is already
published. Install it with `npm install @pmndrs/klipp@canary`.

For a stable release, update `package.json` to the new `major.minor.patch` version, commit it, and merge
it into `main`. Then tag that commit and push the tag:

```bash
git switch main
git pull --ff-only
git tag v0.15.0
git push origin v0.15.0
```

The tag must exactly match `v` followed by the version in `package.json`. The release workflow runs the
checks and publishes to npm with the `latest` tag. Rerunning a release skips an npm version that is
already published. Publishing runs queue so a newer push does not cancel a pending release.

## Layers

`src/` is split into layers. Each one may only import from the layers below it:

- `src/core/` - camera logic as plain data and functions, on [`math`](https://github.com/pmndrs/math)
  only. No three.js, React or DOM.
- `src/three/` - classes that read `Object3D` targets and write three.js cameras.
- `src/dom/` - pointer and wheel input, and debug overlays. Depends on `core` and on the DOM event sources in
  `src/input-sources/`, which only `dom` uses.
- `src/react/` - React Three Fiber components.

A core piece defines its settings and memory once in a namespace. For example, `follow.create(settings?)` combines
`FollowParams` and `FollowState` into one flat record. Plain JavaScript and ECS hosts both call
`follow.update(out, body, target, dt)` once per frame. The host decides when the piece runs.

Core classes take `(target, options)` and keep the record from `x.create(options)` as `store`. Each setting is a
hand-written accessor onto it, and the class calls `x.update(out, this.store, ...)`, so a namespace only ever sees the
record. A layer extends them under the same name with its own suffix (`KlippThree`, `FollowBodyThree`), overriding
only what it adapts, like `readTarget`. React components read defaults from `x.createParams`. Reuse scratch values on
hot paths.

Register each piece in `test/core/pieces.ts`. The [piece contract](design/piece-lifecycle.md) is covered by
`test/core/pieceContract.test.ts`.

- Use `definePiece` for pieces with memory and `defineSettings` for settings alone. Use zero-argument factories
  for settings and memory. Each call returns fresh data. The default row from `create()` must support `structuredClone`.
- Expose Standard JSON Schema for every plain core data record. Name a schema after its factory:
  `schema` for `create()` and `xSchema` for `createX()`. Export one factory per record, with no aliases. A schema
  without a factory describes an argument and takes that type's name. Use `selectSchema` for a store’s settings alone.
  `dataSchema(create)` derives nested records and tuples. Declare nullable fields, lists, damping and string
  choices explicitly. Use JSON-safe defaults, including `null` for unbounded limits and unset history. Keep schema conversion out of frame updates.
- Settings and memory have distinct keys. All memory resets in place except fields explicitly kept, such as axes.
- `start(store, from)` captures the latest start and clears the history. Only consume it once the required inputs
  resolve. `reset(store)` clears the same history and keeps a start that is still waiting. `stop(store)` drops that
  start too, leaving the store like a new one with its settings.
- Fresh and restored stores are ready for `update`. Infer first use from the solver's own history. Store only the fields the
  solver needs from an inherited shot.
- The host owns scheduling. A piece occupies one slot on one camera. `VirtualCamera` calls `start(from)` only with a
  shot to begin from and ends each run with one `stop()`. A new or stopped piece runs without a call. Disabling a
  piece pauses its run: the camera calls `reset()` once and keeps the run.
  `onCameraActivated()` signals selection, which can happen many times during a run.
- Use dependencies published this frame. Resolve inherited directions in the receiving frame before applying newer input.
- Keep clocks, shared services and random values out of namespace logic. Pass them as inputs or settings.
- A namespace loads no class (`test/core/layering.test.ts`). Its class can supply a random default seed or
  the shared `impulseField`.

## Tests

Run the [Koota example](examples/koota/README.md) separately after building the library.

- `test/` mirrors `src/`. `test/core/` imports only `math`, like `src/core/`.
- One test per behavior. Keep tests that guard a real bug and say so in the name.
- React tests cover wiring only (registration, props, unmount). Behavior is tested on the class.
- `test/golden/` compares every piece frame by frame to recorded fixtures. If a change there is intended,
  re-record on Node 24 with `pnpm vitest run test/golden --mode golden-record` and commit the fixtures
  separately.
- `test/core/composition.test.ts` composes a camera from the namespaces alone and compares it to a `VirtualCamera`
  with the same pieces. A change to the order `VirtualCamera` runs its pieces in goes there too.

## Project layout

- `src/` - the library, see [Layers](#layers).
- `apps/react/` - a Vite app with the showcase (`index.html`) and an example of every feature
  (`examples/index.html`); useful both as a live testbed and as a reference for how each piece is meant to be
  used.
- `apps/vue/` - a Vite app with a TresJS playground for `@pmndrs/klipp/tres`.
- `docs/` - the documentation site content (MDX).
