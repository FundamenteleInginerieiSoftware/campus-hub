import type { IScannerError } from "@yudiel/react-qr-scanner";
import { ApiError } from "../api/client.ts";
import { errorMessage } from "../api/errorMessages.ts";
import { MAX_SUBJECT_LENGTH } from "../api/notifications.ts";
import { searchReservations } from "../api/reservationDesk.ts";
import type { Reservation, ReservationStatus } from "../api/reservations.ts";
import { formatDate } from "../format/dates.ts";

// Pure helpers of the admin reservations desk, in their own file so they can be unit-tested
// (see reservationsDeskHelpers.test.ts). The pages import them from here.

export type Tab = "pickup" | "out" | "overdue";

// Each tab is one status. Only "To pick up" uses the chosen day: equipment that is out or overdue
// has to come back whatever day it was booked for, so those tabs show all of it.
export const TAB_STATUS: Record<Tab, ReservationStatus> = {
  pickup: "CONFIRMED",
  out: "CHECKED_OUT",
  overdue: "OVERDUE",
};

const STATUS_LABELS: Record<ReservationStatus, string> = {
  CONFIRMED: "To pick up",
  CHECKED_OUT: "Out",
  OVERDUE: "Overdue",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
  FORCE_CANCELLED: "Auto-cancelled",
  NO_SHOW: "No-show",
};

// Bug fixed (#471, dates & badges rule 2): StatusBadge printed raw enum names (e.g. "FORCE_CANCELLED")
// outside the three desk tabs. Fix: map every ReservationStatus to sentence case and humanize any
// unknown value instead of showing SCREAMING_SNAKE_CASE.
export function statusLabel(status: ReservationStatus): string {
  if (Object.hasOwn(STATUS_LABELS, status)) {
    return STATUS_LABELS[status];
  }
  const words =
    typeof status === "string"
      ? status.trim().toLowerCase().replace(/_+/g, " ")
      : "";
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Unknown";
}

const PAGE_SIZE = 20;

// Today's date as "YYYY-MM-DD" in the lab's time zone, not the browser's ("en-CA" formats as YYYY-MM-DD).
// The backend's Clock uses Europe/Bucharest too, so "today" means the same day on both sides.
export function todayInBucharest(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
  }).format(now);
}

// "2026-11-04T14:00:00" → "14:00". The backend sends local times without an offset,
// so we cut the string instead of using Date, which would shift it to the browser's zone.
export function timeOf(iso: string): string {
  return iso.split("T")[1]?.slice(0, 5) ?? "";
}

// Formats a booking's day and window for the desk cancel dialog ("4 Nov 2026, 14:00 – 16:00"),
// keeping Stefania's shared formatDate() and cutting local HH:mm text without timezone conversion.
export function formatDeskSlot(startTime: string, endTime: string): string {
  const day = formatDate(startTime);
  const start = timeOf(startTime);
  const end = timeOf(endTime);
  if (day && start && end) return `${day}, ${start} – ${end}`;
  if (day && start) return `${day}, ${start}`;
  return day || start;
}

// Only CONFIRMED bookings can be cancelled (matches ReservationService.cancelReservation, which
// returns 409 CANCELLATION_NOT_ALLOWED for CHECKED_OUT, OVERDUE, or already-finished statuses).
export function canCancelFromDesk(status: ReservationStatus): boolean {
  return status === "CONFIRMED";
}

// The shared errorMessages.ts text for CANCELLATION_NOT_ALLOWED explains the student rule ("before
// start time"). Admins are allowed to cancel after startTime, so on the admin desk that 409 means
// the booking left CONFIRMED while the page was open (checked out, already cancelled, or no-show).
export function cancelDeskErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === "CANCELLATION_NOT_ALLOWED") {
    return "This reservation is no longer confirmed. It may have already been checked out, cancelled, or marked no-show.";
  }
  return errorMessage(error);
}

export function cancelDeskNotice(
  reservationId: number,
  assetName: string,
  studentName: string,
): string {
  return `Reservation #${reservationId} (${assetName} for ${studentName}) cancelled. The time slot is now free.`;
}

export function defaultContactSubject(
  reservation: Reservation,
  assetName: string,
): string {
  const prefix =
    reservation.status === "OVERDUE"
      ? "Overdue return: "
      : "About your booking of ";
  return `${prefix}${assetName} (#${reservation.id})`.slice(
    0,
    MAX_SUBJECT_LENGTH,
  );
}

export function searchFor(
  tab: Tab,
  date: string,
  page: number,
  userId?: number,
) {
  return searchReservations({
    status: TAB_STATUS[tab],
    userId,
    date: tab === "pickup" ? date : undefined,
    page,
    size: PAGE_SIZE,
  });
}

export function parsePositiveUserId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

// Camera errors in plain words. All of them leave typing as the way forward.
export function cameraMessage(
  error: IScannerError,
  anyStudent: boolean,
): string {
  const fallbackLower = anyStudent
    ? "enter the student ID and 6-digit code"
    : "type the 6-digit code";
  const fallbackSentence = anyStudent
    ? "Enter the student ID and 6-digit code."
    : "Type the 6-digit code.";
  switch (error.kind) {
    case "permission-denied":
      return `Camera access was blocked. Allow the camera for this site, or ${fallbackLower}.`;
    case "no-camera":
      return `No camera found on this device. ${fallbackSentence}`;
    case "in-use":
      return `The camera is being used by another app. Close it, or ${fallbackLower}.`;
    case "insecure-context":
      // Browsers only give the camera to pages served over HTTPS (or localhost).
      return `The camera only works on a secure (https) page. ${fallbackSentence}`;
    default:
      return `The camera could not start. ${fallbackSentence}`;
  }
}
