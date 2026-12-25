import { Link } from "@tanstack/react-router";
import { creditURL, designs, lights, type Design } from "../catalog";
import { facts } from "../facts";
import { results } from "./results";
import { Grid, Shadow } from "./Shadow";
import { Page } from "./Page";

export function DesignPage({ design }: { design: Design }) {
  const [light, color] = lights[design.light];
  const result = results[design.id];
  const index = designs.indexOf(design);
  const others = [...designs.slice(index + 1), ...designs.slice(0, index)].sort(
    (a, b) => +(b.group === design.group) - +(a.group === design.group),
  );
  return (
    <Page>
      <div className="hero design">
        <div>
          <p>
            <Link to="/catalog">All designs</Link>
          </p>
          <h1>{design.name} shadow lamp</h1>
          <p>{design.about}</p>
          <p className="actions">
            <Link
              to="/editor"
              search={{ design: design.id }}
              className="button"
            >
              Open in the editor
            </Link>
          </p>
          <table>
            <tbody>
              <tr>
                <th scope="row">Light</th>
                <td>
                  <i className="dot" style={{ background: color }} />
                  {light}. {design.why}
                </td>
              </tr>
              <tr>
                <th scope="row">Shadow</th>
                <td>{design.diameter} cm across</td>
              </tr>
              {design.front && (
                <tr>
                  <th scope="row">Front</th>
                  <td>
                    A white panel with raised shapes. They turn into a picture
                    when the LED shines through. You can switch it off in the
                    editor.
                  </td>
                </tr>
              )}
              {result && (
                <>
                  <tr>
                    <th scope="row">Box</th>
                    <td>
                      {facts.face} × {facts.face} × {result.depth} mm
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Shadow overlap</th>
                    <td>
                      {result.match}% with the source picture, in simulation
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          <p className="note">
            The parts list uses a white LED. For {light.toLowerCase()} light,
            use {design.light === "warm" ? "a warm white" : "a colored"} LED in
            the same 1.6 × 0.8 mm package.
          </p>
          {design.credit && (
            <p className="note">
              Drawing:{" "}
              <a href={creditURL(design.credit.page)}>{design.credit.title}</a>{" "}
              by {design.credit.author} on Openclipart, released under CC0 1.0.
            </p>
          )}
        </div>
        <div className="lamp">
          <div className="wallLight">
            <Shadow design={design} eager />
          </div>
        </div>
      </div>
      <section className="wide">
        <h2>More designs</h2>
        <Grid designs={others.slice(0, 4)} />
      </section>
    </Page>
  );
}
