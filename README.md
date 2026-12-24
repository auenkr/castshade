# Shadowform

A browser editor for a lamp that projects a silhouette onto its own mounting wall. Upload a PNG, JPEG, WebP or SVG, adjust the threshold and crop, and preview the result. Transparent regions pass light. Image processing and STL generation run locally in TypeScript.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry and ray tests, and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `node smoke.mjs` with the dev server on port 5173.

## Physical layout

The box sits flush against the target wall. Two mounting holes spaced 56 mm apart accept suitable wall fixings. Wires enter behind the plate and run through a central hollow post with a 5 mm bore. The LED center is 7 mm beyond the post tip on short, insulated leads. Use a tiny, current-limited radial emitter with coverage around the full circumference and back toward the wall. A narrow forward beam will leave dark regions. The opaque front cover blocks direct light into the room.

Open the 3D model and choose **See inside** to inspect the post and LED. **Explode** separates the printable parts. Download [the example ZIP](example/Shadowform.zip) or export your design. Both include seven STLs in mm and assembly instructions. Supply the LED, insulated leads, low-voltage driver, adhesive and mounting hardware separately.

## Projection geometry

The wall is at z = 0. For an LED at (0, 0, H) and a target point (x, y, 0), let r = max(|x|, |y|). The ray intersects the inner side at (48x/r, 48y/r, H(1 − 48/r)) in mm. The dominant coordinate selects the panel. The generator samples the image through this mapping. Each cut on the 49.2 mm outer face follows the same ray as its inner edge. A curved boundary on each panel defines the circular footprint.

Each panel prints outside face down. Mitered corners avoid continuous corner posts. The generator connects loose pieces and the two glue bands with bridges. The preview traces the resulting panels, including bridge shadows, and masks the center behind the box. It uses illustrative brightness and blur. Image detail near the outer edge is limited by the aperture pitch and oblique rays.

## Validation and limits

The exporter checks each mesh for paired edges, nondegenerate faces and positive signed volume. Tests cover panel connectivity, directional accuracy, dimensional extremes, mounting alignment and 600 rays cast through reloaded STL geometry from an asymmetric test image. These checks concern the ideal point-source geometry.

There has been no physical print or lamp test. Inspect thin features and sloped openings in your slicer, check the strength of the bridges, test illumination in a dark room and verify temperature and fit before permanent assembly. The mounting plate assumes a rear low-voltage cable feed. Keep mains wiring outside the box.
