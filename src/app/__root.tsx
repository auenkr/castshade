import { createRootRoute, Outlet, Link } from "@tanstack/react-router";

export const Route = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <div className="p-8">
      <h1>Page not found</h1>
      <Link to="/" className="text-primary">
        Open Shadowform
      </Link>
    </div>
  ),
});
