import { Euler, Quaternion, Vector3, type PerspectiveCamera } from "three";

/** Position in table units. The table top is at y = 0, x goes right and z comes towards the player. */
export type Vec3 = [x: number, y: number, z: number];

/** Where something is, which way it faces and how big it is. */
export interface Pose {
  position: Vector3;
  quaternion: Quaternion;
  scale: number;
}

export function makePose(position: Vec3, rotation: Vec3 = [0, 0, 0], scale = 1): Pose {
  return {
    position: new Vector3(...position),
    quaternion: new Quaternion().setFromEuler(new Euler(...rotation)),
    scale,
  };
}

export const copyPose = (pose: Pose): Pose => ({
  position: pose.position.clone(),
  quaternion: pose.quaternion.clone(),
  scale: pose.scale,
});

/** Face down: turned over sideways, like flipping a card on a table. */
export const FACE_DOWN: Vec3 = [0, 0, Math.PI];

const DISTANCE = 3;
const FLAT_TO_FACING = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));

/** Held up in front of the camera, facing it. Everything on the screen is in pixels. */
export function facing(
  camera: PerspectiveCamera,
  screen: { width: number; height: number },
  { x, y, height, unitHeight, angle = 0, depth = 0, lean = [0, 0] }: {
    x: number;
    y: number;
    height: number;
    /** How tall it is on the table. */
    unitHeight: number;
    angle?: number;
    /** Closer to the camera than the rest. */
    depth?: number;
    /** Tips its bottom and its left side towards the player, in radians. */
    lean?: [x: number, y: number];
  },
): Pose {
  const distance = DISTANCE - depth;
  const unit = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / screen.height;
  const local = new Vector3((x - screen.width / 2) * unit, (screen.height / 2 - y) * unit, -distance);
  return {
    position: local.applyQuaternion(camera.quaternion).add(camera.position),
    quaternion: camera.quaternion.clone().multiply(new Quaternion().setFromEuler(new Euler(lean[0], lean[1], angle))).multiply(FLAT_TO_FACING),
    scale: (height * unit) / unitHeight,
  };
}

/** Goes a little too far and comes back. */
export const springOut = (t: number) => 1 + 2.7 * (Math.min(1, t) - 1) ** 3 + 1.7 * (Math.min(1, t) - 1) ** 2;
export const easeOut = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;
