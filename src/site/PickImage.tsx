import { useRouter } from "@tanstack/react-router";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadEditor } from "../editor/load";
import { give, pickFrom, pictureProblem, take } from "../handoff";

// Starts a lamp from the visitor's own picture: choose it here, or drop or
// paste it anywhere on the page.
export function PickImage() {
  const router = useRouter();
  const loading = useRef(false);
  const gone = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const [opening, setOpening] = useState(false);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState("");
  async function open(files?: FileList | null) {
    if (!files?.length || loading.current) return;
    loading.current = true;
    const { pathname } = router.latestLocation;
    try {
      const file = (await pickFrom(files))!;
      const refused = pictureProblem(file);
      setProblem(refused ?? "");
      if (refused) return;
      setOpening(true);
      // The router reloads the page if this download fails, which would lose
      // the picture. Loading it here first keeps the visitor on this page.
      await loadEditor();
      // The visitor may have followed a link in the meantime.
      if (gone.current || router.latestLocation.pathname !== pathname) return;
      give(file);
      await router.navigate({ to: "/editor" });
      if (router.latestLocation.pathname !== "/editor") take();
    } catch {
      setProblem(
        "The editor did not load. Check your connection, then reload this page.",
      );
    } finally {
      loading.current = false;
      setOpening(false);
    }
  }
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  useEffect(() => {
    const isFile = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const dragover = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const dragleave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };
    const receive = (e: Event, data?: DataTransfer | null) => {
      setOver(false);
      if (!data?.files.length) return;
      e.preventDefault();
      open(data.files);
    };
    const drop = (e: DragEvent) => receive(e, e.dataTransfer);
    const paste = (e: ClipboardEvent) => receive(e, e.clipboardData);
    window.addEventListener("dragover", dragover);
    window.addEventListener("dragleave", dragleave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", dragover);
      window.removeEventListener("dragleave", dragleave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, []);
  return (
    <>
      <button
        className="button"
        disabled={opening}
        onClick={() => input.current?.click()}
      >
        Choose a picture
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*"
        onChange={(e) => {
          open(e.target.files);
          e.target.value = "";
        }}
      />
      {(problem || opening) && (
        <div role={problem ? "alert" : "status"} className="toast">
          {problem || "Opening the editor…"}
          {problem && (
            <button aria-label="Dismiss" onClick={() => setProblem("")}>
              <X aria-hidden size={18} />
            </button>
          )}
        </div>
      )}
      {over && <div className="dropHint">Drop your picture to start</div>}
    </>
  );
}
