import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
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
import { Button } from "./components/ui/button";
import { Slider } from "./components/ui/slider";
import { Switch } from "./components/ui/switch";
import {
  warmup,
  sourceFor,
  type Prepared,
  type Artwork,
  type Mode,
} from "./analysis";
import { HD } from "./simulator";
import { colors, gradient, exportPNG } from "./projection";
import { N, outer } from "./geometry";
import { CropDialog, drawCrop, initialCrop, type Source } from "./crop";
import Generator from "./generate.worker.ts?worker&inline";
import type { Response as GenerationResponse } from "./generate.worker";
import { unpack, parts, render, download, guide } from "./model";
import "@fontsource-variable/inter";
import "./style.css";

function Range({
  label,
  value,
  set,
  min,
  max,
  unit,
}: {
  label: string;
  value: number;
  set: (v: number) => void;
  min: number;
  max: number;
  unit: string;
}) {
  return (
    <div className="space-y-3">
      <div className="row">
        {label}
        <output>
          {value}
          {unit}
        </output>
      </div>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        value={[value]}
        onValueChange={(v) => set(v[0])}
      />
    </div>
  );
}
const throne = new URLSearchParams(location.search).get("example") === "throne";
const sample = throne
  ? { url: "./throne.svg", name: "Throne.svg" }
  : { url: "./hanuman.png", name: "Hanuman.png" };
function App() {
  const [led, setLed] = useState(colors[throne ? 2 : 0][1]);
  const [file, change] = useState<Source>(sample),
    [pending, select] = useState<Source>(),
    [crop, setCrop] = useState(
      throne ? { x: -0.028, y: -0.021, size: 89 } : initialCrop,
    ),
    [stage, setStage] = useState("Preparing image…"),
    [overlap, setOverlap] = useState(0),
    [image, load] = useState<Artwork>(),
    [prepared, remember] = useState<Prepared>(),
    [mode, setMode] = useState<Mode>("tones"),
    [pasteHint, hint] = useState(""),
    [threshold, T] = useState(50),
    [inverse, I] = useState(false),
    [heightMM, D] = useState(throne ? 90 : 72),
    [diameter, L] = useState(throne ? 55 : 48),
    [zoom, Z] = useState(100),
    [model, M] = useState(false),
    [split, P] = useState(false),
    [cutaway, setCutaway] = useState(false),
    [full, F] = useState(false);
  const [result, R] = useState<ReturnType<typeof parts>>(),
    [error, E] = useState(""),
    [bridges, B] = useState(0),
    [gpu, G] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  function reset() {
    T(50);
    setCrop(initialCrop);
    I(false);
    setLed(colors[0][1]);
    D(72);
    L(48);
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
    if (pending && pending !== file) URL.revokeObjectURL(pending.url);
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
    if (pending && pending !== file) URL.revokeObjectURL(pending.url);
    select(undefined);
  }
  useEffect(() => {
    if (file !== sample) return () => URL.revokeObjectURL(file.url);
    const im = new Image();
    im.onload = () => load(im);
    im.onerror = () => E("Cannot read sample image.");
    im.src = file.url;
    return () => {
      im.onload = im.onerror = null;
    };
  }, [file]);
  useEffect(() => {
    if (!image) return;
    R(undefined);
    E("");
    setStage("Generating four side panels…");
    let worker: Worker | undefined;
    const timer = setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = N;
        const pixels = drawCrop(c, image, crop).getImageData(0, 0, N, N).data;
        worker = new Generator();
        worker.onerror = () => {
          E("Generation failed. Try a simpler image.");
          worker?.terminate();
        };
        worker.onmessage = ({ data }: MessageEvent<GenerationResponse>) => {
          if ("stage" in data) {
            setStage(data.stage);
            return;
          }
          worker?.terminate();
          if ("error" in data) {
            E(data.error);
            return;
          }
          const { shadow, meshes, bridges, overlap } = data;
          canvas
            .current!.getContext("2d")!
            .putImageData(new ImageData(shadow, HD, HD), 0, 0);
          B(bridges);
          setOverlap(overlap);
          R(unpack(meshes));
        };
        worker.postMessage(
          {
            pixels,
            threshold: threshold * 2.55,
            invert: inverse,
            height: heightMM,
            diameter: diameter * 10,
          },
          [pixels.buffer],
        );
      } catch (e) {
        E((e as Error).message);
      }
    }, 90);
    return () => {
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [image, threshold, crop, inverse, heightMM, diameter]);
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
      return render(view.current!, result, heightMM, zoom, split, cutaway, led);
    } catch {
      G(true);
    }
  }, [model, result, heightMM, zoom, split, cutaway, led]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pending && !dialog.current?.open) F(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pending]);
  const instructions = guide(heightMM, diameter * 10);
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
          <strong>Shadowform</strong>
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
            disabled={!result}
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
              value={threshold}
              set={T}
              unit="%"
              min={1}
              max={99}
            />
            <Range
              label="Image scale"
              value={crop.size}
              set={(size) => setCrop({ ...crop, size })}
              unit="%"
              min={20}
              max={300}
            />
            <div className="row">
              Invert shadow
              <Switch
                aria-label="Invert shadow"
                checked={inverse}
                onCheckedChange={I}
              />
            </div>
          </section>
          <section>
            <h2>
              <Sun />
              Light & projection
            </h2>
            <div className="space-y-3">
              <div className="row">
                LED color <output>{led.toUpperCase()}</output>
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
            <Range
              label="LED height above wall"
              value={heightMM}
              set={D}
              unit=" mm"
              min={60}
              max={90}
            />
            <Range
              label="Projection diameter"
              value={diameter}
              set={L}
              unit=" cm"
              min={32}
              max={64}
            />
          </section>
          <div className="status">
            {result ? (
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
                visibility: result ? "visible" : "hidden",
                background: gradient(led),
              }}
            >
              <canvas
                ref={canvas}
                width={HD}
                height={HD}
                style={{ opacity: result ? 1 : 0 }}
              />
              {result && <div className="cover" title="Opaque front cover" />}
            </div>
          </div>
          {model && <div className="model" ref={view} />}
          {model && gpu && (
            <p className="notice">Enable WebGL to inspect the mesh.</p>
          )}
          {!result && (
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
          {!model && result && (
            <button
              className="split inside png"
              onClick={() => exportPNG(canvas.current!, diameter * 10, led)}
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
              {result && (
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
          current={pending === file ? { mode, threshold, inverse } : undefined}
          initial={pending === file ? crop : initialCrop}
          diameter={diameter}
          height={heightMM}
          onCancel={cancelCrop}
          onApply={(selected, art, settings) => {
            T(settings.threshold);
            I(settings.inverse);
            setMode(settings.mode);
            remember(art);
            change(pending);
            load(sourceFor(art, settings));
            setCrop(selected);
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
          holds the box. The front cover hides the center. This point-source
          preview includes the printed supports. Real LED size, beam pattern,
          wall texture and reflections affect sharpness.
        </p>
        <p className="whitespace-pre-line">{instructions}</p>
        <p>
          Shadow overlap divides the shared dark area by the total area dark in
          either image. This includes added supports and excludes the covered
          center and outer crop. Small details may be lost.
        </p>
        <p>
          Mesh checks cover edge pairing, volume and panel connectivity. This
          design has not been physically tested.
        </p>
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
