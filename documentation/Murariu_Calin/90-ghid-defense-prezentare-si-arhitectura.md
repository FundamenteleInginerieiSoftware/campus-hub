# 90. Ghid de Defense — Cum Prezinți Partea Ta, Arhitectura & Baza de Date

Acest document este ghidul tău de prezentare pentru susținerea proiectului (**Campus Equipment & Incident Hub**). Acoperă **strict partea ta** (Călin Murariu — Membru 3: `reservation`, `reassignment`, `common/time`, `architecture/`, paginile tale de frontend și rolul de **Test Lead**).

---

## 1. Pitch-ul de 2 minute (Ce spui prima dată când te întreabă profesorul)

> *"Eu am fost responsabil de nucleul operațional al aplicației: **modulul de rezervări (`reservation`)**, **motorul automat de reasignare (`reassignment`)**, **ceasul centralizat (`common/time`)**, **regulile de arhitectură (`ArchUnit`)**, **paginile de frontend pentru studenți și simulator**, precum și **coordonarea testării (Test Plan, JaCoCo, PITest)**.*
>
> *Pe scurt, sistemul meu garantează două lucruri critice:*
> *1. **Zero double-booking sub concurență:** doi studenți nu pot rezerva același echipament pe intervale suprapuse nici măcar dacă apasă simultan, datorită lock-urilor pesimiste ordonate într-un DAG global (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`).*
> *2. **Continuitate automată la defecțiuni:** când un echipament se strică (`AssetDamagedEvent`) sau este retras (`AssetRetiredEvent`), motorul de reasignare pornește asincron după commit (`AFTER_COMMIT`), caută un înlocuitor liber prin pattern-ul **Strategy** (`SameModelStrategy`, apoi `SameCategoryStrategy`, cu preferință pentru aceeași sală), și procesează fiecare rezervare într-o tranzacție izolată (`REQUIRES_NEW`) ca un eșec izolat să nu dea rollback la celelalte rezervări sau la incident."*

---

## 2. Harta completă a codului tău (Ce fișier face ce)

### Backend (`backend/src/main/java/com/campus/`)

| Pachet / Clasă | Ce face (pe scurt) |
|---|---|
| `common/time/ClockConfig.java` | Furnizează bean-ul `Clock` pe fusul `Europe/Bucharest`. Nimeni nu are voie să apeleze `LocalDateTime.now()` fără `Clock` (verificat de ArchUnit). |
| `reservation/api/ReservationApi.java` | **Singura** interfață publică pe care alte module (`incident`, `reassignment`, `project`) au voie să o importe. Expune metodele de interogare și mutare (`moveToAsset`, `forceCancel`, `bookBundle`, `findById`, `findOwnerIdsByReservationIds` etc.). |
| `reservation/service/ReservationService.java` | Operațiile de scriere pentru rezervări: `createReservation`, `bookBundle`, `extendReservation`, `cancelReservation`, `cancelBundle`, plus implementarea `ReservationApi`. |
| `reservation/service/ReservationQueryService.java` | Citiri și căutări: `getMyReservations`, `getMySummary` ("My usage"), `checkAvailability`, `findNextFreeSlots`, `getBundle`. |
| `reservation/service/ReservationDeskService.java` | Operațiile de la birou (admin): check-out, return (inclusiv din `OVERDUE`), desk lookup. |
| `reservation/service/ReservationLifecycleService.java` & `ReservationLifecycleTransitionService.java` | Job-urile automate `@Scheduled`: expiră hold-urile, marchează `NO_SHOW` (după 30 min de la start), marchează `OVERDUE` (după `endTime` + declanșează **preventive cascade**), trimite remindere pre-pickup (30m) și pre-return (15m), promovează waitlist-ul la reparație. |
| `reservation/service/ReservationSlotValidator.java` | Validează regulile de timp: L–V `08:00–20:00`, aliniere la `:00` / `:30`, durată `30m–4h`, orizont maxim `14 zile`, nu în trecut. |
| `reservation/service/ReservationServiceSupport.java` | Helperi partajați: verificarea quotei (`< 2` sesiuni active), IDOR (`404` dacă nu e al tău), `truncatedNow(clock)`. |
| `reservation/service/HoldService.java` | Rezervări temporare de **1 minut** (`reservation_holds`) cât timp studentul confirmă în UI; previne coliziunile la checkout. |
| `reservation/service/TransferService.java` | Transfer peer-to-peer între studenți (`PENDING` -> `ACCEPTED` / `REJECTED` / `CANCELLED`), max 3/24h, cu lock pe quota destinatarului la accept. |
| `reservation/service/WaitlistService.java` & `WaitlistPromotionListener.java` | Coadă FIFO pe sloturi ocupate (max 5 intrări active/student); promovare automată `AFTER_COMMIT` la `SlotFreedEvent` (cancel, return, no-show, hold expirat). |
| `reservation/service/CalendarFeedService.java`, `CalendarTokenService.java`, `IcsWriter.java` | Feed privat iCalendar (`.ics`) RFC 5545 cu token 256-bit (stocat ca hash SHA-256 în `calendar_feeds`). |
| `reservation/service/IdempotencyService.java` | Cheie `Idempotency-Key` cu amprentă SHA-256 pe `POST /api/v1/reservations` (evită dublarea rezervării la retry-uri de rețea). |
| `reassignment/service/LocalAssetDamagedListener.java` & `LocalAssetRetiredListener.java` | **Observer Pattern:** ascultă `AssetDamagedEvent` (când `app.messaging.sqs.enabled=false`) și `AssetRetiredEvent` în `@Async` + `@TransactionalEventListener(AFTER_COMMIT)`. |
| `reassignment/service/ReassignmentService.java` | Orchestrează reasignarea pentru toate rezervările viitoare `CONFIRMED` ale asset-ului afectat, plus endpoint-ul filtrabil `GET /api/v1/admin/reassignments`. |
| `reassignment/service/ReassignmentBookingProcessor.java` | Procesează o singură rezervare într-o tranzacție izolată `TransactionTemplate(PROPAGATION_REQUIRES_NEW)`, cu retry pe erori tranziente PostgreSQL (`40P01`, `55P03`, `40001`). |
| `reassignment/service/SubstituteStrategy.java`, `SameModelStrategy.java`, `SameCategoryStrategy.java` | **Strategy Pattern:** `@Order(1)` același model -> `@Order(2)` aceeași categorie, sortat aceeași sală prima dată (`labRoomId`), apoi `id ASC`. |
| `reassignment/service/MaintenanceImpactSimulator.java` | Dry-run read-only (`POST /api/v1/admin/reassignments/simulate`): simulează ce s-ar reasigna / anula forțat fără să scrie în DB (scor `1×reassigned + 3×forceCancelled`). |

### Teste de Arhitectură (`backend/src/test/java/com/campus/architecture/`)
- `ModuleBoundaryArchitectureTest.java`: garantează că niciun modul nu importă pachetele interne (`domain`, `repository`, `service`, `web`) ale altui modul — doar `.api`.
- `CodingConventionsArchitectureTest.java`: interzice `LocalDateTime.now()` fără `Clock`, interzice returnarea `@Entity` din controllere, interzice `@Transactional` pe controllere/repository-uri, interzice `javax.*`, verifică `@Enumerated(EnumType.STRING)` pe toate enum-urile din entități.

---

## 3. Granițele dintre module (De ce sunt așa)

```
catalog.api, user.api        <── reservation (NU depinde de incident sau reassignment!)
catalog.api, reservation.api,
incident.api, user.api       <── reassignment
```

**Întrebare clasică la defense:** *"De ce `reservation` nu depinde de `reassignment`?"*
- Dacă `reservation` ar importa `reassignment`, am avea **ciclu de dependență** (`reassignment -> reservation -> reassignment`), pe care **ArchUnit îl blochează**.
- De aceea, la **preventive cascade** (când un asset e `OVERDUE` și `ReservationLifecycleService` mută rezervarea următoare), mutarea se face în `reservation` și scrie în `audit_logs`, fără să scrie în `reassignment_log`.

---

## 4. Tabelele și migrările tale Flyway

1. **`reservations`**: rezervarea propriu-zisă (`user_id`, `asset_id`, `original_asset_id`, `bundle_id`, `start_time`, `end_time`, `status`, `pickup_code`, `pickup_reminded_at`, `return_reminded_at`, `@Version`). Index parțial pe `(asset_id, start_time, end_time)` pentru statusurile active.
2. **`reservation_holds`**: lock temporar de 1 minut (`ACTIVE`, `CONFIRMED`, `RELEASED`, `EXPIRED`) cu `expires_at`.
3. **`reservation_transfers`**: transferuri P2P (`PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`).
4. **`calendar_feeds`**: token-uri SHA-256 unice per `user_id` (upsert atomic `ON CONFLICT (user_id) DO UPDATE`).
5. **`waitlist_entries`**: coadă FIFO (`WAITING`, `PROMOTED`, `CANCELLED`, `EXPIRED`, `SKIPPED_QUOTA_FULL`), index unic parțial `uq_waitlist_active_slot` pe `(asset_id, user_id, start_time, end_time) WHERE status = 'WAITING'`.
6. **`reassignment_log`**: audit imutabil (`incident_id` nullable cu FK la `incident_reports`, `triggered_by` `INCIDENT | RETIRED`, `reservation_id`, `from_asset_id`, `to_asset_id`, `outcome` `REASSIGNED | FORCE_CANCELLED`, `strategy_used`).
