# Shadowform

A browser editor for a lamp that projects a silhouette onto its own mounting wall. Paste a copied image anywhere with Ctrl+V or ⌘V, use **Paste**, drop a file or browse for an image. The browser must be able to decode the file (up to 32 MB). Animated images are captured as a single frame. The Paste button uses the Clipboard API where supported and may prompt for browser permission. Keyboard paste does not require a clipboard read permission grant. Drag or use arrow keys to position it in the square crop, then choose **Generate shadow**. Only the area inside the circle and outside the striped center is projectable. The dialog shows this area in cm². Canceling preserves the current design. Transparent regions pass light. Image processing and STL generation run locally in TypeScript.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry and ray tests, and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:browser`. The test launches the static production build and switches Chromium offline after the initial page load.

## Project structure

TanStack Router uses file-based routes under [src/app](src/app). The root layout is [__root.tsx](src/app/__root.tsx) and the home page is [index.tsx](src/app/index.tsx). The home page validates the optional `?example=throne` search parameter. The Vite plugin generates the route tree. Editor components, mesh generation and local workers live in [src/editor](src/editor). Tests live in [tests](tests).

## Reviewing an image

The review dialog shows the source beside an estimate of the wall projection. Turn on **Remove background** to preview a transparent cutout. A checkerboard shows removed areas. Use **Silhouette** for the full outline or **Contrast** for shading within the cutout. Turn the switch off to restore the original. The option uses the dominant border color for plain backgrounds and local subject detection for photos. It is disabled for images already detected as transparent or when no usable subject is found. **Subject** suggests a foreground cutout for photos using the bundled U²-Net small model. **Silhouette** uses a transparent image’s alpha channel. **Contrast** chooses a brightness threshold from the image histogram and estimates whether the background is dark. Switch methods, adjust the threshold or invert the result before confirming. Busy photos, tiny subjects and low contrast can give poor results. Blank and unprojectable selections block generation.

The crop preview checks all seven printable meshes and simulates their projection at 800 × 800 before enabling generation. The final preview simulates those meshes at 4096 × 4096. Automatic subject extraction runs locally in an ONNX Runtime WebAssembly worker. The model and runtime load from the same site (about 20 MB total). Contrast processing is available if the model fails to load. Images and clipboard contents stay on the device. See the [model notice](public/models/NOTICE.txt) and [Apache 2.0 license](public/models/LICENSE.txt).

## Front cover artwork

The front cover matches the verified shadow silhouette, including the crop, background removal, threshold and inversion. The artwork keeps the center visible and omits the structural bridges. Click **Front cover** or the box on the wall to choose a separate image. Its colors and proportions are preserved, with ivory padding if needed. This override stays in place when you change the shadow. Choose **Match shadow** to restore automatic artwork.

The 3D model, wall preview and 4K PNG show the decorated cover. **Export STL** includes an 800 × 800 pixel **Front artwork.png** in the ZIP. Print it at 60 × 60 mm on adhesive paper and apply it to the smooth outer face with the wire exit at the top. The seven STL parts are unchanged by this decorative layer.

## Light and projection settings

**Automatic LED placement** compares distances from 60 to 90 mm in 6 mm steps in a local worker. It excludes distances that put the rim beyond the LED’s ±80° half-intensity angle. It samples rays through each panel pattern, including support bridges, and ranks the results by shadow overlap with a small bonus for sharper outer edges. It uses the highest-ranked design that passes mesh and projection checks. The preview, post, panel cuts, box depth and exported assembly instructions use that distance. Use the LED position in the assembly instructions for your particular print.

**Projection diameter** sets the intended width of the light circle on that same wall. The default 75 cm circle is 12.5 times the width of the 60 mm face. The editor supports 32–90 cm subject to projection checks. The preview automatically fits the circle to the screen. At 72 mm the central blocked square is about 6.4 cm across, so it occupies a larger fraction of a smaller projection. Changing these dimensions requires printing the updated parts.

The editor limits the sliders when the entire light or dark region would be hidden. Each proposed setting must also pass mesh and simulated shadow checks. While checking, the editor shows a quick estimate and then a simulated preview before the final 4K render. If the change fails, the controls and exports return to the last verified design.

## Physical layout

The 60 × 60 × 2.4 mm back plate has a 3 mm raised alignment rim with 0.35 mm clearance per side. Print the flat wall face down. Dry-fit the four side panels around the rim and bond them to the plate with the larger ends of the keyholes pointing down.

Print the [wall template](example/Wall-template.svg) at 100% and measure the 20 mm scale before marking the screw centers. Use two level pan-head screws 32 mm apart with 3.5–4 mm shanks, 7–8.5 mm heads and fixings rated for the actual load and wall type. Start with 2.6 mm clearance under each head. Test the plate before bonding. Fit both heads through the 9.6 mm openings and lower the box 10 mm into the 4.6 mm slots. Adjust the screws for a snug fit. Leave clearance above the box and slack in the power cable so the complete assembly can lift off. These dimensions describe nominal fit only. The plate has no load rating or anti-lift latch.

The Kingbright LED stays centered horizontally and vertically on the front cover. The editor selects the distance from the wall for the chosen image and diameter. The hollow post is bonded to the inside of the front cover. Two insulated leads pass through its 5 mm bore and exit at the top through a 2 × 1.2 mm groove. Print the cover with the groove up. This puts all the wiring behind the emitting surface. See the [dimension drawing](example/Box-dimensions.svg).

Use one white [Kingbright APT1608QWF/D](https://www.kingbrightusa.com/images/catalog/SPEC/APT1608QWF-D.pdf) facing the wall, with the long axis horizontal. The design assumes a separate round PCB, 10 mm in diameter and 1 mm thick, with rear contacts within the bore. The 7.25 mm post, 1 mm board and 0.75 mm package place the lens 9 mm behind the inside face of the cover. Check your actual stack including solder and glue before final assembly. Use an external 20 mA constant-current driver and keep mains power outside the box. The LED is rated at a typical 250 mcd at 20 mA. A dark room is essential.

Open the 3D model and choose **See inside** to inspect the post and LED. **Explode** separates the printable parts. Download [the example ZIP](example/Shadowform.zip) or export your design. Both include seven STLs in mm and assembly instructions. Supply the LED, carrier PCB, insulated leads, low-voltage driver, adhesive and mounting hardware separately.

## Projection geometry

The wall is at z = 0. For an LED at (0, 0, H) and a target point (x, y, 0), let r = max(|x|, |y|). The ray intersects the inner side at (28.8x/r, 28.8y/r, H(1 − 28.8/r)) in mm. The dominant coordinate selects the panel. The generator samples the image through this mapping. Each cut on the 30 mm outer face follows the same ray as its inner edge. A curved boundary on each panel defines the circular footprint.

Each panel prints outside face down. Mitered corners avoid continuous corner posts. The generator connects loose pieces and the two glue bands with bridges. An inline browser worker builds the meshes and simulates the shadow by projecting the assembled triangles from the LED onto a 4096 × 4096 pixel wall. It includes support bridges and the blocked center. The generator traces panel outlines, smooths them with bounded displacement, rounds the corners and triangulates the faces with constrained Delaunay triangulation. Miter and mounting boundaries stay fixed.

The default white simulation uses the typical 20 mA intensity and the angular pattern on page 3 of the Kingbright datasheet. The beam is approximated as rotationally symmetric. Direct illumination uses inverse-square distance and the cosine of wall incidence. Display exposure and rim feathering are visual approximations. The softened mask estimates the emitting area from the 1.1 × 0.8 mm lens face and its 0.5 mm depth. The actual luminous distribution, wall reflectance and scattering can differ. Other colors are preview tints only. Use **4K PNG** to save the square preview. See the [rose LED projection](example/Rose-4K.png). Load the [throne silhouette](public/throne.svg) with `?example=throne` or open its [4K projection](example/Throne-4K.png) and [print files](example/Throne.zip). Image detail near the outer edge is limited by the aperture pitch and oblique rays.

## Validation and limits

The displayed overlap uses the 800 × 800 analysis grid and is the intersection over union of the simulated and requested dark pixels in the usable area. Added bridges and lost detail reduce this score. The score measures the shape of the shadow under an ideal point light. It does not predict the actual contrast or sharpness of a real LED.

The generator checks each mesh for connectivity, paired edges, nondegenerate faces and positive signed volume. Tests cover panel connectivity, directional accuracy, dimensional extremes, mounting alignment and 616 rays cast through reloaded STL geometry from an asymmetric test image. The simulator tests check three image and dimension combinations against the original thresholded pixels, including one inverted image. Negative controls rotate the panels and intentionally corrupt solid meshes. The offline browser test also compares all 16,777,216 softened shadow opacity values against the reloaded STL download after dragging a crop.

There has been no physical print or lamp test. Inspect thin features and sloped openings in your slicer, check the strength of the bridges, test illumination in a dark room and verify temperature and fit before permanent assembly. Keep mains wiring outside the box.
