import type { Facing } from "../content/schema";

export const directionVector: Readonly<Record<Facing, { x: number; y: number }>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export function tileInFront(
  tileX: number,
  tileY: number,
  facing: Facing,
): { tileX: number; tileY: number } {
  const vector = directionVector[facing];
  return { tileX: tileX + vector.x, tileY: tileY + vector.y };
}
