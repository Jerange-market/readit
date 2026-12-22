import type { FormattedBookPage } from "../../../../lib/bookFormatting";
import { bookTextSafetyError } from "../../../../lib/bookSafety";
import { BookFileParseError, parseBookFile } from "../../../../lib/parseBookFile";
import {
  createServiceClient,
  createUserClient,
  getAccessToken,
  isMissingSchemaError,
  jsonError,
  UUID_PATTERN,
} from "../../../../lib/serverSupabase";
import { MAXIMUM_BOOK_FILE_BYTES, MAXIMUM_BOOK_FILE_SIZE_LABEL } from "../../../../lib/uploadLimits";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) return jsonError("Choose a valid book to reformat.", 400);

  const accessToken = getAccessToken(request);
  if (!accessToken) return jsonError("Sign in before updating a book.", 401);
  const userClient = createUserClient(accessToken);
  if (!userClient) {
    console.error("Book reformatting is missing Supabase environment configuration.");
    return jsonError("Book reformatting is not configured.", 500);
  }
  const serviceClient = createServiceClient();
  if (!serviceClient) {
    console.error("Book reformatting requires the server-only Supabase service role key.");
    return jsonError("Book reformatting is not configured on this server.", 503);
  }

  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonError("Your session is invalid. Sign in again.", 401);
  }

  const { data: upload, error: uploadError } = await userClient
    .from("uploads")
    .select("id, user_id, file_path, file_format, status, resulting_work_id")
    .eq("id", id)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (uploadError) {
    console.error("Could not load a book for reformatting:", uploadError.message);
    return jsonError("Could not verify this book.", 500);
  }
  if (!upload) return jsonError("This book could not be found.", 404);
  if (!["published", "approved"].includes(upload.status) || !upload.resulting_work_id) {
    return jsonError("Only a published book can be reformatted.", 409);
  }

  const { error: beginError } = await userClient.rpc("begin_my_republish", { p_upload_id: id });
  if (beginError) {
    const message = beginError.message.toLowerCase();
    if (isMissingSchemaError(beginError)) {
      return jsonError("Reformatting is temporarily unavailable. Please try again later.", 503);
    }
    if (message.includes("too often")) {
      return jsonError("You have reformatted books too often recently. Please wait and try again.", 429);
    }
    return jsonError(
      message.includes("published") || message.includes("could not be found")
        ? beginError.message
        : "Could not start reformatting this book.",
      422,
    );
  }

  const { data: file, error: fileError } = await userClient.storage
    .from("book-uploads")
    .download(upload.file_path);
  if (fileError || !file) {
    return jsonError("The original uploaded file could not be found.", 422);
  }
  if (file.size === 0 || file.size > MAXIMUM_BOOK_FILE_BYTES) {
    return jsonError(`The file must be between 1 byte and ${MAXIMUM_BOOK_FILE_SIZE_LABEL}.`, 413);
  }

  let formattedPages: FormattedBookPage[];
  try {
    const parsed = await parseBookFile(new Uint8Array(await file.arrayBuffer()), upload.file_format);
    formattedPages = parsed.formattedPages;
  } catch (error) {
    if (error instanceof BookFileParseError) {
      return jsonError(error.message, error.status, { code: error.code });
    }
    return jsonError("The file could not be read.", 422, { code: "BOOK_PARSE_FAILED" });
  }
  if (formattedPages.length === 0) return jsonError("No readable text was found in the file.", 422);
  const safetyError = formattedPages
    .map((page) => bookTextSafetyError(page.content))
    .find((reason) => reason !== null);
  if (safetyError) return jsonError(safetyError, 422, { reason_code: "content_safety_failed" });

  const chapters: Array<{ title: string; page_count: number }> = [];
  for (const page of formattedPages) {
    const pageTitle = page.chapterTitle?.trim() || "Full text";
    const last = chapters[chapters.length - 1];
    if (last?.title === pageTitle) last.page_count += 1;
    else chapters.push({ title: pageTitle, page_count: 1 });
  }

  const { error: updateError } = await serviceClient
    .from("uploads")
    .update({
      parsed_page_count: formattedPages.length,
      parsed_chapter_count: chapters.length,
      parsed_metadata: {
        chapters,
        preview: formattedPages[0]?.content.slice(0, 2000) ?? "",
        reformatted_at: new Date().toISOString(),
      },
      parsed_pages: formattedPages.map((page) => ({
        chapter_title: page.chapterTitle,
        content: page.content,
      })),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", userData.user.id);
  if (updateError) {
    console.error("Could not store reformatted pages:", updateError.message);
    return jsonError("Could not save the reformatted book. Please try again.", 500);
  }

  const { data: workId, error: republishError } = await userClient.rpc("republish_my_reviewed_upload", {
    p_upload_id: id,
  });
  if (republishError) {
    console.error("Could not apply reformatted pages:", republishError.message);
    const message = republishError.message.toLowerCase();
    if (isMissingSchemaError(republishError)) {
      return jsonError("Reformatting is temporarily unavailable. Please try again later.", 503);
    }
    if (message.includes("too often")) {
      return jsonError("You have reformatted books too often recently. Please wait and try again.", 429);
    }
    return jsonError("Could not reformat this book. Please try again.", 422);
  }

  return Response.json({ work_id: workId, status: "reformatted" });
}
