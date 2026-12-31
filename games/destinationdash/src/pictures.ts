import { picture, type Face } from "@bored/table";
import { canister } from "./cards.js";

const file = (name: string) => new URL(`../art/${name}.webp`, import.meta.url).href;

/** Both canisters with the same number share a picture. */
export const pictureOf = (id: string): string => file(canister(id) ? `fuel-${canister(id)}` : id);
export const faceOf = (id: string): Face => picture(pictureOf(id));
export const BACKS = {
  map: picture(file("back-map")),
  boneyard: picture(file("back-boneyard")),
  hangar: picture(file("back-hangar")),
};
