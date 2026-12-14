/** Break text into lines no wider than `width`, at spaces and <br>. A colour goes on into the next line. */
export function cutLines(text: string, width: number, measure: (text: string) => number): string[] {
  return keepColours(text.split(/<br>/i).flatMap((paragraph) => {
    const out: string[] = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (line && measure(longer) > width) { out.push(line); line = word; } else line = longer;
    }
    return [...out, line];
  }));
}
/** Open the colours that a line leaves open again in the line after it. */
export function keepColours(lines: string[]): string[] {
  const open: string[] = [];
  return lines.map((line) => {
    const before = open.join("");
    for (const [tag] of line.matchAll(/<col=[^>]*>|<\/col>/gi)) if (tag.startsWith("</")) open.pop(); else open.push(tag);
    return before + line;
  });
}
