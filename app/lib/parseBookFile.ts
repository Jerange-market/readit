import mammoth from "mammoth";
// Load the worker on the main thread so the server bundle does not try to resolve a relative worker file.
import * as pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import { formatBookText } from "./bookFormatting";
import {
  MAXIMUM_BOOK_PAGES,
  MAXIMUM_EXTRACTED_TEXT_BYTES,
} from "./uploadLimits";

const mainThreadWorkerMessageHandler = (pdfjsWorker as { WorkerMessageHandler?: unknown }).WorkerMessageHandler;
if (mainThreadWorkerMessageHandler) {
  // Replace any cached worker-loader failure left by dev-server hot reloads.
  Object.defineProperty(PDFWorker, "_setupFakeWorkerGlobal", {
    value: Promise.resolve(mainThreadWorkerMessageHandler),
    configurable: true,
    writable: false,
  });
}

export class BookFileParseError extends Error {
  status: number;
  code: string;
  cause?: unknown;

  constructor(
    message: string,
    options: { status?: number; code?: string; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "BookFileParseError";
    this.status = options.status ?? 422;
    this.code = options.code ?? "BOOK_PARSE_FAILED";
    this.cause = options.cause;
  }
}

type PdfTextLine = {
  y: number | null;
  height: number;
  text: string;
};

function extractPdfPageText(items: unknown[]) {
  const lines: PdfTextLine[] = [];
  let currentText = "";
  let currentY: number | null = null;
  let currentHeight = 10;

  const flushLine = () => {
    const text = currentText.replace(/\s+/gu, " ").trim();
    if (text) lines.push({ y: currentY, height: currentHeight, text });
    currentText = "";
    currentY = null;
    currentHeight = 10;
  };

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem)) continue;
    const item = rawItem as {
      str?: unknown;
      transform?: unknown;
      height?: unknown;
      hasEOL?: unknown;
    };
    if (typeof item.str !== "string") continue;

    const transform = Array.isArray(item.transform) ? item.transform : null;
    const y = transform && typeof transform[5] === "number" ? transform[5] : null;
    const transformHeight = transform && typeof transform[3] === "number"
      ? Math.abs(transform[3])
      : 0;
    const itemHeight = transformHeight
      || (typeof item.height === "number" ? Math.abs(item.height) : 0)
      || 10;
    const text = item.str;

    if (!text.trim()) {
      if (item.hasEOL === true) flushLine();
      continue;
    }

    if (
      currentText
      && currentY !== null
      && y !== null
      && Math.abs(y - currentY) > Math.max(2, Math.min(currentHeight, itemHeight) * 0.5)
    ) {
      flushLine();
    }

    if (!currentText) {
      currentText = text;
      currentY = y;
      currentHeight = itemHeight;
    } else {
      if (!/\s$/u.test(currentText) && !/^\s/u.test(text)) currentText += " ";
      currentText += text;
    }

    if (item.hasEOL === true) flushLine();
  }
  flushLine();

  let output = "";
  let previousLine: PdfTextLine | null = null;
  for (const line of lines) {
    if (!output) {
      output = line.text;
    } else {
      const verticalGap = previousLine && previousLine.y !== null && line.y !== null
        ? Math.abs(previousLine.y - line.y)
        : 0;
      const typicalHeight = Math.max(1, previousLine?.height ?? line.height ?? 10);
      output += verticalGap > typicalHeight * 1.85 ? "\n\n" : "\n";
      output += line.text;
    }
    previousLine = line;
  }
  return output;
}

function hasSignature(bytes: Uint8Array, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

function getParserErrorDetails(error: unknown) {
  if (!error || typeof error !== "object") {
    return { name: "Error", code: "", message: "" };
  }
  const parserError = error as { name?: unknown; code?: unknown; message?: unknown };
  const name = typeof parserError.name === "string" && parserError.name
    ? parserError.name
    : "Error";
  const code = typeof parserError.code === "string" || typeof parserError.code === "number"
    ? String(parserError.code)
    : "";
  const message = typeof parserError.message === "string" ? parserError.message : "";
  return { name, code, message };
}

export async function parseBookFile(bytes: Uint8Array, fileFormat: string) {
  let rawText = "";
  let warnings: string[] = [];

  try {
    if (fileFormat === "txt") {
      if (bytes.includes(0)) {
        throw new BookFileParseError("The text file contains binary data and cannot be parsed.", {
          code: "TXT_BINARY",
        });
      }
      try {
        rawText = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "").trim();
      } catch (error) {
        throw new BookFileParseError("The text file must contain valid UTF-8 text.", {
          code: "TXT_ENCODING",
          cause: error,
        });
      }
    } else if (fileFormat === "pdf") {
      if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
        throw new BookFileParseError("The PDF signature is missing or invalid.", {
          code: "PDF_SIGNATURE",
        });
      }
      const document = await getDocument({
        data: bytes,
        isEvalSupported: false,
        useSystemFonts: true,
      }).promise;
      try {
        if (document.numPages > MAXIMUM_BOOK_PAGES) {
          throw new BookFileParseError(`The PDF has more than ${MAXIMUM_BOOK_PAGES} pages.`, {
            code: "PDF_TOO_MANY_PAGES",
          });
        }
        const extractedPages: string[] = [];
        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const content = await page.getTextContent();
          const text = extractPdfPageText(content.items).trim();
          if (text) extractedPages.push(text);
        }
        rawText = extractedPages.join("\n\n");
      } finally {
        await document.destroy();
      }
    } else if (fileFormat === "docx") {
      if (!hasSignature(bytes, [0x50, 0x4b, 0x03, 0x04])) {
        throw new BookFileParseError("The DOCX file is not a valid Office document.", {
          code: "DOCX_SIGNATURE",
        });
      }
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      rawText = result.value.trim();
      warnings = result.messages
        .filter((message) => message.type === "warning")
        .map((message) => message.message);
    } else {
      throw new BookFileParseError("This file format is not supported.", {
        status: 415,
        code: "UNSUPPORTED_FORMAT",
      });
    }
  } catch (error) {
    if (error instanceof BookFileParseError) throw error;

    const parserError = getParserErrorDetails(error);
    const parserCode = parserError.code
      ? `${parserError.name} (${parserError.code})`
      : parserError.message
        ? `${parserError.name}: ${parserError.message.replace(/\s+/gu, " ").slice(0, 100)}`
        : parserError.name;

    if (parserError.name === "PasswordException") {
      throw new BookFileParseError("This PDF is password-protected.", {
        code: "PDF_PASSWORD",
        cause: error,
      });
    }
    if (parserError.name === "InvalidPDFException") {
      throw new BookFileParseError("This PDF is damaged or invalid.", {
        code: "PDF_INVALID",
        cause: error,
      });
    }

    throw new BookFileParseError("The file could not be read.", {
      code: parserCode,
      cause: error,
    });
  }

  const formattedPages = formatBookText(rawText);
  const pages = formattedPages.map((page) => page.content);
  if (pages.length === 0) {
    throw new BookFileParseError("No readable text was found in the file.", {
      code: "EMPTY_TEXT",
    });
  }
  if (pages.length > MAXIMUM_BOOK_PAGES) {
    throw new BookFileParseError(`The extracted text exceeds ${MAXIMUM_BOOK_PAGES} reader pages.`, {
      code: "TEXT_TOO_MANY_PAGES",
    });
  }
  if (pages.reduce((total, page) => total + page.length, 0) > MAXIMUM_EXTRACTED_TEXT_BYTES) {
    throw new BookFileParseError("The extracted text exceeds the 1 MB publishing limit.", {
      code: "TEXT_TOO_LONG",
    });
  }

  return { pages, formattedPages, warnings };
}
