# Shadowform

A local browser editor for a two-piece, forward-projecting LED shadow box. Built with React, TypeScript, Vite, Tailwind CSS, shadcn/ui and Three.js.

Use Node 24 and pnpm 12.11.2. Run `pnpm install --frozen-lockfile`, then `pnpm dev`. Run `pnpm test` for geometry tests and `pnpm build` for a static site in dist. To exercise the UI, install Chromium with `pnpm exec playwright install chromium` and run `node smoke.mjs` with the dev server on port 5173.

## Use

Replace the sample or drop a PNG, JPEG, WebP or SVG. For best results use a dark silhouette on white. Transparent areas pass light. Adjust the crop and threshold, then inspect the stencil in 3D. Drag to rotate. Export STL downloads a ZIP with both parts and assembly instructions. A generated sample is in [example/Shadowform.zip](example/Shadowform.zip).

The LED sits at the center of the rear panel. The housing points toward a separate wall. This design requires a low-power LED with external power and adhesive assembly. It does not include a battery compartment, hanging mount or electrical components.

## Geometry and limits

The 128 mm square stencil uses a 160 × 160 grid at 0.8 mm pitch. Thresholding, diagonal contact repair and support bridges can alter detail. The digital mask is mirrored for projection. Both stencil faces follow the same rays from the nominal emitter, so the outer face is larger by a factor of (depth + 1.2) / depth. Light circle diameter is approximately 121.6 mm × emitter-to-wall distance / depth. The preview reframes automatically and uses artistic light falloff.

The generator checks for empty masks, excessive disconnected islands and unpaired or repeated oriented mesh edges. Tests cover contact repair, connectivity, aperture taper and housing volume. Mesh validation cannot establish strength, heat safety, beam coverage, LED fit or actual print tolerances. Check your slicer, test the fit and projection before gluing, and use only a cool, current-limited LED. No physical prototype has been tested.
