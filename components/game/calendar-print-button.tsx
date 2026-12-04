"use client";

export function CalendarPrintButton({ className, label }: { className: string; label: string }) {
  return <button type="button" className={className} onClick={() => window.print()}>{label}</button>;
}
