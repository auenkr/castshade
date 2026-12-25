// Pictures for the front panel. Each one loads only when a design uses it.
// scripts/relief.mjs makes them.
export const fronts = {
  wanted: () => import("./wanted"),
};
export type Front = keyof typeof fronts;
