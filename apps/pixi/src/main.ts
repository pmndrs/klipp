import { Camera3D, MeshPass, View3D } from '@pixi/3d';
import { MotionBlurEffect } from '@pixi/3d/extras';
import {
  BlendCurves,
  combineObstacles,
  debugZones,
  DecolliderExtension,
  DeoccluderExtension,
  FollowBody,
  GroupFramingExtension,
  HardLockToTargetBody,
  HardLookAtAim,
  KlippControls,
  LensExtension,
  RotateWithFollowTargetAim,
  RotationComposerAim,
  SequencerCamera,
  targetPose,
  VirtualCamera,
  type TargetPose,
  type VirtualCameraBase,
} from '@pmndrs/klipp';
import { connectControls, DebugOverlay } from '@pmndrs/klipp/dom';
import { KlippPixi, MeshObstaclesPixi } from '@pmndrs/klipp/pixi';
import { Application, RenderTexture, Sprite } from 'pixi.js';

import { createScene } from './scene';

const app = new Application();
await app.init({
  // Open the page with ?webgpu to try the other renderer.
  preference: location.search === '?webgpu' ? 'webgpu' : 'webgl',
  resizeTo: window,
  background: '#111',
  antialias: true,
  resolution: window.devicePixelRatio,
  autoDensity: true,
});
document.body.appendChild(app.canvas);

const view = new View3D({
  autoResize: true,
  environment: { skyColor: 0x9db8e0, groundColor: 0x3a3028 },
  shadowQuality: 'ultra',
  shadowFilter: 'pcf-high',
});
view.camera.fov = 50;
view.camera.orthographicSize = 9;
app.stage.addChild(view);

const scene = createScene();
view.root.addChild(scene.root);

// A second camera, drawn into a texture that a sprite shows over the view.
const isometricTexture = RenderTexture.create({
  width: 320,
  height: 200,
  resolution: window.devicePixelRatio,
  antialias: true,
});
const isometricSprite = new Sprite({ texture: isometricTexture, visible: false });
app.stage.addChild(isometricSprite);
const isometricCamera = new Camera3D({
  mode: 'orthographic',
  orthographicSize: 6,
  renderTexture: isometricTexture,
  parent: view.root,
});

const motionBlur = new MotionBlurEffect({ intensity: 1, enabled: false });
const isometricPass = new MeshPass({ name: 'opaque', camera: isometricCamera, enabled: false });
view.passes = [isometricPass, motionBlur];

const klipp = new KlippPixi(view.camera, {
  defaultBlend: { curve: BlendCurves.easeInOut, time: 1 },
  insetsDamping: 0.3,
});
const overlay = new DebugOverlay();
overlay.connect(document.body);

const panel = document.querySelector<HTMLElement>('#panel')!;
const layout = () => {
  const { width, height } = app.screen;
  const insets = { right: panel.offsetWidth };
  klipp.setSize(width, height);
  klipp.setInsets(insets);
  overlay.setInsets(insets);
  isometricSprite.position.set(16, height - isometricTexture.height - 16);
};
layout();
app.renderer.on('resize', layout);

// The pillars stay put, so they are read once.
const pillars = new MeshObstaclesPixi([scene.pillars]);
pillars.autoUpdate = false;
klipp.obstacles = combineObstacles([pillars, new MeshObstaclesPixi([scene.wall])]);
const terrain = new MeshObstaclesPixi([scene.ground]);
terrain.autoUpdate = false;

const player = klipp.track(scene.player);
player.extent.radius = 1;
const drones = scene.drones.map((drone) => klipp.track(drone));
for (const drone of drones) drone.extent.radius = 0.6;
const mount = klipp.track(scene.mount);

const follow = new VirtualCamera('Follow');
follow.body = new FollowBody(player, { offset: [0, 3, 8], damping: 0.5, rotationDamping: 0.5 });
follow.aim = new HardLookAtAim(player);
follow.addExtension(new DeoccluderExtension());

const controls = new KlippControls('Controls', {
  target: player,
  distance: 9,
  minDistance: 3,
  maxDistance: 25,
  horizontal: { damping: 0.1 },
  vertical: { center: 25, damping: 0.1 },
  zoom: { damping: 0.1 },
  orbit: { damping: 0.3 },
});
controls.addExtension(new DecolliderExtension({ terrain }));
connectControls(klipp, controls, app.canvas);
[scene.player, ...scene.drones].forEach((container, i) => {
  container.eventMode = 'static';
  container.cursor = 'pointer';
  container.on('pointertap', () => {
    controls.target = [player, ...drones][i];
  });
});

const composer = new VirtualCamera('Composer');
composer.body = new HardLockToTargetBody(pointAt(0, 7, 15));
const composerAim = new RotationComposerAim(player, {
  screenPosition: [0.2, -0.2],
  deadZone: [0.1, 0.15],
  hardLimit: [0.3, 0.4],
  damping: 1,
});
composer.aim = composerAim;

const group = new VirtualCamera('Group');
group.body = new HardLockToTargetBody(pointAt(0, 10, 14));
group.aim = new HardLookAtAim(pointAt(0, 2, 0));
// The members share the tracked poses' arrays, so they move with them.
const members = [player, ...drones].map(({ position, extent }) => ({ position, extent, weight: 1, resolved: true }));
group.addExtension(new GroupFramingExtension(members, { fitMode: 'rigid', padding: 0.5, damping: 0.3 }));

const onboard = new VirtualCamera('Drone');
onboard.body = new HardLockToTargetBody(mount);
onboard.aim = new RotateWithFollowTargetAim(mount);
onboard.addExtension(new LensExtension({ fov: 75 }));

const cutscene = new SequencerCamera('Cutscene', {
  loop: true,
  defaultBlend: { curve: BlendCurves.cut, time: 0 },
  instructions: [
    { camera: 'low', hold: 2 },
    { camera: 'side', hold: 2 },
    { camera: 'high', hold: 1, blend: { curve: BlendCurves.easeInOut, time: 2 } },
  ],
});
const low = new VirtualCamera('low');
low.body = new HardLockToTargetBody(pointAt(8, 2.5, 8));
low.addExtension(new LensExtension({ fov: 30 }));
const side = new VirtualCamera('side');
side.body = new FollowBody(player, { offset: [-4, 1, -3], damping: 0.3 });
const high = new VirtualCamera('high');
high.body = new HardLockToTargetBody(pointAt(0, 16, 8));
for (const shot of [low, side, high]) {
  shot.aim = new HardLookAtAim(player);
  cutscene.children.add(shot);
}
// KlippPixi does this for its own cuts. A group reports the ones between its cameras on its children.
cutscene.children.addEventListener('cut', () => view.camera.resetHistory());

const lenses = [follow, controls, composer, group, onboard, low, side, high].map((camera) => {
  const lens = new LensExtension();
  camera.addExtension(lens);
  return lens;
});

const isometricKlipp = new KlippPixi(isometricCamera);
isometricKlipp.setSize(isometricTexture.width, isometricTexture.height);
const isometricPlayer = isometricKlipp.track(scene.player);
const isometric = new VirtualCamera('Isometric');
isometric.body = new FollowBody(isometricPlayer, { offset: [20, 20, 20], bindingMode: 'worldSpace', damping: 0.5 });
isometric.aim = new HardLookAtAim(isometricPlayer);
isometricKlipp.add(isometric);

const hints = new Map<VirtualCameraBase, string>([
  [follow, 'Moves in front of the pillars and the moving wall when they hide the player, in perspective.'],
  [controls, 'Drag to orbit, right-drag to pan, scroll to zoom. Click the player or a drone to orbit it.'],
  [composer, 'Keeps the player inside the red box, and turns once it leaves the green one.'],
  [group, 'Keeps the player and both drones in view.'],
  [onboard, 'Rides on a drone, inside moving, tilted and scaled parents.'],
  [cutscene, 'Two cuts and a blend. The cuts stay sharp with motion blur on.'],
]);
const hint = document.querySelector<HTMLElement>('#hint')!;
const cameraButtons = [...hints.keys()].map((camera) => {
  camera.active = false;
  klipp.add(camera);
  return addButton('#cameras', camera.name, () => show(camera));
});
show(follow);

let moving = true;
addToggle('Stop', (on) => {
  moving = !on;
});
addToggle('Orthographic', (on) => {
  view.camera.mode = on ? 'orthographic' : 'perspective';
  // An orthographic view is as wide at the camera as at its target, so it has to start behind the camera. Otherwise
  // it cuts through the ground and the pillars beside it.
  for (const lens of lenses) lens.near = on ? -50 : 0.1;
});
addToggle('Panel', (on) => {
  panel.hidden = !on;
  layout();
});
addToggle('Second camera', (on) => {
  isometricSprite.visible = isometricPass.enabled = on;
});
addToggle('Motion blur', (on) => {
  motionBlur.enabled = on;
});

let time = 0;
app.ticker.add(({ deltaMS }) => {
  const dt = deltaMS / 1000;
  if (moving) {
    time += dt;
    scene.update(time);
  }
  // After the scene has moved, so the shot isn't a frame behind.
  klipp.update(dt);
  if (isometricPass.enabled) isometricKlipp.update(dt);
});

function pointAt(x: number, y: number, z: number): TargetPose {
  const pose = targetPose.create();
  pose.position = [x, y, z];
  return pose;
}

/** Blends to `camera`. */
function show(camera: VirtualCameraBase): void {
  camera.active = true;
  [...hints.keys()].forEach((other, i) => {
    if (other !== camera) other.active = false;
    cameraButtons[i].ariaPressed = String(other === camera);
  });
  hint.textContent = hints.get(camera)!;
  if (camera === composer) {
    const { screenPosition, deadZone, hardLimit } = composerAim;
    overlay.render(debugZones.composer(screenPosition, deadZone, hardLimit), screenPosition);
  } else {
    overlay.render([]);
  }
}

function addButton(parent: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = onClick;
  document.querySelector(parent)!.appendChild(button);
  return button;
}

function addToggle(label: string, apply: (on: boolean) => void): void {
  let on = false;
  const button = addButton('#toggles', label, () => {
    on = !on;
    button.ariaPressed = String(on);
    apply(on);
  });
  button.ariaPressed = 'false';
}
