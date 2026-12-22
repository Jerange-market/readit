export default function VerifiedBadge({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="ReadIt verified account"
      title="ReadIt verified account — a platform designation, not proof of identity"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700 text-white shadow-[0_0_6px_rgba(56,189,248,0.4)] ring-1 ring-sky-300/70 ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m5 12.5 4.4 4.4L19 7" />
      </svg>
    </span>
  );
}
