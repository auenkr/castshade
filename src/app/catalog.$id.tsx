import { createFileRoute, notFound } from "@tanstack/react-router";
import { findDesign } from "../catalog";
import { DesignPage } from "../site/DesignPage";

export const Route = createFileRoute("/catalog/$id")({
  loader: ({ params }) => {
    const design = findDesign(params.id);
    if (!design) throw notFound();
    return design;
  },
  component: () => <DesignPage design={Route.useLoaderData()} />,
});
