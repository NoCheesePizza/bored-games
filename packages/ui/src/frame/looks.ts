import type { Look } from "./context.js";

/** The texture of cards, for the `looks` of any game with cards. Give the choice to `Table` as its `finish`. */
export const CARD_TEXTURE: Look = {
  key: "cards",
  label: "Card texture",
  options: [
    { value: "smooth", label: "Smooth" },
    { value: "linen", label: "Linen" },
    { value: "worn", label: "Well worn" },
    { value: "foil", label: "Shiny foil" },
  ],
};
