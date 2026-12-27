import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { findDesign } from "../catalog";
import { loadEditor } from "../editor/load";
import { Page } from "../site/Page";

export const Route = createFileRoute("/editor")({
  validateSearch: (search: Record<string, unknown>): { design?: string } => {
    const design = findDesign(String(search.design));
    return design ? { design: design.id } : {};
  },
  // Split by hand, so that PickImage can load the very same file beforehand.
  codeSplitGroupings: [],
  component: lazyRouteComponent(loadEditor, "EditorPage"),
  // The same as the page that is served, see scripts/prerender.mjs.
  pendingComponent: () => (
    <div className="editorBoot">
      <i className="layerLoader" aria-hidden="true">
        <span />
      </i>
      <h1>Shadow lamp editor</h1>
      <p role="status">Preparing the workspace…</p>
    </div>
  ),
  errorComponent: () => (
    <Page>
      <div className="intro">
        <h1>The editor did not load</h1>
        <p role="alert">Check your connection, then reload this page.</p>
        <p className="actions">
          <button className="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </p>
      </div>
    </Page>
  ),
});
