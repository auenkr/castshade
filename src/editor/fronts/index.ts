// Front covers with a picture. Each one loads only when a design uses it.
// scripts/front.mjs makes them.
export const fronts = {
  wanted: () => import("./wanted.ts"),
  nosferatu: () => import("./nosferatu.ts"),
  dragon: () => import("./dragon.ts"),
  wolf: () => import("./wolf.ts"),
  samurai: () => import("./samurai.ts"),
  sherlock: () => import("./sherlock.ts"),
  medusa: () => import("./medusa.ts"),
  lion: () => import("./lion.ts"),
  loki: () => import("./loki.ts"),
  pirate: () => import("./pirate.ts"),
  "cheshire-cat": () => import("./cheshire-cat.ts"),
  witch: () => import("./witch.ts"),
  reaper: () => import("./reaper.ts"),
  spartan: () => import("./spartan.ts"),
  phoenix: () => import("./phoenix.ts"),
  kraken: () => import("./kraken.ts"),
  "viking-ship": () => import("./viking-ship.ts"),
  mermaid: () => import("./mermaid.ts"),
  stag: () => import("./stag.ts"),
  "t-rex": () => import("./t-rex.ts"),
  liberty: () => import("./liberty.ts"),
  "taj-mahal": () => import("./taj-mahal.ts"),
  footballer: () => import("./footballer.ts"),
  motorcycle: () => import("./motorcycle.ts"),
};
export type Front = keyof typeof fronts;
