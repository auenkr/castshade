import { createFileRoute } from "@tanstack/react-router";
import { Editor } from "../editor/Editor";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { example?: "throne" } =>
    search.example === "throne" ? { example: "throne" } : {},
  component: Home,
});
function Home() {
  const { example } = Route.useSearch();
  return <Editor key={example ?? "default"} throne={example === "throne"} />;
}
