// Carries a picture that was added on another page into the editor. It stands
// alone so that those pages do not load the editor's code.
let waiting: File | undefined;

export function give(file: File) {
  waiting = file;
}
export function take() {
  const file = waiting;
  waiting = undefined;
  return file;
}
// Why a file cannot be used, or nothing if it can.
export function pictureProblem(file: File) {
  if (!file.type.startsWith("image/") || !file.size)
    return "That file is not a picture. Try a PNG or JPEG.";
  if (file.size > 32 * 1024 * 1024)
    return "That picture is too large. Choose one up to 32 MB.";
}
// The first picture that can be used, or else a file to explain the refusal of.
export async function pickFrom(list?: ArrayLike<File> | null) {
  const files = Array.from(list ?? []);
  const usable = files.filter((f) => !pictureProblem(f));
  // With no other choice there is nothing to compare, so do not spend time.
  if (usable.length > 1)
    for (const file of usable) if (await opens(file)) return file;
  return (
    usable[0] ?? files.find((f) => f.type.startsWith("image/")) ?? files[0]
  );
}
// Whether the browser can show this picture. Some copied ones only claim to be.
export async function opens(file: File) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
