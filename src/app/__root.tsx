import { createRootRoute, Outlet, Link } from "@tanstack/react-router";
import { Page } from "../site/Page";

export const Route = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <Page>
      <div className="intro">
        <h1>Page not found</h1>
        <p>
          The address may be wrong, or the design may have been removed from the
          catalog.
        </p>
        <p className="actions">
          <Link to="/catalog" className="button">
            Browse the catalog
          </Link>
        </p>
      </div>
    </Page>
  ),
});
