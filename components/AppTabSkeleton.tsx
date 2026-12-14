export function AppTabSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <div className="h-10 w-36 animate-pulse rounded-2xl bg-[#1A1F29]" />
        <div className="h-9 w-24 animate-pulse rounded-xl bg-[#1A1F29]" />
      </div>
      <div className="h-28 w-full animate-pulse rounded-3xl border border-white/5 bg-[#1A1F29]" />
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className="h-20 w-full animate-pulse rounded-2xl border border-white/5 bg-[#1A1F29]"
          />
        ))}
      </div>
    </main>
  );
}
