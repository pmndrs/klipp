import { useMemo, type ReactNode, type RefObject } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, type Group } from 'three';

import { edgeAt, lapLength, point, roadHalfWidth, trackAt, yaw } from './track';

const pylonCount = Math.round(lapLength / 3);
const pylons = Array.from({ length: pylonCount }, (_, i) => (i / pylonCount) * lapLength).flatMap((distance) => [
  edgeAt(distance, roadHalfWidth + 0.4),
  edgeAt(distance, -roadHalfWidth - 0.4),
]);

export function Road() {
  const geometry = useMemo(() => {
    const segments = 600;
    const positions: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const distance = (i / segments) * lapLength;
      const left = edgeAt(distance, roadHalfWidth);
      const right = edgeAt(distance, -roadHalfWidth);
      positions.push(left[0], 0.01, left[2], right[0], 0.01, right[2]);
      if (i < segments) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const road = new BufferGeometry();
    road.setAttribute('position', new Float32BufferAttribute(positions, 3));
    road.setIndex(indices);
    road.computeVertexNormals();
    return road;
  }, []);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#3a3d44" side={DoubleSide} />
    </mesh>
  );
}

export function Pylons() {
  return pylons.map((position, i) => (
    <mesh key={i} position={position}>
      <boxGeometry args={[0.3, 0.1, 0.3]} />
      <meshStandardMaterial color={i % 4 < 2 ? '#e0e0e0' : '#ff4d47'} />
    </mesh>
  ));
}

/** The car at the start of the lap. `children` ride along with it. */
export function Car({ body, children }: { body: RefObject<Group | null>; children?: ReactNode }) {
  trackAt(0);
  return (
    <group ref={body} position={[point.x, 0, point.z]} rotation={[0, yaw(), 0]}>
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[1.8, 0.6, 3.8]} />
        <meshStandardMaterial color="#ff6b4a" />
      </mesh>
      <mesh position={[0, 1, 0.3]}>
        <boxGeometry args={[1.5, 0.5, 1.8]} />
        <meshStandardMaterial color="#2a2a2a" />
      </mesh>
      {children}
    </group>
  );
}
