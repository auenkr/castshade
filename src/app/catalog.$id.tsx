import { createFileRoute, notFound } from "@tanstack/react-router";
import { findDesign, groupIn } from "../catalog";
import { DesignPage } from "../site/DesignPage";

export const Route = createFileRoute("/catalog/$id")({
  // The catalog filter that the design was opened from.
  validateSearch: groupIn,
  loader: ({ params }) => {
    const design = findDesign(params.id);
    if (!design) throw notFound();
    return design;
  },
  component: function Page() {
    const design = Route.useLoaderData();
    const { group } = Route.useSearch();
    return <DesignPage key={design.id} design={design} group={group} />;
  },
});
