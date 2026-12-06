import { ApiError } from './client.ts'

// Friendly text per backend error code (api-contract §5). Add your module's codes here;
// anything not listed falls back to the backend's own "detail" text.
const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: 'Wrong email or password.',
  UNAUTHORIZED: 'Your session has expired. Please log in again.',
  FORBIDDEN: 'You do not have access to this page.',
  VALIDATION_FAILED: 'Some fields are not valid. Please check them and try again.',
  EMAIL_TAKEN: 'An account with this email already exists.',
  INVALID_CURRENT_PASSWORD: 'Your current password is wrong.',
  PASSWORD_UNCHANGED: 'The new password must be different from the current one.',
  RATE_LIMIT_EXCEEDED: 'Too many attempts. Wait a minute and try again.',
  // Matei's reset page shows its own box for this code; this text is for any other place that gets it (#430).
  INVALID_RESET_TOKEN: 'This reset link is invalid, has expired or was already used. Ask for a new one.',

  // User admin error codes (api-contract §5, Stefania)
  USER_NOT_FOUND: 'User was not found.',
  CANNOT_MODIFY_SELF: 'You cannot disable your own account or remove your own admin role.',
  LAST_ADMIN_REQUIRED: 'At least one enabled admin must remain.',

  // Reservation error codes (api-contract §5, Calin)
  ASSET_NOT_FOUND: 'The requested equipment was not found.',
  NO_ASSETS_AVAILABLE: 'No free equipment of this type remains in the selected time window.',
  RESERVATION_NOT_FOUND: 'Reservation was not found.',
  RESERVATION_CONFLICT: 'This equipment is already booked for the selected time slot.',
  ASSET_NOT_BOOKABLE: 'This equipment is currently not available for booking (under maintenance or retired).',
  RESERVATION_LIMIT_REACHED: 'You have reached the maximum of 2 active reservations. Please cancel one or wait for it to finish.',
  BOOKING_TOO_FAR_AHEAD: 'Reservations can only be made up to 14 days in advance.',
  BOOKING_IN_PAST: 'Cannot book a time slot in the past.',
  INVALID_TIME_RANGE: 'End time must be after start time.',
  INVALID_DURATION: 'Reservation duration must be between 30 minutes and 4 hours.',
  OUTSIDE_OPENING_HOURS: 'Reservations can only be made Monday to Friday between 08:00 and 20:00.',
  SLOT_NOT_ALIGNED: 'Start and end times must align with half-hour marks (:00 or :30).',
  CANCELLATION_NOT_ALLOWED: 'Reservations can only be cancelled before their start time.',
  CHECKOUT_WINDOW_CLOSED: 'Pick-up window is closed (allowed from 15 min before start to 30 min after start).',
  INVALID_RESERVATION_STATUS_TRANSITION: 'This reservation cannot be transitioned to the requested status.',
  EXTENSION_CONFLICT: 'Cannot extend reservation: the requested time slot overlaps with another booking or hold.',
  CANNOT_TRANSFER_TO_SELF: 'You cannot transfer a reservation to yourself.',
  TRANSFER_ALREADY_PENDING: 'A transfer offer for this reservation is already pending.',
  TRANSFER_NOT_FOUND: 'The transfer request was not found or has already expired.',
  TRANSFER_NOT_ALLOWED: 'Only upcoming confirmed reservations can be transferred.',
  INVALID_TRANSFER_STATUS_TRANSITION: 'This transfer offer is no longer valid or has changed status.',
  SLOT_HELD: 'This time slot is temporarily held by another student.',
  HOLD_EXPIRED: 'Your temporary slot hold has expired. Please select a time slot again.',
  HOLD_NOT_FOUND: 'The slot hold was not found or has already been released.',
  ACTIVE_HOLD_LIMIT_REACHED: 'You already have an active slot hold. Please confirm or release it first.',

  // Incident error codes (api-contract §5, Stefania)
  INCIDENT_NOT_FOUND: 'Incident was not found.',
  TOO_MANY_OPEN_INCIDENTS: 'You already have 3 open reports. Wait until an admin has looked at them.',
  INVALID_INCIDENT_STATUS_TRANSITION: 'This incident is already closed or cannot change to that status.',
  ASSET_RETIRED: 'This equipment is retired and cannot be reported or booked.',
  PHOTO_NOT_FOUND: 'This incident has no photo.',
  INVALID_PHOTO_TYPE: 'Only JPEG, PNG or WebP images are allowed.',
  PHOTO_TOO_LARGE: 'The photo is too large (max 5 MB).',
  FEEDBACK_NOT_ALLOWED: 'You can say whether it worked only after the booking is returned.',
  FEEDBACK_ALREADY_GIVEN: 'You already answered for this booking.',

  // Catalog error codes (api-contract §5, Liviu)
  CATEGORY_NOT_FOUND: 'The selected category was not found.',
  LAB_ROOM_NOT_FOUND: 'The selected lab room was not found.',
  SERIAL_NUMBER_TAKEN: 'An asset with this serial number already exists.',
  CATEGORY_NAME_TAKEN: 'A category with this name already exists.',
  LAB_ROOM_CODE_TAKEN: 'A lab room with this code already exists.',
  CATEGORY_IN_USE: 'Cannot delete this category because equipment is currently assigned to it.',
  LAB_ROOM_IN_USE: 'Cannot delete this lab room because equipment is currently located in it.',

  // Codes other modules throw that had no text yet (#364 audit)
  USER_DISABLED: 'Your account is disabled. Ask an admin to enable it again.',
  BUNDLE_NOT_FOUND: 'This group of bookings was not found.',
  CONFLICTING_PARAMETERS: 'Pick either one piece of equipment or a category, not both.',
  CALENDAR_FEED_NOT_FOUND: 'This calendar link is no longer valid. Create a new one from My reservations.',
  PROJECT_NOT_FOUND: 'This project was not found.',
  PICKUP_CODE_INVALID: 'The pickup code is wrong or has expired.',
  LIVE_STREAM_LIMIT: 'Too many tabs are open for this account. Close some and reload the page.',
  NOTIFICATION_NOT_FOUND: 'This notification no longer exists. Reopen the bell to see the current list.',
  HOLD_COOLDOWN_ACTIVE: 'You held this slot a moment ago. Wait a little before holding it again, or book it directly.',
  TRANSFER_LIMIT_REACHED: 'This booking has reached the limit of transfer offers for the last 24 hours.',
  BUNDLE_EXTEND_NOT_ALLOWED: 'Items booked together cannot be extended one by one.',
  BUNDLE_TRANSFER_NOT_ALLOWED: 'Items booked together cannot be transferred one by one.',
  INVALID_BUNDLE_SIZE: 'A group booking has too few or too many items.',
  CONCURRENT_IDEMPOTENT_REQUEST: 'This booking is already being processed. Wait a moment and check My reservations.',

  // Codes that still showed the raw English `detail` (#393). Texts for Calin's and Matei's codes follow
  // their backend messages; the owners confirm them in review.
  DUPLICATE_ASSET_IN_BUNDLE: 'The same piece of equipment is in the group booking twice. Remove the duplicate and try again.',
  OWN_RESERVATION_CONFLICT: 'You already have a booking that covers this time slot.',
  RESERVATION_ALREADY_EXPIRED: 'This booking has already ended, so it cannot be extended.',
  INVALID_HOLD_STATUS_TRANSITION: 'This slot hold is no longer active. Please select the time slot again.',
  INVALID_IDEMPOTENCY_KEY: 'The booking request could not be sent. Please reload the page and try again.',
  IDEMPOTENCY_KEY_PAYLOAD_MISMATCH: 'This booking request was already sent with different details. Please reload the page and try again.',
  SLOT_ALREADY_FREE: 'This time slot is free now, so you can book it directly instead of joining the waitlist.',
  WAITLIST_ALREADY_JOINED: 'You are already on the waitlist for this equipment and time slot.',
  WAITLIST_LIMIT_REACHED: 'You are already on 5 waitlists. Leave one before joining another.',
  WAITLIST_ENTRY_NOT_FOUND: 'This waitlist entry was not found or has already been removed.',
  INVALID_WAITLIST_STATUS_TRANSITION: 'This waitlist entry is no longer waiting (it was already promoted, expired or removed).',
  PROJECT_COMPONENT_UNAVAILABLE: 'Not enough free units of one of the project parts in this time slot. Try another slot.',
  MISSING_PARAMETER: 'Pick a piece of equipment or a category first.',

  // Generic codes from the error handler (api-contract §5) that pages can hit (#171)
  INVALID_PARAMETER: 'Some values in the request are not valid. Please check them and try again.',
  MALFORMED_REQUEST: 'The request could not be read. Please check the form and try again.',
  NOT_FOUND: 'This page or item does not exist.',
  STALE_VERSION: 'Someone else changed this just now. Please reload and try again.',
  INTERNAL_ERROR: 'Something went wrong on the server. Please try again in a moment.',
  BAD_REQUEST: 'The request could not be processed. Please check the form and try again.',
  REQUEST_REJECTED: 'The address contains characters that are not allowed.',
  METHOD_NOT_ALLOWED: 'This action is not available here.',
  UNSUPPORTED_MEDIA_TYPE: 'This kind of data cannot be sent here.',
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return MESSAGES[error.code] ?? error.message
  }
  return 'Cannot reach the server. Check that the backend is running.'
}
