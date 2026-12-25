# Castshade

A browser editor for a lamp that projects a silhouette onto its own mounting wall. Paste a copied image anywhere with Ctrl+V or ⌘V, use **Paste**, drop a file or browse for an image. The browser must be able to decode the file (up to 32 MB). Animated images are captured as a single frame. The Paste button uses the Clipboard API where supported and may prompt for browser permission. Keyboard paste does not require a clipboard read permission grant. Drag or use arrow keys to position it in the square crop, then choose **Generate shadow**. Only the area inside the circle and outside the striped center is projectable. The dialog shows this area in cm². Canceling preserves the current design. Transparent regions pass light. Image processing and STL generation run locally in TypeScript.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry and ray tests, and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:browser`. The test launches the static production build and switches Chromium offline after the initial page load.

## Project structure

TanStack Router uses file-based routes under [src/app](src/app). The root layout is [__root.tsx](src/app/__root.tsx) and the home page is [index.tsx](src/app/index.tsx). The home page validates the optional `?example=throne` search parameter. The Vite plugin generates the route tree. Editor components, mesh generation and local workers live in [src/editor](src/editor). Tests live in [tests](tests).

[index.html](index.html) holds the page title, description, structured data and the plain HTML section below the editor, so search engines and AI tools can read it without JavaScript. [public](public) holds `robots.txt`, `sitemap.xml` and `llms.txt`. Update these when dimensions or features change. [tests/seo.test.ts](tests/seo.test.ts) checks the main figures against the model.

## Reviewing an image

The review dialog shows the source beside an estimate of the wall projection. Turn on **Remove background** to preview a transparent cutout. A checkerboard shows removed areas. Use **Silhouette** for the full outline or **Contrast** for shading within the cutout. Turn the switch off to restore the original. The option uses the dominant border color for plain backgrounds and local subject detection for photos. It is disabled for images already detected as transparent or when no usable subject is found. **Subject** suggests a foreground cutout for photos using the bundled U²-Net small model. **Silhouette** uses a transparent image’s alpha channel. **Contrast** chooses a brightness threshold from the image histogram and estimates whether the background is dark. Switch methods, adjust the threshold or invert the result before confirming. Busy photos, tiny subjects and low contrast can give poor results. Blank and unprojectable selections block generation.

The crop preview checks all six printable meshes and simulates their projection at 800 × 800 before enabling generation. The final preview simulates those meshes at 4096 × 4096. Automatic subject extraction runs locally in an ONNX Runtime WebAssembly worker. The model and runtime load from the same site (about 20 MB total). Contrast processing is available if the model fails to load. Images and clipboard contents stay on the device. See the [model notice](public/models/NOTICE.txt) and [Apache 2.0 license](public/models/LICENSE.txt).

## Light and projection settings

**Automatic LED placement** compares distances from 60 to 90 mm in 6 mm steps in a local worker. It excludes distances that put the rim beyond the LED’s ±80° half-intensity angle. It samples rays through each panel pattern, including support bridges, and ranks the results by shadow overlap with a small bonus for sharper outer edges. It uses the highest-ranked design that passes mesh and projection checks. The preview, panel cuts, box depth and exported assembly instructions use that distance. Use the LED position in the assembly instructions for your particular print.

**Projection diameter** sets the intended width of the light circle on that same wall. The default 73 cm circle is about 12 times the width of the 60 mm face. The editor supports 32–90 cm subject to projection checks. The preview automatically fits the circle to the screen. At 90 mm the central blocked square is about 6.6 cm across, so it occupies a larger fraction of a smaller projection. Changing these dimensions requires printing the updated parts.

The editor limits the sliders when the entire light or dark region would be hidden. Each proposed setting must also pass mesh and simulated shadow checks. While checking, the editor shows a quick estimate and then a simulated preview before the final 4K render. If the change fails, the controls and exports return to the last verified design.

## Physical layout

The box is six separate prints: a wall plate, a front cover and four sides. They join by shape alone, with no screws or glue. The plate and cover each carry a 10 mm deep ring with sockets, and each side plugs straight into both rings:

- Two rectangular keys at each end carry the load along the side.
- A springy latch in the middle of each end clicks behind a lip in the ring and stops the side from falling outward.

To remove a side, switch off the power and lift the box off the wall. Push a thin flat screwdriver into the 1 mm gap at the very edge of the side, beside the cover and about 10 mm off center. Twist gently to free the latch and lift that end. Repeat beside the wall plate. Any side comes off on its own while the other parts stay assembled. The plate and cover are identical for every design. They are generated by [scripts/frame.ts](scripts/frame.ts) with `pnpm frame`.

The miters and rings have 0.1 mm clearance. The seated latches stay slightly bent. This pulls each side against the ring and holds its keys against one face of their sockets, with 0.03 mm of room, so the LED keeps its distance from the wall. A small lip inside each corner blocks light from the gap between two sides. The sockets are closed at the back, so the latches do not leak light. One to four dots on the inside of each side give its number.

Print the [wall template](example/Wall-template.svg) at 100% and measure the 20 mm scale before marking the screw centers. Use two level pan-head screws 32 mm apart with 3.5–4 mm shanks, 7–8.5 mm heads and fixings rated for the actual load and wall type. Start with 2.6 mm clearance under each head. Fit both heads through the 9.6 mm openings and lower the box 10 mm into the 4.6 mm slots. Leave clearance above the box and slack in the power cable so the complete assembly can lift off. The plate has no load rating or anti-lift latch.

The LED sits at the center of the front cover on a post that is part of the cover. Two 0.2 mm enamelled wires stay hidden inside the box. They pass through the 5 mm bore of the post, along a 1 × 1.2 mm groove in the cover and through a hole in one bottom corner of the ring. From there they run straight along the inside corner of the box to a matching hole in the wall plate. A groove across the back of the plate lets them out sideways at either edge, flat against the wall. For no visible wire at all, drill into the wall behind this groove, which is marked on the wall template.

The run between the rings crosses the light. The wires sit one behind the other as seen from the LED, so they cast one thin line. The app uses the bottom corner where the picture is darkest and names it in the assembly guide. The preview, the 4K image and the overlap score include the line. See the [dimension drawing](example/Box-dimensions.svg), drawn at the 90 mm LED distance. Depth varies by design.

## Strength

Each side is 2 mm thick and has two diagonal braces that lean in opposite directions. The generator tries every straight line between the end bands and keeps the pair that hides the least lit wall. Braces inside dark artwork are invisible. Others add thin lines to the shadow and lower the overlap score by about 5 to 7 points on the Hanuman and Throne images. Sparse artwork loses more: thin test shapes score about 69%.

[tests/structure.ts](tests/structure.ts) models the four sides as plane-stress finite elements between rigid end rings, using E = 2 GPa. These are the largest values for a 5 N (about 500 g) push, pull or twist at the front cover:

| Design                     | Movement | Peak stress |
| -------------------------- | -------- | ----------- |
| Hanuman, earlier glued box | 9.0 mm   | 172 MPa     |
| Hanuman                    | 0.04 mm  | 9 MPa       |
| Throne                     | 0.05 mm  | 13 MPa      |
| Zoro (default)             | 0.03 mm  | 7 MPa       |
| Nearly blank artwork       | 0.6 mm   | 8 MPa       |

The model merges 3 × 3 cells of the cut grid and scales their stiffness by how much of them is solid. Printed PLA typically fails around 50 MPa. Use these figures to compare designs. Peak stress is read at the element corners and rises on a finer mesh (to about 10 MPa for the nearly blank artwork), so treat it as an estimate. The model leaves out play in the joints, the latch slits, flex of the plate and cover, latch release, brace buckling, layer adhesion and drops. Joint play can exceed the movement shown. No print has been load tested. [tests/joints.test.ts](tests/joints.test.ts) intersects the solid parts to check that nothing collides, that every latch blocks its side until released and that each side then lifts out alone, both straight and one end at a time.

The table treats the ends of each side as rigidly held. In the real joint, a 5 N push at the cover puts about 5 N on each key (about 1 MPa in bending, by hand calculation). The band beside the rear slit bends between its two keys. A cautious estimate adds up to 0.4 mm of movement and 15 MPa there, before any play in the joints.

In a plane-stress model with E = 2 GPa, each 40 mm latch strip bends 0.45 mm with about 5 N and 1.1% strain. That resists an outward pull of roughly 10 N per latch, assuming a friction coefficient of 0.3. Print settings and material change this a lot. PETG tolerates repeated flexing better than PLA.

Use one white [Kingbright APT1608QWF/D](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608QWF-D.pdf) facing the wall, with the long axis horizontal. The design assumes a separate round PCB, 10 mm in diameter and 1 mm thick, with rear contacts within the bore. The 7.4 mm post, 1 mm board and 0.75 mm package place the front of the lens 9.15 mm from the inside face of the cover, 0.85 mm below the edge of the ring. Glue the board to the post. Check your actual stack including solder and glue before final assembly. Use an external 20 mA constant-current driver and keep mains power outside the box. The LED is rated at a typical 250 mcd at 20 mA. A dark room is essential.

Open the 3D model and choose **See inside** to inspect the post and LED. **Explode** separates the printable parts. Download [the example ZIP](example/Castshade.zip) or export your design. Both include six STLs in mm and assembly instructions. Supply the LED, carrier PCB, insulated leads, low-voltage driver and wall screws separately.

## Projection geometry

The wall is at z = 0. For an LED at (0, 0, H) and a target point (x, y, 0), let r = max(|x|, |y|). The ray intersects the inner side at (28x/r, 28y/r, H(1 − 28/r)) in mm. The dominant coordinate selects the panel. The generator samples the image through this mapping. The cut grid has 360 columns per side, so one cell is about 0.16 × 0.14 mm. Dark lines are widened to at least 0.4 mm and gaps under about 0.3 mm are filled, because a 0.4 mm nozzle cannot print them. Loose specks under 0.4 mm² are dropped. Each cut on the 30 mm outer face follows the same ray as its inner edge. A curved boundary on each panel defines the circular footprint.

Each panel prints outside face down. Mitered corners avoid continuous corner posts. The generator adds the braces, then connects loose pieces and the two end bands with bridges. An inline browser worker builds the meshes and simulates the shadow by projecting the assembled triangles from the LED onto a 4096 × 4096 pixel wall. It includes support bridges and the blocked center. The generator traces panel outlines, smooths them with bounded displacement, rounds the corners and triangulates the faces with constrained Delaunay triangulation. Miter and mounting boundaries stay fixed.

The default white simulation uses the typical 20 mA intensity and the angular pattern on page 3 of the Kingbright datasheet. The beam is approximated as rotationally symmetric. Direct illumination uses inverse-square distance and the cosine of wall incidence. The preview applies the display curve after adding up the light, so soft shadow edges look as bright as they would on the wall. Display exposure and the last 3% of the circle are visual approximations. The softened mask estimates the emitting area from the 1.1 × 0.8 mm lens face and its 0.5 mm depth. The actual luminous distribution, wall reflectance and scattering can differ. Other colors are preview tints only. Use **4K PNG** to save the square preview. See the [rose LED projection](example/Rose-4K.png). Load the [throne silhouette](public/throne.svg) with `?example=throne` or open its [4K projection](example/Throne-4K.png) and [print files](example/Throne.zip). Image detail near the outer edge is limited mainly by the size of the LED, then by the narrowest line that a nozzle can print.

## Does the print match the preview?

[tests/lightTrace.ts](tests/lightTrace.ts) checks this without using any of the simulator's code. It assembles the exported STL files, gives the LED its real lens size and traces light rays to the wall. The datasheet shows far more light at low angles than a flat face can give, so the tracer also lets light leave the sides of the lens. The scores below compare where the wall is more than half shaded in the traced result and in the softened preview, outside the hidden center:

| Zoro / Throne example             | Same shadow area |
| --------------------------------- | ---------------- |
| As designed                       | 98% / 95%        |
| LED 0.15 mm too close to the wall | 94% / 92%        |
| LED 0.15 mm too far from the wall | 93% / 92%        |
| LED 0.3 mm too far from the wall  | 82% / 79%        |
| LED 0.3 mm off center             | 95% / 91%        |

The LED position matters most. The post therefore holds the lens 0.15 mm forward of the calculated light center. The datasheet does not say how much light leaves the sides of the lens, so this offset is inferred, not measured. If all of it left the front face, the scores would be 94% / 91%. The latches hold the cover at a fixed distance, and the assembly guide explains how to check it with a straight edge.

These print checks used an earlier version with coarser cuts. Rebuilding the sides from 0.1 mm layers and 0.4 mm lines kept 98–99% of the shadow area. Lines printed 0.05 mm too wide kept 95–96%, and 0.2 mm layers 96–97%.

The test also compares the displayed brightness with the traced light over the whole picture, including the edge of the circle. The average difference is about 1% of full scale, and 2% near the edge. Two more checks look for light through the joints. Past the outer edge of the picture, along the four corner directions, less than 0.02% of the sampled rays from the wall to the lens get through. In the dark band between the box and the picture, none of the sampled rays do.

The traced boxes include the wires. In the Zoro example their line never crosses fully lit wall. In the Throne example the middle of the line loses 28% of the light, against 26% in the preview. Wires that lie side by side would take 50%.

Use matte black filament. Light that bounces inside the box adds an average of 0.1% of the neighboring brightness to full shadow with black (5% reflectance) and 6–7% with white (80%). This leaves out light that glows through thin pale plastic or returns from the room.

These are calculations. They do not cover a warped print, a different LED or the brightness that a camera or eye perceives.

## Validation and limits

The displayed overlap uses the 800 × 800 analysis grid and is the intersection over union of the simulated and requested dark pixels in the usable area. Added bridges and lost detail reduce this score. The score measures the shape of the shadow under an ideal point light. It does not predict the actual contrast or sharpness of a real LED.

The generator checks each mesh for connectivity, paired edges, nondegenerate faces and positive signed volume. Tests cover panel connectivity, directional accuracy, dimensional extremes, mounting alignment and 616 rays cast through reloaded STL geometry from an asymmetric test image. The simulator tests check three image and dimension combinations against the original thresholded pixels, including one inverted image. Negative controls rotate the panels and intentionally corrupt solid meshes. The offline browser test also compares all 16,777,216 softened shadow opacity values against the reloaded STL download after dragging a crop.

There has been no physical print or lamp test. Inspect thin features and sloped openings in your slicer, test the fit of one side in the wall plate before printing the rest, check illumination in a dark room and verify temperature and fit before regular use. Keep mains wiring outside the box.
