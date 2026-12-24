import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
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
import { N, design, lit, outer } from "./geometry";
import { parts, render, download, guide } from "./model";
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
const sample = { url: "./hanuman.png", name: "Hanuman.png" };
function App() {
  const [file, change] = useState(sample),
    [image, load] = useState<HTMLImageElement>(),
    [threshold, T] = useState(50),
    [size, S] = useState(80),
    [inverse, I] = useState(false),
    [heightMM, D] = useState(72),
    [diameter, L] = useState(48),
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
    S(80);
    I(false);
    D(72);
    L(48);
    Z(100);
    P(false);
    setCutaway(false);
  }
  function upload(f?: File) {
    if (!f) return;
    if (
      !["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(
        f.type,
      ) ||
      f.size > 16000000
    ) {
      alert("Choose a PNG, JPG, WebP or SVG under 16 MB.");
      return;
    }
    change({ name: f.name, url: URL.createObjectURL(f) });
    I(false);
    T(50);
  }
  useEffect(() => {
    const im = new Image();
    load(undefined);
    R(undefined);
    E("");
    im.onload = () => load(im);
    im.onerror = () => E("Cannot read this image. Choose another file.");
    im.src = file.url;
    return () => {
      im.onload = im.onerror = null;
      if (file !== sample) URL.revokeObjectURL(file.url);
    };
  }, [file]);
  useEffect(() => {
    if (!image) return;
    R(undefined);
    const timer = setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = N;
        const ctx = c.getContext("2d")!,
          scale = (N * size) / 100 / Math.max(image.width, image.height);
        const w = image.width * scale,
          h = image.height * scale;
        ctx.drawImage(image, (N - w) / 2, (N - h) / 2, w, h);
        const data = ctx.getImageData(0, 0, N, N);
        const d = design(
          data.data,
          threshold * 2.55,
          inverse,
          heightMM,
          diameter * 10,
        );
        B(d.panels.reduce((n, p) => n + p.bridges, 0));
        for (let i = 0; i < N * N; i++) {
          const x = (((i % N) + 0.5 - N / 2) * d.diameter) / N,
            y = ((N / 2 - Math.floor(i / N) - 0.5) * d.diameter) / N;
          const amount = lit(d, x, y) ? 0 : 255;
          data.data[i * 4] = 25;
          data.data[i * 4 + 1] = 23;
          data.data[i * 4 + 2] = 25;
          data.data[i * 4 + 3] = amount;
        }
        canvas.current!.getContext("2d")!.putImageData(data, 0, 0);
        R(parts(d));
        E("");
      } catch (e) {
        E((e as Error).message);
      }
    }, 65);
    return () => clearTimeout(timer);
  }, [image, threshold, size, inverse, heightMM, diameter]);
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
      return render(view.current!, result, heightMM, zoom, split, cutaway);
    } catch {
      G(true);
    }
  }, [model, result, heightMM, zoom, split, cutaway]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") F(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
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
            <input
              ref={input}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/svg+xml,image/webp"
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
              value={size}
              set={S}
              unit="%"
              min={20}
              max={100}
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
            <div className="light">
              <canvas
                ref={canvas}
                width={N}
                height={N}
                style={{ opacity: result ? 1 : 0 }}
              />
              {result && <div className="cover" title="Opaque front cover" />}
            </div>
          </div>
          {model && <div className="model" ref={view} />}
          {model && gpu && (
            <p className="notice">Enable WebGL to inspect the mesh.</p>
          )}
          {error && <p className="notice">{error}</p>}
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
            <div className="measure">Ø {diameter} cm projection</div>
          )}
        </article>
      </main>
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
          Mesh checks cover edge pairing, volume and panel connectivity. This
          design has not been physically tested.
        </p>
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
