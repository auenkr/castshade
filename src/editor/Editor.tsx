import { Link, useBlocker } from "@tanstack/react-router";
import { lights, type Design } from "../catalog";
import { opens, pickFrom, pictureProblem, take } from "../handoff";
import { Logo } from "../site/Logo";
import { AssemblyGuide } from "./AssemblyGuide";
import { maxLedHeight } from "./autoHeight";
import { SettingLabel, thresholdHelp, type Setting } from "./SettingLabel";
import {
  Fragment,
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement,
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
  Undo2,
  Redo2,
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
  sourceFor,
  subjectSettings,
  type Prepared,
  type Artwork,
  type Mode,
} from "./analysis";
import { projectionIssue } from "./validation";
import { HD, excludedWidth } from "./simulator";
import { gradient, exportPNG, tint } from "./projection";
import { loadFront } from "./fronts/load";
import { readCover, type Cover } from "./front";
import {
  N,
  outer,
  lid,
  plate,
  front,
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
  type Memory,
} from "./crop";
import Generator from "./generate.worker.ts?worker&inline";
import type { Response as GenerationResponse } from "./generate.worker";
import { ledFor, leds, type Corner } from "./led";
import {
  unpack,
  parts,
  withPicture,
  render,
  type Turn,
  download,
  guide,
  boxDimensions,
} from "./model";

function Range({
  help,
  description,
  label,
  value,
  set,
  min,
  max,
  unit,
  disabled,
  release,
}: {
  release: () => void;
  disabled?: boolean;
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
        unit={unit}
        min={min === max ? max - 1 : min}
        disabled={disabled || min === max}
        max={max}
        value={[value]}
        onValueChange={(v) => set(v[0])}
        onLostPointerCapture={release}
        onKeyUp={release}
        onBlur={release}
      />
      {description && <p className="settingHelp">{description}</p>}
    </div>
  );
}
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
  // What the crop dialog offers when it opens again. Not part of the shape.
  memory?: Memory;
};
// Everything that undo restores. The light and the front picture need no new
// check, so they are kept beside the selection.
type Step = { selection: Selection; led: string; showFront: boolean };
const same = (a: Selection, b: Selection) =>
  JSON.stringify(a.crop) === JSON.stringify(b.crop) &&
  Object.keys({ ...a, ...b }).every(
    (key) =>
      key === "crop" ||
      key === "memory" ||
      a[key as keyof Selection] === b[key as keyof Selection],
  );
type Verified = {
  height: number;
  corner: Corner;
  exposed: number; // share of the arm's shadow that falls on lit wall
  limits: { minHeight: number; minDiameter: number };
  selection: Selection;
  items: ReturnType<typeof parts>;
  overlap: number;
  bridges: number;
};
// On a phone the preview is above the settings, and otherwise beside them. The
// page has the same order, for the Tab key and for screen readers.
const narrow = window.matchMedia("(max-width: 740px)");
function watchWidth(changed: () => void) {
  narrow.addEventListener("change", changed);
  return () => narrow.removeEventListener("change", changed);
}
export function Editor({ design }: { design: Design }) {
  const phone = useSyncExternalStore(watchWidth, () => narrow.matches);
  const inOrder = (parts: ReactElement[]) =>
    phone ? [...parts].reverse() : parts;
  const [sample] = useState<Source>({ url: design.art, name: design.name });
  const preset = {
    mode: "tones" as const,
    threshold: design.threshold,
    inverse: false,
    removeBackground: false,
  };
  const startColor = lights[design.light][1];
  const [led, setLed] = useState<string>(startColor);
  const [choice, choose] = useState<Selection>({
    file: sample,
    ...preset,
    crop: design.crop,
    diameter: design.diameter,
  });
  const [verified, commit] = useState<Verified>();
  const { file, prepared, mode, crop, threshold, inverse, diameter } = choice;
  // The picture of the design can arrive after settings were changed. It is kept
  // beside them, so that the undo steps stay as they were made.
  const [original, setOriginal] = useState<HTMLImageElement>();
  const image = choice.image ?? (file === sample ? original : undefined);
  // The picture belongs to the catalog design, so an added image gets a plain
  // front.
  const [showFront, setShowFront] = useState(true);
  const [cover, setCover] = useState<Cover>();
  const [coverFailed, setCoverFailed] = useState(false);
  const [retries, setRetries] = useState(0);
  const coverTried = useRef(false);
  const hasFront = !!design.front && file === sample;
  const picture =
    showFront && verified?.selection.file === sample ? cover : undefined;
  const result = useMemo(
    () =>
      verified && picture
        ? withPicture(verified.items, picture)
        : verified?.items,
    [verified, picture],
  );
  const shownDiameter = verified?.selection.diameter ?? diameter;
  const shownHeight = verified?.height ?? maxLedHeight;
  const glow = useMemo(
    () =>
      hasFront && showFront && cover
        ? tint(led, shownHeight, cover.openings, verified?.corner).toDataURL()
        : undefined,
    [hasFront, showFront, cover, led, shownHeight, verified?.corner],
  );
  const corner = verified?.corner ?? "bottom left";
  const [previewHeight, setPreviewHeight] = useState<number>();
  const heightMM = previewHeight ?? shownHeight;
  const overlap = verified?.overlap ?? 0,
    bridges = verified?.bridges ?? 0;
  const [recropped, setRecropped] = useState(false);
  const [pending, select] = useState<Source>(),
    [stage, setStage] = useState("Preparing image…"),
    [pasteHint, hint] = useState(""),
    [zoom, Z] = useState(100),
    [model, M] = useState(false),
    [split, P] = useState(false),
    [cutaway, setCutaway] = useState(false),
    [full, F] = useState(false);
  // Full view takes the preview out of the page, which would move the settings
  // on a phone. They come back where they were.
  const scrolled = useRef<number>(undefined);
  function expand(on: boolean) {
    if (on && !full) scrolled.current = window.scrollY;
    F(on);
  }
  useLayoutEffect(() => {
    if (full || scrolled.current === undefined) return;
    window.scrollTo(0, scrolled.current);
    scrolled.current = undefined;
  }, [full]);
  const [exported, setExported] = useState<{
      selection: Selection;
      picture?: Cover;
      instructions: string;
    }>(),
    [dragging, setDragging] = useState(false);
  const [error, E] = useState(""),
    [gpu, G] = useState(false);
  const checking = choice !== verified?.selection && !error;
  // Until a first design passes, a cleared message always means a new check.
  const [attempt, retry] = useState(0);
  function restart() {
    E("");
    if (!verified) retry((n) => n + 1);
    setPreviewHeight(undefined);
  }
  function propose(changes: Partial<Selection>) {
    restart();
    trip.current = undefined;
    choose((previous) => {
      const next = { ...previous, ...changes };
      // Back where the current step stands, so this is not a new one. Or back
      // at the checked settings, so there is nothing to check again.
      const known = [step?.selection, verified?.selection].find(
        (s) => s && same(s, next),
      );
      if (!known) return next;
      known.memory = next.memory;
      return known;
    });
  }
  // The steps for undo, and the one that the current edit started from. A step
  // joins the list once it passes its checks, or earlier if undo leaves it.
  const [history, setHistory] = useState<{ steps: Step[]; at: number }>({
    steps: [],
    at: -1,
  });
  const [held, hold] = useState(false);
  const step = history.steps[history.at];
  const recorded =
    step?.selection === choice &&
    step.led === led &&
    step.showFront === showFront;
  const earlier = recorded ? history.at - 1 : history.at;
  const later = recorded ? history.at + 1 : history.steps.length;
  const settled = choice === verified?.selection;
  function record({ steps, at }: typeof history) {
    const kept = [
      ...steps.slice(0, at + 1),
      { selection: choice, led, showFront },
    ].slice(-30);
    return { steps: kept, at: kept.length - 1 };
  }
  useEffect(() => {
    if (!settled || recorded || held) return;
    if (!history.steps.length) return setHistory(record);
    const timer = setTimeout(() => setHistory(record), 250);
    return () => clearTimeout(timer);
  }, [settled, recorded, held, choice, led, showFront]);
  // The last valid design and its history. A change that fails its checks goes
  // back to exactly this, whatever else was done while it was being checked.
  const valid = useRef<{ history: typeof history; step: Step }>(undefined);
  // Which parts of the light were picked since then. Those picks are kept.
  const picked = useRef({ led: false, front: false });
  useEffect(() => {
    if (!settled) return;
    valid.current = { history, step: { selection: choice, led, showFront } };
    picked.current = { led: false, front: false };
  }, [settled, history, choice, led, showFront]);
  // One gesture is one undo step, however fast the next one follows. A click
  // is over at once. A drag passes a name and lasts until its release.
  const dragged = useRef<string>(undefined);
  function begin(name?: string) {
    if (!recorded && (!name || name !== dragged.current)) setHistory(record);
    dragged.current = name;
    hold(!!name);
  }
  function release() {
    dragged.current = undefined;
    hold(false);
  }
  // Where the last undo or redo led. A step there may never have been checked,
  // when the next edit came too fast.
  const trip = useRef<{ steps: Step[]; at: number; back: boolean }>(undefined);
  function visit(steps: Step[], at: number, back: boolean) {
    const target = steps[at];
    trip.current = { steps, at, back };
    choose(target.selection);
    if (!picked.current.led) setLed(target.led);
    if (!picked.current.front) setShowFront(target.showFront);
    setHistory({ steps, at });
  }
  function revisit(at: number) {
    const target = history.steps[at];
    if (!target) return;
    release();
    picked.current = { led: false, front: false };
    // The same shape that failed before gets no new check, so its message stays.
    if (verified || target.selection !== choice) restart();
    // Undo can come before the latest change is recorded. Keep it for redo.
    const { steps } = recorded ? history : record(history);
    visit(steps, steps.indexOf(target), at < history.at || !recorded);
  }
  const draft = useRef<HTMLCanvasElement>(null);
  const estimating = checking && !!image;
  const turn = useRef<Turn>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  // Catalog designs bring their own settings. An added picture goes back to
  // the ones that suit it.
  const defaults: Selection =
    prepared && file !== sample
      ? {
          ...choice,
          ...(mode === "tones" ? prepared.tones : subjectSettings),
          crop: { ...initialCrop, size: prepared.scale },
          memory: undefined,
          diameter: defaultDiameterCM,
        }
      : {
          ...choice,
          ...preset,
          image: prepared?.original ?? choice.image,
          crop: design.crop,
          memory: undefined,
          diameter: design.diameter,
        };
  // A silhouette is one solid shape, so there are no shades to choose from.
  const solid =
    mode === "subject" && !!(choice.removeBackground || prepared?.transparent);
  const untouched = same(choice, defaults) && led === startColor && showFront;
  // The crop dialog may still remember settings for a mode that is not in use.
  // Those of the current mode are replaced before they are read.
  const removed = !!choice.removeBackground;
  const remembers = Object.keys(choice.memory ?? {}).some(
    (key) => key !== mode + removed && key !== String(removed),
  );
  const [, refresh] = useState(0);
  function reset() {
    begin();
    // Forgetting those settings alone changes nothing that React would notice.
    refresh((n) => n + 1);
    propose(defaults);
    picked.current = { led: true, front: true };
    setLed(startColor);
    setShowFront(true);
  }
  function pickLight(color: string, gesture?: string) {
    begin(gesture);
    picked.current.led = true;
    setLed(color);
  }
  function toggleFront(on: boolean) {
    begin();
    picked.current.front = true;
    setShowFront(on);
  }
  function upload(f?: File) {
    // The clipboard can answer after a dialog was opened.
    if (!f || document.querySelector("dialog[open]")) return;
    request.current++;
    const refused = pictureProblem(f);
    hint(refused ?? "");
    if (refused) return;
    select({ name: f.name || "Pasted image", url: URL.createObjectURL(f) });
  }
  // Finding a usable picture takes a moment. A newer picture, or a dialog that
  // was opened or closed since, makes the answer out of date.
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [pending],
  );
  async function receive(picking: Promise<File | undefined>, none = "") {
    const mine = ++request.current;
    const outdated = () => mine !== request.current;
    try {
      const f = await picking;
      if (outdated()) return;
      if (f) upload(f);
      else if (none) hint(none);
    } catch {
      if (!outdated())
        hint(
          "Use Ctrl + V or ⌘ + V to paste an image, or choose an image file.",
        );
    }
  }
  useEffect(() => {
    warmup();
    upload(take());
  }, []);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const files = e.clipboardData?.files;
      if (!files?.length || pending || dialog.current?.open) return;
      e.preventDefault();
      receive(pickFrom(files));
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [pending, file]);
  async function readClipboard() {
    const files = [];
    let unread: unknown;
    for (const item of await navigator.clipboard.read())
      for (const type of item.types) {
        if (!type.startsWith("image/")) continue;
        try {
          const name = "Pasted image." + type.split("/")[1].split("+")[0];
          const f = new File([await item.getType(type)], name, { type });
          if (!pictureProblem(f) && (await opens(f))) return f;
          files.push(f);
        } catch (e) {
          unread = e;
        }
      }
    if (!files.length && unread) throw unread;
    return files[0];
  }
  function openGuide() {
    request.current++;
    dialog.current?.showModal();
  }
  function cancelCrop() {
    select(undefined);
  }
  // Goes back to the last valid design, with the steps that can be made.
  function restore(works = (_: Step) => true) {
    if (verified) choose(verified.selection);
    if (!valid.current) return;
    const { history, step } = valid.current;
    const steps = history.steps.filter(works);
    const at = steps.indexOf(history.steps[history.at]);
    setHistory({ steps, at: at < 0 ? Math.max(history.at - 1, 0) : at });
    if (!picked.current.led) setLed(step.led);
    if (!picked.current.front) setShowFront(step.showFront);
  }
  const missing = file === sample && !image;
  useEffect(() => {
    if (!missing) return;
    let active = true;
    const im = new Image();
    // A picture that comes too late is still kept for the next undo.
    im.onload = () => {
      setOriginal((known) => known ?? im);
      if (!active) return;
      clearTimeout(timer);
      E("");
    };
    function fail() {
      clearTimeout(timer);
      im.onerror = null;
      // Undo led here from a design that works. The step stays, so that another
      // undo tries again.
      restore();
      E("The picture of this design did not load.");
    }
    im.onerror = fail;
    // A request can also hang without ever failing.
    const timer = setTimeout(fail, 20000);
    im.src = sample.url;
    return () => {
      active = false;
      clearTimeout(timer);
      im.onerror = null;
    };
  }, [missing, attempt]);
  useEffect(() => {
    // Switching the front picture back on tries a failed load again.
    if (!design.front || !showFront || cover) return;
    let active = true;
    setCoverFailed(false);
    function fail() {
      clearTimeout(timer);
      if (!active) return;
      coverTried.current = true;
      setCoverFailed(true);
    }
    // A request can also hang without ever failing. It is still used if it
    // answers later.
    const timer = setTimeout(fail, 20000);
    loadFront(design.front, coverTried.current)
      .then((source) => {
        const loaded = readCover(source.cover);
        clearTimeout(timer);
        setCover((known) => known ?? loaded);
      })
      .catch(fail);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showFront, cover, retries]);
  // Keep the last verified image alive until its replacement passes the
  // mesh and optical checks. A rejected proposal can then be undone intact.
  const activeFiles = useRef(new Set<Source>());
  useEffect(() => {
    const next = new Set(
      [
        file,
        verified?.selection.file,
        pending,
        ...history.steps.map((past) => past.selection.file),
        ...(valid.current?.history.steps ?? []).map((s) => s.selection.file),
      ].filter((f): f is Source => !!f),
    );
    for (const f of activeFiles.current)
      if (f !== sample && !next.has(f)) URL.revokeObjectURL(f.url);
    activeFiles.current = next;
  }, [file, verified, pending, history]);
  useEffect(
    () => () => {
      for (const f of activeFiles.current)
        if (f !== sample) URL.revokeObjectURL(f.url);
    },
    [],
  );
  // The download bar covers the end of the settings, and grows with its
  // message. A focused setting must scroll clear of it.
  const finish = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const watch = new ResizeObserver(() =>
      root.style.setProperty("--finish", finish.current!.offsetHeight + "px"),
    );
    watch.observe(finish.current!);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--finish");
    };
  }, []);
  useLayoutEffect(() => {
    if (estimating && image) {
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
  }, [choice, image, estimating]);
  useEffect(() => {
    if (!image || choice === verified?.selection) return;
    setStage("Checking projection…");
    let worker: Worker | undefined,
      active = true;
    function reject(message: string) {
      if (!active) return;
      worker?.terminate();
      setPreviewHeight(undefined);
      // Undo or redo led to a step that cannot be made. Go on to the next one.
      const from = trip.current;
      if (from && from.steps[from.at]?.selection === choice) {
        const works = (s: Step) => s.selection !== choice;
        const before = from.steps.slice(0, from.at).filter(works).length;
        const steps = from.steps.filter(works);
        const at = from.back ? before - 1 : before;
        if (steps[at]) return visit(steps, at, from.back);
      }
      // Undo and redo must not lead back to a step that cannot be made.
      restore((s) => s.selection !== choice);
      E(message);
    }
    const timer = setTimeout(() => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = N;
        const pixels = drawCrop(c, image, crop).getImageData(0, 0, N, N).data;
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
              corner: data.corner,
              exposed: data.exposed,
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
        worker.postMessage(
          {
            pixels,
            threshold: threshold * 2.55,
            invert: inverse,
            diameter: diameter * 10,
          },
          [pixels.buffer],
        );
      } catch (e) {
        reject(projectionIssue(e));
      }
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [choice, image, verified, attempt]);
  useEffect(
    () => () =>
      verified?.items.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      }),
    [verified],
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
        corner,
        turn,
      );
    } catch {
      G(true);
    }
  }, [model, result, shownHeight, zoom, split, cutaway, led, corner]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (pending || dialog.current?.open) return;
      if (e.key === "Escape") expand(false);
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const letter = e.key.toLowerCase();
      if (letter !== "z" && letter !== "y") return;
      e.preventDefault();
      revisit(letter === "y" || e.shiftKey ? later : earlier);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const limits = verified?.limits ?? { minHeight: 60, minDiameter: 32 };
  const instructions = guide(
    shownHeight,
    shownDiameter * 10,
    corner,
    led,
    !!picture,
  );
  const fitted = ledFor(led);
  // Export must never leave out a front picture that is still loading.
  const waiting = hasFront && showFront && !cover;
  const busy = checking
    ? stage
    : waiting && !coverFailed
      ? "Fitting front cover…"
      : "";
  const ready = !!result && !busy && !waiting;
  const frontFailed = (
    <>
      <b>The front picture did not load.</b>
      <button onClick={() => toggleFront(false)}>Use a plain front</button>
      <button onClick={() => setRetries(retries + 1)}>Try again</button>
    </>
  );
  // Any change to the parts or the guide makes the last ZIP out of date, until
  // it is undone. The same settings always make the same parts.
  const downloaded =
    !!exported &&
    !!verified &&
    same(exported.selection, verified.selection) &&
    exported.picture === picture &&
    exported.instructions === instructions;
  // Nothing here is stored, so ask before leaving with work that is not saved.
  // A ZIP does not cover a change that is still being checked, or one in the
  // open crop dialog.
  const saved = downloaded && settled;
  const unsaved =
    (!!pending && (pending !== file || recropped)) ||
    (!saved && (!untouched || file !== sample));
  useBlocker({
    disabled: !unsaved,
    enableBeforeUnload: unsaved,
    shouldBlockFn: () =>
      !window.confirm(
        "Leave the editor? You have not downloaded this lamp, and your changes will be lost.",
      ),
  });
  return (
    <div
      className="app"
      style={{ "--lamp-color": led } as CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        if (
          e.dataTransfer.types.includes("Files") &&
          !pending &&
          !dialog.current?.open
        )
          setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!pending && !dialog.current?.open)
          receive(pickFrom(e.dataTransfer.files));
      }}
    >
      <header inert={full}>
        <Link to="/" className="flex items-center gap-3" title="Home">
          <Logo />
          <strong>Castshade</strong>
        </Link>
        <nav aria-label="Main">
          <Link to="/catalog" className="help">
            Catalog
          </Link>
          <button
            className="help"
            onClick={openGuide}
            aria-label="Assembly guide"
          >
            <BookOpen />
            Assembly guide
          </button>
        </nav>
      </header>
      <main>
        <h1 className="sr-only">Shadow lamp editor</h1>
        {inOrder([
          <aside key="settings" inert={full}>
            <section>
              <h2>
                <ImageIcon />
                Picture
              </h2>
              <button className="source" onClick={() => input.current?.click()}>
                <img src={missing ? undefined : file.url} alt="" />
                <span className="min-w-0 text-left">
                  <b className="block truncate">{file.name}</b>
                  <span className="mt-2 flex items-center gap-2 text-primary">
                    <Upload size={14} />
                    Replace image
                  </span>
                </span>
              </button>
              <div className="sourceActions">
                <button
                  className="sourceEdit"
                  onClick={() =>
                    receive(
                      readClipboard(),
                      "Copy an image first, then paste it here.",
                    )
                  }
                >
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
              <div className="titleBar">
                <h2>
                  <SlidersHorizontal />
                  Shadow
                </h2>{" "}
                <span className="history">
                  <button
                    title="Undo"
                    aria-label="Undo"
                    disabled={!history.steps[earlier]}
                    onClick={() => revisit(earlier)}
                  >
                    <Undo2 />
                  </button>
                  <button
                    title="Redo"
                    aria-label="Redo"
                    disabled={!history.steps[later]}
                    onClick={() => revisit(later)}
                  >
                    <Redo2 />
                  </button>
                  <button
                    title="Reset settings"
                    aria-label="Reset settings"
                    disabled={untouched && !remembers}
                    onClick={reset}
                  >
                    <RotateCcw />
                  </button>
                </span>
              </div>
              <Range
                label="Threshold"
                release={release}
                help={thresholdHelp(
                  mode,
                  inverse,
                  choice.removeBackground || prepared?.transparent,
                )}
                value={threshold}
                set={(threshold) => {
                  begin("threshold");
                  propose({ threshold });
                }}
                disabled={solid}
                description={
                  solid
                    ? "To use this, choose Contrast in Edit crop."
                    : undefined
                }
                unit="%"
                min={1}
                max={99}
              />
              <Range
                label="Image scale"
                release={release}
                value={crop.size}
                set={(size) => {
                  begin("scale");
                  propose({ crop: { ...crop, size } });
                }}
                unit="%"
                min={20}
                max={300}
              />
              <div className="row">
                <SettingLabel label="Invert shadow" />
                <Switch
                  aria-label="Invert shadow"
                  checked={inverse}
                  disabled={solid && !inverse}
                  onCheckedChange={(inverse) => {
                    begin();
                    propose({ inverse });
                  }}
                />
              </div>
              <Range
                label="Shadow width"
                release={release}
                description={`${checking ? "Finding the best LED position…" : result ? `Box depth ${(lid(shownHeight) + plate).toFixed(1)} mm.` : ""} The box hides ${(excludedWidth(heightMM) / 10).toFixed(1)} cm at the center.${limits.minDiameter > 32 ? ` This crop needs at least ${limits.minDiameter} cm.` : ""}`}
                value={diameter}
                set={(diameter) => {
                  begin("width");
                  propose({ diameter });
                }}
                unit=" cm"
                min={Math.min(limits.minDiameter, diameter)}
                max={maxDiameterCM}
              />
            </section>
            <section>
              <h2>
                <Sun />
                Light
              </h2>
              <div className="space-y-3">
                <div className="row">
                  Color{" "}
                  <output>
                    {led === fitted.color ? fitted.name : "Custom"}
                  </output>
                </div>
                <div className="swatches">
                  {leds.map(({ name, color: value }) => (
                    <button
                      key={name}
                      title={name}
                      aria-label={name + " LED"}
                      aria-pressed={led === value}
                      style={{ background: value }}
                      onClick={() => {
                        if (value !== led) pickLight(value);
                      }}
                    />
                  ))}
                  <label title="Custom LED color">
                    <input
                      // React has no event for closing the color picker.
                      ref={(el) => {
                        el?.addEventListener("change", release);
                        return () => el?.removeEventListener("change", release);
                      }}
                      onBlur={release}
                      aria-label="Custom LED color"
                      type="color"
                      value={led}
                      onChange={(e) => {
                        pickLight(e.target.value, "color");
                      }}
                    />
                  </label>
                </div>
              </div>
              <p className="settingHelp">
                {led !== fitted.color && `Closest real LED: ${fitted.name}. `}
                {fitted.part
                  ? `LED to buy: ${fitted.part}.`
                  : `The guide lists the size to look for${fitted.sold ? `. Shops call it ${fitted.sold}` : ""}.`}
              </p>
              {verified && !checking && (
                <p className="settingHelp">
                  {`The LED clips in on its own arm, in the ${corner} corner, where the picture is darkest. `}
                  {verified.exposed < 0.03
                    ? "Its shadow stays hidden."
                    : `About ${Math.round(verified.exposed * 100)}% of its thin shadow shows on the lit wall.`}
                </p>
              )}
              {hasFront && (
                <div className="row">
                  <SettingLabel label="Front picture" />
                  <Switch
                    aria-label="Front picture"
                    checked={showFront}
                    onCheckedChange={toggleFront}
                  />
                </div>
              )}
            </section>
            <div className="finish" ref={finish}>
              <div
                className={
                  "status" +
                  (busy
                    ? ""
                    : ready
                      ? error
                        ? ""
                        : " ready"
                      : error || waiting
                        ? " failed"
                        : "")
                }
                aria-live="polite"
              >
                {busy ? (
                  busy
                ) : result && waiting ? (
                  frontFailed
                ) : result ? (
                  <>
                    <CheckCircle2 size={17} />
                    <b>
                      {error
                        ? "Last valid design is ready"
                        : downloaded
                          ? "Downloaded"
                          : "Ready to download"}
                    </b>
                    {downloaded && !error ? (
                      <button onClick={openGuide}>See how to build it</button>
                    ) : (
                      <span title="Thin strips that hold loose pieces of the picture in place">
                        {bridges} support bridge{bridges !== 1 ? "s" : ""}
                      </span>
                    )}
                  </>
                ) : (
                  error || "Generating…"
                )}
              </div>
              <Button
                disabled={!ready}
                onClick={() => {
                  if (!result) return;
                  download(result, instructions);
                  setExported({
                    selection: verified!.selection,
                    picture,
                    instructions,
                  });
                }}
                className="h-11 w-full rounded-lg font-semibold"
              >
                <Download />
                Download STL files
              </Button>
            </div>
          </aside>,
          <Fragment key="messages">
            {/* Full view covers the status that says these things otherwise. */}
            {full && (
              <p role="status" className="sr-only">
                {busy}
              </p>
            )}
            {full && result && waiting && !busy && (
              <div role="alert" className="toast frontFailed">
                {frontFailed}
              </div>
            )}
            {pasteHint && (
              <div role="alert" className="toast">
                {pasteHint}
                <button aria-label="Dismiss" onClick={() => hint("")}>
                  <X size={18} />
                </button>
              </div>
            )}
          </Fragment>,
          <article key="preview" className={full ? "expanded" : ""}>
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
              title={full ? "Exit full view" : "Full view"}
              aria-label={full ? "Exit full view" : "Full view"}
              onClick={() => expand(!full)}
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
                  role="img"
                  aria-label={
                    verified && `Shadow of ${verified.selection.file.name}`
                  }
                  width={HD}
                  height={HD}
                  style={{ display: estimating ? "none" : "block" }}
                />
                {estimating && (
                  <canvas
                    ref={draft}
                    role="img"
                    aria-label="Estimated shadow"
                  />
                )}
                {(result || estimating) && (
                  <div className="cover" title="Front cover">
                    {glow && (
                      <img
                        className="glow"
                        alt=""
                        src={glow}
                        style={{ width: (100 * front.half) / outer + "%" }}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
            {model && (
              <div
                className="model"
                ref={view}
                tabIndex={0}
                role="application"
                aria-label="3D model. Drag or use the arrow keys to turn it."
              />
            )}
            {model && result && (
              <div className="boxDimensions">
                <span>Width × height × depth</span>
                {boxDimensions(shownHeight)}
                <span>Shown pale. Print in black.</span>
              </div>
            )}
            {model && gpu && (
              <p className="notice">Enable WebGL to inspect the mesh.</p>
            )}
            {(result || (estimating && !model)) && busy && !error && (
              // The status elements are the ones read aloud.
              <div className="validationNote beamStatus" aria-hidden="true">
                <i className="layerLoader">
                  <span />
                </i>
                <span>{busy}</span>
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
              <div role="status" className={error ? "notice" : "lampLoading"}>
                {!error && (
                  <i className="layerLoader" aria-hidden="true">
                    <span />
                  </i>
                )}
                {error || stage}
                {error && <button onClick={restart}>Try again</button>}
              </div>
            )}
            <div className="tools">
              <button
                aria-label="Zoom out"
                disabled={zoom <= 30}
                onClick={() => Z(Math.max(30, zoom - 10))}
              >
                <Minus />
              </button>
              <button title="Fit to view" onClick={() => Z(100)}>
                {zoom}%
              </button>
              <button
                aria-label="Zoom in"
                disabled={zoom >= 250}
                onClick={() => Z(Math.min(250, zoom + 10))}
              >
                <Plus />
              </button>
            </div>
            {!model && result && !checking && !waiting && (
              <button
                className="split inside png"
                onClick={() =>
                  exportPNG(
                    canvas.current!,
                    shownDiameter * 10,
                    led,
                    shownHeight,
                    corner,
                    picture?.openings,
                  )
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
                <span>{diameter} cm wide</span>
                {result && !checking && (
                  <span title="How much of your picture's shadow the simulated lamp reproduces, outside the hidden center">
                    {Math.round(overlap * 100)}% match
                  </span>
                )}
              </div>
            )}
          </article>,
        ])}
      </main>
      {dragging && (
        <div className="dropHint">Drop your picture to preview its shadow</div>
      )}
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
          preset={
            pending === sample
              ? { crop: design.crop, settings: preset }
              : undefined
          }
          diameter={diameter}
          initialHeight={heightMM}
          onCancel={cancelCrop}
          onEdit={setRecropped}
          memory={pending === file ? choice.memory : undefined}
          onApply={(selected, art, settings, memory) => {
            // Nothing was changed, so there is no new step and nothing to check.
            if (
              image &&
              pending === file &&
              (settled || !error) &&
              same(choice, {
                ...choice,
                ...settings,
                removeBackground: !!settings.removeBackground,
                crop: selected,
              })
            ) {
              // Kept in place: a new choice would be checked again.
              choice.memory = memory;
              return cancelCrop();
            }
            begin();
            propose({
              ...settings,
              removeBackground: !!settings.removeBackground,
              prepared: art,
              file: pending,
              image: sourceFor(art, settings),
              crop: selected,
              memory,
            });
            select(undefined);
            // The view starts over for a new picture only.
            if (pending === file) return;
            turn.current = undefined;
            M(false);
            P(false);
            setCutaway(false);
            Z(100);
            if (window.innerWidth <= 740) window.scrollTo(0, 0);
          }}
        />
      )}
      <dialog ref={dialog} className="guide" aria-labelledby="guide-title">
        <div className="titleBar">
          <h2 id="guide-title">Assembly guide</h2>
          <button
            className="ml-auto"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <AssemblyGuide text={instructions} />
        <h3>About the preview</h3>
        <p>
          The light passes through the four sides onto the wall that holds the
          box, and the front cover hides the center. The preview uses the beam
          curve of the LED for your color and estimates the soft edges from the
          size of its lens. Every color is shown equally bright, but real LEDs
          differ. Your LED, wall and room will change the result.
        </p>
        <p>
          The match compares your picture with the shadow of a perfect point of
          light. It counts the support bridges and the leg of the LED arm, and
          leaves out the hidden center. The app checks that every part is one
          closed solid, but this design has not been printed and tested yet.
        </p>
      </dialog>
    </div>
  );
}
