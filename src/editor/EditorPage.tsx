import { getRouteApi } from "@tanstack/react-router";
import { designs, findDesign } from "../catalog";
import { Editor } from "./Editor";

const route = getRouteApi("/editor");
export function EditorPage() {
  const design = findDesign(route.useSearch().design) ?? designs[0];
  return <Editor key={design.id} design={design} />;
}
