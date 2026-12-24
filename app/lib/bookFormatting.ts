export type FormattedBookPage = {
  chapterTitle: string | null;
  content: string;
};

type RawChapter = {
  title: string | null;
  paragraphs: string[];
};

const BASE_PAGE_LINES = 22;
const CHARS_PER_READER_LINE = 58;
const PARAGRAPH_GAP_LINES = 0.35;
const MAX_READER_PAGES = 500;
const MAX_PARAGRAPH_CHARACTERS = 600;

const NUMBER_WORD = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)";
const CHAPTER_HEADING_PATTERN = new RegExp(
  `^(chapter|part|book)\\s+([0-9]+|[ivxlcdm]+|${NUMBER_WORD}(?:[\\s-]+${NUMBER_WORD})*)\\b(?:\\s*[:.\\-–—]\\s*|\\s+)?(.*)$`,
  "i",
);
const STANDALONE_HEADING_PATTERN = /^(prologue|epilogue|introduction|preface|foreword|afterword|acknowledg(?:e)?ments?)$/i;
const SMALL_TITLE_WORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "but",
  "by",
  "for",
  "from",
  "in",
  "nor",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

function normalizeLine(line: string) {
  return line
    .replace(/\u00a0/gu, " ")
    .replace(/[\u200B-\u200D\uFEFF]/gu, "")
    .replace(/[ \t]+/gu, " ")
    .trim();
}

function joinWrappedLines(lines: string[]) {
  let result = "";
  for (const line of lines) {
    if (!result) {
      result = line;
    } else if (/[A-Za-z]-$/u.test(result) && /^[a-z]/u.test(line)) {
      result = result.slice(0, -1) + line;
    } else {
      result += ` ${line}`;
    }
  }
  return result.trim();
}

function splitSentences(text: string) {
  const matches = text.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/gu);
  const sentences = (matches ?? [text])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  return sentences.length > 0 ? sentences : [text];
}

function titleCaseHeading(text: string) {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return text;
  const uppercaseCount = letters.filter((letter) => letter === letter.toUpperCase()).length;
  if (uppercaseCount / letters.length < 0.75) return text;

  const words = text.toLowerCase().split(/\s+/u).filter(Boolean);
  return words
    .map((word, index) => {
      if (index > 0 && index < words.length - 1 && SMALL_TITLE_WORDS.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function formatHeadingWord(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function formatChapterHeading(line: string) {
  const trimmed = normalizeLine(line);
  if (!trimmed || trimmed.length > 90) return null;

  if (STANDALONE_HEADING_PATTERN.test(trimmed)) {
    return titleCaseHeading(trimmed);
  }

  const match = trimmed.match(CHAPTER_HEADING_PATTERN);
  if (!match) return null;

  const kind = formatHeadingWord(match[1]);
  const rawNumber = match[2].trim();
  const number = /^[0-9]+$/u.test(rawNumber)
    ? rawNumber
    : /^[ivxlcdm]+$/iu.test(rawNumber)
      ? rawNumber.toUpperCase()
      : formatHeadingWord(rawNumber);
  const rest = match[3].trim();
  if (!rest) return `${kind} ${number}`;

  const hasTitleSeparator = /^(?:chapter|part|book)\s+\S+\s*[:.\-–—]/iu.test(trimmed);
  const looksLikeProseLine = /\p{Ll}/u.test(trimmed)
    && /[.!?…]["'”’)\]]*$/u.test(rest)
    && !hasTitleSeparator;
  if (looksLikeProseLine) return null;

  return `${kind} ${number}: ${titleCaseHeading(rest)}`;
}

function splitParagraphForFormatting(paragraph: string) {
  if (paragraph.length <= MAX_PARAGRAPH_CHARACTERS) return [paragraph];

  const sentences = splitSentences(paragraph);
  const paragraphs: string[] = [];
  let current = "";
  let currentLimit = Math.min(360, MAX_PARAGRAPH_CHARACTERS);

  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= currentLimit) {
      current += ` ${sentence}`;
    } else {
      paragraphs.push(current);
      current = sentence;
      currentLimit = Math.min(420, MAX_PARAGRAPH_CHARACTERS);
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs.length > 0 ? paragraphs : [paragraph];
}

function buildChapters(rawText: string): RawChapter[] {
  const normalized = rawText
    .replace(/\r\n?/gu, "\n")
    .replace(/\u00a0/gu, " ")
    .replace(/[\u200B-\u200D\uFEFF]/gu, "");
  const chapters: RawChapter[] = [];
  let currentTitle: string | null = null;
  let currentParagraphs: string[] = [];
  let pendingLines: string[] = [];

  const flushParagraph = () => {
    const lines = pendingLines.map(normalizeLine).filter(Boolean);
    pendingLines = [];
    if (lines.length === 0) return;
    const paragraph = joinWrappedLines(lines);
    if (!paragraph) return;
    currentParagraphs.push(...splitParagraphForFormatting(paragraph));
  };

  const flushChapter = (titleOverride?: string | null) => {
    flushParagraph();
    if (currentParagraphs.length === 0) return;
    chapters.push({
      title: titleOverride === undefined ? currentTitle : titleOverride,
      paragraphs: currentParagraphs,
    });
    currentParagraphs = [];
  };

  for (const rawLine of normalized.split("\n")) {
    const line = normalizeLine(rawLine);
    if (!line) {
      flushParagraph();
      continue;
    }

    const heading = formatChapterHeading(line);
    if (heading) {
      flushParagraph();
      flushChapter(currentTitle === null ? "Opening" : currentTitle);
      currentTitle = heading;
      continue;
    }

    pendingLines.push(line);
  }

  flushChapter();
  return chapters;
}

function splitOversizedText(text: string, maximumLength: number) {
  if (text.length <= maximumLength) return [text];

  const sentences = splitSentences(text);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > maximumLength) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      let wordChunk = "";
      for (const word of sentence.split(/\s+/u).filter(Boolean)) {
        if (!wordChunk) {
          wordChunk = word;
        } else if (wordChunk.length + 1 + word.length <= maximumLength) {
          wordChunk += ` ${word}`;
        } else {
          chunks.push(wordChunk);
          wordChunk = word;
        }
      }
      if (wordChunk) chunks.push(wordChunk);
    } else if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maximumLength) {
      current += ` ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [text];
}

function estimateParagraphLines(paragraph: string) {
  return Math.max(1, Math.ceil(paragraph.length / CHARS_PER_READER_LINE));
}

function packChapterPieces(chapter: RawChapter, pieces: string[], targetLines: number) {
  const pages: FormattedBookPage[] = [];
  let current = "";
  let currentLines = 0;

  const flushPage = () => {
    if (current.trim()) {
      pages.push({ chapterTitle: chapter.title, content: current.trim() });
    }
    current = "";
    currentLines = 0;
  };

  for (const piece of pieces) {
    const pieceLines = estimateParagraphLines(piece);
    if (!current) {
      current = piece;
      currentLines = pieceLines;
    } else if (currentLines + PARAGRAPH_GAP_LINES + pieceLines <= targetLines) {
      current += `\n\n${piece}`;
      currentLines += PARAGRAPH_GAP_LINES + pieceLines;
    } else {
      flushPage();
      current = piece;
      currentLines = pieceLines;
    }
  }
  flushPage();
  return pages;
}

function paginateChapter(chapter: RawChapter, targetLines: number, maximumCharacters: number) {
  const pieces = chapter.paragraphs.flatMap((paragraph) => splitOversizedText(paragraph, maximumCharacters));
  if (pieces.length === 0) return [];

  const initialPages = packChapterPieces(chapter, pieces, targetLines);
  if (initialPages.length <= 1) return initialPages;

  // Repack with a tighter target so the last page of a chapter is not nearly empty.
  const targetPageCount = initialPages.length;
  const totalContentLines = pieces.reduce((total, piece) => total + estimateParagraphLines(piece), 0);
  const totalGapLines = Math.max(0, pieces.length - targetPageCount) * PARAGRAPH_GAP_LINES;
  const averageTarget = (totalContentLines + totalGapLines) / targetPageCount;
  const largestPieceLines = pieces.reduce(
    (largest, piece) => Math.max(largest, estimateParagraphLines(piece)),
    1,
  );

  let low = Math.max(largestPieceLines, 1);
  let high = targetLines;
  let bestPages = initialPages;
  if (averageTarget < high) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const candidateTarget = (low + high) / 2;
      const candidatePages = packChapterPieces(chapter, pieces, candidateTarget);
      if (candidatePages.length <= targetPageCount) {
        bestPages = candidatePages;
        high = candidateTarget;
      } else {
        low = candidateTarget;
      }
    }
  }
  return bestPages;
}

function paginateChapters(chapters: RawChapter[], targetLines: number) {
  const maximumCharacters = Math.max(900, Math.round(targetLines * CHARS_PER_READER_LINE * 1.05));
  return chapters.flatMap((chapter) => paginateChapter(chapter, targetLines, maximumCharacters));
}

function paginateBookChapters(chapters: RawChapter[]) {
  const totalLines = chapters.reduce(
    (total, chapter) => total
      + chapter.paragraphs.reduce(
        (sum, paragraph) => sum + estimateParagraphLines(paragraph) + PARAGRAPH_GAP_LINES,
        0,
      ),
    0,
  );
  if (chapters.length === 0 || totalLines === 0) return [];

  // Larger books get denser pages so they stay within the 500-page limit.
  let targetLines = Math.max(BASE_PAGE_LINES, Math.ceil(totalLines / (MAX_READER_PAGES - 30)));
  let pages = paginateChapters(chapters, targetLines);
  let attempts = 0;
  while (pages.length > MAX_READER_PAGES && attempts < 8) {
    targetLines = Math.ceil(targetLines * 1.25);
    pages = paginateChapters(chapters, targetLines);
    attempts += 1;
  }
  return pages;
}

export function formatBookText(rawText: string) {
  return paginateBookChapters(buildChapters(rawText));
}

export function formatStructuredBookChapters(input: Array<{ title: string; content: string }>) {
  const chapters: RawChapter[] = [];
  for (const [index, item] of input.entries()) {
    const title = item.title.trim() || `Chapter ${index + 1}`;
    const normalized = normalizeReaderText(item.content);
    const paragraphs = normalized
      .split("\n\n")
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .flatMap((paragraph) => splitParagraphForFormatting(paragraph));
    if (paragraphs.length === 0) continue;
    chapters.push({ title, paragraphs });
  }
  return paginateBookChapters(chapters);
}

export function normalizeReaderText(rawText: string) {
  const normalized = rawText
    .replace(/\r\n?/gu, "\n")
    .replace(/\u00a0/gu, " ")
    .replace(/[\u200B-\u200D\uFEFF]/gu, "");
  const paragraphs: string[] = [];
  let block: string[] = [];

  const flush = () => {
    const lines = block.map(normalizeLine).filter(Boolean);
    block = [];
    if (lines.length > 0) paragraphs.push(joinWrappedLines(lines));
  };

  for (const line of normalized.split("\n")) {
    if (line.trim()) {
      block.push(line);
    } else {
      flush();
    }
  }
  flush();
  return paragraphs.join("\n\n");
}
