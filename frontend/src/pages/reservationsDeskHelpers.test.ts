import type { IScannerError } from "@yudiel/react-qr-scanner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.ts";
import { MAX_SUBJECT_LENGTH } from "../api/notifications.ts";
import { searchReservations } from "../api/reservationDesk.ts";
import type { Reservation, ReservationStatus } from "../api/reservations.ts";
import {
  cameraMessage,
  canCancelFromDesk,
  cancelDeskErrorMessage,
  cancelDeskNotice,
  defaultContactSubject,
  formatDeskSlot,
  parsePositiveUserId,
  searchFor,
  statusLabel,
  timeOf,
  todayInBucharest,
} from "./reservationsDeskHelpers.ts";

// searchFor only builds the query; the real HTTP call is replaced so we can read what it was asked.
vi.mock("../api/reservationDesk.ts", () => ({ searchReservations: vi.fn() }));

describe("parsePositiveUserId (reservationsDeskHelpers.ts): the Student ID box of the verify dialog", () => {
  it("reads a plain number, ignoring spaces around it", () => {
    expect(
      parsePositiveUserId("12"),
      "digits -> the number; see reservationsDeskHelpers.parsePositiveUserId",
    ).toBe(12);
    expect(
      parsePositiveUserId("  7 "),
      "spaces are trimmed; see reservationsDeskHelpers.parsePositiveUserId",
    ).toBe(7);
  });

  it("rejects zero and negative numbers", () => {
    expect(
      parsePositiveUserId("0"),
      "ids start at 1; see reservationsDeskHelpers.parsePositiveUserId",
    ).toBeNull();
    expect(
      parsePositiveUserId("-3"),
      "a minus sign is not a digit; see reservationsDeskHelpers.parsePositiveUserId",
    ).toBeNull();
  });

  it("rejects text, decimals and an empty box", () => {
    for (const raw of ["abc", "1.5", "", "   ", "12a"]) {
      expect(
        parsePositiveUserId(raw),
        `"${raw}" is not whole digits; see reservationsDeskHelpers.parsePositiveUserId`,
      ).toBeNull();
    }
  });

  it("rejects a number too big to be an exact integer", () => {
    expect(
      parsePositiveUserId("99999999999999999999"),
      "beyond Number.MAX_SAFE_INTEGER it would be rounded; see reservationsDeskHelpers.parsePositiveUserId",
    ).toBeNull();
  });
});

describe("todayInBucharest (reservationsDeskHelpers.ts): the default day of the desk", () => {
  // The instants are fixed on purpose: the rule is about the clock in Bucharest, not the laptop running the test.
  it("is already the next day in Bucharest at 22:30 UTC in winter (UTC+2)", () => {
    const now = new Date("2026-01-15T22:30:00Z");
    expect(
      todayInBucharest(now),
      "past midnight in Bucharest, still the 15th in UTC; see todayInBucharest",
    ).toBe("2026-01-16");
  });

  it("is still the same day at 21:30 UTC in winter", () => {
    const now = new Date("2026-01-15T21:30:00Z");
    expect(
      todayInBucharest(now),
      "23:30 in Bucharest; see reservationsDeskHelpers.todayInBucharest",
    ).toBe("2026-01-15");
  });

  it("switches to the next day one hour earlier in summer (UTC+3)", () => {
    const now = new Date("2026-07-15T21:30:00Z");
    expect(
      todayInBucharest(now),
      "00:30 in Bucharest during summer time; see todayInBucharest",
    ).toBe("2026-07-16");
  });

  it("formats as YYYY-MM-DD with leading zeros", () => {
    const now = new Date("2026-03-05T10:00:00Z");
    expect(
      todayInBucharest(now),
      "en-CA gives the ISO shape the date input needs; see todayInBucharest",
    ).toBe("2026-03-05");
  });
});

describe("timeOf (reservationsDeskHelpers.ts): backend local times shown in the table", () => {
  it("timeOf keeps only hours and minutes", () => {
    expect(
      timeOf("2026-11-04T14:00:00"),
      '"T14:00:00" -> "14:00"; see reservationsDeskHelpers.timeOf',
    ).toBe("14:00");
  });

  it("timeOf does not shift the time to the browser zone", () => {
    expect(
      timeOf("2026-11-04T23:59:00"),
      "the string is cut, never parsed as a Date; see timeOf",
    ).toBe("23:59");
  });

  it("timeOf gives an empty text when there is no time part", () => {
    expect(
      timeOf("2026-11-04"),
      'no "T" -> empty, not a crash; see reservationsDeskHelpers.timeOf',
    ).toBe("");
  });
});

describe('defaultContactSubject (reservationsDeskHelpers.ts): first line of the "contact student" message', () => {
  const reservation = { id: 42, status: "CONFIRMED" } as Reservation;

  it('says "About your booking of ..." for a normal reservation', () => {
    expect(
      defaultContactSubject(reservation, "Oscilloscope"),
      "not overdue -> booking prefix with the id; see reservationsDeskHelpers.defaultContactSubject",
    ).toBe("About your booking of Oscilloscope (#42)");
  });

  it('says "Overdue return: ..." when the reservation is OVERDUE', () => {
    const overdue = { ...reservation, status: "OVERDUE" } as Reservation;
    expect(
      defaultContactSubject(overdue, "Oscilloscope"),
      "OVERDUE -> return prefix; see reservationsDeskHelpers.defaultContactSubject",
    ).toBe("Overdue return: Oscilloscope (#42)");
  });

  it("is cut to the longest subject the backend accepts", () => {
    const subject = defaultContactSubject(reservation, "x".repeat(500));
    expect(
      subject.length,
      `subject must fit MAX_SUBJECT_LENGTH (${MAX_SUBJECT_LENGTH}); see defaultContactSubject`,
    ).toBe(MAX_SUBJECT_LENGTH);
  });
});

describe("searchFor (reservationsDeskHelpers.ts): which query each tab sends", () => {
  beforeEach(() => vi.mocked(searchReservations).mockClear());

  it('"To pick up" asks for CONFIRMED on the chosen day', () => {
    searchFor("pickup", "2026-11-04", 2);
    expect(
      searchReservations,
      "pickup -> CONFIRMED + the date; see reservationsDeskHelpers.searchFor",
    ).toHaveBeenCalledWith({
      status: "CONFIRMED",
      userId: undefined,
      date: "2026-11-04",
      page: 2,
      size: 20,
    });
  });

  it('"Out" asks for CHECKED_OUT without a day, so equipment booked for another day still shows', () => {
    searchFor("out", "2026-11-04", 0);
    expect(
      searchReservations,
      "out -> CHECKED_OUT, date dropped; see reservationsDeskHelpers.searchFor",
    ).toHaveBeenCalledWith({
      status: "CHECKED_OUT",
      userId: undefined,
      date: undefined,
      page: 0,
      size: 20,
    });
  });

  it('"Overdue" asks for OVERDUE without a day and passes the student filter on', () => {
    searchFor("overdue", "2026-11-04", 0, 5);
    expect(
      searchReservations,
      "overdue -> OVERDUE, date dropped, userId kept; see searchFor",
    ).toHaveBeenCalledWith({
      status: "OVERDUE",
      userId: 5,
      date: undefined,
      page: 0,
      size: 20,
    });
  });
});

describe("cameraMessage (reservationsDeskHelpers.ts): what the desk reads when the camera cannot start", () => {
  const error = (kind: IScannerError["kind"]): IScannerError => ({
    kind,
    message: "",
    cause: null,
  });

  it("tells the admin to allow the camera when permission was denied", () => {
    expect(
      cameraMessage(error("permission-denied"), false),
      "permission-denied; see reservationsDeskHelpers.cameraMessage",
    ).toBe(
      "Camera access was blocked. Allow the camera for this site, or type the 6-digit code.",
    );
  });

  it("says there is no camera on the device", () => {
    expect(
      cameraMessage(error("no-camera"), false),
      "no-camera; see reservationsDeskHelpers.cameraMessage",
    ).toBe("No camera found on this device. Type the 6-digit code.");
  });

  it("says another app is using the camera", () => {
    expect(
      cameraMessage(error("in-use"), false),
      "in-use; see reservationsDeskHelpers.cameraMessage",
    ).toBe(
      "The camera is being used by another app. Close it, or type the 6-digit code.",
    );
  });

  it("says the camera needs an https page", () => {
    expect(
      cameraMessage(error("insecure-context"), false),
      "insecure-context; see reservationsDeskHelpers.cameraMessage",
    ).toBe(
      "The camera only works on a secure (https) page. Type the 6-digit code.",
    );
  });

  it("uses a general text for every other error kind", () => {
    for (const kind of [
      "overconstrained",
      "unsupported",
      "aborted",
      "security",
      "type-error",
      "unknown",
    ] as const) {
      expect(
        cameraMessage(error(kind), false),
        `${kind} -> default text; see reservationsDeskHelpers.cameraMessage`,
      ).toBe("The camera could not start. Type the 6-digit code.");
    }
  });

  it("asks for the student ID too when the desk scans any student", () => {
    expect(
      cameraMessage(error("no-camera"), true),
      "anyStudent=true adds the ID; see reservationsDeskHelpers.cameraMessage",
    ).toBe(
      "No camera found on this device. Enter the student ID and 6-digit code.",
    );
    expect(
      cameraMessage(error("in-use"), true),
      "anyStudent=true, lower-case fallback; see cameraMessage",
    ).toBe(
      "The camera is being used by another app. Close it, or enter the student ID and 6-digit code.",
    );
  });
});

describe("statusLabel (reservationsDeskHelpers.ts): sentence-case status badge labels", () => {
  it("maps every ReservationStatus to its human-readable label", () => {
    const cases: [ReservationStatus, string][] = [
      ["CONFIRMED", "To pick up"],
      ["CHECKED_OUT", "Out"],
      ["OVERDUE", "Overdue"],
      ["RETURNED", "Returned"],
      ["CANCELLED", "Cancelled"],
      ["FORCE_CANCELLED", "Auto-cancelled"],
      ["NO_SHOW", "No-show"],
    ];
    for (const [status, expected] of cases) {
      expect(
        statusLabel(status),
        `${status} must map to "${expected}"; see reservationsDeskHelpers.statusLabel`,
      ).toBe(expected);
    }
  });

  it("humanizes unknown status strings instead of showing raw SCREAMING_SNAKE_CASE", () => {
    expect(
      statusLabel("PENDING_APPROVAL" as ReservationStatus),
      "unknown multi-word status -> sentence case; see reservationsDeskHelpers.statusLabel",
    ).toBe("Pending approval");
    expect(
      statusLabel("ARCHIVED" as ReservationStatus),
      "unknown single-word status -> capitalized word; see reservationsDeskHelpers.statusLabel",
    ).toBe("Archived");
    expect(
      statusLabel("toString" as ReservationStatus),
      "Object.prototype key must not match STATUS_LABELS; see reservationsDeskHelpers.statusLabel",
    ).toBe("Tostring");
    expect(
      statusLabel("   " as ReservationStatus),
      "blank unknown status -> safe fallback text; see reservationsDeskHelpers.statusLabel",
    ).toBe("Unknown");
  });
});

describe("canCancelFromDesk (reservationsDeskHelpers.ts): which rows show the desk Cancel action", () => {
  it("allows cancelling CONFIRMED reservations", () => {
    expect(
      canCancelFromDesk("CONFIRMED"),
      "CONFIRMED is cancellable by an admin from the desk; see reservationsDeskHelpers.canCancelFromDesk",
    ).toBe(true);
  });

  it("blocks cancelling every non-CONFIRMED status", () => {
    const nonCancellable: ReservationStatus[] = [
      "CHECKED_OUT",
      "OVERDUE",
      "RETURNED",
      "CANCELLED",
      "FORCE_CANCELLED",
      "NO_SHOW",
    ];
    for (const status of nonCancellable) {
      expect(
        canCancelFromDesk(status),
        `${status} must not show Cancel (backend rejects non-CONFIRMED with 409); see canCancelFromDesk`,
      ).toBe(false);
    }
  });
});

describe("formatDeskSlot (reservationsDeskHelpers.ts): booking slot shown in the cancel confirmation dialog", () => {
  it("combines the shared app date format with the local start and end times", () => {
    expect(
      formatDeskSlot("2026-11-04T14:00:00", "2026-11-04T16:00:00"),
      "date + start/end window without timezone shift; see reservationsDeskHelpers.formatDeskSlot",
    ).toBe("4 Nov 2026, 14:00 – 16:00");
  });

  it("falls back gracefully when the time part is missing", () => {
    expect(
      formatDeskSlot("2026-11-04", "2026-11-04"),
      "date-only strings still render the formatted date; see reservationsDeskHelpers.formatDeskSlot",
    ).toBe("4 Nov 2026");
  });
});

describe("cancelDeskErrorMessage (reservationsDeskHelpers.ts): error text inside the desk cancel dialog", () => {
  it("explains that the booking is no longer confirmed on CANCELLATION_NOT_ALLOWED", () => {
    const err = new ApiError(
      409,
      "CANCELLATION_NOT_ALLOWED",
      "Only CONFIRMED reservations can be cancelled",
    );
    expect(
      cancelDeskErrorMessage(err),
      "admins can cancel after startTime, so 409 CANCELLATION_NOT_ALLOWED means status changed; see cancelDeskErrorMessage",
    ).toBe(
      "This reservation is no longer confirmed. It may have already been checked out, cancelled, or marked no-show.",
    );
  });

  it("delegates other API error codes to the shared errorMessages table", () => {
    const err = new ApiError(404, "RESERVATION_NOT_FOUND", "Not found");
    expect(
      cancelDeskErrorMessage(err),
      "known code -> shared message; see reservationsDeskHelpers.cancelDeskErrorMessage",
    ).toBe("Reservation was not found.");
  });

  it("returns the offline fallback for non-API errors", () => {
    expect(
      cancelDeskErrorMessage(new TypeError("Failed to fetch")),
      "network error -> offline message; see reservationsDeskHelpers.cancelDeskErrorMessage",
    ).toBe("Cannot reach the server. Check that the backend is running.");
  });
});

describe("cancelDeskNotice (reservationsDeskHelpers.ts): success banner after cancelling from the desk", () => {
  it("names the reservation id, equipment, and student", () => {
    expect(
      cancelDeskNotice(42, "Oscilloscope", "Ana Pop"),
      "banner identifies the cancelled booking clearly; see reservationsDeskHelpers.cancelDeskNotice",
    ).toBe(
      "Reservation #42 (Oscilloscope for Ana Pop) cancelled. The time slot is now free.",
    );
  });
});
