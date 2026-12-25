import { createFileRoute } from "@tanstack/react-router";
import { designs, findDesign } from "../catalog";
import { Editor } from "../editor/Editor";

export const Route = createFileRoute("/editor")({
  validateSearch: (search: Record<string, unknown>): { design?: string } => {
    const design = findDesign(String(search.design));
    return design ? { design: design.id } : {};
  },
  component: EditorPage,
});
function EditorPage() {
  const design = findDesign(Route.useSearch().design) ?? designs[0];
  return <Editor key={design.id} design={design} />;
}
