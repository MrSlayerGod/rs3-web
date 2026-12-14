import type { FontMetrics } from "./fontMetrics.ts";

type BitmapFont = Extract<FontMetrics, { kind: "bitmap" }>;

/** The characters 128-159 of the fonts; what they do not have is written as a question mark. */
const SPECIAL = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ", UNKNOWN = 63;
export function glyphOf({ glyphs }: BitmapFont, ch: string) {
  const code = ch.charCodeAt(0), special = SPECIAL.indexOf(ch);
  return glyphs[special >= 0 ? 128 + special : code < 256 ? code : UNKNOWN];
}
/** How far a character of a bitmap font moves what comes after it. */
export function advanceOf(font: BitmapFont, ch: string) {
  const width = glyphOf(font, ch).width || (ch === " " || ch === "\u00a0" ? font.median / 3 : 0);
  return width / (font.scale || 1);
}

/** Text in one colour, or a small picture; `strike` is the colour of a line through it. */
export type Run = { text: string; colour: number; icon?: number; strike?: number };
/** A line as it is written, split where its tags change something; tags that do not are left out. */
export function runsOf(line: string, colour: number): Run[] {
  const runs: Run[] = [], colours = [colour];
  let strike: number | undefined;
  const write = (text: string) => { runs.push({ text, colour: colours.at(-1)!, ...(strike !== undefined && { strike }) }); };
  for (const part of line.split(/(<[^>]*>)/)) {
    const start = /^<col=([0-9a-f]{1,6})>$/i.exec(part);
    if (start) colours.push(parseInt(start[1], 16));
    else if (/^<\/col>$/i.test(part)) { if (colours.length > 1) colours.pop(); }
    else if (/^<str(=[0-9a-f]{1,6})?>$/i.test(part)) strike = parseInt(part.slice(5), 16) || colours.at(-1)!;
    else if (/^<\/str>$/i.test(part)) strike = undefined;
    else if (/^<lt>$/i.test(part)) write("<");
    else if (/^<gt>$/i.test(part)) write(">");
    else if (/^<img=\d+>$/i.test(part)) runs.push({ text: "", colour, icon: parseInt(part.slice(5), 10) });
    else if (/^<nbsp>$/i.test(part)) write("\u00a0");
    else if (part && !part.startsWith("<")) write(part);
  }
  return runs;
}

/** How wide a line is, with its tags: `plainWidth` measures text without any, `iconWidth` a small picture. */
export const lineWidth = (line: string, plainWidth: (text: string) => number, iconWidth: (icon: number) => number) =>
  runsOf(line, 0).reduce((sum, { text, icon }) => sum + (icon === undefined ? plainWidth(text) : iconWidth(icon)), 0);
/** The width of text without tags in a bitmap font. */
export const plainWidthIn = (font: BitmapFont) => (text: string) => [...text].reduce((sum, ch) => sum + advanceOf(font, ch), 0);
