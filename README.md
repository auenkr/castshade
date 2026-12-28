# Castshade

A browser editor for a lamp that projects a silhouette onto its own mounting wall. Paste a copied image anywhere with Ctrl+V or ⌘V, use **Paste**, drop a file or browse for an image. The browser must be able to decode the file (up to 32 MB). Animated images are captured as a single frame. The Paste button uses the Clipboard API where supported and may prompt for browser permission. Keyboard paste does not require a clipboard read permission grant. Drag or use arrow keys to position it in the square crop, then choose **Generate shadow**. Only the area inside the circle and outside the striped center is projectable. The dialog shows this area in cm². Canceling preserves the current design. Transparent regions pass light. Image processing and STL generation run locally in TypeScript.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry and ray tests, and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:browser`. The test launches the static production build and switches Chromium offline after the initial page load.

## Project structure

The site has three kinds of page, with file-based TanStack Router routes under [src/app](src/app):

- `/` explains the lamp. It lives in [src/site](src/site).
- `/editor` is the editor on its own. `?design=<id>` opens a catalog design. Editor components, mesh generation and local workers live in [src/editor](src/editor).
- `/catalog` lists the sample designs, and `/catalog/<id>` shows one of them. Old `/?example=throne` links open the Loki design.

[src/catalog.ts](src/catalog.ts) holds the designs: picture, crop, light color and credit. After adding or changing one, run `pnpm build`, `pnpm catalog <id>` and `pnpm build` again. The script opens the design in the real editor, waits for its checks to pass and saves the simulated shadow under [public/catalog](public/catalog). Without an id it updates every design in about four minutes.

`pnpm build` also writes the home and catalog pages as plain HTML with titles, descriptions, structured data and a sitemap, so search engines and AI tools can read them without JavaScript. [src/seo.ts](src/seo.ts) defines that data and [scripts/prerender.mjs](scripts/prerender.mjs) writes the pages. Update [llms.txt](public/llms.txt) and [src/facts.ts](src/facts.ts) when dimensions or features change. [tests/seo.test.ts](tests/seo.test.ts) checks the main figures against the model, and [tests/pages.mjs](tests/pages.mjs) checks the built pages in a browser.

### Picture credits

Most catalog pictures are CC0 art from [Openclipart](https://openclipart.org/share). Each design page names its artist. The swordsman and Loki are fan art. The Luffy design adapts the [official portrait](https://one-piece.com/character/luffy/) and [Gear 5 cover artwork](https://one-piece.com/news/64255/). The Loki silhouette was traced from a picture found online whose owner is not known. They are not covered by CC0.

## Reviewing an image

The review dialog shows the source beside an estimate of the wall projection. Turn on **Remove background** to preview a transparent cutout. A checkerboard shows removed areas. Use **Silhouette** for the full outline or **Contrast** for shading within the cutout. Turn the switch off to restore the original. The option uses the dominant border color for plain backgrounds and local subject detection for photos. It is disabled for images already detected as transparent or when no usable subject is found. **Subject** suggests a foreground cutout for photos using the bundled U²-Net small model. **Silhouette** uses a transparent image’s alpha channel. **Contrast** chooses a brightness threshold from the image histogram and estimates whether the background is dark. Switch methods, adjust the threshold or invert the result before confirming. Busy photos, tiny subjects and low contrast can give poor results. Blank and unprojectable selections block generation. A square silhouette that runs off its own edge starts at 100% scale, so the figure runs out of the light. Other pictures start at 80%.

The crop preview checks all seven printable meshes and simulates their projection at 800 × 800 before enabling generation. The final preview simulates those meshes at 4096 × 4096. Automatic subject extraction runs locally in an ONNX Runtime WebAssembly worker. The model and runtime load from the same site (about 20 MB total). Contrast processing is available if the model fails to load. Images and clipboard contents stay on the device. See the [model notice](public/models/NOTICE.txt) and [Apache 2.0 license](public/models/LICENSE.txt).

## Light and projection settings

**Automatic LED placement** compares distances from 60 to 90 mm in 6 mm steps in a local worker. It excludes distances that put the rim more than 80° off the LED’s axis. It samples rays through each panel pattern, including support bridges, and ranks the results by shadow overlap with a small bonus for sharper outer edges. It uses the highest-ranked design that passes mesh and projection checks. The preview, panel cuts, box depth and exported assembly instructions use that distance. Use the LED position in the assembly instructions for your particular print.

**Shadow width** sets the intended width of the light circle on that same wall. The default 73 cm circle is about 6 times the width of the 120 mm face. The editor supports 32–90 cm subject to projection checks. The preview automatically fits the circle to the screen. At 90 mm the central blocked square is about 13.6 cm across, so it occupies a larger fraction of a smaller projection. Changing these dimensions requires printing the updated parts.

The editor limits the sliders when the entire light or dark region would be hidden. Each proposed setting must also pass mesh and simulated shadow checks. While checking, the editor shows a quick estimate and then a simulated preview before the final 4K render. If the change fails, the controls and exports return to the last verified design.

## Physical layout

The box is seven separate prints: a wall plate, an LED arm, a front cover and four sides. They join by shape alone, with no screws or glue. The plate and cover each carry a 10 mm deep ring with sockets, and each side plugs straight into both rings:

- Two rectangular keys at each end carry the load along the side.
- A springy latch in the middle of each end clicks behind a lip in the ring and stops the side from falling outward.

To remove a side, switch off the power and lift the box off the wall. Push a thin flat screwdriver into the 1 mm gap at the very edge of the side, beside the cover and about 10 mm off center. Twist gently to free the latch and lift that end. Repeat beside the wall plate. Any side comes off on its own while the other parts stay assembled. The plate is identical for every design, and so is the cover unless it has a front picture. The arm depends only on the LED distance. They are generated by [scripts/frame.ts](scripts/frame.ts) with `pnpm frame`.

The miters and rings have 0.1 mm clearance. The seated latches stay slightly bent. This pulls each side against the ring and holds its keys against one face of their sockets, with 0.03 mm of room, so the LED keeps its distance from the wall. A small lip inside each corner blocks light from the gap between two sides. The sockets are closed at the back, so the latches do not leak light. One to four dots on the inside of each side give its number.

Print the [wall template](example/Wall-template.svg) at 100% and measure the 20 mm scale before marking the screw centers. Use two level pan-head screws 64 mm apart with 3.5–4 mm shanks, 7–8.5 mm heads no more than 3.5 mm high and fixings rated for the actual load and wall type. Start with 2.6 mm clearance under each head. Fit both heads through the 9.6 mm openings and lower the box 10 mm into the 4.6 mm slots. Leave clearance above the box and slack in the power cable so the complete assembly can lift off. The plate has no load rating or anti-lift latch.

### The LED arm

The LED sits in the middle of the box on a separate arm, facing the wall. The arm is a flat, L-shaped print, 2 mm thick. Its foot clicks into a socket in any of the four corners of the wall plate, and its leg stands in that corner. No glue or tool holds it, so it can be swapped:

- For another picture, print four new sides and move the arm to the corner named in the new guide.
- For another LED color, print a second arm with its own LED and wires, and swap the two.
- For another LED distance, print a new arm and four new sides. The plate and cover stay.

A springy strip in the foot clicks under a sloped lip and stays slightly bent, which holds the foot down in its socket. A firm pull releases it. A tab behind the LED drops into a ring in the middle of the cover. The ring centers the LED, and the cover keeps the arm from lifting out.

The power comes in at the wall end. Two thin insulated wires, up to 0.5 mm thick (30 AWG wire-wrap wire), run from either edge of the box through one of two 3 mm grooves across the back of the plate. They pass a 1.6 × 1.2 mm hole beside the foot of the arm, then lie side by side in a 1.4 × 0.8 mm groove up the leg and along the arm to the back of the LED board. For no visible wire at all, drill into the wall behind that groove. Both are marked on the wall template. The wires stay within the outline of the arm, so they cast no shadow of their own.

The leg crosses the light. Its shadow is a narrow wedge toward its corner, about 11 mm wide at the edge of a 75 cm circle. The app measures all four corners, uses the one where the picture is darkest and names it in the editor and in the assembly guide. Some pictures have no fully dark corner, and there the wedge shows as a thin line. The editor tells how much of it shows. The preview, the 4K image and the match include it. See the [dimension drawing](example/Box-dimensions.svg), drawn at the 90 mm LED distance. Depth varies by design.

## Front picture

Every catalog design has its own front: a wanted poster for the swordsman, a horned profile for Loki, Luffy’s portrait for his Gear 5 silhouette and more. The whole box is still printed in black. The openings show the color of the LED. Turn **Front picture** off to preview and export a plain cover. Images that you add get a plain front.

Loki uses a crop of the supplied silhouette. Rebuild Luffy with `SUPPORT=1 LEVEL=.43 LINE=.085 node scripts/front.mjs pirate scripts/front-art/pirate.png`. The remaining new fronts adapt Openclipart drawings linked on each design page. The prepared cutout masks live in `scripts/front-art`. To rebuild one, run `SUPPORT=1 LINE=1 LEVEL=.5 node scripts/front.mjs loki scripts/front-art/loki.png`, replacing both instances of `loki` with its design ID. With `SUPPORT=1`, the generator tries 36 angles for a 2.6 mm strip of solid plastic across the middle and chooses the one that covers the least artwork. `node --test tests/catalogFronts.test.ts` checks the stored meshes and their preview outlines.

There is no second light and nothing to add behind the openings. The LED faces the wall plate, and the openings show the lit inside of that plate. Black plastic returns only about 5% of the light, so the picture is much dimmer than the wall. It suits a dark room and is best seen from straight ahead. From the side, parts of it go dark. Black caps, printed as part of the plate, cover the two screw slots, so the lit wall does not show through them. The finest lines close up when seen far from the side, because the face is 2 mm thick.

The front cover is one print, face down, with a 2 mm face and a small ring that centers the LED arm. The arm crosses behind the openings, so it shows as a thin dark line from the middle to one corner. The preview includes it.

[tests/frontLight.test.ts](tests/frontLight.test.ts) checks that the openings can be printed with a 0.4 mm nozzle, that no part is loose, that the preview shows the same openings as the print and that the arm and its wires clear it. It also traces light through the exported files. Seen through the openings, the plate looks like a wall lit with 2 lux near the middle and 0.9 lux near the corners, against 31 lux on the wall itself. The preview uses these values. Light bounced inside the box adds 0.1–0.3% to the shadow. The outline of the shadow does not change. Nothing here has been printed yet.

To add a picture, run `node scripts/front.mjs <name> <image> [x y size]`, add the name to [src/editor/fronts](src/editor/fronts/index.ts) and set `front` for the design in the catalog. Put a light spot in the middle, because the ring for the LED arm stands there. The script joins loose pieces, such as the middle of an A, with 0.9 mm bridges. The wanted poster was converted from a picture that the project owner supplied. Its brown edge and the lines below DEAD OR ALIVE are left out. The character and the poster belong to their rights holders, so do not sell prints of it.

## Strength

Each side is 2 mm thick and has two diagonal braces that lean in opposite directions. The generator tries every straight line between the end bands and keeps the pair that hides the least lit wall. Braces inside dark artwork are invisible. Others add thin lines to the shadow and lower the overlap score. The catalog designs score 82–98% with braces and the arm included.

[tests/structure.ts](tests/structure.ts) models the four sides as plane-stress finite elements between rigid end rings, using E = 2 GPa. These are the largest values for a 5 N (about 500 g) push, pull or twist at the front cover:

| Design               | Movement | Peak stress |
| -------------------- | -------- | ----------- |
| Zoro (default)       | 0.06 mm  | 9 MPa       |
| Loki                 | 0.2 mm   | 8 MPa       |
| Nearly blank artwork | 0.33 mm  | 6 MPa       |

This treats the front cover as rigid. That holds for loads in its plane. The face of a front picture is 2 mm thick with openings, and by a similar estimate its middle gives about 0.2 mm for each newton (100 g) pressed on it. It also centers the LED, so handle the box by its edges.

The model merges 2 × 2 cells of the cut grid and scales their stiffness by how much of them is solid. Printed PLA typically fails around 50 MPa. Use these figures to compare designs. Peak stress is read at the element corners and rises on a finer mesh, so treat it as an estimate. The model leaves out play in the joints, the latch slits, flex of the plate and cover, latch release, brace buckling, layer adhesion and drops. Joint play can exceed the movement shown. No print has been load tested. [tests/joints.test.ts](tests/joints.test.ts) intersects the solid parts to check that nothing collides, that every latch blocks its side until released and that each side then lifts out alone, both straight and one end at a time. It also checks that the arm fits, clicks and comes out in all four corners, and that the wires run free.

The table treats the ends of each side as rigidly held. In the real joint, a 5 N push at the cover puts about 5 N on each key (about 1 MPa in bending, by hand calculation). The band beside the rear slit also bends between its two keys, which are 84 mm apart. The table leaves that out, so expect somewhat more movement than it shows.

In a plane-stress model with E = 2 GPa, each 40 mm latch strip bends 0.45 mm with about 5 N and 1.1% strain. That resists an outward pull of roughly 10 N per latch, assuming a friction coefficient of 0.3. Print settings and material change this a lot. PETG tolerates repeated flexing better than PLA.

The LED sets the color of the lamp. The parts list follows the **Light color** chosen in the editor. These Kingbright parts share one 1.6 × 0.8 × 0.75 mm package, so the printed parts are the same for each of them:

| Color | Part                                                                               | Typical brightness at 20 mA | Beam | Typical voltage |
| ----- | ---------------------------------------------------------------------------------- | --------------------------- | ---- | --------------- |
| White | [APT1608QWF/D](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608QWF-D.pdf) | 250 mcd                     | 160° | 3.3 V           |
| Green | [APT1608ZGC](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608ZGC.pdf)     | 600 mcd                     | 130° | 3.3 V           |
| Blue  | [APT1608QBC/D](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608QBC-D.pdf) | 100 mcd                     | 130° | 3.3 V           |
| Red   | [APT1608SURCK](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608SURCK.pdf) | 80 mcd                      | 120° | 1.95 V          |
| Amber | [APT1608SYCK](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608SYCK.pdf)   | 150 mcd                     | 120° | 2 V             |

Warm white, rose, violet and aqua LEDs are sold in this size too, but no datasheet with the same package was found. For these the guide gives the size to look for. A custom color gets the closest LED in the list. The colored parts have a clear lens with the chip 0.25 mm off its middle, so center the chip and not the package.

The LED faces the wall, with the long axis horizontal. The design assumes a separate round PCB, 10 mm in diameter and 1 mm thick, with rear contacts in its middle 5 mm, over the hole in the arm. The arm places the front of the lens 0.15 mm closer to the wall than the stated LED distance, which is 87.45 mm from the end of its foot at 90 mm. Glue the board to the round pad of the arm, with their round edges lined up. Check your actual stack including solder and glue before final assembly. Use an external 20 mA constant-current driver and keep mains power outside the box. A dark room is essential, above all for red and blue.

Open the 3D model and choose **See inside** to inspect the arm and LED. **Explode** separates the printable parts. Download [the example ZIP](example/Castshade.zip) or export your design. Both include seven STLs in mm and assembly instructions. Supply the LED, carrier PCB, insulated leads, low-voltage driver and wall screws separately.

## Projection geometry

The wall is at z = 0. For an LED at (0, 0, H) and a target point (x, y, 0), let r = max(|x|, |y|). The ray intersects the inner side at (58x/r, 58y/r, H(1 − 58/r)) in mm. The dominant coordinate selects the panel. The generator samples the image through this mapping. The cut grid has 480 columns per side, so one cell is about 0.24 × 0.21 mm. Dark lines are widened to at least 0.5 mm and gaps under 0.5 mm are filled, because a 0.4 mm nozzle cannot print them. Loose specks under 0.4 mm² are dropped. Each cut on the 60 mm outer face follows the same ray as its inner edge. A curved boundary on each panel defines the circular footprint.

Each panel prints outside face down. Mitered corners avoid continuous corner posts. The generator adds the braces, then connects loose pieces and the two end bands with bridges. An inline browser worker builds the meshes and simulates the shadow by projecting the assembled triangles from the LED onto a 4096 × 4096 pixel wall. It includes support bridges and the blocked center. The generator traces panel outlines, smooths them with bounded displacement, rounds the corners and triangulates the faces with constrained Delaunay triangulation. Miter and mounting boundaries stay fixed.

The simulation uses the angular pattern on page 3 of the datasheet for the chosen color. Colors without a datasheet use the common 120° pattern. Every color is shown at the same exposure, as a camera would adapt, so the preview does not show that a red LED is dimmer than a green one. The partly shaded edges use the pattern of the white LED for all colors. The beam is approximated as rotationally symmetric. Direct illumination uses inverse-square distance and the cosine of wall incidence. The preview applies the display curve after adding up the light, so soft shadow edges look as bright as they would on the wall. Display exposure and the last 3% of the circle are visual approximations. The softened mask estimates the emitting area from the 1.1 × 0.8 mm lens face and its 0.5 mm depth. The actual luminous distribution, wall reflectance and scattering can differ. The screen color only approximates the color of the LED. Use **4K PNG** to save the square preview. See the [rose LED projection](example/Rose-4K.png). Load the [Loki silhouette](public/art/loki.png) with `/editor?design=loki` or open its [4K projection](example/Loki-4K.png) and [print files](example/Loki.zip). Image detail near the outer edge is limited mainly by the size of the LED, then by the narrowest line that a nozzle can print.

## Does the print match the preview?

[tests/lightTrace.ts](tests/lightTrace.ts) checks this without using any of the simulator's code. It assembles the exported STL files, gives the LED its real lens size and traces light rays to the wall. The datasheet shows far more light at low angles than a flat face can give, so the tracer also lets light leave the sides of the lens. The scores below compare where the wall is more than half shaded in the traced result and in the softened preview, outside the hidden center:

| Zoro / Loki example                  | Same shadow area |
| ------------------------------------ | ---------------- |
| As designed                          | 98% / 96%        |
| LED 0.15 mm too close to the wall    | 97% / 96%        |
| LED 0.15 mm too far from the wall    | 97% / 95%        |
| LED 0.3 mm too far from the wall     | 95% / 92%        |
| LED 0.3 mm off center                | 97% / 96%        |
| Clear LED, 0.3 mm chip, 0.25 mm deep | 97% / 95%        |

The LED position matters most. The arm therefore holds the lens 0.15 mm forward of the calculated light center. The datasheet does not say how much light leaves the sides of the lens, so this offset is inferred, not measured. The last row stands for the colored LEDs, whose depth in the clear lens is assumed. If all of it left the front face, the scores would be 97% / 96%. The foot of the arm rests on the wall plate, so the sides and cover do not affect this distance. The assembly guide explains how to measure it.

These print checks used an earlier, smaller box with coarser cuts. Rebuilding the sides from 0.1 mm layers and 0.4 mm lines kept 98–99% of the shadow area. Lines printed 0.05 mm too wide kept 95–96%, and 0.2 mm layers 96–97%.

The test also compares the displayed brightness with the traced light over the whole picture, including the edge of the circle. The average difference is about 1% of full scale, and 2% near the edge. Two more checks look for light through the joints. Past the outer edge of the picture, along the four corner directions, less than 0.02% of the sampled rays from the wall to the lens get through. In the dark band between the box and the picture, none of the sampled rays do.

The traced boxes include the LED arm. In the Zoro example its leg stays in the dark part of the picture. In the Loki example 45 mm of its shadow can be measured on fully lit wall. There it is 5.7 mm wide on average, both in the traced light and in the preview.

Use matte black filament. Light that bounces inside the box adds an average of 0.1% of the neighboring brightness to full shadow with black (5% reflectance) and 8–11% with white (80%). This leaves out light that glows through thin pale plastic or returns from the room.

These are calculations. They do not cover a warped print, a different LED or the brightness that a camera or eye perceives.

## Validation and limits

The displayed match is a shadow overlap score. It uses the 800 × 800 analysis grid and is the intersection over union of the simulated and requested dark pixels in the usable area. Added bridges and lost detail reduce this score. The score measures the shape of the shadow under an ideal point light. It does not predict the actual contrast or sharpness of a real LED.

The generator checks each mesh for connectivity, paired edges, nondegenerate faces and positive signed volume. Tests cover panel connectivity, directional accuracy, dimensional extremes, mounting alignment and 576 rays cast through reloaded STL geometry from an asymmetric test image. The simulator tests check three image and dimension combinations against the original thresholded pixels, including one inverted image. Negative controls rotate the panels and intentionally corrupt solid meshes. The offline browser test also compares all 16,777,216 softened shadow opacity values against the reloaded STL download after dragging a crop.

There has been no physical print or lamp test. Inspect thin features and sloped openings in your slicer, test the fit of the arm and one side in the wall plate before printing the rest, check illumination in a dark room and verify temperature and fit before regular use. Keep mains wiring outside the box.
