import { createClient } from "@supabase/supabase-js";
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const maximumFileSize = 1024 * 1024;
const maximumPages = 500;

function splitIntoPages(text: string) {
  return text.match(/[\s\S]{1,20000}/gu)
    ?.map((page) => page.trim())
    .filter(Boolean) ?? [];
}

function hasSignature(bytes: Uint8Array, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

async function readBoundedBody(request: Request, maximumBytes: number) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_000) {
    return Response.json({ error: "The parsing request is too large." }, { status: 413 });
  }

  const accessToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!accessToken) {
    return Response.json({ error: "Sign in with a moderator account to parse uploads." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Upload parser is missing Supabase environment configuration.");
    return Response.json({ error: "Upload parsing is not configured." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return Response.json({ error: "Your session is invalid. Sign in again." }, { status: 401 });
  }

  const { data: isModerator, error: moderatorError } = await supabase.rpc("is_readit_moderator");
  if (moderatorError) {
    console.error("Could not verify upload parser moderator access:", moderatorError.message);
    return Response.json({ error: "Could not verify moderator access." }, { status: 500 });
  }
  if (!isModerator) {
    return Response.json({ error: "Only moderators can parse submitted files." }, { status: 403 });
  }

  let requestBody: { upload_id?: unknown };
  try {
    const body = await readBoundedBody(request, 4_000);
    if (!body) {
      return Response.json({ error: "The parsing request is too large." }, { status: 413 });
    }
    requestBody = JSON.parse(new TextDecoder().decode(body)) as { upload_id?: unknown };
  } catch {
    return Response.json({ error: "The parsing request did not contain a valid upload ID." }, { status: 400 });
  }

  const uploadId = requestBody.upload_id;
  if (typeof uploadId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uploadId)) {
    return Response.json({ error: "Choose a valid submitted file to parse." }, { status: 400 });
  }

  const { data: upload, error: uploadError } = await supabase
    .from("uploads")
    .select("file_path, file_format, scan_status")
    .eq("id", uploadId)
    .maybeSingle();
  if (uploadError) {
    console.error("Could not load upload for parsing:", uploadError.message);
    return Response.json({ error: "Could not verify the submitted file." }, { status: 500 });
  }
  if (!upload) {
    return Response.json({ error: "This submission could not be found." }, { status: 404 });
  }
  if (upload.scan_status !== "clean") {
    return Response.json({ error: "This file is quarantined and cannot be parsed until it passes a malware scan." }, { status: 409 });
  }

  const { data: file, error: fileError } = await supabase.storage
    .from("book-uploads")
    .download(upload.file_path);
  if (fileError) {
    console.error("Could not download a clean upload for parsing:", fileError.message);
    return Response.json({ error: "Could not retrieve the submitted file." }, { status: 500 });
  }
  if (file.size === 0 || file.size > maximumFileSize) {
    return Response.json({ error: "The file must be between 1 byte and 1 MB." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileFormat = upload.file_format;
  let pages: string[];
  let warnings: string[] = [];

  try {
    if (fileFormat === "txt") {
      if (bytes.includes(0)) {
        return Response.json({ error: "The text file contains binary data and cannot be parsed." }, { status: 422 });
      }
      pages = splitIntoPages(new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "").trim());
    } else if (fileFormat === "pdf") {
      if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes("%PDF-")) {
        return Response.json({ error: "The PDF signature is missing or invalid." }, { status: 422 });
      }
      const document = await getDocument({
        data: bytes,
        isEvalSupported: false,
        useSystemFonts: true,
      }).promise;
      if (document.numPages > maximumPages) {
        await document.destroy();
        return Response.json({ error: `The PDF has more than ${maximumPages} pages.` }, { status: 422 });
      }
      pages = [];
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
        return Response.json({ error: "The DOCX file is not a valid Office document." }, { status: 422 });
      }
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      pages = splitIntoPages(result.value.trim());
      warnings = result.messages
        .filter((message) => message.type === "warning")
        .map((message) => message.message);
    } else {
      return Response.json({ error: "This file format is not supported." }, { status: 415 });
    }
  } catch (error) {
    console.error("Could not parse a moderator-reviewed upload:", error);
    return Response.json({ error: "The file could not be read. Check the file format and try again." }, { status: 422 });
  }

  if (pages.length === 0) {
    return Response.json({ error: "No readable text was found in the file." }, { status: 422 });
  }
  if (pages.length > maximumPages) {
    return Response.json({ error: `The extracted text exceeds ${maximumPages} reader pages.` }, { status: 422 });
  }
  if (pages.reduce((total, page) => total + page.length, 0) > maximumFileSize) {
    return Response.json({ error: "The extracted text exceeds the 1 MB review limit." }, { status: 422 });
  }

  return Response.json({ pages, warnings });
}
