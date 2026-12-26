import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { designs, findDesign, type Design } from "../catalog";
import { facts } from "../facts";
import { picture } from "../seo";
import { Grid, Shadow } from "./Shadow";
import { Page } from "./Page";
import { questions } from "./questions";

const pick = (...ids: string[]) => ids.map((id) => findDesign(id)!);
const lamps = pick("swordsman", "dragon", "wolf", "lion", "kraken", "loki");
const popular = pick(
  "loki",
  "nosferatu",
  "samurai",
  "medusa",
  "shiva",
  "dragon",
  "spartan",
  "pirate",
);

export function Home() {
  const [shown, show] = useState<Design>(lamps[0]);
  return (
    <Page>
      <div className="hero">
        <div>
          <h1>Turn any image into a shadow lamp</h1>
          <p>
            Add a picture and see the shadow it will throw on your wall. Then
            download the parts, print them and click them together. It is free
            and runs in your browser.
          </p>
          <p className="actions">
            <Link to="/editor" className="button">
              Make your lamp
            </Link>
            <Link to="/catalog" className="button quiet">
              Browse {designs.length} designs
            </Link>
          </p>
        </div>
        <div className="lamp">
          <Link
            to="/catalog/$id"
            params={{ id: shown.id }}
            className="wallLight"
            key={shown.id}
          >
            <Shadow design={shown} eager />
          </Link>
          <div className="switches" role="group" aria-label="Change the shadow">
            {lamps.map((design) => (
              <button
                key={design.id}
                aria-pressed={design === shown}
                aria-label={design.name}
                title={design.name}
                onClick={() => show(design)}
              >
                <img
                  src={picture(design).replace(".webp", "-small.webp")}
                  alt=""
                  width={440}
                  height={440}
                />
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="wide">
        <div className="lead">
          <h2>Famous shadows to start from</h2>
          <p>
            Open one in the editor, change it and export it.{" "}
            <Link to="/catalog">See the whole catalog</Link>
          </p>
        </div>
        <Grid designs={popular} />
      </section>

      <section>
        <h2>What is a shadow lamp?</h2>
        <div>
          <p>
            A shadow lamp blocks part of its own light, so that a picture
            appears on the wall. In Castshade’s design, one small LED sits
            inside the front cover and shines back at the wall. The light leaves
            through cuts in the four sides and draws the picture around the box.
          </p>
        </div>
      </section>

      <section>
        <h2>How to make a shadow lamp from an image</h2>
        <div>
          <ol>
            <li>
              Drop, paste or choose an image. You can remove its background.
            </li>
            <li>Position the picture in the circle and set the threshold.</li>
            <li>
              Check the shadow on the wall. Castshade works out the best place
              for the LED.
            </li>
            <li>Download the ZIP with six STL files and the instructions.</li>
            <li>
              Print the parts in matte black, wire the LED and click the box
              together.
            </li>
          </ol>
          <p>
            <Link to="/editor">Open the editor</Link>
          </p>
        </div>
      </section>

      <section>
        <h2>The box clicks together without screws</h2>
        <div>
          <figure>
            <img
              src="/box-parts.webp"
              width={1200}
              height={780}
              loading="lazy"
              alt="The shadow lamp taken apart: wall plate, four cut-out sides and the front cover with its LED post"
            />
            <figcaption>
              The six printed parts, from the editor’s 3D view.
            </figcaption>
          </figure>
          <table>
            <tbody>
              <tr>
                <th scope="row">Shadow</th>
                <td>{facts.shadow} cm across, depending on the image</td>
              </tr>
              <tr>
                <th scope="row">Box</th>
                <td>
                  {`${facts.face} × ${facts.face} mm face, ${facts.depth} mm deep`}
                </td>
              </tr>
              <tr>
                <th scope="row">Printed parts</th>
                <td>A wall plate, a front cover and four sides</td>
              </tr>
              <tr>
                <th scope="row">LED</th>
                <td>
                  One 1.6 × 0.8 mm LED in the color you pick, such as the green{" "}
                  {facts.led}, at 20 mA
                </td>
              </tr>
              <tr>
                <th scope="row">Wires</th>
                <td>Hidden inside the box, out behind the wall plate</td>
              </tr>
              <tr>
                <th scope="row">You also need</th>
                <td>
                  A 10 mm round board for the LED, a 20 mA constant-current
                  driver, thin wire, glue and two wall screws
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Which images work best?</h2>
        <div>
          <p>
            Bold silhouettes with clear gaps work best. Very thin lines, tiny
            details and low-contrast photos can get lost. The box hides a square
            of up to {facts.hidden} cm in the middle of the shadow, so keep
            faces away from the center.
          </p>
        </div>
      </section>

      <section>
        <h2>Will the print match the preview?</h2>
        <div>
          <p>
            The preview is calculated from the same parts that you print,
            including their support bridges and the wires. We also traced light
            through the exported files of two example designs. The shadow
            covered 96% and 98% of the same area as the preview.
          </p>
          <p>
            These are calculations, not measurements of a printed lamp. Print
            quality, the LED and its position will change the result.
          </p>
        </div>
      </section>

      <section>
        <h2>Printing tips</h2>
        <div>
          <ul>
            <li>
              Use matte black filament. Light that bounces inside a white box
              washes out the shadow. Only a front picture and the wall plate
              behind it need some white.
            </li>
            <li>Use a 0.4 mm nozzle, 0.08 mm layers and solid fill.</li>
            <li>Print the wall plate and one side first to test the fit.</li>
            <li>
              Hang the lamp in a dark room, on a plain, light-colored wall.
            </li>
          </ul>
        </div>
      </section>

      <section>
        <h2>Common questions</h2>
        <dl>
          {questions.map(([question, answer]) => (
            <div key={question}>
              <dt>{question}</dt>
              <dd>{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Page>
  );
}
