import type { LpcDir } from '../gen/lpcSprites';
import type { CharDir } from '../gen/sprites';

export function formatHour(hours: number): string {
  const h = ((hours % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

/**
 * Maps world movement vector (vx, vz) and current camera orbit yaw to native 4-way sprite direction (S/N/E/W).
 */
export function resolveFourWaySpriteFacing(
  vx: number,
  vz: number,
  cameraYaw: number,
): { dir: LpcDir; flipX: boolean } {
  const len = Math.hypot(vx, vz);
  if (len < 0.001) return { dir: 'S', flipX: false };

  // Camera forward on XZ plane points toward (-sin(yaw), -cos(yaw)), right is (cos(yaw), -sin(yaw))
  const rightX = Math.cos(cameraYaw);
  const rightZ = -Math.sin(cameraYaw);
  const fwdX = -Math.sin(cameraYaw);
  const fwdZ = -Math.cos(cameraYaw);

  const localX = (vx * rightX + vz * rightZ) / len;
  const localZ = (vx * fwdX + vz * fwdZ) / len; // +1 away from camera (N), -1 toward camera (S)

  if (Math.abs(localX) > Math.abs(localZ) * 1.1) {
    return { dir: localX < 0 ? 'W' : 'E', flipX: false };
  }
  return { dir: localZ > 0 ? 'N' : 'S', flipX: false };
}

/**
 * Maps world movement vector (vx, vz) and current camera orbit yaw to sprite direction (S/N/E) + flipX.
 */
export function resolveSpriteFacing(
  vx: number,
  vz: number,
  cameraYaw: number,
): { dir: CharDir; flipX: boolean } {
  const four = resolveFourWaySpriteFacing(vx, vz, cameraYaw);
  if (four.dir === 'W') return { dir: 'E', flipX: true };
  return { dir: four.dir, flipX: false };
}

/**
 * Resolves sprite orientation for a static or looking character with world yaw `facingYaw` (0 = +Z South).
 */
export function resolveLookDirectionFacing(
  facingYaw: number,
  cameraYaw: number,
): { dir: LpcDir; flipX: boolean } {
  return resolveFourWaySpriteFacing(Math.sin(facingYaw), Math.cos(facingYaw), cameraYaw);
}
