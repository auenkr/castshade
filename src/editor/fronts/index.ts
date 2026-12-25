// Front covers with a glowing picture. The outlines are large, so each cover
// loads only when a design uses it. `pnpm frame` builds them.
export const fronts = {
  wanted: () => import("./wanted"),
};
export type Front = keyof typeof fronts;
export const pictureURL = (name: Front) => `/front/${name}.svg`;
