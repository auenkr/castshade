import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { creditURL, designs, lights, type Design } from "../catalog";
import { facts } from "../facts";
import { frontCredits } from "./frontCredits";
import { results } from "./results";
import { Grid, Shadow } from "./Shadow";
import { Page } from "./Page";

export function DesignPage({
  design,
  group,
}: {
  design: Design;
  group?: Design["group"];
}) {
  const [light, color] = lights[design.light];
  const result = results[design.id];
  const frontCredit = design.front && frontCredits[design.front];
  const from = group === design.group ? group : undefined;
  const [closeup, setCloseup] = useState(false);
  const index = designs.indexOf(design);
  const others = [...designs.slice(index + 1), ...designs.slice(0, index)].sort(
    (a, b) => +(b.group === design.group) - +(a.group === design.group),
  );
  return (
    <Page>
      <div className="hero design">
        <div>
          <p>
            <Link
              to="/catalog"
              search={from ? { group: from } : {}}
              className="back"
            >
              <ArrowLeft aria-hidden size={18} />
              {from ?? "All designs"}
            </Link>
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
        </div>
        <div className="lamp">
          {closeup && design.front ? (
            <div className="frontDetail">
              <img
                width={800}
                height={800}
                src={`/catalog/${design.id}-front.webp`}
                alt={`${design.name} illuminated front cover`}
              />
            </div>
          ) : (
            <div className="wallLight">
              <Shadow design={design} eager />
            </div>
          )}
          {design.front && (
            <div className="filters" role="group" aria-label="Lamp view">
              <button aria-pressed={!closeup} onClick={() => setCloseup(false)}>
                Wall shadow
              </button>
              <button aria-pressed={closeup} onClick={() => setCloseup(true)}>
                Front close-up
              </button>
            </div>
          )}
        </div>
        <div className="details">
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
                    A picture cut into the black front. It glows when the LED is
                    on. You can switch it off in the editor.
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
                    <th scope="row">Match</th>
                    <td>
                      {result.match}% with the source picture, in simulation
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
          <p className="note">
            The parts list asks for one {light.toLowerCase()} LED, 1.6 × 0.8 mm
            in size. Pick another color in the editor and the list follows.
          </p>
          {design.front === "pirate" && (
            <p className="note">
              Portrait adapted from the{" "}
              <a href="https://one-piece.com/character/luffy/">
                official One Piece character artwork
              </a>
              , silhouette from the{" "}
              <a href="https://one-piece.com/news/64255/">
                Gear 5 cover artwork
              </a>
              . © Eiichiro Oda / Shueisha, Toei Animation.
            </p>
          )}
          {design.credit && (
            <p className="note">
              Shadow:{" "}
              <a href={creditURL(design.credit.page)}>{design.credit.title}</a>{" "}
              by {design.credit.author} on Openclipart, released under CC0 1.0.
              {frontCredit && (
                <>
                  {" "}
                  <a href={creditURL(frontCredit)}>Front artwork</a> adapted
                  from Openclipart (CC0).
                </>
              )}
            </p>
          )}
        </div>
      </div>
      <section className="wide">
        <h2>More designs</h2>
        <Grid from={from} designs={others.slice(0, 4)} />
      </section>
    </Page>
  );
}
