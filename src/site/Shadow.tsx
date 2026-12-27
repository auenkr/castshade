import { Link } from "@tanstack/react-router";
import type { Design } from "../catalog";
import { picture, pictureAlt } from "../seo";

export function Shadow({
  design,
  eager = false,
}: {
  design: Design;
  eager?: boolean;
}) {
  return (
    <img
      src={picture(design)}
      srcSet={`/catalog/${design.id}-small.webp 440w, ${picture(design)} 1000w`}
      sizes={
        eager
          ? "(max-width: 860px) 100vw, 58vw"
          : "(max-width: 560px) 50vw, 300px"
      }
      width={1000}
      height={1000}
      alt={pictureAlt(design)}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
    />
  );
}
// `from` is the catalog filter in use, so that a design can link back to it.
export function Grid({
  designs,
  from,
}: {
  designs: Design[];
  from?: Design["group"];
}) {
  return (
    <ul className="shadows">
      {designs.map((design) => (
        <li key={design.id}>
          <Link
            to="/catalog/$id"
            params={{ id: design.id }}
            search={from === design.group ? { group: from } : {}}
          >
            <Shadow design={design} />
            {design.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
