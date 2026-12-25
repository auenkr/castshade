import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { designs, groups } from "../catalog";
import { Grid } from "./Shadow";
import { Page } from "./Page";

export function Catalog() {
  const [group, choose] = useState<string>();
  return (
    <Page>
      <div className="intro">
        <h1>Shadow lamp designs</h1>
        <p>
          {designs.length} shadows from films, legends, nature and famous
          places, each with a light color that suits it. Pick one to see it
          large, change it in the editor and download the STL files for free.
        </p>
      </div>
      <div className="filters" role="group" aria-label="Filter designs">
        {[undefined, ...groups].map((name) => (
          <button
            key={name ?? "all"}
            aria-pressed={group === name}
            onClick={() => choose(name)}
          >
            {name ?? "All"}
          </button>
        ))}
      </div>
      <Grid designs={designs.filter((d) => !group || d.group === group)} />
      <div className="intro">
        <h2>Have your own picture?</h2>
        <p>
          Characters, pets, logos and signatures all work if the outline is
          bold.
        </p>
        <p className="actions">
          <Link to="/editor" className="button">
            Make your lamp
          </Link>
        </p>
      </div>
    </Page>
  );
}
