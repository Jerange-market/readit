import { Suspense } from "react";
import UploadReview from "../../../components/UploadReview";

async function UploadReviewContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <UploadReview uploadId={id} />;
}

export default function UploadReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={(
        <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-100 sm:px-8">
          <div className="flex items-center gap-3 rounded-3xl border border-white/10 bg-[#0b1b32]/75 p-6 text-slate-300 shadow-[0_24px_60px_-36px_rgba(2,8,23,0.95)]">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-400" aria-hidden="true" />
            Loading final review...
          </div>
        </main>
      )}
    >
      <UploadReviewContent params={params} />
    </Suspense>
  );
}
