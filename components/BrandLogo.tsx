import Link from "next/link";

interface BrandLogoProps {
  href?: string;
  compact?: boolean;
}

export function BrandLogo({ href = "/", compact = false }: BrandLogoProps) {
  const content = (
    <span
      className="inline-flex min-w-0 items-center gap-2 select-none sm:gap-2.5"
      dir="rtl"
    >
      <span
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#C8FF00]/30 bg-[#11161d] shadow-[0_0_24px_rgba(200,255,0,0.14)] ${
          compact ? "h-9 w-9 sm:h-10 sm:w-10" : "h-10 w-10"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/homegym-logo.jpg"
          alt="Home Gym Logo"
          width={40}
          height={40}
          className="h-full w-full object-cover object-center"
        />
      </span>
      <span className="flex min-w-0 flex-col text-right leading-none">
        <span
          dir="ltr"
          className={`font-heading inline-flex items-center gap-1 font-extrabold tracking-wide text-white ${
            compact ? "text-base sm:gap-1.5 sm:text-xl" : "gap-1.5 text-xl"
          }`}
        >
          <span>Home</span>
          <span className="text-[#C8FF00]">Gym</span>
        </span>
        {!compact && (
          <span className="mt-1 text-[11px] font-medium text-[#9CA3AF]">
            جيمك المنزلي
          </span>
        )}
      </span>
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      className="inline-flex min-w-0 items-center focus:outline-none"
    >
      {content}
    </Link>
  );
}
