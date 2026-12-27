// Keep internal triangle coordinates and third-party exceptions out of the UI.
export function projectionIssue(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  if (
    text.startsWith("No contrast") ||
    text.startsWith("No matching silhouette")
  )
    return "No visible shadow at these settings. Change the scale, crop or threshold.";
  if (text.startsWith("Too many disconnected"))
    return "Too many separate details. Try a simpler crop or adjust the threshold.";
  if (text.startsWith("No openings"))
    return "These settings would block the light. Adjust the scale or threshold.";
  return "These settings could not produce a valid box. Try a different image scale or shadow width.";
}
