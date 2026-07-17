/**
 * Timezone-aware date helpers for Asia/Kolkata (IST).
 */

const TZ = "Asia/Kolkata";

export function formatDateTimeIST(dateInput: string | Date | number | undefined | null): string {
  if (!dateInput) return "";
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "";

  const day = new Intl.DateTimeFormat("en-IN", { day: "2-digit", timeZone: TZ }).format(date);
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: TZ }).format(date);
  const year = new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: TZ }).format(date);
  
  // Format to 24-hour style
  const timeString = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: TZ
  }).format(date);

  return `${day} ${month} ${year} ${timeString} IST`;
}

export function formatDateIST(dateInput: string | Date | number | undefined | null): string {
  if (!dateInput) return "";
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "";

  const day = new Intl.DateTimeFormat("en-IN", { day: "2-digit", timeZone: TZ }).format(date);
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: TZ }).format(date);
  const year = new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: TZ }).format(date);

  return `${day} ${month} ${year}`;
}

export function formatTimeIST(dateInput: string | Date | number | undefined | null): string {
  if (!dateInput) return "";
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return "";

  const timeString = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: TZ
  }).format(date);

  return `${timeString} IST`;
}
