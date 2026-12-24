# Shadowform

A browser editor for a lamp that projects a silhouette onto its own mounting wall. Paste a copied image anywhere with Ctrl+V or ⌘V, use **Paste**, drop a file or browse for an image. The browser must be able to decode the file (up to 32 MB). Animated images are captured as a single frame. The Paste button uses the Clipboard API where supported and may prompt for browser permission. Keyboard paste does not require a clipboard read permission grant. Drag or use arrow keys to position it in the square crop, then choose **Generate shadow**. Only the area inside the circle and outside the striped center is projectable. The dialog shows this area in cm². Canceling preserves the current design. Transparent regions pass light. Image processing and STL generation run locally in TypeScript.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry and ray tests, and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `pnpm test:browser`. The test launches the static production build and switches Chromium offline after the initial page load.

## Project structure

TanStack Router uses file-based routes under [src/app](src/app). The root layout is [__root.tsx](src/app/__root.tsx) and the home page is [index.tsx](src/app/index.tsx). The home page validates the optional `?example=throne` search parameter. The Vite plugin generates the route tree. Editor components, mesh generation and local workers live in [src/editor](src/editor). Tests live in [tests](tests).

## Reviewing an image

The review dialog shows the source beside an estimate of the wall projection. **Subject** suggests a foreground cutout for photos using the bundled U²-Net small model. **Silhouette** uses a transparent image’s alpha channel. **Contrast** chooses a brightness threshold from the image histogram and estimates whether the background is dark. Switch methods, adjust the threshold or invert the result before confirming. Busy photos, tiny subjects and low contrast can give poor results. Blank and unprojectable selections block generation.

The crop preview checks all seven printable meshes and simulates their projection at 800 × 800 before enabling generation. The final preview simulates those meshes at 4096 × 4096. Automatic subject extraction runs locally in an ONNX Runtime WebAssembly worker. The model and runtime load from the same site (about 20 MB total). Contrast processing is available if the model fails to load. Images and clipboard contents stay on the device. See the [model notice](public/models/NOTICE.txt) and [Apache 2.0 license](public/models/LICENSE.txt).

## Light and projection settings

**Automatic LED placement** compares distances from 60 to 90 mm in 6 mm steps in a local worker. It samples rays through each panel pattern, including support bridges, and ranks the results by shadow overlap with a small bonus for sharper outer edges. It uses the highest-ranked design that passes mesh and projection checks. The preview, post, panel cuts, box depth and exported assembly instructions use that distance. Use the LED position in the assembly instructions for your particular print.

**Projection diameter** sets the intended width of the light circle on that same wall. The default 75 cm circle is 12.5 times the width of the 60 mm face. The editor supports 32–90 cm subject to projection checks. The preview automatically fits the circle to the screen. At 72 mm the central blocked square is about 6.4 cm across, so it occupies a larger fraction of a smaller projection. Changing these dimensions requires printing the updated parts.

The editor limits the sliders when the entire light or dark region would be hidden. Each proposed setting must also pass mesh and simulated shadow checks. While checking, the editor shows a quick estimate and then a simulated preview before the final 4K render. If the change fails, the controls and exports return to the last verified design.

## Physical layout

The box sits flush against the target wall. Two mounting holes spaced 32 mm apart accept suitable wall fixings. Wires enter behind the plate and run through a central hollow post with a 5 mm bore. The LED center is 13 mm beyond the post tip on short, insulated leads. Use a tiny, current-limited radial emitter with coverage around the full circumference and back toward the wall. A narrow forward beam will leave dark regions. The opaque front cover blocks direct light into the room.

Open the 3D model and choose **See inside** to inspect the post and LED. **Explode** separates the printable parts. Download [the example ZIP](example/Shadowform.zip) or export your design. Both include seven STLs in mm and assembly instructions. Supply the LED, insulated leads, low-voltage driver, adhesive and mounting hardware separately.

## Projection geometry

The wall is at z = 0. For an LED at (0, 0, H) and a target point (x, y, 0), let r = max(|x|, |y|). The ray intersects the inner side at (28.8x/r, 28.8y/r, H(1 − 28.8/r)) in mm. The dominant coordinate selects the panel. The generator samples the image through this mapping. Each cut on the 30 mm outer face follows the same ray as its inner edge. A curved boundary on each panel defines the circular footprint.

Each panel prints outside face down. Mitered corners avoid continuous corner posts. The generator connects loose pieces and the two glue bands with bridges. An inline browser worker builds the meshes and simulates the shadow by projecting the assembled triangles from the LED onto a 4096 × 4096 pixel wall. It includes support bridges and the blocked center. The generator traces panel outlines, smooths them with bounded displacement, rounds the corners and triangulates the faces with constrained Delaunay triangulation. Miter and mounting boundaries stay fixed.

Choose an LED preset or a custom color to change the simulated lamp and projected light. Use **4K PNG** to save the square preview. The crop preview, wall view and PNG use the same lighting approximation. Brightness falls with distance and angle, then fades into the wall near the nominal rim. A 1 mm emitting area is assumed for the soft shadow edges. The transition widens with distance from the lamp. The emitter profile and wall scattering are estimates, and the printed rim can still produce a visible cutoff with some LEDs. See the [rose LED projection](example/Rose-4K.png). Load the [throne silhouette](public/throne.svg) with `?example=throne` or open its [4K projection](example/Throne-4K.png) and [print files](example/Throne.zip). Image detail near the outer edge is limited by the aperture pitch and oblique rays.

## Validation and limits

The displayed overlap uses the 800 × 800 analysis grid and is the intersection over union of the simulated and requested dark pixels in the usable area. Added bridges and lost detail reduce this score. The score measures the shape of the shadow under an ideal point light. It does not predict the actual contrast or sharpness of a real LED.

The generator checks each mesh for connectivity, paired edges, nondegenerate faces and positive signed volume. Tests cover panel connectivity, directional accuracy, dimensional extremes, mounting alignment and 616 rays cast through reloaded STL geometry from an asymmetric test image. The simulator tests check three image and dimension combinations against the original thresholded pixels, including one inverted image. Negative controls rotate the panels and intentionally corrupt solid meshes. The offline browser test also compares all 16,777,216 softened shadow opacity values against the reloaded STL download after dragging a crop.

There has been no physical print or lamp test. Inspect thin features and sloped openings in your slicer, check the strength of the bridges, test illumination in a dark room and verify temperature and fit before permanent assembly. The mounting plate assumes a rear low-voltage cable feed. Keep mains wiring outside the box.
