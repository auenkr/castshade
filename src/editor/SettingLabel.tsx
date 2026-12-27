import { CircleHelp } from "lucide-react";
import { Tooltip } from "radix-ui";
import { useRef, useState } from "react";
import type { Mode } from "./analysis";

const explanations = {
  "Shadow width":
    "Sets the width of the light circle on the wall. A wider circle makes the box look smaller, but the outer details get dimmer and softer. The preview zooms to fit.",
  "Image scale":
    "Zooms the artwork inside the same light circle. Zoom in to enlarge details and crop the edges. Zoom out to fit more, but the box may hide small details at the center.",
  "Invert shadow":
    "Swaps light and shadow in the artwork. Try it for a bright subject on a dark background. Transparent areas still let light through, and the box still blocks the center.",
  "Front picture":
    "Cuts a picture into the black front. When the lamp is on, light from the same LED glows through the openings. Turn it off for a plain front.",
  "Shadow from":
    "Subject makes one solid shape from the main subject. Contrast keeps the light and dark details.",
  Threshold:
    "Sets the brightness cutoff. Raise it to include lighter shades in the shadow. Lower it to keep only darker details. Pure black and white stay unchanged.",
};

export type Setting = keyof typeof explanations;

export function thresholdHelp(
  mode: Mode,
  inverse: boolean,
  transparent?: boolean,
) {
  if (mode === "subject") {
    if (transparent)
      return "Silhouette uses transparency alone, so the brightness cutoff has no effect. Choose Contrast in the crop preview to adjust which shades cast a shadow.";
    return inverse
      ? "Raise the cutoff to light up more of the detected subject. Lower it to let more shadow into the subject."
      : "Raise the cutoff to include more of the detected subject in shadow. Lower it to trim uncertain edges.";
  }
  return inverse
    ? "With Invert shadow on, brighter areas cast the shadow. Raise the cutoff to keep only the brightest details. Lower it to include darker shades."
    : explanations.Threshold;
}

export function SettingLabel({
  label,
  help,
}: {
  label: Setting;
  help?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  return (
    <Tooltip.Provider delayDuration={250}>
      <Tooltip.Root open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger
          ref={trigger}
          type="button"
          className="settingLabel"
          aria-label={`Help for ${label}`}
          onPointerDown={() => {
            wasOpen.current = open;
          }}
          onClick={(event) => {
            // Radix closes on pointer down. Let a tap toggle the explanation.
            event.preventDefault();
            setOpen(event.detail === 0 ? !open : !wasOpen.current);
          }}
        >
          {label}
          <CircleHelp aria-hidden />
        </Tooltip.Trigger>
        {/* A modal crop dialog sits above portals mounted on document.body. */}
        <Tooltip.Portal container={trigger.current?.closest("dialog")}>
          <Tooltip.Content
            className="settingTooltip"
            side="top"
            sideOffset={7}
            collisionPadding={12}
          >
            {help ?? explanations[label]}
            <Tooltip.Arrow fill="#414149" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
