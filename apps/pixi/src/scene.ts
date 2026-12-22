import {
  CapsuleGeometry,
  Container3D,
  CubeGeometry,
  DirectionalLight,
  Material3D,
  Mesh3D,
  PlaneGeometry,
} from '@pixi/3d';

export type Scene = {
  root: Container3D;
  player: Mesh3D;
  drones: Container3D[];
  /** On the nose of the first drone, deep inside moving, tilted and scaled parents. */
  mount: Container3D;
  ground: Mesh3D;
  /** Stay put. */
  pillars: Container3D;
  /** Circles the arena. */
  wall: Container3D;
  /** Puts everything that moves where it is at `time`, in seconds. */
  update: (time: number) => void;
};

/** A few pillars with a running player, two drones overhead and a wall that circles them. Fronts face -Z. */
export function createScene(): Scene {
  const root = new Container3D();

  const sun = new DirectionalLight({
    intensity: 3,
    castShadow: true,
    // Small enough for the visor's shadow. It needs the 'ultra' shadow map, a smaller one shows stripes.
    shadow: { bias: 0.0002 },
    position: { x: 5, y: 8, z: 4 },
    parent: root,
  });
  sun.lookAt({ x: 0, y: 0, z: 0 });

  const ground = new Mesh3D({
    geometry: new PlaneGeometry({ width: 40, height: 40 }),
    material: new Material3D({ baseColor: 0x4a5568, roughness: 0.9 }),
    rotation: { x: -Math.PI / 2, y: 0, z: 0 },
    castShadow: false,
    parent: root,
  });

  const { player, update: updatePlayer } = createPlayer();
  const { fleet, drones, mount, update: updateDrones } = createDrones();
  const pillars = createPillars();
  const wall = createWall();
  root.addChild(player, fleet, pillars, wall);

  const update = (time: number) => {
    updatePlayer(time);
    updateDrones(time);
    wall.rotation.y = time * -0.3;
  };
  update(0);
  return { root, player, drones, mount, ground, pillars, wall, update };
}

function createPlayer() {
  const player = new Mesh3D({
    geometry: new CapsuleGeometry({ radius: 0.4, height: 1.8 }),
    material: new Material3D({ baseColor: 0xff7a45, roughness: 0.5 }),
  });
  player.addChild(
    new Mesh3D({
      geometry: new CubeGeometry({ width: 0.5, height: 0.15, depth: 0.2 }),
      material: new Material3D({ baseColor: 0x111111, roughness: 0.3 }),
      position: { x: 0, y: 0.4, z: -0.35 },
    }),
  );
  const update = (time: number) => {
    // The offset keeps the path free of sharp turns.
    const phase = time * 0.4 + 0.52;
    player.position.set(Math.sin(time * 0.6) * 6, 0.9, Math.cos(phase) * 6);
    player.rotation.y = Math.atan2(-Math.cos(time * 0.6) * 3.6, Math.sin(phase) * 2.4);
  };
  return { player, update };
}

function createDrones() {
  const fleet = new Container3D({
    position: { x: 0, y: 4, z: 0 },
    rotation: { x: 0, y: 0, z: 0.12 },
    scale: { x: 0.5, y: 0.5, z: 0.5 },
  });
  const spinner = new Container3D({ parent: fleet });
  const geometry = new CubeGeometry({ width: 2, height: 0.4, depth: 1.4 });
  const material = new Material3D({ baseColor: 0x4fc3f7, roughness: 0.5 });
  const noseGeometry = new CubeGeometry({ width: 0.6, height: 0.3, depth: 0.6 });
  const noseMaterial = new Material3D({ baseColor: 0x111111, roughness: 0.3 });
  const drones = [0, 1].map((i) => {
    const arm = new Container3D({ rotation: { x: 0, y: i * Math.PI, z: 0 }, parent: spinner });
    const drone = new Mesh3D({
      geometry,
      material,
      position: { x: 9, y: 0, z: 0 },
      // Banks into the turn.
      rotation: { x: 0, y: 0, z: 0.3 },
      parent: arm,
    });
    drone.addChild(new Mesh3D({ geometry: noseGeometry, material: noseMaterial, position: { x: 0, y: 0, z: -0.9 } }));
    return drone;
  });
  const mount = new Container3D({
    position: { x: 0, y: 0.2, z: -1.5 },
    rotation: { x: -0.35, y: 0, z: 0 },
    parent: drones[0],
  });
  const update = (time: number) => {
    spinner.rotation.y = time * 0.4;
    drones.forEach((drone, i) => {
      drone.position.y = Math.sin(time * 1.3 + i * 2);
    });
  };
  return { fleet, drones, mount, update };
}

function createPillars(): Container3D {
  const pillars = new Container3D();
  const geometry = new CubeGeometry({ width: 1, height: 3, depth: 1 });
  const material = new Material3D({ baseColor: 0x8a94a6, roughness: 0.8 });
  // Beside the player's path, where they come between it and the follow camera.
  for (const [x, z] of [
    [-7.5, 0],
    [7.5, 0],
    [0, 7],
    [0, -7],
  ]) {
    pillars.addChild(new Mesh3D({ geometry, material, position: { x, y: 1.5, z } }));
  }
  return pillars;
}

function createWall(): Container3D {
  const pivot = new Container3D();
  new Mesh3D({
    geometry: new CubeGeometry({ width: 4, height: 3, depth: 0.4 }),
    material: new Material3D({ baseColor: 0x8a94a6, roughness: 0.8 }),
    position: { x: 0, y: 1.5, z: 9.5 },
    parent: pivot,
  });
  return pivot;
}
