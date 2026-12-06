import { CatmullRomCurve3, Vector3, type Group } from 'three';

export const roadHalfWidth = 2.5;

// The radius swells and dips with the angle: long sweepers outward, tighter turns the other way, never crossing.
const radiusAt = (angle: number) =>
  52 + 13 * Math.sin(3 * angle) + 4 * Math.cos(angle + 0.8) + 2.5 * Math.sin(4 * angle + 0.3);

const track = new CatmullRomCurve3(
  Array.from({ length: 180 }, (_, i) => {
    const angle = (i / 180) * Math.PI * 2;
    const radius = radiusAt(angle);
    return new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
  }),
  true,
);
track.arcLengthDivisions = 2000;
export const lapLength = track.getLength();

export const point = new Vector3();
export const direction = new Vector3();

/** Fills `point` and `direction` with the track `distance` meters into the lap. */
export function trackAt(distance: number): void {
  const u = (((distance % lapLength) + lapLength) % lapLength) / lapLength;
  track.getPointAt(u, point);
  track.getTangentAt(u, direction);
}

// Klipp takes a target's -Z as its forward, so the car drives along its -Z.
export const yaw = () => Math.atan2(-direction.x, -direction.z);

/** The point `side` meters to the left of the track, `distance` meters into the lap. */
export function edgeAt(distance: number, side: number): [number, number, number] {
  trackAt(distance);
  return [point.x - direction.z * side, 0, point.z + direction.x * side];
}

/** Moves `body` along the track to `distance` meters into the lap. */
export function placeOnTrack(body: Group, distance: number): void {
  trackAt(distance);
  body.position.set(point.x, 0, point.z);
  body.rotation.y = yaw();
}
