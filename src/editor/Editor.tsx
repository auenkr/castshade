import { maxLedHeight } from "./autoHeight";
import {
  arrange,
  binarize,
  isOriginal,
  originalSides,
  rotate,
  swapSides,
  type Sides,
} from "./sides";
import { SettingLabel, thresholdHelp, type Setting } from "./SettingLabel";
import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import {
  BookOpen,
  ClipboardPaste,
  Crop as CropIcon,
  Download,
  Image as ImageIcon,
  Box,
  Sun,
  RotateCcw,
  Minus,
  Plus,
  Scan,
  Upload,
  CheckCircle2,
  X,
  SlidersHorizontal,
  Layers,
  Maximize,
  Minimize,
  Monitor,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Slider } from "../components/ui/slider";
import { Switch } from "../components/ui/switch";
import {
  warmup,
  prepare,
  sourceFor,
  type Prepared,
  type Artwork,
  type Mode,
} from "./analysis";
import { projectionIssue } from "./validation";
import { HD, excludedWidth } from "./simulator";
import { colors, gradient, exportPNG } from "./projection";
import {
  N,
  names,
  outer,
  lid,
  plate,
  defaultDiameterCM,
  maxDiameterCM,
} from "./geometry";
import {
  CropDialog,
  drawCrop,
  drawEstimate,
  drawSimulation,
  initialCrop,
  type Source,
  type Crop,
} from "./crop";
import Generator from "./generate.worker.ts?worker&inline";
import type { Response as GenerationResponse } from "./generate.worker";
import { unpack, parts, render, download, guide, boxDimensions } from "./model";

function Range({
  help,
  description,
  label,
  value,
  set,
  min,
  max,
  unit,
}: {
  description?: string;
  label: Setting;
  help?: string;
  value: number;
  set: (v: number) => void;
  min: number;
  max: number;
  unit: string;
}) {
  return (
    <div className="space-y-3">
      <div className="row">
        <SettingLabel label={label} help={help} />
        <output>
          {value}
          {unit}
        </output>
      </div>
      <Slider
        aria-label={label}
        min={min === max ? max - 1 : min}
        disabled={min === max}
        max={max}
        value={[value]}
        onValueChange={(v) => set(v[0])}
      />
      {description && <p className="settingHelp">{description}</p>}
    </div>
  );
}
const samples = {
  throne: { url: "./throne.svg", name: "Throne.svg" },
  default: { url: "./zoro.svg", name: "Zoro.svg" },
};
type Selection = {
  file: Source;
  image?: Artwork;
  prepared?: Prepared;
  mode: Mode;
  removeBackground?: boolean;
  threshold: number;
  inverse: boolean;
  crop: Crop;
  diameter: number;
  sides: Sides;
  height?: number; // held while swapping so that printed sides still fit
};
type Verified = {
  height: number;
  limits: { minHeight: number; minDiameter: number };
  selection: Selection;
  items: ReturnType<typeof parts>;
  overlap: number;
  bridges: number;
};
export function Editor({ throne }: { throne: boolean }) {
  const sample = throne ? samples.throne : samples.default;
  const [led, setLed] = useState(colors[1][1]);
  const [choice, choose] = useState<Selection>({
    file: sample,
    mode: "tones",
    threshold: 50,
    inverse: false,
    crop: throne ? { x: -0.028, y: -0.021, size: 89 } : initialCrop,
    diameter: defaultDiameterCM,
    sides: originalSides,
  });
  const [verified, commit] = useState<Verified>();
  const {
    file,
    image,
    prepared,
    mode,
    crop,
    threshold,
    inverse,
    diameter,
    sides,
  } = choice;
  const result = verified?.items;
  const shownDiameter = verified?.selection.diameter ?? diameter;
  const shownHeight = verified?.height ?? maxLedHeight;
  const [previewHeight, setPreviewHeight] = useState<number>();
  const heightMM = previewHeight ?? shownHeight;
  const overlap = verified?.overlap ?? 0,
    bridges = verified?.bridges ?? 0;
  const [pending, select] = useState<Source>(),
    [stage, setStage] = useState("Preparing image…"),
    [pasteHint, hint] = useState(""),
    [zoom, Z] = useState(100),
    [model, M] = useState(false),
    [split, P] = useState(false),
    [cutaway, setCutaway] = useState(false),
    [full, F] = useState(false);
  const [error, E] = useState(""),
    [gpu, G] = useState(false);
  const checking = choice !== verified?.selection && !error;
  function propose(changes: Partial<Selection>) {
    E("");
    noteSide("");
    setPreviewHeight(undefined);
    choose((previous) => ({
      ...previous,
      height: undefined,
      ...changes,
    }));
  }
  const customSides = !isOriginal(sides);
  const heldHeight = choice.height ?? (checking ? undefined : verified?.height);
  function changeSides(next: Sides) {
    propose({ sides: next, height: heldHeight });
  }
  const sideInput = useRef<HTMLInputElement>(null);
  const sideTarget = useRef(0);
  const [preparingSide, prepareSide] = useState(false);
  const [sideNote, noteSide] = useState("");
  const latest = useRef(choice);
  latest.current = choice;
  async function replaceSide(f?: File) {
    const position = sideTarget.current,
      before = choice;
    if (!f) return;
    if (!f.type.startsWith("image/") || !f.size || f.size > 32 * 1024 * 1024) {
      noteSide("Choose a browser-readable image up to 32 MB.");
      return;
    }
    prepareSide(true);
    noteSide("Preparing side image…");
    const url = URL.createObjectURL(f);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      const art = await prepare(im, () => {});
      // Drop the result if the design changed while the image was processed.
      if (latest.current !== before) {
        noteSide("The design changed. Choose the side image again.");
        return;
      }
      const c = document.createElement("canvas");
      c.width = c.height = N;
      const mask = binarize(
        drawCrop(c, sourceFor(art, art.suggested), initialCrop).getImageData(
          0,
          0,
          N,
          N,
        ).data,
        art.suggested.threshold * 2.55,
        art.suggested.inverse,
      );
      const id = sides.order[position];
      const next = sides.art.slice();
      next[id] = { name: f.name, pixels: rotate(mask, id - position) };
      changeSides({ ...sides, art: next });
      noteSide("");
    } catch {
      noteSide("Cannot read that image.");
    } finally {
      prepareSide(false);
      URL.revokeObjectURL(url);
    }
  }
  // One mask drives both the draft and the generator.
  function arranged() {
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const pixels = drawCrop(c, image!, crop).getImageData(0, 0, N, N).data;
    return arrange(binarize(pixels, threshold * 2.55, inverse), sides);
  }
  const draft = useRef<HTMLCanvasElement>(null);
  const estimating = checking && !!image;
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  function reset() {
    propose({
      threshold: 50,
      crop: initialCrop,
      sides: originalSides,
      inverse: false,
      diameter: defaultDiameterCM,
    });
    setLed(colors[1][1]);
    Z(100);
    P(false);
    setCutaway(false);
  }
  function upload(f?: File) {
    if (!f || dialog.current?.open) return;
    if (!f.type.startsWith("image/") || !f.size || f.size > 32 * 1024 * 1024) {
      hint("Choose a browser-readable image up to 32 MB.");
      return;
    }
    hint("");
    select({ name: f.name || "Pasted image", url: URL.createObjectURL(f) });
  }
  useEffect(() => {
    warmup();
  }, []);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const f = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (!f || dialog.current?.open) return;
      e.preventDefault();
      upload(f);
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [pending, file]);
  async function readClipboard() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        upload(
          new File([blob], "Pasted image." + type.split("/")[1].split("+")[0], {
            type,
          }),
        );
        return;
      }
      hint("Copy an image first, then paste it here.");
    } catch {
      hint("Use Ctrl + V or ⌘ + V to paste an image, or choose an image file.");
    }
  }
  function cancelCrop() {
    select(undefined);
  }
  useEffect(() => {
    const im = new Image();
    im.onload = () =>
      choose((current) =>
        current.file === sample && !current.image
          ? { ...current, image: im }
          : current,
      );
    im.onerror = () => E("Cannot read the sample. Choose an image to start.");
    im.src = sample.url;
    return () => {
      im.onload = im.onerror = null;
    };
  }, []);
  // Keep the last verified image alive until its replacement passes the
  // mesh and optical checks. A rejected proposal can then be undone intact.
  const activeFiles = useRef(new Set<Source>());
  useEffect(() => {
    const next = new Set(
      [file, verified?.selection.file, pending].filter((f): f is Source => !!f),
    );
    for (const f of activeFiles.current)
      if (f !== sample && !next.has(f)) URL.revokeObjectURL(f.url);
    activeFiles.current = next;
  }, [file, verified, pending]);
  useLayoutEffect(() => {
    if (estimating && image && customSides) {
      const c = document.createElement("canvas");
      c.width = c.height = N;
      c.getContext("2d")!.putImageData(
        new ImageData(arranged().target, N, N),
        0,
        0,
      );
      drawEstimate(
        draft.current!,
        c,
        { x: 0, y: 0, size: 100 },
        50,
        false,
        heightMM,
        diameter * 10,
      );
    } else if (estimating && image) {
      drawEstimate(
        draft.current!,
        image,
        crop,
        threshold,
        inverse,
        heightMM,
        diameter * 10,
      );
    }
  }, [choice, estimating]);
  useEffect(() => {
    if (!image || choice === verified?.selection) return;
    setStage("Checking projection…");
    let worker: Worker | undefined,
      active = true;
    function reject(message: string) {
      if (!active) return;
      worker?.terminate();
      setPreviewHeight(undefined);
      if (verified) choose(verified.selection);
      E(message);
    }
    const timer = setTimeout(() => {
      try {
        const { target, sides: panels } = arranged();
        worker = new Generator();
        worker.onerror = () =>
          reject("Could not check this change. Try a simpler crop.");
        worker.onmessage = ({ data }: MessageEvent<GenerationResponse>) => {
          if (!active) return;
          if ("stage" in data) {
            setStage(data.stage);
            return;
          }
          if ("preview" in data) {
            setPreviewHeight(data.height);
            if (draft.current) drawSimulation(draft.current, data.preview);
            return;
          }
          worker?.terminate();
          if ("error" in data) {
            reject(data.error);
            return;
          }
          try {
            const items = unpack(data.meshes);
            canvas
              .current!.getContext("2d")!
              .putImageData(new ImageData(data.shadow, HD, HD), 0, 0);
            commit({
              height: data.height,
              selection: choice,
              limits: data.limits,
              items,
              bridges: data.bridges,
              overlap: data.overlap,
            });
            E("");
          } catch (e) {
            reject(projectionIssue(e));
          }
        };
        worker.postMessage({
          pixels: target,
          threshold: 128,
          invert: false,
          diameter: diameter * 10,
          sides: panels,
          height: choice.height,
        });
      } catch (e) {
        reject(projectionIssue(e));
      }
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [choice, verified]);
  useEffect(
    () => () =>
      result?.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      }),
    [result],
  );
  useEffect(() => {
    if (!model || !result) return;
    try {
      return render(
        view.current!,
        result,
        shownHeight,
        zoom,
        split,
        cutaway,
        led,
      );
    } catch {
      G(true);
    }
  }, [model, result, shownHeight, zoom, split, cutaway, led]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending && !dialog.current?.open) F(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pending]);
  const limits = verified?.limits ?? { minHeight: 60, minDiameter: 32 };
  const instructions = guide(
    shownHeight,
    shownDiameter * 10,
    verified?.selection.sides.order,
  );
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        upload(e.dataTransfer.files[0]);
      }}
    >
      <header>
        <div className="flex items-center gap-3">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                d="M16 1L19 11L16 12Z"
                fill="var(--color-primary)"
                transform={`rotate(${i * 30} 16 16)`}
              />
            ))}
          </svg>
          <strong>Castshade</strong>
        </div>
        <div className="flex items-center gap-5">
          <button
            className="help"
            onClick={() => dialog.current?.showModal()}
            aria-label="Assembly guide"
          >
            <BookOpen />
            <span>Assembly guide</span>
          </button>
          <Button
            disabled={!result || checking}
            onClick={() => result && download(result, instructions)}
            className="h-10 px-5 rounded-lg font-semibold"
          >
            <Download />
            Export STL
          </Button>
        </div>
      </header>
      <main>
        <aside>
          <section>
            <h2>
              <ImageIcon />
              Source image
            </h2>
            <button className="source" onClick={() => input.current?.click()}>
              <img src={file.url} alt="" />
              <span className="min-w-0 text-left">
                <b className="block truncate">{file.name}</b>
                <span className="mt-2 flex items-center gap-2 text-primary">
                  <Upload size={14} />
                  Replace image
                </span>
              </span>
            </button>
            <div className="sourceActions">
              <button className="sourceEdit" onClick={readClipboard}>
                <ClipboardPaste />
                Paste{" "}
                <kbd>
                  {/Mac|iPhone|iPad/.test(navigator.platform)
                    ? "⌘ V"
                    : "Ctrl V"}
                </kbd>
              </button>
              <button className="sourceEdit" onClick={() => select(file)}>
                <CropIcon />
                Edit crop
              </button>
            </div>
            {pasteHint && (
              <p role="status" className="text-xs text-primary">
                {pasteHint}
              </p>
            )}
            <input
              ref={input}
              type="file"
              hidden
              accept="image/*"
              onChange={(e) => {
                upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </section>
          <section>
            <h2>
              <SlidersHorizontal />
              Shadow settings
              <button
                className="ml-auto"
                title="Reset settings"
                onClick={reset}
              >
                <RotateCcw />
              </button>
            </h2>
            <Range
              label="Threshold"
              help={thresholdHelp(
                mode,
                inverse,
                choice.removeBackground || prepared?.transparent,
              )}
              value={threshold}
              set={(threshold) => propose({ threshold })}
              unit="%"
              min={1}
              max={99}
            />
            <Range
              label="Image scale"
              value={crop.size}
              set={(size) => propose({ crop: { ...crop, size } })}
              unit="%"
              min={20}
              max={300}
            />
            <div className="row">
              <SettingLabel label="Invert shadow" />
              <Switch
                aria-label="Invert shadow"
                checked={inverse}
                onCheckedChange={(inverse) => propose({ inverse })}
              />
            </div>
          </section>
          <section>
            <h2>
              <Layers />
              Box sides
              {customSides && (
                <button
                  className="ml-auto"
                  title="Restore original sides"
                  onClick={() => changeSides(originalSides)}
                >
                  <RotateCcw />
                </button>
              )}
            </h2>
            <div className="sides">
              {names.map((name, position) => {
                const id = sides.order[position];
                return (
                  <div className="row" key={name}>
                    <label htmlFor={"side-" + position}>{name}</label>
                    <select
                      id={"side-" + position}
                      disabled={!heldHeight}
                      value={id}
                      onChange={(e) =>
                        changeSides(
                          swapSides(sides, position, Number(e.target.value)),
                        )
                      }
                    >
                      {names.map((_, i) => (
                        <option key={i} value={i}>
                          Side {i + 1}
                          {sides.art[i] ? " · " + sides.art[i].name : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={!heldHeight || preparingSide}
                      aria-label={`Change image on ${name.toLowerCase()} side`}
                      title="Use another image on this side"
                      onClick={() => {
                        sideTarget.current = position;
                        sideInput.current?.click();
                      }}
                    >
                      <Upload />
                    </button>
                  </div>
                );
              })}
            </div>
            <input
              ref={sideInput}
              type="file"
              hidden
              accept="image/*"
              aria-label="Side image"
              onChange={(e) => {
                replaceSide(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <p className="settingHelp" role="status">
              {sideNote ||
                "Swap two sides or put another image on one. Only the part of the image facing that side is used. The other printed sides still fit."}
            </p>
          </section>
          <section>
            <h2>
              <Sun />
              Light & projection
            </h2>
            <div className="space-y-3">
              <div className="row">
                Preview color <output>{led.toUpperCase()}</output>
              </div>
              <div className="swatches">
                {colors.map(([name, value]) => (
                  <button
                    key={name}
                    title={name}
                    aria-label={name + " LED"}
                    aria-pressed={led === value}
                    style={{ background: value }}
                    onClick={() => setLed(value)}
                  />
                ))}
                <label title="Custom LED color">
                  <input
                    aria-label="Custom LED color"
                    type="color"
                    value={led}
                    onChange={(e) => setLed(e.target.value)}
                  />
                </label>
              </div>
            </div>
            <p className="settingHelp">
              Kingbright APT1608QWF/D · White · 160°
              <br />
              Other colors are simulated.
            </p>
            <Range
              label="Projection diameter"
              description={`${checking ? "Optimizing LED position…" : result ? `Box depth ${(lid(shownHeight) + plate).toFixed(1)} mm.` : ""} The ${(2 * outer) / 10} cm box spans ${((2 * outer * 10) / diameter).toFixed(1)}% of the light circle. The rim hides ${(excludedWidth(heightMM) / 10).toFixed(1)} cm at the center.${limits.minDiameter > 32 ? ` This crop needs at least ${limits.minDiameter} cm.` : ""}`}
              value={diameter}
              set={(diameter) => propose({ diameter })}
              unit=" cm"
              min={Math.min(limits.minDiameter, diameter)}
              max={maxDiameterCM}
            />
          </section>
          <div className="status" aria-live="polite">
            {checking ? (
              stage
            ) : result ? (
              <>
                <CheckCircle2 size={17} />
                Mesh verified
                <span className="ml-auto">
                  {bridges} bridge{bridges !== 1 ? "s" : ""}
                </span>
              </>
            ) : (
              error || "Generating…"
            )}
          </div>
        </aside>
        <article className={full ? "expanded" : ""}>
          <div className="tabs">
            <button aria-pressed={!model} onClick={() => M(false)}>
              <Monitor />
              Wall preview
            </button>
            <button aria-pressed={model} onClick={() => M(true)}>
              <Box />
              3D model
            </button>
          </div>
          <button
            className="expand"
            title="Toggle workspace size"
            onClick={() => F(!full)}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
          <div
            className="wall"
            style={
              {
                display: model ? "none" : "grid",
                "--scale": zoom / 100,
                "--box": ((2 * outer) / (diameter * 10)) * 100 + "%",
              } as CSSProperties
            }
          >
            <div
              className="light"
              style={{
                visibility: result || estimating ? "visible" : "hidden",
                background: gradient(led, heightMM, diameter * 10),
              }}
            >
              <canvas
                ref={canvas}
                width={HD}
                height={HD}
                style={{ display: estimating ? "none" : "block" }}
              />
              {estimating && (
                <canvas ref={draft} aria-label="Estimated shadow" />
              )}
              {(result || estimating) && (
                <div className="cover" title="Opaque front cover" />
              )}
            </div>
          </div>
          {model && <div className="model" ref={view} />}
          {model && result && (
            <div className="boxDimensions">
              <span>Box · Width × Height × Depth</span>
              {boxDimensions(shownHeight)}
            </div>
          )}
          {model && gpu && (
            <p className="notice">Enable WebGL to inspect the mesh.</p>
          )}
          {(result || estimating) && checking && (
            <div className="validationNote">
              {!model && "Preview · "}
              {stage}
            </div>
          )}
          {result && error && (
            <div className="validationNote rejected" role="alert">
              <span>{error} Kept the last valid design.</span>
              <button aria-label="Dismiss message" onClick={() => E("")}>
                <X />
              </button>
            </div>
          )}
          {!result && (!estimating || model) && (
            <p role="status" className="notice">
              {error || stage}
            </p>
          )}
          <div className="tools">
            <button
              aria-label="Zoom out"
              onClick={() => Z(Math.max(30, zoom - 10))}
            >
              <Minus />
            </button>
            <button onClick={() => Z(100)}>{zoom}%</button>
            <button
              aria-label="Zoom in"
              onClick={() => Z(Math.min(250, zoom + 10))}
            >
              <Plus />
            </button>
            <i />
            <button title="Fit to view" onClick={() => Z(100)}>
              <Scan />
            </button>
          </div>
          {!model && result && !checking && (
            <button
              className="split inside png"
              onClick={() =>
                exportPNG(canvas.current!, shownDiameter * 10, led, shownHeight)
              }
            >
              <Download />
              4K PNG
            </button>
          )}
          {model && (
            <button
              className="split inside"
              aria-pressed={cutaway}
              onClick={() => {
                P(false);
                setCutaway(!cutaway);
              }}
            >
              <Sun />
              {cutaway ? "Close box" : "See inside"}
            </button>
          )}
          {model ? (
            <button
              className="split"
              aria-pressed={split}
              onClick={() => {
                setCutaway(false);
                P(!split);
              }}
            >
              <Layers />
              {split ? "Assemble" : "Explode"}
            </button>
          ) : (
            <div className="measure">
              Ø {diameter} cm{" "}
              {result && !checking && (
                <span title="Intersection over union of selected and simulated shadows in the usable area">
                  {" "}
                  · {Math.round(overlap * 100)}% shadow overlap
                </span>
              )}
            </div>
          )}
        </article>
      </main>
      {pending && (
        <CropDialog
          key={pending.url}
          file={pending}
          led={led}
          previous={pending === file ? prepared : undefined}
          current={
            pending === file
              ? {
                  mode,
                  threshold,
                  inverse,
                  removeBackground: choice.removeBackground,
                }
              : undefined
          }
          initial={pending === file ? crop : initialCrop}
          customSides={pending === file && customSides}
          diameter={diameter}
          initialHeight={heightMM}
          onCancel={cancelCrop}
          onApply={(selected, art, settings) => {
            propose({
              ...settings,
              removeBackground: !!settings.removeBackground,
              prepared: art,
              file: pending,
              image: sourceFor(art, settings),
              sides: pending === file ? sides : originalSides,
              crop: selected,
            });
            select(undefined);
            M(false);
            P(false);
            setCutaway(false);
            Z(100);
            if (window.innerWidth <= 740) window.scrollTo(0, 0);
          }}
        />
      )}
      <dialog ref={dialog}>
        <h2>
          Assembly guide
          <button className="ml-auto" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </h2>
        <p>
          The light passes through four patterned sides onto the same wall that
          holds the box. The front cover hides the center. The preview uses the
          Kingbright beam curve at 20 mA and estimates edge softness from its
          1.1 × 0.8 mm lens face. Your LED beam, wall texture and reflections
          will affect the result.
        </p>
        <p className="whitespace-pre-line">{instructions}</p>
        <p>
          Shadow overlap uses the ideal point-source mask before softening. It
          divides the shared dark area by the total area dark in either image.
          This includes added supports and excludes the covered center and outer
          crop. Small details may be lost.
        </p>
        <p>
          Mesh checks cover edge pairing, volume and panel connectivity. This
          design has not been physically tested.
        </p>
      </dialog>
    </div>
  );
}
