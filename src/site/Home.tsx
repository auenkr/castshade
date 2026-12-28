import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { designs, findDesign, type Design } from "../catalog";
import { facts } from "../facts";
import { picture } from "../seo";
import { Grid, Shadow } from "./Shadow";
import { Page } from "./Page";
import { PickImage } from "./PickImage";
import { questions } from "./questions";

const pick = (...ids: string[]) => ids.map((id) => findDesign(id)!);
const lamps = pick("swordsman", "dragon", "wolf", "lion", "kraken", "loki");
const popular = pick(
  "loki",
  "nosferatu",
  "samurai",
  "medusa",
  "phoenix",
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
            download the parts, print them and click them together.
          </p>
          <div className="actions">
            <PickImage />
            <Link to="/catalog" className="button quiet">
              Browse {designs.length} designs
            </Link>
          </div>
          <p className="note">
            <span className="withMouse">
              You can also drop or paste a picture anywhere on this page.{" "}
            </span>
            It is free, and your picture never leaves your device.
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
          <h2>What is a shadow lamp?</h2>
          <p>
            A small box with one LED inside. Light leaves through cuts in its
            four sides and draws a picture on the wall around it.
          </p>
        </div>
        <ol className="steps">
          <li>
            <img
              className="sheet"
              src="/art/dragon.png"
              width={1000}
              height={1000}
              loading="lazy"
              alt="A black dragon silhouette on white"
            />
            <h3>Add a picture</h3>
            <p>
              Position it in the light circle. The editor can remove the
              background for you.
            </p>
          </li>
          <li>
            <img
              src="/box-parts.webp"
              width={1200}
              height={780}
              loading="lazy"
              alt="The shadow lamp taken apart: wall plate, four cut-out sides, the front cover and the clip-in arm that holds the LED"
            />
            <h3>Print seven parts</h3>
            <p>
              Use one matte black filament. Fix the LED to its arm, then click
              everything together.
            </p>
          </li>
          <li>
            <img
              className="disc"
              src="/catalog/dragon.webp"
              width={1000}
              height={1000}
              loading="lazy"
              alt="The same dragon as a simulated shadow in red light"
            />
            <h3>Hang it and switch it on</h3>
            <p>
              A dark room and a plain, light-colored wall give the clearest
              shadow.
            </p>
          </li>
        </ol>
      </section>

      <section className="wide">
        <div className="lead">
          <h2>Start from a ready-made design</h2>
          <p>
            Open one in the editor, change it and export it.{" "}
            <Link to="/catalog">See the whole catalog</Link>
          </p>
        </div>
        <Grid designs={popular} />
      </section>

      <section>
        <h2>What you will build</h2>
        <div>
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
                <td>
                  A wall plate, an LED arm, a front cover and four sides, which
                  click together without screws
                </td>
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
                <td>
                  From the wall, behind the wall plate and along the arm to the
                  LED
                </td>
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
        <h2>Getting a good result</h2>
        <div className="tips">
          <h3>Pick a bold picture</h3>
          <p>
            Silhouettes with clear gaps work best. Thin lines, tiny details and
            low-contrast photos can get lost. The box hides a square of up to{" "}
            {facts.hidden} cm in the middle, so keep faces away from the center.
          </p>
          <h3>Test the fit first</h3>
          <p>
            Print the wall plate and one side before the rest. Use a 0.4 mm
            nozzle, 0.08 mm layers and solid fill.
          </p>
          <h3>Expect small differences</h3>
          <p>
            The preview is calculated from the same parts that you print. When
            we traced light through the exported files of two designs, the
            shadow covered 96% and 98% of the same area. These are calculations,
            not measurements of a printed lamp. Print quality and the LED will
            change the result.
          </p>
        </div>
      </section>

      <section>
        <h2>Common questions</h2>
        <div className="questions">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </Page>
  );
}
