const actionClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold leading-5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55 sm:gap-2 sm:px-4";

export const paperActionClass =
  `${actionClass} border border-border bg-background text-foreground enabled:hover:bg-muted`;

export const primaryActionClass =
  `${actionClass} border border-transparent bg-primary text-primary-foreground enabled:hover:bg-primary/90`;

export const paneClass =
  "flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4 lg:gap-4 lg:p-6";

export const paneHeaderClass =
  "flex min-w-0 items-center justify-between gap-2 border-b border-border pb-2";

export const paneHeadingClass = "shrink-0 text-base leading-6 font-semibold";
