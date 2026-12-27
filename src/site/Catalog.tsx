import { Link } from "@tanstack/react-router";
import { designs, groups, type Design } from "../catalog";
import { Grid } from "./Shadow";
import { Page } from "./Page";
import { PickImage } from "./PickImage";

export function Catalog({ group }: { group?: Design["group"] }) {
  return (
    <Page>
      <div className="intro withPicker">
        <div>
          <h1>Shadow lamp designs</h1>
          <p>
            Pick a shadow, change it in the editor and download the STL files.
            Or start from your own picture.
          </p>
        </div>
        <div>
          <PickImage />
        </div>
      </div>
      <div className="filters" role="group" aria-label="Filter designs">
        {[undefined, ...groups].map((name) => (
          <Link
            key={name ?? "all"}
            to="/catalog"
            search={name ? { group: name } : {}}
            resetScroll={false}
            activeOptions={{ exact: true }}
          >
            {name ?? "All"}{" "}
            <span>
              {designs.filter((d) => !name || d.group === name).length}
            </span>
          </Link>
        ))}
      </div>
      <Grid
        from={group}
        designs={designs.filter((d) => !group || d.group === group)}
      />
    </Page>
  );
}
