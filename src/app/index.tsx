import { createFileRoute, redirect } from "@tanstack/react-router";
import { Home } from "../site/Home";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { example?: "throne" } =>
    search.example === "throne" ? { example: "throne" } : {},
  // The editor used to live here. Its one shared link opened a throne design
  // that Loki has replaced.
  beforeLoad: ({ search }) => {
    if (search.example)
      throw redirect({ to: "/editor", search: { design: "loki" } });
  },
  component: Home,
});
