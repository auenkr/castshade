import { fronts, type Front } from "./index";

const urls = import.meta.glob<string>(["./*.ts", "!./index.ts", "!./load.ts"], {
  query: "?url",
  import: "default",
  eager: true,
});

// Some browsers remember a failed import until the page reloads, so a new try
// would fail as well, and a new import joins one that hangs. Fetching the same
// file as text always asks again.
async function refetch(name: Front) {
  const response = await fetch(urls[`./${name}.ts`], { cache: "no-store" });
  const cover = /"([A-Za-z0-9+/=]+)"/.exec(await response.text())?.[1];
  if (!response.ok || !cover) throw Error("Cannot load the front picture");
  return { cover };
}
export const loadFront = (name: Front, again: boolean) =>
  again ? refetch(name) : fronts[name]().catch(() => refetch(name));
