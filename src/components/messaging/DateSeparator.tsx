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
      <div className="absolute inset-x-0 h-px bg-dash-line" aria-hidden="true" />
      <span className="relative bg-dash-soft px-3 text-caption text-dash-text-3">{label(date)}</span>
    </div>
  );
}

export function UnreadDivider() {
  return (
    <div className="relative my-4 flex items-center justify-center">
      <div className="absolute inset-x-0 h-px bg-dash-accent/40" aria-hidden="true" />
      <span className="relative bg-dash-soft px-3 text-caption font-medium text-dash-accent">
        New messages
      </span>
    </div>
  );
}
