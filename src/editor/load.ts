// Every way into the editor waits here. A download can hang without ever
// failing, so it counts as failed after a while. A later try still uses the
// editor if it did arrive.
export async function loadEditor() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error("The editor is too slow")), 30000);
  });
  try {
    return await Promise.race([import("./EditorPage"), late]);
  } finally {
    clearTimeout(timer);
  }
}
