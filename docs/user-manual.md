# User Manual: Campus Equipment & Incident Hub

**Author:** Vișan Ștefania (frontend lead) · **Applies to:** `main` on 7 Dec 2026 (feature freeze), locally and on AWS

**Who it is for:** students who book lab equipment, and lab admins who run the desk. No technical knowledge needed.

The pictures are in `docs/screenshots/manual/` (light mode; desktop, plus one phone picture per part). Every screen also works on a phone and in dark mode (the sun/moon button, top right).

---

## 1. Getting started

### 1.1 Open the app

| Where | Address |
|---|---|
| On AWS (demo) | the CloudFront address the team gives you |
| On a laptop (development) | <http://localhost:5173> |

Test accounts on a laptop: `student1@campus.test`, `student2@campus.test`, `admin@campus.test`, password `password`. In development the Sign in page also lists them: press one to fill the form.

### 1.2 Create an account and log in

1. On **Sign in**, choose **Create an account**.
2. Enter your full name, your university e-mail and a password of 8 to 72 characters, then press **Create account**. You are logged in at once.
3. Next time, enter your e-mail and password on **Sign in**.

If you opened a page while logged out (for example a report form from a link), you come back to that same page after logging in, as long as your role can open it.

![Sign in](screenshots/manual/01-sign-in.png)

### 1.3 Forgot your password

1. On **Sign in**, choose **Forgot password?**.
2. Enter your e-mail and send. The answer is the same whether the account exists or not, so nobody can find out who is registered.
3. Open the link from the e-mail within **30 minutes** and choose a new password. Each link works once.
4. Log in with the new password. Every device that was still logged in with the old password is logged out.

### 1.4 The screen

- **Side menu (left):** the pages you can use. Students see *Equipment* and *Mine*; admins see *Operations* and *Equipment*.
- **Your name (bottom left):** opens **My account**. The arrow next to it logs you out.
- **Top bar:** the page title, the **bell** (your saved notifications) and the light/dark theme button.
- **Live notifications:** a card bottom right for 8 seconds when something happens to your bookings or reports, whatever page you are on. The same message is kept in the bell.

On a phone the menu hides behind the **☰** button; close it with the **X** at the top or the Escape key.

![The screen, with the bell open](screenshots/manual/02-layout-bell.png)

### 1.5 Notifications (the bell)

The bell shows how many notifications you haven't read. Open it to see the list (newest first); clicking one marks it read, **Mark all read** clears the count. On AWS the same messages also arrive by e-mail, unless you turned e-mails off (1.6).

### 1.6 My account

Click your name at the bottom of the side menu.

| Section | What you can do |
|---|---|
| Header | See your name, role, e-mail and the day you joined |
| Profile | Change your full name. **Cancel** and **Save name** appear once you type |
| Notifications | Turn **E-mail notifications** on or off. Notifications inside the app always show |
| Security | **Change password**: the current password, then the new one twice. You stay logged in on this device |

![My account](screenshots/manual/03-my-account.png)

---

## 2. For students

### 2.1 Find equipment (Catalog)

1. Open **Catalog**.
2. Search by name, model or serial number, or filter by category, lab room or status. **Clear filters** resets them. On a phone the filters fold behind **Filters**, so the equipment shows first.
3. **Free in this slot:** pick a weekday, a time and a length, and the catalog counts which units are free then; turn on **Only free** to hide the busy ones.
4. Each card shows the equipment, its model and room, and a badge: **Available**, **Under repair** or **Retired**.
5. **Details** opens the equipment page; **Quick Book** goes straight to booking.

![Catalog with the Free in this slot filter](screenshots/manual/04-catalog.png)

### 2.2 Book a time slot

1. From the catalog (**Quick Book**) or the equipment page (**Reserve this Equipment**), the booking calendar opens.
2. Pick a day (**Today**, or the arrows for other weeks), then a start time on the grid and a length. On a phone: tap a day, then a start time from the list; **Confirm** stays at the bottom of the screen.
3. Optional: **Hold this slot for 1 minute** keeps it for you while you decide; a countdown shows the time left, and **Release** gives it back.
4. Press **Confirm booking** (or **Confirm reservation** while you hold the slot). The booking appears in **My reservations** as *Confirmed*.

**Booking rules**

| Rule | Value |
|---|---|
| Days and hours | Monday to Friday, 08:00 to 20:00 (campus time) |
| Start | on the hour or the half hour (:00 or :30) |
| Length | 30 minutes to 4 hours |
| How far ahead | at most 14 days |
| Active bookings | at most 2 at a time (a project kit counts as 1) |

If the slot is taken, the calendar shows other free units of the **same model** (**Switch unit**) and the **Next free slots on this unit**.

![Booking calendar with a slot chosen](screenshots/manual/05-booking-calendar.png)
![Booking on a phone](screenshots/manual/05b-booking-phone.png)

### 2.3 The slot is taken: join the waitlist

Under **Need this exact slot?** press **Waitlist**. If the slot becomes free (someone cancels or doesn't show up), you get it automatically, in the order people joined, and a notification tells you. You can be on at most **5** waitlists. **Leave waitlist** is in My reservations, under *My waitlist*.

### 2.4 Book a whole project kit (Projects)

1. Open **Projects** and pick a project (search works in English and Romanian, also without diacritics).
2. Choose the day and the time, then **Check availability**.
3. **Reserve all** books every piece of the kit together: all or nothing.

### 2.5 My reservations

At the top, a short message tells you if a booking was **moved** or **cancelled** by the system since your last visit. Below it, **My usage** sums up your bookings, and the list itself.

| Button | What it does | When |
|---|---|---|
| **Cancel** | Cancels the booking | before it starts |
| **Cancel bundle** | Cancels the whole project kit | before it starts |
| **Extend** | Makes the booking longer | within the 4 h / 20:00 limits, if the next slot is free |
| **Transfer** | Offers the booking to a classmate (by account number), who must **Accept** or **Decline** | before it starts |
| **Show pickup pass** | Opens the code for the desk | today's confirmed bookings |
| **Report** | Reports a problem with this equipment (see 2.7) | any booking |
| **Book again** | Opens the calendar on the same equipment | past bookings |
| **Sync to my calendar** | Creates a private calendar link (Google, Outlook, Apple) | any time |

Badges you may see:
- **Moved from …**: the equipment broke and the system moved you to an identical unit. Same time, nothing to do.
- **Auto-cancelled**: no replacement was free, so the booking was cancelled. Hover the badge to see why.

After you return equipment, the past booking asks **Was it working?**: a thumbs up, or a thumbs down with a short note and **Send**. A thumbs down helps admins spot units that keep failing.

The list updates by itself when a notification arrives.

![My reservations with a moved booking](screenshots/manual/06-my-reservations.png)
![My reservations on a phone](screenshots/manual/06b-my-reservations-phone.png)

### 2.6 Pick up and return at the desk

1. Come to the desk from **15 minutes before** the start to **30 minutes after** it. Later than that, the booking becomes a *no-show* and the slot is freed for others.
2. Open **Pickup pass**: the desk scans the QR code or types the 6-digit code (it changes every 30 seconds).
3. Bring the equipment back before the end. After the end it is *overdue* and blocks the unit for the next student.

![Pickup pass](screenshots/manual/07-pickup-pass.png)

### 2.7 Report a problem

From **My incidents → Report a problem**, from the equipment page, or from **Report** next to a booking:

1. **Equipment** is filled in when you come from a booking or the equipment page.
2. **What is wrong?**: a short description.
3. **How bad is it?**

| Severity | What happens |
|---|---|
| Low / Medium | The equipment stays in use until an admin starts the repair |
| High / Critical | The equipment is taken out of use at once, and its future bookings are moved to an identical unit |

4. **Photo (optional):** **Take photo** opens the phone camera, **Choose file** picks an image. Large phone photos are shrunk automatically (JPEG, PNG or WebP, up to 5 MB).
5. Press **Report**.

You can have at most **3 open reports** at a time. If you report the equipment you have checked out right now, the report is linked to that booking.

![Report a problem with a photo](screenshots/manual/08-report-problem.png)
![Report a problem on a phone](screenshots/manual/08b-report-problem-phone.png)

### 2.8 Follow your reports (My incidents)

**My incidents** lists your reports. Click the `#` number to open **Incident details**: the description, the photo (you can add or replace it while the report is open), the history and the status. When an admin resolves or rejects it, you get a notification with their note.

---

## 3. For admins

After login, admins start on the **Reservations desk**.

### 3.1 Reservations desk

Three tabs: **To pick up** (for the chosen day), **Out now**, **Overdue**.

| Action | How |
|---|---|
| Find a student | **Scan student pass** (camera on the QR code, or student ID + 6-digit code). The desk then shows only that student; **Show all students** clears it. From **Users → Bookings** the desk opens already filtered |
| Hand out | **Check out** on the row (from 15 minutes before to 30 minutes after the start) |
| Take back | **Return** on the **Out now** or **Overdue** tab |
| Equipment came back broken | **Report damage** on the row: the report form opens with the equipment filled in |
| Write to the student | **Contact** on the row: a message that arrives live, in the bell and by e-mail |

![Reservations desk](screenshots/manual/09-desk.png)
![Reservations desk on a phone](screenshots/manual/09b-desk-phone.png)

### 3.2 Incident queue and incident details

1. **Incident queue** lists the reports by status. On **Open** and **In repair** the most urgent come first (Critical, High, Medium, Low, then the one waiting longest). **Contact** writes to the reporter; **Read full report** or the `#` number opens the details.
2. On **Incident details**:
   - **Start repair**: the equipment is out of use from now on (for Low/Medium reports this is the moment its bookings get moved);
   - **Resolve** with a note: the problem is fixed;
   - **Reject** with a note: there was no real problem;
   - **Affected bookings**: which bookings this report moved or cancelled, and whose.
3. The equipment becomes available again only when **no other open report** keeps it out of use. The reporter is notified.

![Incident queue](screenshots/manual/10-incident-queue.png)
![Incident details with Affected bookings](screenshots/manual/11-incident-details.png)

### 3.3 What the system did by itself

| Page | What it shows |
|---|---|
| **Reassignment log** | Every automatic move or cancel: when, why (incident or retired unit), the booking, the student, the old and new unit, the outcome and how the substitute was chosen. Filter **All / Moved / Cancelled**; the student and the booking open the desk filtered to that student |
| **Maintenance simulator** | Pick a unit and a time window and see which bookings *would* be moved or cancelled if it broke. Changes nothing |
| **Equipment health** | Units that keep breaking (last 90, 180 or 365 days), counted per 100 hours of real use and compared with the identical units, plus the students' "Was it working?" complaints. **Inspect** = check it now, **Watch** = keep an eye on it. A `*` means fewer than 10 hours of use, so read the number with care. **How is this calculated?** explains the rule |
| **Audit log** | Who did what and when, with filters (action, user, entity, dates) |

![Reassignment log](screenshots/manual/12-reassignment-log.png)
![Equipment health](screenshots/manual/13-equipment-health.png)

### 3.4 Inventory

**Inventory** has three tabs: equipment (**Add Equipment**, edit, retire), categories and lab rooms. Equipment is never deleted, only **retired**: its future bookings are moved or cancelled, and the history stays. On the equipment page, **Print label** prints a QR label to stick on the unit.

![Inventory](screenshots/manual/14-inventory.png)

### 3.5 Users

**Users**: search by name or e-mail, filter by role and status, **Disable** / **Enable** an account, **Make admin** / **Make student**. **Reports** shows that user's problem reports; **Bookings** opens the desk filtered to them. A disabled user is logged out at once and their upcoming bookings are cancelled. You cannot change your own account, and the last enabled admin always stays.

![Users](screenshots/manual/15-users.png)

---

## 4. When something goes wrong

| Message | What to do |
|---|---|
| "Wrong email or password." | Check both, or use **Forgot password?** |
| "Too many attempts…" | Wait a minute, then try again |
| "Cannot reach the server…" | The server is restarting: press **Try again** after 30 seconds |
| "This page could not be loaded" | The app was just updated or the connection dropped: press **Reload page** |
| The slot is refused | Check the booking rules in 2.2; the message says which one |
| "You already have 2 active bookings…" | Cancel or finish one first |
| Photo refused | Use JPEG, PNG or WebP; **Take photo** shrinks it for you |
| No live notification arrived | Open the bell or reload the page; the change is in My reservations anyway, and on AWS an e-mail is also sent (if turned on) |
