#!/usr/bin/env bash
# Fills an EMPTY campus-hub deployment (the AWS demo, after a DB wipe) with demo data through the
# public admin API: 6 categories, 3 lab rooms, 35 assets, and one demo student account.
# Safe to run again: every item is looked up first and only created when it is missing.
#
#   infra/scripts/demo-data.sh              create what is missing
#   infra/scripts/demo-data.sh --dry-run    print what would be sent, send nothing (no network at all)
#
# Settings (environment variables, all optional except the student e-mail):
#   BASE_URL              app URL, e.g. https://xxxx.cloudfront.net   (default: terraform output app_url)
#   ADMIN_EMAIL           admin login                                 (default: SSM /campus/ADMIN_EMAIL)
#   ADMIN_PASSWORD        admin password                              (default: terraform output admin_password)
#   AWS_REGION            region of the SSM parameter                 (default: eu-central-1)
#   DEMO_STUDENT_EMAIL    e-mail of the demo student (required; use an inbox you can read, SES sandbox)
#   DEMO_STUDENT_PASSWORD password for that student                   (required, never committed)
# Against a local app: BASE_URL=http://localhost:8080 ADMIN_EMAIL=admin@campus.test ADMIN_PASSWORD=password
set -euo pipefail

# The infra folder is the parent of this script's folder, wherever the repo is cloned.
INFRA=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
AWS_REGION=${AWS_REGION:-eu-central-1}
DRY=0
for arg in "$@"; do
  case $arg in
    --dry-run) DRY=1 ;;
    *) echo "unknown option: $arg"; exit 1 ;;
  esac
done

command -v curl >/dev/null || { echo "curl is missing"; exit 1; }
command -v jq >/dev/null || { echo "jq is missing"; exit 1; }

# ---------------------------------------------------------------- settings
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
: "${DEMO_STUDENT_PASSWORD:?set DEMO_STUDENT_PASSWORD (8 to 72 characters)}"

if ((DRY)); then
  ADMIN_EMAIL=${ADMIN_EMAIL:-<admin e-mail>}
else
  ADMIN_EMAIL=${ADMIN_EMAIL:-$(aws ssm get-parameter --region "$AWS_REGION" --name /campus/ADMIN_EMAIL --query Parameter.Value --output text 2>/dev/null || true)}
  ADMIN_PASSWORD=${ADMIN_PASSWORD:-$(terraform -chdir="$INFRA" output -raw admin_password 2>/dev/null || true)}
  [ -n "$ADMIN_EMAIL" ] || { echo "set ADMIN_EMAIL (SSM /campus/ADMIN_EMAIL was not readable)"; exit 1; }
  [ -n "${ADMIN_PASSWORD:-}" ] || { echo "set ADMIN_PASSWORD (terraform output admin_password failed)"; exit 1; }
fi

step() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }
fail() { printf '   \033[31mFAILED\033[0m %s\n' "$*"; exit 1; }

# api METHOD PATH [JSON]  ->  sets CODE (HTTP status) and BODY. The JSON (it holds passwords) goes on
# curl's stdin and the token through a /dev/fd file, so neither shows up in the process list (ps) or in
# any output.
# Bug fixed: the /dev/fd file used to be made while building the args array, and bash closes it as
# soon as that line ends, so curl found nothing to read. Now <(...) is written in the curl line itself.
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

created=0; existed=0
declare -A N_NEW N_OLD   # per kind counters for the summary
count() { # kind created|existed
  if [ "$2" = created ]; then N_NEW[$1]=$(( ${N_NEW[$1]:-0} + 1 )); created=$((created+1))
  else N_OLD[$1]=$(( ${N_OLD[$1]:-0} + 1 )); existed=$((existed+1)); fi
}

# ---------------------------------------------------------------- admin login
step "Login as admin ($ADMIN_EMAIL) on $BASE_URL"
if ((DRY)); then
  echo "   POST /api/v1/auth/login {\"email\":\"$ADMIN_EMAIL\",\"password\":\"***\"}"
else
  api POST /api/v1/auth/login "$(jq -n --arg e "$ADMIN_EMAIL" --arg p "$ADMIN_PASSWORD" '{email:$e,password:$p}')"
  [ "$CODE" = 200 ] || fail "admin login answered $CODE (wrong ADMIN_EMAIL / ADMIN_PASSWORD, or the app is not up?)"
  TOKEN=$(jq -r .accessToken <<<"$BODY")
  [ "$(jq -r .user.role <<<"$BODY")" = ADMIN ] || fail "this account is not an ADMIN"
  echo "   OK"
fi

# ---------------------------------------------------------------- categories
declare -A CAT_ID ROOM_ID
step "Categories"
CATEGORIES='Oscilloscopes|Digital storage oscilloscopes, waveform capture and signal analysis
Multimeters|Digital multimeters for voltage, current, resistance and continuity testing
Microcontrollers|Embedded development kits and prototyping boards (STM32, ESP32, Arduino)
3D Printers|Additive manufacturing, FDM and resin 3D printers for rapid prototyping
Sensors & Modules|Sensor breakout boards, displays, robotics modules and actuator kits
Power & Prototyping|Benchtop DC power supplies, soldering stations and prototyping accessories'

if ((DRY)); then existing_cats='[]'; else api GET /api/v1/categories; [ "$CODE" = 200 ] || fail "GET categories: $CODE"; existing_cats=$BODY; fi
while IFS='|' read -r name desc; do
  id=$(jq -r --arg n "$name" 'map(select(.name==$n))[0].id // empty' <<<"$existing_cats")
  if [ -n "$id" ]; then
    CAT_ID[$name]=$id; count categories existed; echo "   exists   $name"
  elif ((DRY)); then
    CAT_ID[$name]="<id of $name>"; count categories created
    echo "   POST /api/v1/admin/categories $(jq -nc --arg n "$name" --arg d "$desc" '{name:$n,description:$d}')"
  else
    api POST /api/v1/admin/categories "$(jq -nc --arg n "$name" --arg d "$desc" '{name:$n,description:$d}')"
    [ "$CODE" = 201 ] || fail "category $name: $CODE $BODY"
    CAT_ID[$name]=$(jq -r .id <<<"$BODY"); count categories created; echo "   created  $name"
  fi
done <<<"$CATEGORIES"

# ---------------------------------------------------------------- lab rooms (matched by code)
step "Lab rooms"
ROOMS='A101|Electronics & Instrumentation Lab|Building A, 1st Floor
B204|Embedded Systems Lab|Building B, 2nd Floor
C305|Prototyping & Fabrication Lab|Building C, 3rd Floor'

if ((DRY)); then existing_rooms='[]'; else api GET /api/v1/lab-rooms; [ "$CODE" = 200 ] || fail "GET lab-rooms: $CODE"; existing_rooms=$BODY; fi
while IFS='|' read -r code name building; do
  id=$(jq -r --arg c "$code" 'map(select(.code==$c))[0].id // empty' <<<"$existing_rooms")
  if [ -n "$id" ]; then
    ROOM_ID[$code]=$id; count rooms existed; echo "   exists   $code"
  elif ((DRY)); then
    ROOM_ID[$code]="<id of $code>"; count rooms created
    echo "   POST /api/v1/admin/lab-rooms $(jq -nc --arg c "$code" --arg n "$name" --arg b "$building" '{code:$c,name:$n,building:$b}')"
  else
    api POST /api/v1/admin/lab-rooms "$(jq -nc --arg c "$code" --arg n "$name" --arg b "$building" '{code:$c,name:$n,building:$b}')"
    [ "$CODE" = 201 ] || fail "lab room $code: $CODE $BODY"
    ROOM_ID[$code]=$(jq -r .id <<<"$BODY"); count rooms created; echo "   created  $code"
  fi
done <<<"$ROOMS"

# ---------------------------------------------------------------- assets (matched by serial number)
# Several units of the same model on purpose: when one is reported broken, the reassignment engine
# finds a same-model substitute for its future bookings (first in the same room, then another room).
# Columns: name | model | serial | description | category | room
step "Assets"
ASSETS='Rigol DS1054Z Digital Oscilloscope 1|DS1054Z|RIGOL-DS1054Z-001|50 MHz, 4-channel digital oscilloscope with 1 GSa/s real-time sample rate|Oscilloscopes|A101
Rigol DS1054Z Digital Oscilloscope 2|DS1054Z|RIGOL-DS1054Z-002|50 MHz, 4-channel digital oscilloscope with 1 GSa/s real-time sample rate|Oscilloscopes|A101
Rigol DS1054Z Digital Oscilloscope 3|DS1054Z|RIGOL-DS1054Z-003|50 MHz, 4-channel digital oscilloscope with 1 GSa/s real-time sample rate|Oscilloscopes|B204
Keysight DSOX1204G Oscilloscope 1|DSOX1204G|KEYSIGHT-1204G-001|70 MHz, 4-channel oscilloscope with built-in 20 MHz function generator|Oscilloscopes|A101
Keysight DSOX1204G Oscilloscope 2|DSOX1204G|KEYSIGHT-1204G-002|70 MHz, 4-channel oscilloscope with built-in 20 MHz function generator|Oscilloscopes|A101
Fluke 115 Digital Multimeter 1|Fluke 115|FLUKE-115-001|True-RMS digital multimeter for electrical field and bench testing|Multimeters|A101
Fluke 115 Digital Multimeter 2|Fluke 115|FLUKE-115-002|True-RMS digital multimeter for electrical field and bench testing|Multimeters|A101
Fluke 115 Digital Multimeter 3|Fluke 115|FLUKE-115-003|True-RMS digital multimeter for electrical field and bench testing|Multimeters|B204
Rigol DM3058E Bench Multimeter|DM3058E|RIGOL-DM3058E-001|5.5 digit dual-display precision bench digital multimeter|Multimeters|A101
STM32F4-Discovery Kit 1|STM32F407G-DISC1|STM32-DISC-001|ARM Cortex-M4 development board with on-board ST-LINK/V2-A debugger|Microcontrollers|B204
STM32F4-Discovery Kit 2|STM32F407G-DISC1|STM32-DISC-002|ARM Cortex-M4 development board with on-board ST-LINK/V2-A debugger|Microcontrollers|B204
STM32F4-Discovery Kit 3|STM32F407G-DISC1|STM32-DISC-003|ARM Cortex-M4 development board with on-board ST-LINK/V2-A debugger|Microcontrollers|B204
ESP32-S3 DevKit 1|ESP32-S3-DevKitC-1|ESP32-S3-001|Wi-Fi + BLE 5.0 development board with Xtensa 32-bit LX7 dual core|Microcontrollers|B204
ESP32-S3 DevKit 2|ESP32-S3-DevKitC-1|ESP32-S3-002|Wi-Fi + BLE 5.0 development board with Xtensa 32-bit LX7 dual core|Microcontrollers|B204
Prusa i3 MK3S+ 3D Printer 1|Prusa i3 MK3S+|PRUSA-MK3S-001|FDM 3D printer with automatic mesh bed leveling and magnetic heatbed|3D Printers|C305
Prusa i3 MK3S+ 3D Printer 2|Prusa i3 MK3S+|PRUSA-MK3S-002|FDM 3D printer with automatic mesh bed leveling and magnetic heatbed|3D Printers|C305
Bambu Lab X1-Carbon 3D Printer|X1-Carbon|BAMBU-X1C-001|High-speed multi-material 3D printer with dual auto-leveling and AI lidar|3D Printers|C305
Arduino Uno R3 Dev Board 1|Arduino Uno R3|ARDUINO-UNO-001|ATmega328P microcontroller board with 14 digital I/O pins and 6 analog inputs|Microcontrollers|B204
Arduino Uno R3 Dev Board 2|Arduino Uno R3|ARDUINO-UNO-002|ATmega328P microcontroller board with 14 digital I/O pins and 6 analog inputs|Microcontrollers|B204
Arduino Uno R3 Dev Board 3|Arduino Uno R3|ARDUINO-UNO-003|ATmega328P microcontroller board with 14 digital I/O pins and 6 analog inputs|Microcontrollers|B204
DS18B20 Temperature Sensor Kit 1|DS18B20 temperature sensor kit|SENSOR-DS18B20-001|1-Wire digital temperature sensor probe with 4.7k pull-up breakout resistor|Sensors & Modules|B204
DS18B20 Temperature Sensor Kit 2|DS18B20 temperature sensor kit|SENSOR-DS18B20-002|1-Wire digital temperature sensor probe with 4.7k pull-up breakout resistor|Sensors & Modules|B204
HC-SR04 Ultrasonic Distance Sensor Kit 1|HC-SR04 ultrasonic sensor kit|SENSOR-HCSR04-001|Ultrasonic sonar distance ranging sensor module (2cm - 400cm range)|Sensors & Modules|B204
HC-SR04 Ultrasonic Distance Sensor Kit 2|HC-SR04 ultrasonic sensor kit|SENSOR-HCSR04-002|Ultrasonic sonar distance ranging sensor module (2cm - 400cm range)|Sensors & Modules|B204
16x2 I2C LCD Character Display Kit 1|16x2 I2C LCD module kit|DISPLAY-LCD1602-001|HD44780 1602 LCD with PCF8574 I2C adapter backpack (address 0x27)|Sensors & Modules|B204
16x2 I2C LCD Character Display Kit 2|16x2 I2C LCD module kit|DISPLAY-LCD1602-002|HD44780 1602 LCD with PCF8574 I2C adapter backpack (address 0x27)|Sensors & Modules|B204
2WD Smart Robot Car Chassis + L298N Kit 1|2WD robot chassis + L298N kit|ROBOT-2WD-001|2-wheel drive robot chassis kit with dual DC gear motors, optical encoders, and L298N driver|Sensors & Modules|C305
2WD Smart Robot Car Chassis + L298N Kit 2|2WD robot chassis + L298N kit|ROBOT-2WD-002|2-wheel drive robot chassis kit with dual DC gear motors, optical encoders, and L298N driver|Sensors & Modules|C305
Solderless Breadboard + Jumper Wire Kit 1|Breadboard + jumper wire kit|PROTO-BB-001|830-tie point full-size breadboard with 65-piece jumper wires|Power & Prototyping|A101
Solderless Breadboard + Jumper Wire Kit 2|Breadboard + jumper wire kit|PROTO-BB-002|830-tie point full-size breadboard with 65-piece jumper wires|Power & Prototyping|B204
Solderless Breadboard + Jumper Wire Kit 3|Breadboard + jumper wire kit|PROTO-BB-003|830-tie point full-size breadboard with 65-piece jumper wires|Power & Prototyping|C305
Rigol DP832 Triple-Output Power Supply 1|DP832|RIGOL-DP832-001|3-channel programmable DC bench power supply (30V/3A, 30V/3A, 5V/3A; 195W total)|Power & Prototyping|A101
Rigol DP832 Triple-Output Power Supply 2|DP832|RIGOL-DP832-002|3-channel programmable DC bench power supply (30V/3A, 30V/3A, 5V/3A; 195W total)|Power & Prototyping|A101
Hakko FX-888D Digital Soldering Station 1|FX-888D|HAKKO-FX888D-001|70W ESD-safe digital temperature adjustable soldering station (50-480 C)|Power & Prototyping|A101
Hakko FX-888D Digital Soldering Station 2|FX-888D|HAKKO-FX888D-002|70W ESD-safe digital temperature adjustable soldering station (50-480 C)|Power & Prototyping|C305'

# The list answers at most 100 per page (PageRequests.DEFAULT_MAX_PAGE_SIZE), so read every page.
# It includes retired assets, so a retired demo unit is not created a second time.
existing_serials=''
if ! ((DRY)); then
  page=0
  while :; do
    api GET "/api/v1/assets?size=100&page=$page&sort=serialNumber,asc"; [ "$CODE" = 200 ] || fail "GET assets: $CODE"
    existing_serials+=$(jq -r '.content[].serialNumber' <<<"$BODY")$'\n'
    page=$((page+1)); [ "$page" -lt "$(jq -r .totalPages <<<"$BODY")" ] || break
  done
fi
while IFS='|' read -r name model serial desc cat room; do
  if grep -qxF "$serial" <<<"$existing_serials"; then
    count assets existed; echo "   exists   $serial"; continue
  fi
  payload=$(jq -nc --arg n "$name" --arg m "$model" --arg s "$serial" --arg d "$desc" \
    --arg c "${CAT_ID[$cat]}" --arg r "${ROOM_ID[$room]}" \
    '{name:$n,model:$m,serialNumber:$s,description:$d,categoryId:($c|tonumber? // $c),labRoomId:($r|tonumber? // $r)}')
  if ((DRY)); then
    count assets created; echo "   POST /api/v1/admin/assets $payload"
  else
    api POST /api/v1/admin/assets "$payload"
    [ "$CODE" = 201 ] || fail "asset $serial: $CODE $BODY"
    count assets created; echo "   created  $serial"
  fi
done <<<"$ASSETS"

# ---------------------------------------------------------------- demo student
# Register answers 409 when the e-mail exists; then we only check that the login works.
step "Demo student ($DEMO_STUDENT_EMAIL)"
student_payload=$(jq -nc --arg e "$DEMO_STUDENT_EMAIL" --arg p "$DEMO_STUDENT_PASSWORD" '{email:$e,password:$p,fullName:"Demo Student"}')
if ((DRY)); then
  count students created
  echo "   POST /api/v1/auth/register {\"email\":\"$DEMO_STUDENT_EMAIL\",\"password\":\"***\",\"fullName\":\"Demo Student\"}"
else
  saved_token=$TOKEN; TOKEN=""
  api POST /api/v1/auth/login "$(jq -nc --arg e "$DEMO_STUDENT_EMAIL" --arg p "$DEMO_STUDENT_PASSWORD" '{email:$e,password:$p}')"
  if [ "$CODE" = 200 ]; then
    count students existed; echo "   exists   (login works)"
  elif [ "$CODE" != 401 ]; then
    # 429 (login rate limit, #388) or a server error: registering now would only hide the real cause.
    fail "student login answered $CODE $BODY"
  else
    api POST /api/v1/auth/register "$student_payload"
    [ "$CODE" = 201 ] || fail "register student: $CODE $BODY (an account with this e-mail may exist with another password)"
    count students created; echo "   created"
  fi
  TOKEN=$saved_token
fi

# ---------------------------------------------------------------- summary
step "Summary$( ((DRY)) && echo ' (dry run, nothing sent)')"
printf '   %-12s %8s %8s\n' "" "created" "existed"
for kind in categories rooms assets students; do
  printf '   %-12s %8s %8s\n' "$kind" "${N_NEW[$kind]:-0}" "${N_OLD[$kind]:-0}"
done
echo "   total        $(printf '%8s %8s' "$created" "$existed")"
echo "   demo student: $DEMO_STUDENT_EMAIL (password: the DEMO_STUDENT_PASSWORD you set)"

# What the M2 rehearsal (#405) breaks and what should take over. The three Rigol DS1054Z units are
# the same model: the engine's SameModelStrategy picks 002 (same room A101) first; the Keysight
# scopes are the same-category fallback (SameCategoryStrategy).
step "For the rehearsal"
echo "   student books:       Rigol DS1054Z Digital Oscilloscope 1 (RIGOL-DS1054Z-001, room A101)"
echo "   admin reports HIGH:  the same asset -> UNDER_MAINTENANCE"
echo "   expected substitute: Rigol DS1054Z Digital Oscilloscope 2 (RIGOL-DS1054Z-002), then 3, then a Keysight DSOX1204G"
