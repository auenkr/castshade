import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Logo } from "./Logo";

export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      <header>
        <Link to="/" className="brand">
          <Logo />
          Castshade
        </Link>
        <nav aria-label="Main">
          <Link to="/catalog">Catalog</Link>
          <Link to="/editor" className="button small">
            Open editor
          </Link>
        </nav>
      </header>
      <main>{children}</main>
      <footer>
        <nav aria-label="Footer">
          <Link to="/">Home</Link>
          <Link to="/editor">Editor</Link>
          <Link to="/catalog">Catalog</Link>
          <a href="https://github.com/auenkr/castshade">Source on GitHub</a>
        </nav>
        <p>
          Shadow pictures on this site are simulations, not photos of printed
          lamps.
        </p>
      </footer>
    </div>
  );
}
