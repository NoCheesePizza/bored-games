/** The challenge and specialist cards. What they do is in `rules.ts`. */

export interface JobCard {
  name: string;
  /** What it does, in our own words. */
  text: string;
}

/** Make the next heist harder. */
export const CHALLENGES: Record<number, JobCard> = {
  1: { name: "Quick Access", text: "No white chips this heist. You start with the first three shared cards." },
  2: { name: "Noise Sensors", text: "The 1-star chip is dark in rounds 1 to 3. Whoever takes a dark chip has to keep it." },
  3: { name: "Motion Detector", text: "If a jack, queen or king is among the first three shared cards, whoever took the white 1-star chip gets new pocket cards." },
  4: { name: "Retina Scan", text: "Before the top hand is shown, the others must agree on a value they think is in its pocket cards. If it is not there, the heist fails." },
  5: { name: "Hasty Getaway", text: "No orange chips this heist. The fourth and fifth shared cards come together." },
  6: { name: "Ventilation Shaft", text: "The chip with the most stars is dark in rounds 1 to 3. Whoever takes a dark chip has to keep it." },
  7: { name: "Laser Tripwires", text: "If there is no jack, queen or king among the first three shared cards, whoever took the white chip with the most stars gets new pocket cards." },
  8: { name: "Blackout", text: "Chips from earlier rounds are put away, so remember who had which." },
  9: { name: "Fingerprint Scan", text: "Before the top hand is shown, the others must agree on what it is, such as a flush. If they are wrong, the heist fails." },
  10: { name: "Security Cameras", text: "Everyone gets three pocket cards instead of two. Your best five still count." },
};

/** Help with the next heist. */
export const SPECIALISTS: Record<number, JobCard> = {
  1: { name: "Informant", text: "One of you secretly shows one pocket card to one other player." },
  2: { name: "Getaway Driver", text: "One of you tells everyone what hand you have so far, such as a pair, but not of what." },
  3: { name: "Investor", text: "Everyone is told how many jacks, queens and kings each of you was dealt." },
  4: { name: "Mastermind", text: "Pick a value. One of you tells everyone how many pocket cards you have of it." },
  5: { name: "Hacker", text: "One of you draws an extra pocket card, then discards one." },
  6: { name: "Coordinator", text: "At the start, everyone passes one pocket card to the player on their left." },
  7: { name: "Jack", text: "One of you adds this card to your pocket, then discards another. It counts as a jack without a suit." },
  8: { name: "Math Whiz", text: "Everyone is told the sum of each player's pocket cards. Faces count 10 and aces 11." },
  9: { name: "Con Artist", text: "Once you have all seen your pocket cards, they are shuffled and dealt out again." },
  10: { name: "Muscle", text: "One of you takes this card. Your hand beats every other hand of the same rank." },
};

/** Specialists that one player has to use. The others work by themselves at the start. */
export const USABLE = [1, 2, 4, 5, 7, 10];
/** The card that the Jack adds to a pocket. */
export const SPARE_JACK = "x11";
