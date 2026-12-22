# Contributing

This project uses [Conventional Commits](https://www.conventionalcommits.org/) and semver.

This repo is the library itself (`src/`, compiled with `tsc` into `dist/`). [`apps/`](apps) holds Vite apps used as
live testbeds while developing: [`apps/react/`](apps/react) has the showcase and the examples,
[`apps/vue/`](apps/vue) is a TresJS playground and [`apps/pixi/`](apps/pixi) a PixiJS 3D one. They resolve
`@pmndrs/klipp` straight to `src/` via a Vite alias, so there's no build step in the loop while iterating.

## Setup

```bash
pnpm install
pnpm run dev:react # or dev:vue, dev:pixi
```

## Scripts (run at the repo root)

- `pnpm run build` - emits ES modules and declarations into `dist/`. The build then bundles small examples with Vite to check
  that apps can drop unused functions and React components.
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
- `src/pixi/` - `KlippPixi`, which writes a PixiJS 3D camera and reads `Container3D` poses for the core classes. Depends
  on `core` only.

Core modules follow one pattern: a namespace `x` with an `XParams` type and `x.createParams(settings)`
for defaults, an `XState` type with `x.createState()` for memory, and `x.update(out, state, params, ...)`.
Core functions take all inputs as arguments. The caller owns any state that persists between calls.
Keep state plain so a `structuredClone()` can resume with the same inputs.
Core classes are thin wrappers that take `(target, options)`, fill their fields from `x.createParams` and
pass themselves as params. A layer extends them under the same name with its own suffix (`KlippThree`,
`FollowBodyThree`), overriding only what it adapts, like `readTarget`, and taking three.js vectors in its
options. Classes a layer doesn't change are used from core as they are (`LensExtension`). React components
read their defaults from the same factory. Hot paths don't allocate: reuse module-level scratch values
instead.

## Tests

- `test/` mirrors `src/`. `test/core/` imports only `math`, like `src/core/`.
- One test per behavior. Keep tests that guard a real bug and say so in the name.
- React tests cover wiring only (registration, props, unmount). Behavior is tested on the class.
- `test/golden/` compares every piece frame by frame to recorded fixtures. If a change there is intended,
  re-record on Node 24 with `pnpm vitest run test/golden --mode golden-record` and commit the fixtures
  separately.

## Project layout

- `src/` - the library, see [Layers](#layers).
- `apps/react/` - a Vite app with the showcase (`index.html`) and an example of every feature
  (`examples/index.html`); useful both as a live testbed and as a reference for how each piece is meant to be
  used.
- `apps/vue/` - a Vite app with a TresJS playground for `@pmndrs/klipp/tres`.
- `apps/pixi/` - a Vite app with a PixiJS 3D playground for `@pmndrs/klipp/pixi`.
- `docs/` - the documentation site content (MDX).
