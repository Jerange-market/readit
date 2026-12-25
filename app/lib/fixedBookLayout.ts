export type FixedTextPage = {
  text: string;
  start: number;
  end: number;
  leadingWhitespace: string;
  trailingWhitespace: string;
  continuation: boolean;
};

export type FixedTextLayoutOptions = {
  maxWidth: number;
  maxHeight: number;
  lineHeight: number;
  paragraphGap?: number;
  fontSize: number;
  serif?: boolean;
};

type MeasuredLine = {
  start: number;
  end: number;
  paragraphBreak: boolean;
};

function fontFamily(serif: boolean) {
  return serif
    ? 'Georgia, Cambria, "Times New Roman", Times, serif'
    : 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
}

function createMeasureContext(options: FixedTextLayoutOptions) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.font = `${options.fontSize}px ${fontFamily(Boolean(options.serif))}`;
  return context;
}

function splitLongToken(
  context: CanvasRenderingContext2D,
  token: string,
  tokenStart: number,
  maxWidth: number,
) {
  const pieces: Array<{ text: string; start: number; end: number }> = [];
  let current = "";
  let currentStart = tokenStart;

  for (let index = 0; index < token.length; index += 1) {
    const character = token[index];
    const candidate = current + character;
    if (current && context.measureText(candidate).width > maxWidth) {
      pieces.push({ text: current, start: currentStart, end: tokenStart + index });
      current = character;
      currentStart = tokenStart + index;
    } else {
      current = candidate;
    }
  }
  if (current) {
    pieces.push({ text: current, start: currentStart, end: tokenStart + token.length });
  }
  return pieces;
}

function measureLines(text: string, options: FixedTextLayoutOptions): MeasuredLine[] {
  const context = createMeasureContext(options);
  const maxWidth = Math.max(80, options.maxWidth);
  const lines: MeasuredLine[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let paragraphEnd = cursor;
    while (paragraphEnd < text.length && !(text[paragraphEnd] === "\n" && text[paragraphEnd + 1] === "\n")) {
      paragraphEnd += 1;
    }
    const paragraph = text.slice(cursor, paragraphEnd);
    const paragraphBreakBefore = lines.length > 0 && Boolean(paragraph.trim());
    let firstLineOfParagraph = true;

    if (paragraph.trim()) {
      const rawLines = paragraph.split("\n");
      let rawOffset = cursor;

      for (const rawLine of rawLines) {
        let lineStart = rawOffset;
        let lineText = "";
        const tokens = rawLine.match(/\S+|\s+/gu) ?? [];
        const pushLine = (end: number) => {
          if (end <= lineStart) return;
          lines.push({
            start: lineStart,
            end,
            paragraphBreak: paragraphBreakBefore && firstLineOfParagraph,
          });
          firstLineOfParagraph = false;
        };

        for (const token of tokens) {
          const tokenStart = rawOffset;
          const tokenEnd = rawOffset + token.length;
          if (context && context.measureText(token).width > maxWidth && !/\s/u.test(token)) {
            if (lineText.trim()) {
              pushLine(tokenStart);
              lineStart = tokenStart;
            }
            const pieces = splitLongToken(context, token, tokenStart, maxWidth);
            for (let index = 0; index < pieces.length - 1; index += 1) {
              lines.push({
                start: pieces[index].start,
                end: pieces[index].end,
                paragraphBreak: paragraphBreakBefore && firstLineOfParagraph,
              });
              firstLineOfParagraph = false;
            }
            const lastPiece = pieces[pieces.length - 1];
            lineStart = lastPiece?.start ?? tokenStart;
            lineText = lastPiece?.text ?? "";
          } else {
            const candidate = lineText + token;
            const candidateTrimmed = candidate.trimEnd();
            if (context && lineText.trim() && context.measureText(candidateTrimmed).width > maxWidth) {
              pushLine(tokenStart);
              lineStart = tokenStart;
              lineText = token.trimStart();
            } else if (!context && lineText.trim() && lineText.length + token.length > maxWidth / (options.fontSize * 0.55)) {
              pushLine(tokenStart);
              lineStart = tokenStart;
              lineText = token.trimStart();
            } else {
              lineText = candidate;
            }
          }
          rawOffset = tokenEnd;
        }

        pushLine(rawOffset);
        rawOffset += 1;
      }
    }

    cursor = paragraphEnd < text.length ? paragraphEnd + 2 : text.length;
  }

  return lines;
}

export function paginateFixedText(
  text: string,
  options: FixedTextLayoutOptions,
): FixedTextPage[] {
  if (!text.trim()) return [];
  const lines = measureLines(text, options);
  if (lines.length === 0) return [];

  const lineHeight = Math.max(16, options.lineHeight);
  const paragraphGap = options.paragraphGap ?? 0;
  const maxHeight = Math.max(lineHeight * 3, options.maxHeight - lineHeight * 0.5);
  const pages: FixedTextPage[] = [];
  let pageStart = lines[0].start;
  let pageEnd = lines[0].end;
  let usedHeight = lineHeight;
  let pageHasContent = false;

  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    const gap = line.paragraphBreak ? paragraphGap : 0;
    if (pageHasContent && usedHeight + gap + lineHeight > maxHeight) {
      pages.push({
        start: pageStart,
        end: pageEnd,
        text: text.slice(pageStart, pageEnd).replace(/^\s+|\s+$/gu, ""),
        leadingWhitespace: text.slice(pageStart).match(/^\s*/u)?.[0] ?? "",
        trailingWhitespace: text.slice(0, pageEnd).match(/\s*$/u)?.[0] ?? "",
        continuation: pages.length > 0,
      });
      pageStart = line.start;
      pageEnd = line.end;
      usedHeight = lineHeight;
      pageHasContent = Boolean(text.slice(pageStart, pageEnd).trim());
      continue;
    }
    usedHeight += gap + lineHeight;
    pageEnd = line.end;
    pageHasContent = pageHasContent || Boolean(text.slice(line.start, line.end).trim());
  }

  if (pageHasContent) {
    pages.push({
      start: pageStart,
      end: pageEnd,
      text: text.slice(pageStart, pageEnd).replace(/^\s+|\s+$/gu, ""),
      leadingWhitespace: text.slice(pageStart).match(/^\s*/u)?.[0] ?? "",
      trailingWhitespace: text.slice(0, pageEnd).match(/\s*$/u)?.[0] ?? "",
      continuation: pages.length > 0,
    });
  }
  return pages;
}

export type FixedBookChapter = {
  id: string;
  title: string;
  text: string;
  sourcePageIds: Array<{ start: number; end: number; id: string }>;
};

export type FixedBookPage = {
  chapterId: string;
  chapterTitle: string;
  text: string;
  continuation: boolean;
  sourcePageId: string | null;
};

export function paginateFixedBook(
  chapters: FixedBookChapter[],
  options: FixedTextLayoutOptions,
): FixedBookPage[] {
  const result: FixedBookPage[] = [];
  for (const chapter of chapters) {
    if (!chapter.text.trim()) continue;
    const pages = paginateFixedText(chapter.text, options);
    for (const page of pages) {
      const source = chapter.sourcePageIds.find((entry) => page.start >= entry.start && page.start < entry.end)
        ?? chapter.sourcePageIds[chapter.sourcePageIds.length - 1];
      result.push({
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        text: page.text,
        continuation: page.continuation,
        sourcePageId: source?.id ?? null,
      });
    }
  }
  return result;
}
