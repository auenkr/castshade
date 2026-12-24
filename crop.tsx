import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Move, RotateCcw, X, ArrowRight } from "lucide-react";
import { Button } from "./components/ui/button";
import { Slider } from "./components/ui/slider";
import { N } from "./geometry";
import { excludedWidth } from "./simulator";

export type Source = { url: string; name: string };
export type Crop = { x: number; y: number; size: number };
export const initialCrop = { x: 0, y: 0, size: 80 };
export function drawCrop(
  canvas: HTMLCanvasElement,
  im: HTMLImageElement,
  crop: Crop,
) {
  const ctx = canvas.getContext("2d")!;
  const scale =
    (N * crop.size) / 100 / Math.max(im.naturalWidth, im.naturalHeight);
  const w = im.naturalWidth * scale,
    h = im.naturalHeight * scale;
  ctx.clearRect(0, 0, N, N);
  ctx.drawImage(
    im,
    N * (0.5 + crop.x) - w / 2,
    N * (0.5 + crop.y) - h / 2,
    w,
    h,
  );
  return ctx;
}
type Props = {
  file: Source;
  initial: Crop;
  diameter: number;
  height: number;
  onCancel: () => void;
  onApply: (crop: Crop, im: HTMLImageElement) => void;
};
export function CropDialog({
  file,
  initial,
  diameter,
  height,
  onCancel,
  onApply,
}: Props) {
  const [crop, set] = useState(initial),
    [image, load] = useState<HTMLImageElement>(),
    [error, fail] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const hidden = excludedWidth(height) / 10;
  const area = Math.PI * (diameter / 2) ** 2 - hidden ** 2;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const im = new Image();
    im.onload = () =>
      im.naturalWidth && im.naturalHeight ? load(im) : fail(true);
    im.onerror = () => fail(true);
    im.src = file.url;
    return () => {
      im.onload = im.onerror = null;
      el.close();
    };
  }, [file]);
  useEffect(() => {
    if (image) drawCrop(canvas.current!, image, crop);
  }, [image, crop]);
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
      <h2 id="crop-title">
        Choose the projection area
        <button aria-label="Cancel crop" onClick={onCancel}>
          <X />
        </button>
      </h2>
      <div className="cropLayout">
        <div
          className="cropStage"
          tabIndex={0}
          aria-label="Position image using arrow keys or drag"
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
              move(crop.x + v[0] * 0.01, crop.y + v[1] * 0.01);
            }
          }}
        >
          <canvas width={N} height={N} ref={canvas} />
          <div className="cropCircle" />
          <div className="cropCenter" />
        </div>
        <div className="cropDetails">
          <div className="row">
            <b>Projection diameter</b>
            <output>{diameter} cm</output>
          </div>
          <p>
            About {Math.round(area).toLocaleString("en-US")} cm² of wall can
            show the image. The box and its rim hide the center{" "}
            {hidden.toFixed(1)} × {hidden.toFixed(1)} cm.
          </p>
          <div className="flex items-center gap-2 text-primary">
            <Move />
            Drag to position
          </div>
          <div className="row">
            Image scale<output>{crop.size}%</output>
          </div>
          <Slider
            aria-label="Crop scale"
            min={20}
            max={300}
            value={[crop.size]}
            onValueChange={([size]) => set({ ...crop, size })}
          />
          <button
            className="flex gap-2 items-center text-sm"
            onClick={() => set(initialCrop)}
          >
            <RotateCcw />
            Reset crop
          </button>
          {error && (
            <div role="alert">
              Cannot decode this image. Choose another file.
            </div>
          )}
        </div>
      </div>
      <div className="flex justify-end items-center gap-5 mt-5">
        <button onClick={onCancel}>Cancel</button>
        <Button disabled={!image} onClick={() => image && onApply(crop, image)}>
          Generate shadow <ArrowRight />
        </Button>
      </div>
    </dialog>
  );
}
