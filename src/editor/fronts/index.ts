// Front covers with a picture. Each one loads only when a design uses it.
// scripts/front.mjs makes them.
export const fronts = {
  wanted: () => import("./wanted"),
};
export type Front = keyof typeof fronts;
