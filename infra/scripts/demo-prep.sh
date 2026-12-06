#!/usr/bin/env bash
# Prepares, checks and resets the teacher demo of docs/demo-script.md on the live app, through the same
# public API the frontend uses, so nobody books, checks out and cleans up by hand before each run.
# It only ever touches the demo student's bookings and the 5 demo oscilloscopes (found by serial number).
#
#   infra/scripts/demo-prep.sh check       read-only: is the app ready for prep, or ready for the demo?
#   infra/scripts/demo-prep.sh prep [--a HH:MM] [--b HH:MM] [--date YYYY-MM-DD]
#                                          as the demo student book A and B on Unit 1 (P2, P3), then check
#                                          A out on the desk if its pick-up window is already open (P5)
#   infra/scripts/demo-prep.sh checkout    as admin, check out booking A on the desk (P5)
#   infra/scripts/demo-prep.sh reset       resolve incidents on the demo units, return and cancel the demo
#                                          student's bookings on them (4b), then run check
#   add --dry-run to any command: print the calls it would make, send nothing (no network at all)
#
# prep defaults, all in campus time (Europe/Bucharest): A = 1 h from the next :00/:30 at least 10 min
# from now (10:00 when --date is another day); B = 16:00-17:00 the same day, or the first whole hour
# after A that ends by 20:00 and has Unit 1 and Unit 2 free. --a / --b set the start of a 1 h slot.
#
# Settings: the same as demo-data.sh. BASE_URL (default: terraform output app_url), ADMIN_EMAIL (default:
# SSM /campus/ADMIN_EMAIL), ADMIN_PASSWORD (default: terraform output admin_password), AWS_REGION
# (default eu-central-1), DEMO_STUDENT_EMAIL and DEMO_STUDENT_PASSWORD (required).
# Against a local app: BASE_URL=http://localhost:8080 ADMIN_EMAIL=admin@campus.test ADMIN_PASSWORD=password
#   DEMO_STUDENT_EMAIL=student1@campus.test DEMO_STUDENT_PASSWORD=password
# Needs bash 4+, curl, jq and GNU date (Linux, WSL).
set -euo pipefail

INFRA=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
AWS_REGION=${AWS_REGION:-eu-central-1}
# The app's Clock (Calin's common/time) runs in campus time; the AWS server itself runs in UTC.
TZC=Europe/Bucharest

usage() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "${BASH_SOURCE[0]}"; }

CMD=""; DRY=0; A_ARG=""; B_ARG=""; DATE_ARG=""
while [ $# -gt 0 ]; do
  case $1 in
    --dry-run) DRY=1 ;;
    --a|--b|--date)
      [ $# -ge 2 ] || { echo "$1 needs a value"; exit 1; }
      case $1 in --a) A_ARG=$2 ;; --b) B_ARG=$2 ;; --date) DATE_ARG=$2 ;; esac
      shift ;;
    -h|--help|help) usage; exit 0 ;;
    check|prep|checkout|reset) [ -z "$CMD" ] || { echo "one command at a time"; exit 1; }; CMD=$1 ;;
    *) echo "unknown option: $1"; echo; usage; exit 1 ;;
  esac
  shift
done
[ -n "$CMD" ] || { usage; exit 1; }
if [ "$CMD" != prep ] && [ -n "$A_ARG$B_ARG$DATE_ARG" ]; then echo "--a, --b and --date only work with prep"; exit 1; fi

command -v curl >/dev/null || { echo "curl is missing"; exit 1; }
command -v jq >/dev/null || { echo "jq is missing"; exit 1; }

# ---------------------------------------------------------------- settings (as in demo-data.sh)
# A dry run never touches the network, so terraform (which reads its state from S3) is skipped too.
if ((DRY)); then
  BASE_URL=${BASE_URL:-<app url>}
else
  BASE_URL=${BASE_URL:-$(terraform -chdir="$INFRA" output -raw app_url 2>/dev/null || true)}
fi
BASE_URL=${BASE_URL%/}
[ -n "$BASE_URL" ] || { echo "set BASE_URL (CloudFront URL); terraform output app_url gave nothing"; exit 1; }
: "${DEMO_STUDENT_EMAIL:?set DEMO_STUDENT_EMAIL (e-mail of the demo student)}"
# No default password: this file is public, so a default would let anyone log in as the demo student.
: "${DEMO_STUDENT_PASSWORD:?set DEMO_STUDENT_PASSWORD}"

if ((DRY)); then
  ADMIN_EMAIL=${ADMIN_EMAIL:-<admin e-mail>}
else
  ADMIN_EMAIL=${ADMIN_EMAIL:-$(aws ssm get-parameter --region "$AWS_REGION" --name /campus/ADMIN_EMAIL --query Parameter.Value --output text 2>/dev/null || true)}
  ADMIN_PASSWORD=${ADMIN_PASSWORD:-$(terraform -chdir="$INFRA" output -raw admin_password 2>/dev/null || true)}
  [ -n "$ADMIN_EMAIL" ] || { echo "set ADMIN_EMAIL (SSM /campus/ADMIN_EMAIL was not readable)"; exit 1; }
  [ -n "${ADMIN_PASSWORD:-}" ] || { echo "set ADMIN_PASSWORD (terraform output admin_password failed)"; exit 1; }
fi
# The demo needs two different accounts: the admin is not limited to 2 bookings and has no My reservations.
[ "${DEMO_STUDENT_EMAIL,,}" != "${ADMIN_EMAIL,,}" ] || { echo "DEMO_STUDENT_EMAIL must not be the admin"; exit 1; }

step() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }
dry() { echo "   (dry run) $*"; }
# On check (and on reset, which ends with the check) a failure is also the NOT READY verdict.
fail() {
  printf '   \033[31mFAILED\033[0m %s\n' "$*"
  if [ "$CMD" = check ] || [ "$CMD" = reset ]; then printf '\n\033[1;31mNOT READY\033[0m: %s\n' "$*"; fi
  exit 1
}

# api METHOD PATH [JSON]  ->  sets CODE (HTTP status) and BODY. Copied from demo-data.sh: the JSON (it
# holds passwords) goes on curl's stdin and the token through a /dev/fd file, so neither shows up in the
# process list (ps) or in any output.
TOKEN=""
CODE=""; BODY=""
api() {
  local method=$1 path=$2 data=${3:-}
  local args=(-s -m 30 -o /dev/stdout -w '\n%{http_code}' -X "$method" "$BASE_URL$path" -H 'Content-Type: application/json')
  [ -n "$data" ] && args+=(--data-binary @-)
  local out
  if [ -n "$TOKEN" ]; then
    out=$(printf '%s' "$data" | curl "${args[@]}" -H @<(printf 'Authorization: Bearer %s\n' "$TOKEN")) || fail "no answer from $BASE_URL"
  else
    out=$(printf '%s' "$data" | curl "${args[@]}") || fail "no answer from $BASE_URL"
  fi
  CODE=${out##*$'\n'}
  BODY=${out%$'\n'*}
}

# Errors are Liviu's ProblemDetail JSON with a `code` (docs/api-contract.md section 4); CloudFront errors are HTML.
problem() { [ -n "$BODY" ] || { echo "HTTP $CODE, empty answer"; return; }; jq -r '"\(.code // "no code"): \(.detail // .title // "")"' <<<"$BODY" 2>/dev/null || echo "HTTP $CODE"; }
problem_code() { jq -r '.code // empty' <<<"$BODY" 2>/dev/null || true; }

# ---------------------------------------------------------------- campus time
epoch() { TZ=$TZC date -d "$1" +%s; }                        # "2026-12-07T14:30:00" (campus time) -> seconds
iso() { TZ=$TZC date -d "@$1" +%Y-%m-%dT%H:%M:%S; }           # seconds -> what the API expects
hhmm() { TZ=$TZC date -d "@$1" +%H:%M; }
slot() { printf '%s %s-%s' "$(TZ=$TZC date -d "@$1" '+%a %-d %b')" "$(hhmm "$1")" "$(hhmm "$2")"; }

# The booking rules of Calin's ReservationSlotValidator, checked here first so a refusal says why in plain
# words. Prints the reason, or nothing when the slot is fine.
slot_error() {
  local s=$1 e=$2 now
  now=$(date +%s)
  if [ "$(TZ=$TZC date -d "@$s" +%u)" -ge 6 ]; then
    echo "$(TZ=$TZC date -d "@$s" '+%A %-d %b') is a weekend day: bookings are Monday to Friday only (pick a weekday with --date YYYY-MM-DD)"
  elif [ "$(TZ=$TZC date -d "@$s" +%F)" != "$(TZ=$TZC date -d "@$e" +%F)" ] || [[ $(hhmm "$s") < 08:00 || $(hhmm "$e") > 20:00 ]]; then
    echo "$(slot "$s" "$e") is outside opening hours (08:00-20:00): pick an earlier time or another day with --date"
  elif ((s < now)); then
    echo "$(slot "$s" "$e") starts in the past (now it is $(hhmm "$now"))"
  elif ((s > now + 14 * 86400)); then
    echo "$(slot "$s" "$e") is more than 14 days ahead"
  elif ((e - s < 1800 || e - s > 14400)); then
    echo "a booking lasts 30 min to 4 h"
  fi
}

# ---------------------------------------------------------------- logins and lookups
ADMIN_TOKEN=""; STUDENT_TOKEN=""
LOGIN_TOKEN=""
login() { # label email password role  ->  sets LOGIN_TOKEN
  step "Log in as $1 ($2)"
  if ((DRY)); then
    dry "POST /api/v1/auth/login {\"email\":\"$2\",\"password\":\"***\"}"; LOGIN_TOKEN=dry; return
  fi
  TOKEN=""
  # The password reaches jq through its environment, not its command line, so ps never shows it.
  api POST /api/v1/auth/login "$(E=$2 P=$3 jq -nc '{email: env.E, password: env.P}')"
  # 429 = the login rate limit (#388): it counts per IP, so wait a minute before trying again.
  [ "$CODE" = 200 ] || fail "$1 login answered $CODE ($(problem))"
  [ "$(jq -r .user.role <<<"$BODY")" = "$4" ] || fail "$2 is not a $4 account"
  LOGIN_TOKEN=$(jq -r .accessToken <<<"$BODY")
  echo "   ok"
}
login_both() {
  login admin "$ADMIN_EMAIL" "${ADMIN_PASSWORD:-}" ADMIN; ADMIN_TOKEN=$LOGIN_TOKEN
  login "demo student" "$DEMO_STUDENT_EMAIL" "$DEMO_STUDENT_PASSWORD" STUDENT; STUDENT_TOKEN=$LOGIN_TOKEN
}

health() {
  step "App health on $BASE_URL"
  if ((DRY)); then dry "GET /actuator/health"; return; fi
  TOKEN=""
  api GET /actuator/health
  local status
  status=$(jq -r '.status // empty' <<<"$BODY" 2>/dev/null || true)
  [ "$CODE" = 200 ] && [ "$status" = UP ] || fail "health answered $CODE ${status:-(no status)}: is the app up (runbook section 3)?"
  echo "   UP"
}

# The 5 oscilloscopes of the demo, created by demo-data.sh on AWS and by Liviu's CatalogSeeder locally.
# Looked up by serial number, never by id: the ids differ between AWS and a local database.
SERIALS=(RIGOL-DS1054Z-001 RIGOL-DS1054Z-002 RIGOL-DS1054Z-003 KEYSIGHT-1204G-001 KEYSIGHT-1204G-002)
LABELS=("Unit 1" "Unit 2" "Rigol 3" "Keysight 1" "Keysight 2")
UNIT_ID=(); UNIT_STATUS=(); UNIT_NAME=()
find_units() {
  step "Find the 5 demo oscilloscopes by serial number (catalog)"
  local i row
  for i in "${!SERIALS[@]}"; do
    if ((DRY)); then
      dry "GET /api/v1/assets?search=${SERIALS[i]}"; UNIT_ID[i]="<id of ${SERIALS[i]}>"; UNIT_STATUS[i]=AVAILABLE; continue
    fi
    TOKEN=$ADMIN_TOKEN   # as admin, so a RETIRED unit still shows up (students never see retired ones)
    api GET "/api/v1/assets?search=${SERIALS[i]}&size=20"
    [ "$CODE" = 200 ] || fail "asset search answered $CODE ($(problem))"
    row=$(jq -r --arg s "${SERIALS[i]}" '[.content[] | select(.serialNumber == $s)][0] // empty | [.id, .status, .name] | @tsv' <<<"$BODY")
    if [ -z "$row" ]; then
      UNIT_ID[i]=""; UNIT_STATUS[i]=MISSING; UNIT_NAME[i]=""
      printf '   %-10s %-18s not in the catalog\n' "${LABELS[i]}" "${SERIALS[i]}"
    else
      IFS=$'\t' read -r "UNIT_ID[$i]" "UNIT_STATUS[$i]" "UNIT_NAME[$i]" <<<"$row"
      printf '   %-10s %-18s #%-4s %-17s %s\n' "${LABELS[i]}" "${SERIALS[i]}" "${UNIT_ID[i]}" "${UNIT_STATUS[i]}" "${UNIT_NAME[i]}"
    fi
  done
}
label_of() { # asset id -> "Unit 1" etc.
  local i
  for i in "${!UNIT_ID[@]}"; do [ "${UNIT_ID[i]}" = "$1" ] && { echo "${LABELS[i]}"; return; }; done
  echo "asset #$1 (not a demo unit)"
}
is_demo_unit() { local i; for i in "${!UNIT_ID[@]}"; do [ -n "${UNIT_ID[i]}" ] && [ "${UNIT_ID[i]}" = "$1" ] && return 0; done; return 1; }

# The demo student's active bookings (CONFIRMED, CHECKED_OUT, OVERDUE: Calin's ReservationStatus.ACTIVE_STATUSES),
# from their own My reservations list. One line each: id, assetId, status, start, end; earliest first.
BOOKINGS=""
load_bookings() {
  TOKEN=$STUDENT_TOKEN
  api GET "/api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE&size=100"
  [ "$CODE" = 200 ] || fail "my reservations answered $CODE ($(problem))"
  BOOKINGS=$(jq -r '.content | sort_by(.startTime)[] | [.id, .assetId, .status, .startTime, .endTime] | @tsv' <<<"$BODY")
}
print_bookings() {
  local id asset status start end
  [ -n "$BOOKINGS" ] || { echo "   none"; return; }
  while IFS=$'\t' read -r id asset status start end; do
    printf '   #%-5s %-12s %-10s %s\n' "$id" "$status" "$(label_of "$asset")" "$(slot "$(epoch "$start")" "$(epoch "$end")")"
  done <<<"$BOOKINGS"
}

# OPEN or IN_REPAIR incidents on the 5 demo units (Stefania's admin queue). One line each: id, assetId,
# severity, status.
INCIDENTS=""
load_incidents() {
  local ids st page
  ids=$(printf '%s\n' "${UNIT_ID[@]}" | jq -Rsc 'split("\n") | map(select(length > 0) | tonumber)')
  INCIDENTS=""
  TOKEN=$ADMIN_TOKEN
  for st in OPEN IN_REPAIR; do
    page=0
    while :; do
      api GET "/api/v1/admin/incidents?status=$st&page=$page&size=100"
      [ "$CODE" = 200 ] || fail "incident queue answered $CODE ($(problem))"
      INCIDENTS+=$(jq -r --argjson ids "$ids" '.content[] | select(.assetId as $a | $ids | index($a)) | [.id, .assetId, .severity, .status] | @tsv' <<<"$BODY")$'\n'
      page=$((page + 1)); [ "$page" -lt "$(jq -r .totalPages <<<"$BODY")" ] || break
    done
  done
  INCIDENTS=$(grep -v '^$' <<<"$INCIDENTS" || true)
}

# is_free ASSET_ID START END  ->  FREE=true|false, or FREE=error and WHY. The same availability check the
# booking page uses (Calin's GET /api/v1/reservations/availability), asked as the demo student.
FREE=""; WHY=""
is_free() {
  TOKEN=$STUDENT_TOKEN
  api GET "/api/v1/reservations/availability?assetId=$1&startTime=$(iso "$2")&endTime=$(iso "$3")"
  if [ "$CODE" = 200 ]; then FREE=$(jq -r .available <<<"$BODY"); else FREE=error; WHY="$CODE $(problem)"; fi
}

# ---------------------------------------------------------------- desk check-out (prep + checkout)
# The desk only hands a booking out from 15 min before its start to 30 min after it (Calin's
# ReservationDeskService), so the script says when the window opens instead of guessing.
checkout_booking() { # id start-epoch
  local id=$1 s=$2
  step "Check out booking A #$id on the Reservations desk (as admin)"
  if ((DRY)); then dry "POST /api/v1/admin/reservations/$id/check-out"; return; fi
  TOKEN=$ADMIN_TOKEN
  api POST "/api/v1/admin/reservations/$id/check-out"
  if [ "$CODE" = 200 ]; then
    echo "   booking A #$id is CHECKED_OUT (Out now tab on the desk)"
  elif [ "$(problem_code)" = CHECKOUT_WINDOW_CLOSED ]; then
    fail "pick-up window closed (CHECKOUT_WINDOW_CLOSED): booking A starts $(TZ=$TZC date -d "@$s" '+%a %-d %b %H:%M'), so check-out works only from $(hhmm $((s - 900))) to $(hhmm $((s + 1800)))"
  else
    fail "check-out answered $CODE ($(problem))"
  fi
}

# ---------------------------------------------------------------- summary + verdict (check, and the end of the others)
summary() {
  find_units
  step "Demo student's active bookings"
  if ((DRY)); then
    dry "GET /api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE"
    step "Open incidents on the demo units"
    dry "GET /api/v1/admin/incidents?status=OPEN, then ?status=IN_REPAIR"
    step "Verdict"; echo "   (dry run, nothing checked)"; return 0
  fi
  load_bookings; print_bookings
  step "Open incidents on the demo units"
  load_incidents
  local reasons=() i id asset sev st start end
  if [ -z "$INCIDENTS" ]; then echo "   none"; fi
  while IFS=$'\t' read -r id asset sev st; do
    [ -n "$id" ] || continue
    printf '   #%-5s %-9s %-10s %s\n' "$id" "$sev" "$st" "$(label_of "$asset")"
    reasons+=("incident #$id ($sev, $st) is still open on $(label_of "$asset"): run reset")
  done <<<"$INCIDENTS"
  for i in "${!SERIALS[@]}"; do
    if [ -z "${UNIT_ID[i]}" ]; then reasons+=("${LABELS[i]} (${SERIALS[i]}) is not in the catalog: run demo-data.sh")
    elif [ "${UNIT_STATUS[i]}" != AVAILABLE ]; then reasons+=("${LABELS[i]} is ${UNIT_STATUS[i]}, not AVAILABLE")
    fi
  done

  # Two good states: nothing booked (ready for prep), or the demo pair of P2-P5 (A checked out and B
  # confirmed later, both on Unit 1, with Unit 2 free at B so the engine can move B there in step 5).
  local state=prep n a_id a_asset a_status a_start a_end b_id b_asset b_status b_start b_end s
  n=$(grep -c . <<<"$BOOKINGS" || true)
  if ((n == 2)); then
    { IFS=$'\t' read -r a_id a_asset a_status a_start a_end; IFS=$'\t' read -r b_id b_asset b_status b_start b_end; } <<<"$BOOKINGS"
  fi
  if ((n == 0)); then
    state=prep
  elif ((n == 2)) && [ "$a_asset" = "${UNIT_ID[0]}" ] && [ "$b_asset" = "${UNIT_ID[0]}" ] && [ "$b_status" = CONFIRMED ] &&
       { [ "$a_status" = CHECKED_OUT ] || [ "$a_status" = CONFIRMED ]; }; then
    state=demo
    if [ "$a_status" = CONFIRMED ]; then
      s=$(epoch "$a_start")
      reasons+=("booking A #$a_id is not checked out yet: run 'demo-prep.sh checkout' on $(TZ=$TZC date -d "@$s" '+%a %-d %b') between $(hhmm $((s - 900))) and $(hhmm $((s + 1800)))")
    fi
    if [ -n "${UNIT_ID[1]}" ]; then
      is_free "${UNIT_ID[1]}" "$(epoch "$b_start")" "$(epoch "$b_end")"
      [ "$FREE" = true ] || reasons+=("Unit 2 is not free at booking B's time ($(slot "$(epoch "$b_start")" "$(epoch "$b_end")"); ${WHY:-taken}): the engine could not move B to it")
    fi
  else
    reasons+=("the demo student's bookings are not the demo pair (A out + B later, both on Unit 1): run reset")
    while IFS=$'\t' read -r id asset _; do
      is_demo_unit "$asset" || reasons+=("booking #$id is on asset #$asset, not a demo unit: reset leaves it alone, cancel it in My reservations")
    done <<<"$BOOKINGS"
  fi

  step "Verdict"
  if ((${#reasons[@]} == 0)); then
    if [ "$state" = prep ]; then
      printf '   \033[1;32mREADY\033[0m for prep: nothing booked, units available, no open incidents. Next: demo-prep.sh prep\n'
    else
      printf '   \033[1;32mREADY\033[0m for the demo: booking A #%s is out, booking B #%s is confirmed on Unit 1 at %s\n' \
        "$a_id" "$b_id" "$(slot "$(epoch "$b_start")" "$(epoch "$b_end")")"
    fi
    return 0
  fi
  printf '   \033[1;31mNOT READY\033[0m:\n'
  for s in "${reasons[@]}"; do echo "   - $s"; done
  return 1
}

# ---------------------------------------------------------------- commands
cmd_check() {
  health
  login_both
  summary
}

cmd_prep() {
  # Work out both slots before any network call, so a wrong day or time is refused at once (also in dry runs).
  local now today day a_start a_end err
  now=$(date +%s); today=$(TZ=$TZC date -d "@$now" +%F)
  day=${DATE_ARG:-$today}
  [[ $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && TZ=$TZC date -d "$day" >/dev/null 2>&1 || { echo "--date must be YYYY-MM-DD"; exit 1; }
  local hm_rule='^([01][0-9]|2[0-3]):(00|30)$'
  [ -z "$A_ARG" ] || [[ $A_ARG =~ $hm_rule ]] || { echo "--a must be HH:MM on a :00 or :30 mark (bookings start on half-hour marks)"; exit 1; }
  [ -z "$B_ARG" ] || [[ $B_ARG =~ $hm_rule ]] || { echo "--b must be HH:MM on a :00 or :30 mark (bookings start on half-hour marks)"; exit 1; }
  if [ -n "$A_ARG" ]; then a_start=$(epoch "${day}T$A_ARG:00")
  elif [ "$day" = "$today" ]; then a_start=$(( (now + 600 + 1799) / 1800 * 1800 ))   # next :00/:30, >= 10 min away
  else a_start=$(epoch "${day}T10:00:00")
  fi
  a_end=$((a_start + 3600))
  err=$(slot_error "$a_start" "$a_end")
  [ -z "$err" ] || { echo "Booking A refused before sending anything: $err"; exit 1; }

  # B candidates: the --b slot, or 16:00, 17:00, 18:00, 19:00 that start once A has ended.
  local cands=() h c
  if [ -n "$B_ARG" ]; then
    c=$(epoch "${day}T$B_ARG:00")
    ((c >= a_end)) || { echo "Booking B ($B_ARG) must start after booking A ends ($(hhmm "$a_end"))"; exit 1; }
    err=$(slot_error "$c" $((c + 3600)))
    [ -z "$err" ] || { echo "Booking B refused before sending anything: $err"; exit 1; }
    cands=("$c")
  else
    for h in 16 17 18 19; do
      c=$(epoch "${day}T$h:00:00")
      ((c >= a_end)) && [ -z "$(slot_error "$c" $((c + 3600)))" ] && cands+=("$c")
    done
    ((${#cands[@]})) || { echo "No whole hour is left for booking B after A ends at $(hhmm "$a_end") (B must end by 20:00): use an earlier --a, or --date"; exit 1; }
  fi

  health
  login_both
  find_units
  [ -n "${UNIT_ID[0]}" ] && [ -n "${UNIT_ID[1]}" ] || fail "Unit 1 or Unit 2 is not in the catalog: run demo-data.sh"
  [ "${UNIT_STATUS[0]}" = AVAILABLE ] || fail "Unit 1 is ${UNIT_STATUS[0]}: run demo-prep.sh reset first"

  step "Check the demo student has no active bookings (at most 2 are allowed, and the demo needs both)"
  if ((DRY)); then dry "GET /api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE"
  else
    load_bookings
    if [ -n "$BOOKINGS" ]; then print_bookings; fail "the demo student already has active bookings: run 'demo-prep.sh reset' first"; fi
    echo "   none"
  fi

  step "Check Unit 1 is free for booking A ($(slot "$a_start" "$a_end"))"
  if ((DRY)); then dry "GET /api/v1/reservations/availability?assetId=<Unit 1>&startTime=$(iso "$a_start")&endTime=$(iso "$a_end")"
  else
    is_free "${UNIT_ID[0]}" "$a_start" "$a_end"
    [ "$FREE" = true ] || fail "Unit 1 is not free at $(slot "$a_start" "$a_end") (${WHY:-someone else booked it}): pick another time with --a HH:MM"
    echo "   free"
  fi

  # B must be free on Unit 1 (it is booked there) and on Unit 2: that is where the engine moves it in step 5.
  local b_start="" b_end
  step "Pick booking B: Unit 1 and Unit 2 both free"
  for c in "${cands[@]}"; do
    if ((DRY)); then
      dry "GET /api/v1/reservations/availability for Unit 1 and Unit 2 at $(slot "$c" $((c + 3600)))"; b_start=$c; break
    fi
    is_free "${UNIT_ID[0]}" "$c" $((c + 3600)); local f1=$FREE
    is_free "${UNIT_ID[1]}" "$c" $((c + 3600)); local f2=$FREE
    if [ "$f1" = true ] && [ "$f2" = true ]; then echo "   $(slot "$c" $((c + 3600))): both free, chosen"; b_start=$c; break; fi
    echo "   $(slot "$c" $((c + 3600))): Unit 1 free=$f1, Unit 2 free=$f2, skipped"
  done
  [ -n "$b_start" ] || fail "no 1 h slot for booking B with Unit 1 and Unit 2 free (tried ${#cands[@]}): pick --b HH:MM or another --date"
  b_end=$((b_start + 3600))

  local a_id
  step "Book A as the demo student: Unit 1, $(slot "$a_start" "$a_end")"
  book "$a_start" "$a_end"; a_id=$BOOKED
  step "Book B as the demo student: Unit 1, $(slot "$b_start" "$b_end")"
  book "$b_start" "$b_end" "booking A #$a_id stays booked; run demo-prep.sh reset to undo it"

  now=$(date +%s)
  if ((now >= a_start - 900)); then
    checkout_booking "$a_id" "$a_start"
  else
    step "Check out booking A"
    echo "   not yet: the desk check-out opens at $(hhmm $((a_start - 900))) (until $(hhmm $((a_start + 1800)))); run demo-prep.sh checkout then"
  fi
  summary || true
}

BOOKED=""
book() { # start end [what to say on failure]
  if ((DRY)); then
    dry "POST /api/v1/reservations {\"assetId\":<Unit 1>,\"startTime\":\"$(iso "$1")\",\"endTime\":\"$(iso "$2")\"}"; BOOKED="<id>"; return
  fi
  local body
  body=$(jq -nc --argjson a "${UNIT_ID[0]}" --arg s "$(iso "$1")" --arg e "$(iso "$2")" '{assetId: $a, startTime: $s, endTime: $e}')
  TOKEN=$STUDENT_TOKEN
  api POST /api/v1/reservations "$body"
  [ "$CODE" = 201 ] || fail "booking answered $CODE ($(problem))${3:+; $3}"
  BOOKED=$(jq -r .id <<<"$BODY")
  echo "   booked #$BOOKED ($(jq -r .status <<<"$BODY"))"
}

cmd_checkout() {
  health
  login_both
  find_units
  [ -n "${UNIT_ID[0]}" ] || fail "Unit 1 (RIGOL-DS1054Z-001) is not in the catalog"
  step "Find booking A: the demo student's earliest booking on Unit 1"
  if ((DRY)); then
    dry "GET /api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE"
    checkout_booking "<A>" "$(date +%s)"; return
  fi
  load_bookings
  # Booking A is the student's earliest booking on Unit 1. Bug fixed: picking the earliest CONFIRMED one
  # meant that once A was out, a second run took booking B instead and could hand B out too.
  local id status start end
  IFS=$'\t' read -r id _ status start end < <(awk -F'\t' -v u="${UNIT_ID[0]}" '$2 == u { print; exit }' <<<"$BOOKINGS") || true
  [ -n "${id:-}" ] || fail "the demo student has no booking on Unit 1: run demo-prep.sh prep first"
  echo "   #$id $status $(slot "$(epoch "$start")" "$(epoch "$end")")"
  if [ "$status" != CONFIRMED ]; then echo "   booking A is already $status, nothing to do"; return; fi
  checkout_booking "$id" "$(epoch "$start")"
}

cmd_reset() {
  health
  login_both
  find_units

  # Resolve straight from OPEN or IN_REPAIR: Stefania's IncidentReport.resolve accepts both, so no
  # start-repair step is needed. The unit becomes AVAILABLE again once no incident keeps it out of use.
  step "Resolve open incidents on the demo units (note \"Demo reset\")"
  local id asset sev st start end
  if ((DRY)); then
    dry "GET /api/v1/admin/incidents?status=OPEN, then ?status=IN_REPAIR (only those on the 5 demo units)"
    dry "POST /api/v1/admin/incidents/<id>/resolve {\"resolutionNotes\":\"Demo reset\"} for each"
  else
    load_incidents
    [ -n "$INCIDENTS" ] || echo "   none open"
    while IFS=$'\t' read -r id asset sev st; do
      [ -n "$id" ] || continue
      TOKEN=$ADMIN_TOKEN
      api POST "/api/v1/admin/incidents/$id/resolve" '{"resolutionNotes":"Demo reset"}'
      [ "$CODE" = 200 ] || fail "resolve incident #$id answered $CODE ($(problem))"
      echo "   resolved #$id ($sev, was $st) on $(label_of "$asset")"
    done <<<"$INCIDENTS"
  fi

  # Only the demo student's own bookings (from their My reservations) on the 5 demo units: a booking moved
  # by the engine to Unit 2 is included, other students' bookings and other equipment are never touched.
  step "Return and cancel the demo student's bookings on the demo units"
  if ((DRY)); then
    dry "GET /api/v1/reservations/me?status=CONFIRMED&status=CHECKED_OUT&status=OVERDUE"
    dry "POST /api/v1/admin/reservations/<id>/return for each CHECKED_OUT / OVERDUE one (as admin)"
    dry "POST /api/v1/reservations/<id>/cancel for each CONFIRMED one (as the student; as admin once it has started)"
  else
    load_bookings
    [ -n "$BOOKINGS" ] || echo "   none active"
    local now; now=$(date +%s)
    while IFS=$'\t' read -r id asset st start end; do
      [ -n "$id" ] || continue
      local what; what="#$id on $(label_of "$asset"), $(slot "$(epoch "$start")" "$(epoch "$end")")"
      if ! is_demo_unit "$asset"; then echo "   left alone: $what (cancel it in My reservations if prep refuses)"; continue; fi
      case $st in
        CHECKED_OUT|OVERDUE)
          TOKEN=$ADMIN_TOKEN; api POST "/api/v1/admin/reservations/$id/return"
          [ "$CODE" = 200 ] || fail "return of #$id answered $CODE ($(problem))"
          echo "   returned on the desk: $what" ;;
        CONFIRMED)
          # A student may cancel only before the start; a missed pick-up (start already passed) can only be
          # cancelled by an admin (Calin's ReservationService.cancelReservation).
          if (($(epoch "$start") > now)); then TOKEN=$STUDENT_TOKEN; else TOKEN=$ADMIN_TOKEN; fi
          api POST "/api/v1/reservations/$id/cancel"
          if [ "$CODE" = 200 ]; then echo "   cancelled: $what"
          elif [ "$(problem_code)" = CANCELLATION_NOT_ALLOWED ]; then echo "   already closed meanwhile: $what"
          else fail "cancel of #$id answered $CODE ($(problem))"
          fi ;;
      esac
    done <<<"$BOOKINGS"
  fi

  step "After the reset"
  summary
}

case $CMD in
  check) cmd_check ;;
  prep) cmd_prep ;;
  checkout) cmd_checkout ;;
  reset) cmd_reset ;;
esac
