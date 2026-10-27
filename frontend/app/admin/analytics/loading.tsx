export default function AnalyticsLoading() {
  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl space-y-8 animate-pulse">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-64 bg-muted rounded-lg" />
          <div className="h-4 w-96 bg-muted/60 rounded-lg" />
        </div>
        <div className="h-10 w-64 bg-muted rounded-xl" />
      </div>

      {/* Cards Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-32 rounded-2xl border border-border bg-card/60 p-6 space-y-3">
            <div className="h-4 w-32 bg-muted rounded-md" />
            <div className="h-8 w-24 bg-muted rounded-md" />
          </div>
        ))}
      </div>

      {/* Chart Skeleton */}
      <div className="h-80 rounded-2xl border border-border bg-card/60 p-6 space-y-4">
        <div className="h-6 w-48 bg-muted rounded-md" />
        <div className="h-60 w-full bg-muted/40 rounded-xl" />
      </div>

      {/* Tables Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 h-72 rounded-2xl border border-border bg-card/60 p-6" />
        <div className="h-72 rounded-2xl border border-border bg-card/60 p-6" />
      </div>
    </div>
  );
}
