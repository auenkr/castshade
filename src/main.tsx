import { createRoot } from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { pageFor } from "./seo";
import "@fontsource-variable/inter";
import "@fontsource-variable/bricolage-grotesque";
import "./style.css";
import "./site/site.css";

const router = createRouter({ routeTree, scrollRestoration: true });
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
// Each page is served with its own head. Keep it right as people move around.
router.subscribe("onResolved", ({ toLocation }) => {
  const { title, description, url } = pageFor(toLocation.pathname);
  document.title = title;
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", description);
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
});
// Wait for the page's code, so the prerendered text stays until it is ready.
await router.load();
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
