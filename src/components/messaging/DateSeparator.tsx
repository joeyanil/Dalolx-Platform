function label(dateStr: string): string {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function DateSeparator({ date }: { date: string }) {
  return (
    <div className="relative my-4 flex items-center justify-center">
      <div className="absolute inset-x-0 h-px bg-border-subtle dark:bg-border-subtle-dark" aria-hidden="true" />
      <span className="relative bg-background px-3 text-caption text-text-tertiary dark:bg-background-dark">{label(date)}</span>
    </div>
  );
}

export function UnreadDivider() {
  return (
    <div className="relative my-4 flex items-center justify-center">
      <div className="absolute inset-x-0 h-px bg-accent/40" aria-hidden="true" />
      <span className="relative bg-background px-3 text-caption font-medium text-accent-text dark:bg-background-dark dark:text-accent-text-dark">
        New messages
      </span>
    </div>
  );
}
