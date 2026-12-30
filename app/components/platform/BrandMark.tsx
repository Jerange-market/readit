import Image from "next/image";
import Link from "next/link";

type BrandMarkProps = {
  href?: string;
  compact?: boolean;
  subtitle?: string;
  onClick?: () => void;
  className?: string;
};

export default function BrandMark({
  href = "/",
  compact = false,
  subtitle,
  onClick,
  className = "",
}: BrandMarkProps) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-label="ReadIt home"
      className={`platform-brand ${className}`.trim()}
    >
      <span className="platform-brand-mark">
        <Image src="/readit-logo-v2.png" alt="" width={28} height={28} className="h-full w-full object-contain" />
      </span>
      <span className="platform-brand-copy">
        <span className="platform-brand-name">
          Read<span className="platform-brand-accent">It</span>
        </span>
        {!compact && subtitle && <span className="platform-brand-subtitle">{subtitle}</span>}
      </span>
    </Link>
  );
}
