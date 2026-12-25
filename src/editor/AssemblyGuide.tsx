type Block = { kind: "p" | "ol" | "ul"; lines: string[] };
// Assembly.txt and this view share one text: "## " starts a section, "1. " and
// "- " are list items, and "Note: " or "Warning: " paragraphs stand out.
function sections(text: string) {
  const all: { title: string; blocks: Block[] }[] = [{ title: "", blocks: [] }];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    if (line.startsWith("## ")) {
      all.push({ title: line.slice(3), blocks: [] });
      continue;
    }
    const [, mark, body] = line.match(/^(\d+\. |- )?(.*)$/)!;
    const kind = !mark ? "p" : mark === "- " ? "ul" : "ol";
    const { blocks } = all[all.length - 1];
    const last = blocks[blocks.length - 1];
    if (kind !== "p" && last?.kind === kind) last.lines.push(body);
    else blocks.push({ kind, lines: [body] });
  }
  return all;
}
export function AssemblyGuide({ text }: { text: string }) {
  return sections(text).map(({ title, blocks }) => (
    <div key={title}>
      {title && <h3>{title}</h3>}
      {blocks.map(({ kind: List, lines }, i) => {
        // A note between two steps must not restart the numbering.
        const before = blocks
          .slice(0, i)
          .filter((b) => b.kind === "ol")
          .reduce((n, b) => n + b.lines.length, 0);
        return List === "p" ? (
          <p
            key={i}
            className={/^(Note|Warning): /.test(lines[0]) ? "callout" : ""}
          >
            {lines[0]}
          </p>
        ) : (
          <List key={i} {...(List === "ol" && { start: before + 1 })}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </List>
        );
      })}
    </div>
  ));
}
