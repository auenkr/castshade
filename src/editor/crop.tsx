import { SettingLabel, thresholdHelp } from "./SettingLabel";
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Move, RotateCcw, X, ArrowRight } from "lucide-react";
import { Button } from "../components/ui/button";
import { Slider } from "../components/ui/slider";
import {
  prepare,
  sourceFor,
  subjectSettings,
  type Mode,
  type Settings,
  type Artwork,
  type Prepared,
} from "./analysis";
import Draft from "./generate.worker?worker&inline";
import { gradient } from "./projection";
import { Switch } from "../components/ui/switch";
import { N, outer, isDark } from "./geometry";
import { wallRGB, spread } from "./lighting";
import { excludedWidth } from "./simulator";

const cutoutSettings: Settings = {
  ...subjectSettings,
  removeBackground: true,
};

export type Source = { url: string; name: string };
export type Crop = { x: number; y: number; size: number };
export const initialCrop = { x: 0, y: 0, size: 80 };
export function drawCrop(canvas: HTMLCanvasElement, im: Artwork, crop: Crop) {
  const ctx = canvas.getContext("2d")!;
  const width = im instanceof HTMLImageElement ? im.naturalWidth : im.width;
  const height = im instanceof HTMLImageElement ? im.naturalHeight : im.height;
  const size = canvas.width;
  const scale = (size * crop.size) / 100 / Math.max(width, height);
  const w = width * scale,
    h = height * scale;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(
    im,
    size * (0.5 + crop.x) - w / 2,
    size * (0.5 + crop.y) - h / 2,
    w,
    h,
  );
  return ctx;
}
// Use a small, reusable canvas for interactive changes. The worker replaces
// this target silhouette with the actual panel projection once available.
export function drawEstimate(
  canvas: HTMLCanvasElement,
  image: Artwork,
  crop: Crop,
  threshold: number,
  inverse: boolean,
  height: number,
  diameter: number,
) {
  const size = N / 2;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  canvas.getContext("2d", { willReadFrequently: true });
  const ctx = drawCrop(canvas, image, crop);
  const frame = ctx.getImageData(0, 0, size, size);
  const pixels = frame.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const blocked = isDark(pixels, i, threshold * 2.55, inverse);
    pixels[i] = wallRGB[0];
    pixels[i + 1] = wallRGB[1];
    pixels[i + 2] = wallRGB[2];
    pixels[i + 3] = blocked ? 255 : 0;
  }
  ctx.putImageData(frame, 0, 0);
  const middle = (excludedWidth(height) * size) / diameter;
  ctx.fillStyle = "rgb(" + wallRGB.join(",") + ")";
  ctx.fillRect((size - middle) / 2, (size - middle) / 2, middle, middle);
  canvas.style.filter = `blur(${(spread(diameter / 4, height) * size) / diameter}px)`;
}
export function drawSimulation(
  canvas: HTMLCanvasElement,
  pixels: Uint8ClampedArray<ArrayBuffer>,
) {
  canvas.width = canvas.height = N;
  canvas.style.filter = "none";
  canvas.getContext("2d")!.putImageData(new ImageData(pixels, N, N), 0, 0);
}
// The settings last used for a picture: in each mode, and with and without its
// background. Switching back brings them back.
export type Memory = Record<string, Settings>;
type Props = {
  memory?: Memory;
  file: Source;
  initial: Crop;
  // What Reset crop returns to, if not the settings suggested for the picture.
  preset?: { crop: Crop; settings: Settings };
  diameter: number;
  initialHeight: number;
  onCancel: () => void;
  led: string;
  previous?: Prepared;
  current?: Settings;
  onApply: (
    crop: Crop,
    prepared: Prepared,
    settings: Settings,
    memory: Memory,
  ) => void;
  // Tells whether anything differs from what the dialog opened with.
  onEdit: (edited: boolean) => void;
};
export function CropDialog({
  file,
  initial,
  preset,
  diameter,
  initialHeight,
  onCancel,
  onApply,
  onEdit,
  memory,
  led,
  previous,
  current,
}: Props) {
  const [height, setHeight] = useState(initialHeight);
  const [crop, set] = useState(initial);
  const [art, setArt] = useState(previous);
  const [decoded, setDecoded] = useState<HTMLImageElement>();
  const [settings, adjust] = useState<Settings>(
    current ?? { mode: "tones", threshold: 50, inverse: false },
  );
  const [early, setEarly] = useState<{ image: Artwork; settings: Settings }>();
  const removed = !!settings.removeBackground;
  const used = useRef<Memory>({ ...memory });
  function remember() {
    used.current[settings.mode + removed] = settings;
    used.current[String(removed)] = settings;
  }
  // The remembered settings besides those in use, in a form to compare.
  function unused(memory: Memory) {
    return Object.entries(memory)
      .filter(
        ([key]) => key !== settings.mode + removed && key !== `${removed}`,
      )
      .map(([key, s]) => [key, s.mode, s.threshold, s.inverse].join())
      .sort()
      .join(" ");
  }
  // What the dialog suggests in each mode, and on each side of the background
  // switch, when it remembers nothing.
  function suggestions(art: Prepared): Memory {
    return {
      subjecttrue: cutoutSettings,
      subjectfalse: subjectSettings,
      tonestrue: { ...art.tones, removeBackground: true },
      tonesfalse: art.tones,
      true: cutoutSettings,
      false: preset?.settings ?? art.suggested,
    };
  }
  function choose(mode: Mode) {
    if (!art) return;
    // A mode picked by hand stays, even if it turns out not to work.
    tryAlternative.current = false;
    if (settings.mode === mode) return;
    remember();
    const key = mode + removed;
    adjust(used.current[key] ?? suggestions(art)[key]);
  }
  // Only what differs from the suggestions is worth keeping.
  function changed(art: Prepared) {
    const usual = suggestions(art);
    return Object.fromEntries(
      Object.entries(used.current).filter(
        ([key, s]) =>
          s.mode !== usual[key].mode ||
          s.threshold !== usual[key].threshold ||
          s.inverse !== usual[key].inverse,
      ),
    );
  }
  const [opened] = useState({ crop: initial, settings: current });
  const edited =
    crop.x !== opened.crop.x ||
    crop.y !== opened.crop.y ||
    crop.size !== opened.crop.size ||
    (!!opened.settings &&
      (settings.mode !== opened.settings.mode ||
        settings.threshold !== opened.settings.threshold ||
        settings.inverse !== opened.settings.inverse ||
        removed !== !!opened.settings.removeBackground)) ||
    // Something was set in a mode that is not showing now.
    (!!art && unused(changed(art)) !== unused(memory ?? {}));
  useEffect(() => onEdit(edited), [edited]);
  // Where the image went after an arrow key, for those who cannot see it.
  const [position, announce] = useState("");
  // A silhouette is one solid shape, so there are no shades to choose from.
  const solid = settings.mode === "subject" && (removed || !!art?.transparent);
  const [problem, fail] = useState("");
  const [busy, working] = useState(true);
  const [bridges, report] = useState<number>();
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const hidden = excludedWidth(height) / 10;
  const area = Math.PI * (diameter / 2) ** 2 - hidden ** 2;
  const tryAlternative = useRef(!current);
  const size = N;
  // Closed before it leaves the page, or the focus would not return to the
  // button that opened it.
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let live = true;
    const im = new Image();
    // The picture of a design is downloaded, which can hang without failing. If
    // it does arrive later, it is still used.
    const timer = preset && !previous ? setTimeout(invalid, 20000) : undefined;
    function invalid() {
      clearTimeout(timer);
      if (live) {
        fail(
          preset
            ? "The picture of this design did not load. Close this and try again."
            : "Cannot read this image. Try a PNG or JPEG.",
        );
        working(false);
      }
    }
    if (!previous) {
      im.onload = async () => {
        clearTimeout(timer);
        if (!im.naturalWidth || !im.naturalHeight) return invalid();
        // It may have been given up already.
        fail("");
        working(true);
        try {
          setDecoded(im);
          const result = await prepare(im, (image, settings) => {
            if (live) setEarly({ image, settings });
          });
          if (live) {
            setArt(result);
            if (!current)
              set((c) => (c === initial ? { ...c, size: result.scale } : c));
            adjust(current ?? result.suggested);
          }
        } catch {
          invalid();
        }
      };
      im.onerror = invalid;
      im.src = file.url;
    }
    return () => {
      live = false;
      clearTimeout(timer);
      im.onload = im.onerror = null;
    };
  }, [file]);
  useLayoutEffect(() => {
    const shown = art
      ? removed && art.cutout
        ? art.cutout.image
        : art.original
      : decoded;
    if (shown) drawCrop(canvas.current!, shown, crop);
  }, [art, decoded, crop, removed]);
  useLayoutEffect(() => {
    const source = art ? sourceFor(art, settings) : early?.image;
    const config = art ? settings : early?.settings;
    if (source && config)
      drawEstimate(
        preview.current!,
        source,
        crop,
        config.threshold,
        config.inverse,
        height,
        diameter * 10,
      );
  }, [art, early, crop, settings, diameter]);
  useEffect(() => {
    if (!art) return;
    working(true);
    fail("");
    let worker: Worker | undefined;
    function broken() {
      worker?.terminate();
      working(false);
      fail("Could not create a preview. Try another image.");
    }
    const timer = setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = N;
        const pixels = drawCrop(c, sourceFor(art, settings), crop).getImageData(
          0,
          0,
          N,
          N,
        ).data;
        worker = new Draft();
        worker.onerror = broken;
        worker.onmessage = ({ data }) => {
          if (data.stage) return;
          worker?.terminate();
          if (
            tryAlternative.current &&
            data.error &&
            settings.mode === "subject"
          ) {
            tryAlternative.current = false;
            adjust(art.tones);
            return;
          }
          tryAlternative.current = false;
          working(false);
          if (data.error) {
            fail(data.error);
            return;
          }
          drawSimulation(preview.current!, data.preview);
          setHeight(data.height);
          report(data.bridges);
        };
        worker.postMessage(
          {
            pixels,
            diameter: diameter * 10,
            threshold: settings.threshold * 2.55,
            invert: settings.inverse,
            previewOnly: true,
          },
          [pixels.buffer],
        );
      } catch {
        broken();
      }
    }, 90);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [art, crop, settings, diameter]);
  function removalHint() {
    if (!art) return problem ? "Image unavailable" : "Analyzing image…";
    if (art.transparent) return "This image already has transparency.";
    if (!art.cutout) return "No clear background detected.";
    return removed
      ? "The checkerboard shows transparent areas."
      : "Isolate the subject on this device.";
  }
  const clamp = (x: number) => Math.max(-0.5, Math.min(0.5, x));
  function move(x: number, y: number) {
    set((c) => ({ ...c, x: clamp(x), y: clamp(y) }));
  }
  return (
    <dialog
      className="cropDialog"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      aria-labelledby="crop-title"
    >
      <div className="titleBar">
        <h2 id="crop-title">Preview your shadow</h2>
        <button aria-label="Cancel crop" onClick={onCancel}>
          <X />
        </button>
      </div>
      <div className="cropLayout">
        <div className="cropColumn">
          <div className="row mb-2">
            <b>Source image</b>
            <span id="crop-keys" className="flex items-center gap-1">
              <Move /> Drag or use arrow keys
            </span>
          </div>
          <div
            className={
              removed || art?.transparent
                ? "cropStage transparent"
                : "cropStage"
            }
            tabIndex={0}
            role="application"
            aria-label="Image position"
            aria-describedby="crop-keys"
            style={
              { "--hidden": (hidden / diameter) * 100 + "%" } as CSSProperties
            }
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const w = e.currentTarget.clientWidth;
              drag.current = {
                x: e.clientX / w - crop.x,
                y: e.clientY / w - crop.y,
                id: e.pointerId,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const w = e.currentTarget.clientWidth;
              move(e.clientX / w - d.x, e.clientY / w - d.y);
            }}
            onLostPointerCapture={() => (drag.current = null)}
            onKeyDown={(e) => {
              const dirs: Record<string, number[]> = {
                ArrowUp: [0, -1],
                ArrowDown: [0, 1],
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
              };
              const v = dirs[e.key];
              if (v) {
                e.preventDefault();
                const x = clamp(crop.x + v[0] * 0.01);
                const y = clamp(crop.y + v[1] * 0.01);
                move(x, y);
                const side = (at: number, less: string, more: string) =>
                  `${Math.abs(Math.round(at * 100))}% ${at < 0 ? less : more}${Math.abs(at) === 0.5 ? ", as far as it goes" : ""}`;
                announce(
                  `Image ${side(x, "left", "right")}, ${side(y, "up", "down")}`,
                );
              }
            }}
          >
            <canvas width={N} height={N} ref={canvas} />
            <div className="cropCircle" />
            <div className="cropCenter" />
          </div>
          <p role="status" className="sr-only">
            {position}
          </p>
        </div>
        <div className="cropColumn">
          <div className="row mb-2">
            <b>Estimated shadow</b>
            <span>Ø {diameter} cm</span>
          </div>
          <div className="estimate">
            <div
              className="draftDisc"
              style={{
                background: gradient(led, height, diameter * 10),
                visibility: (!art && !early) || problem ? "hidden" : "visible",
              }}
            >
              <canvas width={size} height={size} ref={preview} />
              <div
                className="cover"
                style={{ width: ((2 * outer) / (diameter * 10)) * 100 + "%" }}
              />
            </div>
            {busy && (
              <div role="status" className="draftInfo beamStatus bottom-1">
                <i className="layerLoader" aria-hidden="true">
                  <span />
                </i>
                {art ? "Checking the box…" : "Analyzing image…"}
              </div>
            )}
            {problem && (
              <div role="alert" className="draftInfo">
                {problem}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="row backgroundControl">
        <label htmlFor="remove-background">
          Remove background
          <span>{removalHint()}</span>
        </label>
        <Switch
          id="remove-background"
          aria-label="Remove background"
          checked={removed}
          disabled={!art?.cutout}
          onCheckedChange={(enabled) => {
            if (!art?.cutout) return;
            remember();
            tryAlternative.current = !enabled && !used.current.false;
            adjust(
              used.current[String(enabled)] ??
                suggestions(art)[String(enabled)],
            );
          }}
        />
      </div>
      <div className="cropDetails">
        <div className="cropAdjust">
          <div className="row">
            <SettingLabel label="Image scale" />
            <output>{crop.size}%</output>
          </div>
          <Slider
            aria-label="Image scale"
            unit="%"
            min={20}
            max={300}
            value={[crop.size]}
            onValueChange={([size]) => set({ ...crop, size })}
          />
        </div>
        <div className="cropAdjust">
          <div className="row">
            <SettingLabel
              label="Threshold"
              help={thresholdHelp(
                settings.mode,
                settings.inverse,
                removed || art?.transparent,
              )}
            />
            <output>{settings.threshold}%</output>
          </div>
          <Slider
            aria-label="Threshold"
            unit="%"
            min={1}
            max={99}
            value={[settings.threshold]}
            disabled={!art || solid}
            onValueChange={([threshold]) => adjust({ ...settings, threshold })}
          />
          {solid && (
            <p className="cropHint">To use this, choose Contrast below.</p>
          )}
        </div>
        <div className="row">
          <SettingLabel
            label="Shadow from"
            help={
              removed || art?.transparent
                ? "Silhouette makes one solid shape from everything that is not transparent. Contrast keeps the light and dark details."
                : undefined
            }
          />
          <div className="modes" role="group" aria-label="Shadow from">
            {art && (art.subject || removed) && (
              <button
                aria-pressed={settings.mode === "subject"}
                onClick={() => choose("subject")}
              >
                {removed || art.transparent ? "Silhouette" : "Subject"}
              </button>
            )}
            <button
              aria-pressed={settings.mode === "tones"}
              disabled={!art}
              onClick={() => choose("tones")}
            >
              Contrast
            </button>
          </div>
        </div>
        <div className="row">
          <SettingLabel label="Invert shadow" />
          <Switch
            aria-label="Invert shadow"
            checked={settings.inverse}
            disabled={!art || (solid && !settings.inverse)}
            onCheckedChange={(inverse) => adjust({ ...settings, inverse })}
          />
        </div>
      </div>
      <p className="cropNote">
        About {Math.round(area).toLocaleString("en-US")} cm² is usable. The
        striped center ({hidden.toFixed(1)} × {hidden.toFixed(1)} cm) is
        blocked.
        {!busy &&
          !problem &&
          bridges !== undefined &&
          " Includes " +
            bridges +
            " support bridge" +
            (bridges === 1 ? "" : "s") +
            "."}
      </p>
      <div className="cropActions">
        <button
          className="flex items-center gap-1 mr-auto"
          disabled={!art}
          onClick={() => {
            used.current = {};
            if (preset) {
              set(preset.crop);
              adjust(preset.settings);
              return;
            }
            if (!art) return;
            // The suggestion may fail again, as it can for a new picture.
            tryAlternative.current = !removed;
            set({ ...initialCrop, size: art.scale });
            adjust(removed ? cutoutSettings : art.suggested);
          }}
        >
          <RotateCcw />
          Reset crop
        </button>
        <button onClick={onCancel}>Cancel</button>
        <Button
          className="cropDone"
          disabled={busy || !!problem || !art}
          onClick={() => {
            if (!art) return;
            remember();
            onApply(crop, art, settings, changed(art));
          }}
        >
          Generate shadow <ArrowRight />
        </Button>
      </div>
    </dialog>
  );
}
