export type StudioChapter = {
  id: string;
  title: string;
  content: string;
};

export type StudioDraft = {
  title: string;
  subtitle: string;
  author: string;
  description: string;
  genre: string;
  language: string;
  rightsHolder: string;
  chapters: StudioChapter[];
};

const NUMBER_WORD = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)";
const CHAPTER_HEADING_PATTERN = new RegExp(
  `^(?:chapter|part|book)\\s+(?:[0-9]+|[ivxlcdm]+|${NUMBER_WORD}(?:[\\s-]+${NUMBER_WORD})*)\\b`,
  "i",
);
const STANDALONE_HEADING_PATTERN = /^(?:prologue|epilogue|introduction|preface|foreword|afterword|acknowledg(?:e)?ments?)$/i;

export function chapterHeading(title: string, index: number) {
  const cleanTitle = title.replace(/\s+/gu, " ").trim();
  if (!cleanTitle) return `Chapter ${index + 1}`;
  if (CHAPTER_HEADING_PATTERN.test(cleanTitle) || STANDALONE_HEADING_PATTERN.test(cleanTitle)) {
    return cleanTitle;
  }
  return `Chapter ${index + 1}: ${cleanTitle}`;
}

export function buildStudioManuscript(chapters: StudioChapter[]) {
  return chapters
    .map((chapter, index) => {
      const content = chapter.content.replace(/\r\n?/gu, "\n").trim();
      if (!content) return null;
      return `${chapterHeading(chapter.title, index)}\n\n${content}`;
    })
    .filter((part): part is string => Boolean(part))
    .join("\n\n\n");
}

export function countStudioWords(text: string) {
  const tokens = text.trim().split(/\s+/u).filter(Boolean);
  return tokens.filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

export function getStudioStats(chapters: StudioChapter[]) {
  const text = chapters
    .map((chapter) => chapter.content.trim())
    .filter(Boolean)
    .join("\n\n");
  const words = countStudioWords(text);
  return {
    words,
    characters: text.length,
    chapters: chapters.filter((chapter) => chapter.content.trim().length > 0).length,
    estimatedPages: words === 0 ? 0 : Math.max(1, Math.ceil(words / 250)),
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 200)),
  };
}

export function studioFileName(title: string) {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 60);
  return `${slug || "readit-book"}.txt`;
}

export function isRecognizedChapterHeading(title: string) {
  const cleanTitle = title.replace(/\s+/gu, " ").trim();
  return Boolean(cleanTitle)
    && (CHAPTER_HEADING_PATTERN.test(cleanTitle) || STANDALONE_HEADING_PATTERN.test(cleanTitle));
}
