import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  MAXIMUM_BOOK_PAGES,
  MAXIMUM_EXTRACTED_TEXT_BYTES,
} from "./uploadLimits";

export class BookFileParseError extends Error {
  status: number;
  cause?: unknown;

  constructor(message: string, status = 422, cause?: unknown) {
    super(message);
    this.name = "BookFileParseError";
    this.status = status;
    this.cause = cause;
  }
}

function splitIntoPages(text: string) {
  return text.match(/[\s\S]{1,20000}/gu)
    ?.map((page) => page.trim())
    .filter(Boolean) ?? [];
}

function hasSignature(bytes: Uint8Array, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

export async function parseBookFile(bytes: Uint8Array, fileFormat: string) {
  let pages: string[] = [];
  let warnings: string[] = [];

  try {
    if (fileFormat === "txt") {
      if (bytes.includes(0)) {
        throw new BookFileParseError("The text file contains binary data and cannot be parsed.");
      }
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "").trim();
      } catch {
        throw new BookFileParseError("The text file must contain valid UTF-8 text.");
      }
      pages = splitIntoPages(text);
    } else if (fileFormat === "pdf") {
      if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
        throw new BookFileParseError("The PDF signature is missing or invalid.");
      }
      const document = await getDocument({
        data: bytes,
        isEvalSupported: false,
        useSystemFonts: true,
      }).promise;
      if (document.numPages > MAXIMUM_BOOK_PAGES) {
        await document.destroy();
        throw new BookFileParseError(`The PDF has more than ${MAXIMUM_BOOK_PAGES} pages.`);
      }
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = content.items
          .filter((item) => "str" in item)
          .map((item) => "str" in item ? item.str : "")
          .join(" ")
          .trim();
        if (text) pages.push(...splitIntoPages(text));
      }
      await document.destroy();
    } else if (fileFormat === "docx") {
      if (!hasSignature(bytes, [0x50, 0x4b, 0x03, 0x04])) {
        throw new BookFileParseError("The DOCX file is not a valid Office document.");
      }
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      pages = splitIntoPages(result.value.trim());
      warnings = result.messages
        .filter((message) => message.type === "warning")
        .map((message) => message.message);
    } else {
      throw new BookFileParseError("This file format is not supported.", 415);
    }
  } catch (error) {
    if (error instanceof BookFileParseError) throw error;
    throw new BookFileParseError(
      "The file could not be read. Check the file format and try again.",
      422,
      error,
    );
  }

  if (pages.length === 0) {
    throw new BookFileParseError("No readable text was found in the file.");
  }
  if (pages.length > MAXIMUM_BOOK_PAGES) {
    throw new BookFileParseError(`The extracted text exceeds ${MAXIMUM_BOOK_PAGES} reader pages.`);
  }
  if (pages.reduce((total, page) => total + page.length, 0) > MAXIMUM_EXTRACTED_TEXT_BYTES) {
    throw new BookFileParseError("The extracted text exceeds the 1 MB publishing limit.");
  }

  return { pages, warnings };
}
