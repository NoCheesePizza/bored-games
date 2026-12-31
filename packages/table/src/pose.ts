import { Euler, Quaternion, Vector3 } from "three";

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

export const easeOut = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;
