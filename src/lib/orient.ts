// Orientation angle per node. Pure function, see spec §3.4.

import type { GridNode } from './grid';
import type { RingConfig } from './state';

function deg2rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function rad2deg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Final placement of a shape at a node = translate(node.x, node.y) . rotate(angle) . scale(size).
 * `twist` (used by 'spin') is treated as degrees of extra rotation per unit of radius, so the
 * spirograph effect scales naturally with how far out a ring sits.
 */
export function orientationAngle(node: GridNode, ringCfg: RingConfig): number {
  const offset = deg2rad(ringCfg.orientOffset);
  switch (ringCfg.orient) {
    case 'radial':
      return node.theta + offset;
    case 'tangential':
      return node.theta + Math.PI / 2 + offset;
    case 'fixed':
      return offset;
    case 'spin':
      return node.theta + node.radius * deg2rad(ringCfg.twist) + offset;
    case 'grid':
      // align to the local lattice orientation (0 = world axis for square/hash grids)
      return (node.localAngle ?? 0) + offset;
    default:
      return node.theta + offset;
  }
}

/**
 * Optional dihedral (D_N) mirror: reflects the shape's orientation angle across the nearest
 * spoke line (multiples of 2*PI/N), so alternating angular halves of each wedge become mirror
 * images of each other -- classic kaleidoscope symmetry. Node *position* is untouched, only
 * the shape's local orientation flips. See spec §3.2.
 */
export function applyMirror(theta: number, angle: number, N: number): number {
  const wedge = (2 * Math.PI) / N;
  const nearestSpoke = Math.round(theta / wedge) * wedge;
  const localAngle = theta - Math.floor(theta / wedge) * wedge; // position within [0, wedge)
  const inSecondHalf = localAngle > wedge / 2;
  if (!inSecondHalf) return angle;
  return 2 * nearestSpoke - angle;
}
