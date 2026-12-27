import { createFileRoute } from "@tanstack/react-router";
import { groupIn } from "../catalog";
import { Catalog } from "../site/Catalog";

export const Route = createFileRoute("/catalog/")({
  // The filter lives in the address, so Back and shared links keep it.
  validateSearch: groupIn,
  component: () => <Catalog group={Route.useSearch().group} />,
});
