import { quat, vec3, type Vec3 } from 'math';
import { describe, it } from 'vitest';

import { lookRotation } from '../../src/core/aim/lookRotation';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import type { BlendDefinition } from '../../src/core/blend/BlendDefinition';
import { BlendHints } from '../../src/core/blend/BlendHints';
import type { CameraMixer } from '../../src/core/CameraMixer';
import type { CameraState } from '../../src/core/cameraState';
import { ClearShot } from '../../src/core/groups/ClearShot';
import { SequencerCamera } from '../../src/core/groups/SequencerCamera';
import { Klipp, type KlippMode } from '../../src/core/Klipp';
import { holdsShot } from '../../src/core/klippState';
import { VirtualCamera } from '../../src/core/VirtualCamera';
import type { StandbyUpdate, VirtualCameraBase } from '../../src/core/VirtualCameraBase';

// `KLIPP_FUZZ_SEED` replays the seed a failure names, `KLIPP_FUZZ_RUNS` searches wider.
const runs = Number(process.env.KLIPP_FUZZ_RUNS ?? 150);
const firstSeed = Number(process.env.KLIPP_FUZZ_SEED ?? 1);
const up: Vec3 = [0, 1, 0];

function random(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const range = (a: number, b: number) => a + (b - a) * next();
  const int = (a: number, b: number) => Math.floor(range(a, b + 1));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
  return { next, range, int, pick, chance: (p: number) => next() < p };
}
type Random = ReturnType<typeof random>;

type Subject = { center: Vec3; position: Vec3; radius: number; speed: number };

/** The scene a run plays in: moving subjects, the time, and what each camera did this frame. */
type World = {
  time: number;
  subjects: Subject[];
  ran: Set<VirtualCameraBase>;
  qualities: Map<VirtualCameraBase, number>;
};

function blendDefinition(rng: Random): BlendDefinition {
  const kind = rng.pick(['cut', 'timed', 'timed', 'timed', 'damped'] as const);
  if (kind === 'cut') return { curve: BlendCurves.cut, time: 0 };
  if (kind === 'damped') return { damping: rng.range(0.05, 0.6) };
  return {
    curve: rng.pick([BlendCurves.linear, BlendCurves.easeInOut, BlendCurves.cubicOut]),
    time: rng.range(0.05, 2),
  };
}

function hints(rng: Random): BlendHints {
  let result = rng.pick([BlendHints.none, BlendHints.sphericalPosition, BlendHints.cylindricalPosition]);
  if (rng.chance(0.2)) result |= BlendHints.ignoreTarget;
  if (rng.chance(0.1)) result |= BlendHints.inheritPosition;
  return result;
}

const standby = (rng: Random): StandbyUpdate => rng.pick(['roundRobin', 'roundRobin', 'always', 'never'] as const);

/** A camera that moves round, above or behind a subject, looking at one, turning on its own, or not aiming. */
function shot(rng: Random, world: World, name: string): VirtualCamera {
  const camera = new VirtualCamera(name, { priority: rng.int(0, 5), hints: hints(rng), standbyUpdate: standby(rng) });
  const followed = rng.pick(world.subjects);
  const looked = rng.chance(0.6) ? followed : rng.pick(world.subjects);
  const body = rng.pick(['orbit', 'orbit', 'above', 'fixed', 'chase', 'mount'] as const);
  const aim = rng.pick(['lookAt', 'lookAt', 'lookAt', 'turn', 'none'] as const);
  const radius = rng.range(0.5, 12);
  const height = rng.range(-3, 10);
  const speed = rng.range(-2, 2);
  const fixed: Vec3 = [rng.range(-10, 10), rng.range(-2, 10), rng.range(-10, 10)];
  const hasTarget = rng.chance(0.7);
  const roll = rng.range(-0.6, 0.6);
  camera.setBody({
    update: (out) => {
      world.ran.add(camera);
      const p = followed.position;
      const a = world.time * speed;
      if (body === 'orbit')
        vec3.set(out.position, p[0] + radius * Math.cos(a), p[1] + height, p[2] + radius * Math.sin(a));
      else if (body === 'above') vec3.set(out.position, p[0], p[1] + Math.abs(height) + 1, p[2]);
      else if (body === 'chase') vec3.set(out.position, p[0] - radius, p[1] + height, p[2]);
      else if (body === 'mount') vec3.copy(out.position, p);
      else vec3.copy(out.position, fixed);
      vec3.copy(out.target, p);
      out.hasTarget = hasTarget;
      out.shotQuality *= world.qualities.get(camera) ?? 1;
    },
  });
  if (aim === 'none') return camera;
  camera.setAim({
    update: (out) => {
      if (aim === 'lookAt') {
        vec3.copy(out.lookAtTarget, looked.position);
        out.hasLookAtTarget = true;
        lookRotation(out.quaternion, out.position, out.lookAtTarget, up, out.quaternion);
      } else {
        out.hasLookAtTarget = false;
        quat.setAxisAngle(out.quaternion, up, world.time * speed);
        quat.multiply(out.quaternion, out.quaternion, quat.setAxisAngle([0, 0, 0, 1], [0, 0, -1], roll));
      }
    },
  });
  return camera;
}

function finite(values: ArrayLike<number>): boolean {
  for (let i = 0; i < values.length; i++) if (!Number.isFinite(values[i])) return false;
  return true;
}

/** Throws when a mixer's blend breaks what every frame relies on. */
function checkMixer(mixer: CameraMixer, label: string): void {
  const { transition, output } = mixer.state.blend;
  if (!transition.active) return;
  if (transition.sourceCount > 4) throw new Error(`${label}: ${transition.sourceCount} sources`);
  let total = 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    const weight = transition.sources[i].weight;
    if (!(weight >= 0)) throw new Error(`${label}: source weight ${weight}`);
    total += weight;
  }
  if (total > 0 && Math.abs(total - 1) > 1e-9) throw new Error(`${label}: source weights add up to ${total}`);
  if (!(transition.weight >= -1e-9 && transition.weight <= 1 + 1e-9))
    throw new Error(`${label}: weight ${transition.weight}`);
  if (!finite(output.position) || !finite(output.quaternion)) throw new Error(`${label}: output is not finite`);
}

function checkShot(shot: CameraState): void {
  if (!finite(shot.position) || !finite(shot.quaternion) || !Number.isFinite(shot.fov)) {
    throw new Error(`shot is not finite: ${[...shot.position]} ${[...shot.quaternion]} ${shot.fov}`);
  }
  if (Math.abs(quat.length(shot.quaternion) - 1) > 1e-6)
    throw new Error(`shot rotation is not normalized: ${[...shot.quaternion]}`);
}

function play(seed: number): void {
  const rng = random(seed);
  const world: World = { time: 0, subjects: [], ran: new Set(), qualities: new Map() };
  for (let i = 0; i < 3; i++) {
    const center: Vec3 = [rng.range(-8, 8), rng.range(-1, 2), rng.range(-8, 8)];
    world.subjects.push({ center, position: vec3.clone(center), radius: rng.range(0, 6), speed: rng.range(-3, 3) });
  }

  const klipp = new Klipp({ defaultBlend: blendDefinition(rng) });
  /** Every camera with the mixer it belongs to, groups included. */
  const homes = new Map<VirtualCameraBase, CameraMixer>();
  const mixers: [CameraMixer, string][] = [[klipp, 'klipp']];
  const members: VirtualCameraBase[] = [];
  for (let i = rng.int(2, 5); i > 0; i--) members.push(shot(rng, world, `shot${i}`));

  if (rng.chance(0.5)) {
    const group = new ClearShot('clear', {
      priority: rng.int(0, 5),
      hints: hints(rng),
      standbyUpdate: standby(rng),
      activateAfter: rng.range(0, 0.5),
      minDuration: rng.range(0, 1),
      defaultBlend: blendDefinition(rng),
    });
    for (let i = rng.int(2, 4); i > 0; i--) {
      const child = shot(rng, world, `clear${i}`);
      world.qualities.set(child, rng.next());
      group.children.add(child);
      homes.set(child, group.children);
    }
    mixers.push([group.children, 'clear']);
    members.push(group);
  }
  if (rng.chance(0.5)) {
    const children = Array.from({ length: rng.int(2, 3) }, (_, i) => shot(rng, world, `step${i}`));
    const group = new SequencerCamera('sequence', {
      priority: rng.int(0, 5),
      hints: hints(rng),
      standbyUpdate: standby(rng),
      loop: rng.chance(0.8),
      instructions: children.map((child) => ({
        camera: child.name,
        hold: rng.range(0, 1.5),
        blend: blendDefinition(rng),
      })),
    });
    for (const child of children) {
      group.children.add(child);
      homes.set(child, group.children);
    }
    mixers.push([group.children, 'sequence']);
    members.push(group);
  }
  for (const member of members) {
    klipp.add(member);
    homes.set(member, klipp);
  }

  const removed = new Set<VirtualCameraBase>();
  const all = [...homes.keys()];
  let held = new Set<VirtualCameraBase>();
  /** Cameras that ran while off and out of the shot: once, before their mixer lets go of them on its next frame. */
  const lastRuns = new Set<VirtualCameraBase>();
  let burst = 0;

  const step = (dt: number, frame: number) => {
    world.ran.clear();
    klipp.update(dt);
    if (Number.isFinite(dt) && dt > 0) world.time += Math.min(dt, 10);
    for (const subject of world.subjects) {
      const a = world.time * subject.speed;
      vec3.set(
        subject.position,
        subject.center[0] + subject.radius * Math.cos(a),
        subject.center[1],
        subject.center[2] + subject.radius * Math.sin(a),
      );
    }
    try {
      if (klipp.liveCameraName !== null || klipp.isBlending) checkShot(klipp.shot);
      for (const [mixer, label] of mixers) checkMixer(mixer, label);
      for (const camera of world.ran) {
        if (removed.has(camera)) throw new Error(`${camera.name} ran after it was removed`);
        if (camera.active || held.has(camera)) continue;
        if (lastRuns.has(camera)) throw new Error(`${camera.name} keeps running while off and out of the shot`);
        lastRuns.add(camera);
      }
    } catch (error) {
      throw new Error(`seed ${seed}, frame ${frame}: ${(error as Error).message}`, { cause: error });
    }
    held = new Set(all.filter((camera) => holdsShot(homes.get(camera)!.state, camera.name)));
    for (const camera of lastRuns) if (camera.active || held.has(camera)) lastRuns.delete(camera);
  };

  const frames = rng.int(150, 450);
  for (let frame = 0; frame < frames; frame++) {
    if (burst === 0 && rng.chance(0.01)) burst = rng.int(5, 30);
    const switching = burst > 0 ? (burst--, rng.chance(0.5)) : rng.chance(0.05);
    if (switching) rng.pick(members).priority = rng.int(0, 9);
    if (rng.chance(0.03)) {
      const camera = rng.pick(all);
      camera.active = !camera.active;
    }
    if (rng.chance(0.015)) {
      const camera = rng.pick(all);
      const home = homes.get(camera)!;
      if (removed.delete(camera)) home.add(camera);
      else {
        home.remove(camera);
        if (rng.chance(0.5)) home.add(camera);
        else removed.add(camera);
      }
    }
    if (rng.chance(0.01)) rng.pick(all).hints = hints(rng);
    if (rng.chance(0.01)) rng.pick(all).standbyUpdate = standby(rng);
    if (rng.chance(0.01)) klipp.defaultBlend = blendDefinition(rng);
    if (rng.chance(0.005)) klipp.customBlends = [{ from: rng.pick(members).name, blend: blendDefinition(rng) }];
    if (rng.chance(0.005)) klipp.mode = rng.pick(['enabled', 'enabled', 'standby', 'disabled'] satisfies KlippMode[]);
    if (rng.chance(0.01))
      vec3.set(rng.pick(world.subjects).center, rng.range(-8, 8), rng.range(-1, 2), rng.range(-8, 8));
    for (const [camera, quality] of world.qualities)
      world.qualities.set(camera, Math.min(1, Math.max(0, quality + rng.range(-0.1, 0.1))));

    const dt = rng.chance(0.97)
      ? rng.pick([1 / 60, 1 / 60, 1 / 60, 1 / 30, 1 / 144, 0.1])
      : rng.pick([0, 0, Number.NaN, 0.5, 5, 1e6]);
    step(dt, frame);
  }

  klipp.mode = 'enabled';
  for (let frame = 0; frame < 600; frame++) step(1 / 60, frames + frame);
  const live = members.find((member) => member.name === klipp.liveCameraName);
  const problem = klipp.isBlending
    ? 'still blending after 10 s without changes'
    : klipp.liveCameraName !== klipp.activeCameraName
      ? `live ${klipp.liveCameraName} is not the active ${klipp.activeCameraName}`
      : live && vec3.distance(klipp.shot.position, live.state.position) > 1e-9
        ? `shot is not where the live ${live.name} is`
        : live && !quat.equals(klipp.shot.quaternion, live.state.quaternion)
          ? `shot does not turn like the live ${live.name}`
          : null;
  if (problem) throw new Error(`seed ${seed}: ${problem}`);
}

/** The cameras stand still, so only a blend can make the shot jump. */
function playStill(seed: number): void {
  const rng = random(seed);
  const time = rng.range(0.5, 1.5);
  const defaultBlend = rng.chance(0.5) ? { damping: time } : { curve: BlendCurves.easeInOut, time: time * 2 };
  const klipp = new Klipp({ defaultBlend });
  const still = (name: string, priority: number): VirtualCamera => {
    const x = rng.range(0, 20);
    const camera = new VirtualCamera(name, { priority });
    camera.setBody({ update: (out) => void (out.position[0] = x) });
    klipp.add(camera);
    return camera;
  };
  still('base', 0);
  klipp.update(1 / 60);
  const cameras = new Map<string, VirtualCamera>();
  let previous = klipp.shot.position[0];
  let speed = 0;
  for (let frame = 0; frame < 300; frame++) {
    for (let changes = rng.chance(0.12) ? rng.int(1, 3) : 0; changes > 0; changes--) {
      const name = rng.pick(['a', 'b', 'c', 'd']);
      const camera = cameras.get(name);
      const change = camera ? rng.pick(['remount', 'remove', 'toggle', 'priority'] as const) : 'mount';
      if (change === 'toggle') camera!.active = !camera!.active;
      else if (change === 'priority') camera!.priority = rng.int(1, 6);
      else {
        if (camera) klipp.remove(camera);
        if (change === 'remove') cameras.delete(name);
        else cameras.set(name, still(name, rng.int(1, 6)));
      }
    }
    klipp.update(1 / 60);
    const x = klipp.shot.position[0];
    // Scaled by the blend time, so one limit fits every blend.
    const jump = Math.abs(x - previous - speed) * time * time;
    if (jump > 0.5) throw new Error(`seed ${seed}, frame ${frame}: the shot jumps from ${previous} to ${x}`);
    speed = x - previous;
    previous = x;
  }
}

describe('Klipp - random sequences of blends', () => {
  it(
    `never makes the shot jump while cameras come and go, over ${runs} random runs`,
    () => {
      for (let seed = firstSeed; seed < firstSeed + runs; seed++) playStill(seed);
    },
    10_000 + runs * 50,
  );

  it(
    `keeps the shot finite, the blends consistent and off cameras let go, over ${runs} random runs`,
    () => {
      for (let seed = firstSeed; seed < firstSeed + runs; seed++) play(seed);
    },
    10_000 + runs * 50,
  );
});
