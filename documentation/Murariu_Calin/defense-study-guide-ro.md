# Personal Defense Study Guide (Romanian)

> *Personal study notes in Romanian for Calin Murariu's defense preparation: 2-minute pitch, owned code map, module boundaries, concurrency & reassignment internals, frontend pages, QA metrics, and top 12 Q&As.*

---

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

---

# 91. Ghid de Defense — Cum Funcționează Backend-ul (Concurență, Waitlist, Reassignment)

Aici ai mecanismele interne pas cu pas, exact așa cum trebuie explicate dacă profesorul deschide codul și întreabă *"cum funcționează metoda asta?"*.

---

## 1. Formula de Overlap & De ce `SELECT FOR UPDATE`

### Formula matematică
Două intervale $[S_1, E_1)$ și $[S_2, E_2)$ se suprapun dacă și numai dacă:
```sql
r.startTime < :endTime AND r.endTime > :startTime
```
- Dacă una se termină la `15:00` și alta începe la `15:00`, `15:00 < 15:00` e **fals** -> rezervările back-to-back sunt permise.
- Verifică doar statusurile active: `ReservationStatus.ACTIVE_STATUSES` = `CONFIRMED`, `CHECKED_OUT`, `OVERDUE`.

### De ce `SELECT FOR UPDATE` pe `Asset` și nu `@Version`?
- `@Version` (optimistic locking) detectează conflicte doar când două tranzacții modifică **aceeași linie existentă**.
- Când doi studenți rezervă același echipament simultan, ei inserează **două linii noi** în `reservations`. Nu există o linie comună în `reservations` pe care `@Version` să o poată bloca.
- Soluția: `catalogApi.lockForBooking(assetId)` face `SELECT ... FOR UPDATE` pe linia echipamentului din tabela `assets`. A doua tranzacție așteaptă la nivelul bazei de date până când prima face `COMMIT`; apoi vede noua rezervare în `existsOverlap(...)` și întoarce `409 RESERVATION_CONFLICT`.

---

## 2. Global Lock DAG (Prevenirea Deadlock-urilor)

Toate fluxurile de scriere respectă **strict** aceeași ordine a lock-urilor:

```
1. Quota (pg_advisory_xact_lock(1, userId))
   ↓
2. Reservation (SELECT ... FOR UPDATE ORDER BY id ASC)
   ↓
3. Asset (catalogApi.lockForBooking(assetId), sortat crescător la bundle)
   ↓
4. Transfer (findByIdForUpdate)
   ↓
5. Waitlist (findByAssetIdAndStatusForUpdate)
   ↓
6. Hold (findByIdForUpdate / findActiveOverlappingForUserAndAssetsForUpdate ORDER BY id ASC)
```

**De ce există acest DAG?**
- Fără o ordine unică, un `createReservation` (care ia `Asset` apoi verifică `Quota`) și un `acceptTransfer` sau `UserDisabledReservationListener` (care ia `Quota` apoi `Reservation`/`Asset`) s-ar putea bloca reciproc într-un **deadlock AB-BA**.
- `lockUserQuota(userId)` folosește `pg_advisory_xact_lock(1, userId)` în PostgreSQL — funcționează inclusiv când studentul are `0` rezervări în tabelă.
- După `lockUserQuota`, se apelează întotdeauna `userApi.findActiveRole(userId)` ca să prindă cazul în care un admin tocmai a dezactivat userul (`403 USER_DISABLED`).
- La **bundle** (`bookBundle`), ID-urile asset-urilor sunt sortate crescător (`assetIds.stream().sorted()`) înainte de `lockForBooking`, eliminând deadlock-ul între două bundle-uri cu aceleași echipamente în ordine inversă.

---

## 3. Fluxul `createReservation` pas cu pas (`ReservationService`)

1. **Validări de timp** (`ReservationSlotValidator`): în prezent/viitor (cu `Clock`), `08:00–20:00`, L–V, `:00`/`:30`, `30m–4h`, max `14 zile` înainte.
2. **Idempotency** (`IdempotencyService`): dacă există header `Idempotency-Key`, verifică amprenta SHA-256 (replay -> același răspuns; alt body -> `409`).
3. **Lock 1 — Quota:** `lockUserQuota(userId)` + verificare `findActiveRole(userId)` (`ADMIN` sare peste limita de 2).
4. **Lock 2 — Asset:** `catalogApi.lockForBooking(assetId)` + verificare `isBookable(assetId)` (`AVAILABLE`).
5. **Verificare overlap:** `ReservationRepository.existsOverlap` + `ReservationHoldRepository.existsActiveOverlap` (excluzând propriile hold-uri active pe același slot).
6. **Verificare limită:** `countBookingSessionsByUserIdAndStatusIn(userId, ACTIVE_STATUSES) < 2` (un bundle cu `bundle_id != null` se numără ca **o singură sesiune** via `COALESCE(bundle_id, id)`).
7. **Confirmare hold propriu + Salvare:** dacă studentul avea un hold activ pe același slot, îl blochează `FOR UPDATE ORDER BY id ASC` și îl marchează `CONFIRMED`, apoi salvează `Reservation` cu `pickupCode` și înregistrează în `AuditService`.

---

## 4. Waitlist FIFO & `RETRY_FOR_EARLIER_HEAD` (`WaitlistService`)

De ce este specială promovarea din waitlist?
- Nu știm cine este primul student eligibil din coadă **înainte** să citim `waitlist_entries`, dar DAG-ul cere să blocăm `Quota(userId)` **înainte** de `Asset` și `Waitlist`!
- **Soluția (Peek-then-Lock):**
  1. `peekNextCandidate` rulează o tranzacție `readOnly` (`REQUIRES_NEW`, fără lock-uri) și află `expectedUserId` al primului student `WAITING`.
  2. `processNextPromotionStep` deschide tranzacția de scriere (`REQUIRES_NEW`) și ia lock-urile în ordinea corectă: `Quota(expectedUserId) -> Asset -> Waitlist -> Hold`.
  3. Dacă între peek și lock a apărut o intrare mai veche în coadă (sau s-a schimbat capul cozii), metoda întoarce `RETRY_FOR_EARLIER_HEAD` (până la 10 încercări), eliberează lock-urile și reia `peek` — **nu inversează niciodată ordinea DAG**.
- Declanșare: `SlotFreedEvent` + `@TransactionalEventListener(AFTER_COMMIT)` (`WaitlistPromotionListener`) la cancel, return, no-show, hold expirat sau reparație asset.

---

## 5. Auto-Reassignment Engine (`reassignment/`)

### Pasul 1 — Declanșare (Observer Pattern)
- Când un student/admin raportează un incident `HIGH`/`CRITICAL`, `IncidentService` marchează asset-ul `UNDER_MAINTENANCE` și publică `AssetDamagedEvent`.
- `LocalAssetDamagedListener` (`@Async` + `@TransactionalEventListener(AFTER_COMMIT)`) pornește `ReassignmentService.handle(event)` **doar după ce tranzacția incidentului a făcut commit**. (Dacă `app.messaging.sqs.enabled=true`, listener-ul local e dezactivat și preia bridge-ul SQS al lui Matei.)
- Pentru pensionare (`AssetService.retire`), `LocalAssetRetiredListener` ascultă `AssetRetiredEvent`.

### Pasul 2 — Căutarea înlocuitorului (Strategy Pattern)
1. `ReassignmentService` cere rezervările viitoare `CONFIRMED` ale asset-ului (`ReservationApi.findUpcomingActiveByAsset`, ordonate cronologic). Rezervările deja `CHECKED_OUT` nu se mută.
2. Pentru fiecare rezervare, încearcă strategiile în ordine (`@Order`):
   - `SameModelStrategy` (`@Order(1)`): `status == AVAILABLE`, același `model`.
   - `SameCategoryStrategy` (`@Order(2)`): fallback pe același `categoryId`.
3. În interiorul fiecărei strategii, candidații sunt sortați: **aceeași sală (`labRoomId`) prima dată**, apoi `id ASC` (determinist).

### Pasul 3 — Izolarea tranzacțiilor (`TransactionTemplate` + `REQUIRES_NEW`)
- **De ce `TransactionTemplate` și nu `@Transactional(REQUIRES_NEW)`?**
  - În `ReassignmentService`, descoperirea candidaților se face **în afara** oricărei tranzacții de scriere. Astfel, când `ReassignmentBookingProcessor` deschide un `REQUIRES_NEW` per încercare de mutare, lock-ul pe `Asset` este prima atingere a rândului în contextul de persistență (fără cache L1 vechi).
  - Dacă un alt student rezervă candidatul fix între căutare și mutare, `ReservationApi.moveToAsset` aruncă `SubstituteNoLongerFreeException` -> tranzacția `REQUIRES_NEW` face rollback, candidatul e adăugat în `attemptedCandidateIds` (ca să nu fie reîncercat în `SameCategoryStrategy`), și se încearcă următorul candidat.
  - Pe erori tranziente de concurență PostgreSQL (`40P01` deadlock, `55P03` lock not available, `40001` serialization failure), se face **retry pe același candidat** (max 2 retry-uri) înainte de a renunța.
  - Dacă nu există niciun înlocuitor -> `forceCancel(...)`, se salvează în `reassignment_log` (`FORCE_CANCELLED`) și se notifică studentul (`sendNotificationSafely` după commit, folosind `userId` întors de `moveToAsset`/`forceCancel` sub `FOR UPDATE`, ca să prindă și un transfer acceptat între timp).

### Pasul 4 — Maintenance Impact Simulator
- `POST /api/v1/admin/reassignments/simulate` (`MaintenanceImpactSimulator`): folosește **aceleași strategii**, dar ține alocările virtuale în memorie (fără niciun `INSERT`/`UPDATE` în DB). Calculează scorul de impact: `1 × reasignate + 3 × anulate forțat` (anularea forțată lasă studentul fără echipament, deci cântărește de 3 ori mai mult).

---

# 92. Ghid de Defense — Frontend, Testare (JaCoCo, PITest, ArchUnit) & Întrebări de Defense

---

## 1. Paginile și componentele tale de Frontend

| Rută / Componentă | Ce face | Detalii cheie pentru defense |
|---|---|---|
| `/catalog/:id` (`CalendarBookingView.tsx` + `CalendarWeekGrid.tsx` + `BookingConfirmationPanel.tsx` + `HoldCountdown.tsx` + `useSlotHold.ts`) | Calendar interactiv L–V `08:00–20:00` (sloturi 30m) | Fără slot preselectat implicit (`F11`); pe desktop are grid cu roving `tabIndex` (navigare din săgeți); pe mobil (`< 48em`) afișează picker pe 5 zile + listă pe 2 coloane + bară sticky jos (`F31`). Hold de 60s cu countdown izolat în `HoldCountdown` ca să nu re-randeze grid-ul în fiecare secundă. La conflict afișează alternative de același model (aceeași sală prima) + **Next free slots** + buton **Waitlist**. |
| `/reservations` (`MyReservationsPage.tsx` + `useMyReservationsState.ts` + `ReservationQueueBanners.tsx` + `PhoneReservationList.tsx` + `MyUsageCard.tsx` + modale) | Dashboard-ul studentului | Tab-uri Active / Past paginate server-side; **My usage** (`bookingsThisMonth`, `usedMinutes`, `noShowCount`, top asset); **Book again** pe rezervările trecute; `ReturnFeedbackPrompt` pe `RETURNED`; **Show pickup pass** pe rezervările `CONFIRMED` de azi; **Cancel bundle**; **Extend**; **Transfer**; **Live SSE** (`subscribeLive`) care actualizează pagina în loc când sosește o reasignare sau promovare din waitlist. |
| `/calendar-sync` (`CalendarSyncPage.tsx`) | Generare/revocare link `.ics` | Afișează link-ul secret o singură dată la generare + modal de confirmare blocat pe durata cererii. |
| `/admin/maintenance-simulator` (`MaintenanceSimulatorPage.tsx`) | Simulator dry-run pentru admin | Select-uri de 24h (`F24`), previzualizare reasignări/anulări forțate + buton direct **"Take out of service"** (deschide `ReportIncidentModal` pre-completat cu asset-ul) și link către `/admin/reassignments`. |
| `/admin/reassignments` (partea ta de API & filtre) | Audit log reasignări | Backend-ul `GET /api/v1/admin/reassignments` suportă filtre opționale `incidentId` și `outcome` prin JPA `Specification` și rezolvă `userId` în batch (`findOwnerIdsByReservationIds`, zero N+1). |

**Detaliu important de timp & accesibilitate:**
- Frontend-ul folosește `nowInBucharest()` și `dates.ts` (citește ISO local fără offset ca text) ca să nu depindă de fusul orar al browserului.
- Toate cele 5 pagini au **100/100 Lighthouse Accessibility** (desktop light, desktop dark, phone `390×844` light).

---

## 2. Rolul tău de Test Lead & Cifrele Exacte (`main`, 6 Dec 2026)

| Strat / Tool | Ce verifică | Cifre curente (`main`) | Comandă |
|---|---|---|---|
| **JUnit 5 (Tier 1 & 2)** | Unit (Mockito, fără Spring), `@WebMvcTest`, `@DataJpaTest` (PostgreSQL real), `*IT` concurență & end-to-end | **1,821 teste executate** în **170 suite** (`0` failed/skipped) | `cd backend && ./gradlew test` |
| **JaCoCo** | Acoperire linii & ramuri (gate echipă: ≥ 70% pe `*.service`) | Global: **98.3% line** (`4,591/4,670`), **93.2% branch**; `reassignment.service`: **100.0% line** (`270/270`); `reservation.service`: **98.2% line** (`1,565/1,593`) | `cd backend && ./gradlew test jacocoTestReport` |
| **PITest (Tier 3)** | Mutation testing (injectează bug-uri sintetice `< -> <=`, `return null`, șterge apeluri) — rulat local on-demand | Global: **98%** (`1,928/1,966` killed, **99%** test strength); modulele tale: **98.3%** (`947/963` killed, **0 `NO_COVERAGE`**) | `cd backend && ./gradlew pitest` |
| **ArchUnit (Tier 4)** | Granițe între module, `Clock`, fără `@Entity` în controllere, fără `javax.*`, enum `STRING` | **Strict** (rulează la fiecare `test` / `build`) | `./gradlew test --tests "*ArchitectureTest"` |
| **Vitest + Lint + Build (Tier 5)** | Helperi puri frontend (`bookingRules`, `calendarScheduleUtils`, `reassignmentAlerts`, `useSlotHold`, `maintenanceSimulatorHelpers` etc.) | **80 teste Vitest** în **13 fișiere** + `oxlint` (`0` erori) + `tsc -b && vite build` | `cd frontend && npm test && npm run lint && npm run build` |

---

## 3. Top 12 Întrebări de la Profesor (cu răspunsuri scurte)

1. **"De ce folosiți `SELECT FOR UPDATE` și nu `@Version` pe rezervări?"**
   -> `@Version` detectează coliziuni pe **același rând existent**. La rezervare simultană se inserează **două rânduri noi** în `reservations`, deci nu există rând comun de blocat. Blocăm rândul echipamentului din `assets` (`lockForBooking`), forțând a doua tranzacție să aștepte până la commit-ul primei.
2. **"Cum preveniți deadlock-urile între rezervare, transfer, waitlist și dezactivare user?"**
   -> Printr-un **DAG global unic** al lock-urilor: `Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`, plus sortare crescătoare a ID-urilor la bundle-uri și `ORDER BY id ASC` la batch-uri.
3. **"De ce `pg_advisory_xact_lock(1, userId)` și nu doar un query `COUNT(*)`?"**
   -> Un `COUNT(*)` simplu fără lock lasă doi thread-uri ale aceluiași student să vadă amândouă `count = 1` și să treacă peste limita de `2`. Advisory lock-ul serializează cererile aceluiași student chiar și când are `0` rânduri în tabelă.
4. **"De ce `ReassignmentBookingProcessor` folosește `TransactionTemplate` cu `REQUIRES_NEW`?"**
   -> Dacă un asset afectează 10 rezervări și a 10-a eșuează, primele 9 rămân salvate. `TransactionTemplate` (în loc de `@Transactional` pe metodă) ne lasă să facem căutarea candidaților în afara tranzacției, astfel încât fiecare `REQUIRES_NEW` să pornească cu un context L1 curat.
5. **"Ce se întâmplă dacă un candidat e luat de alt student între căutare și mutare?"**
   -> `moveToAsset` blochează candidatul și aruncă `SubstituteNoLongerFreeException`. `REQUIRES_NEW` face rollback, candidatul intră în `attemptedCandidateIds` (nu se reîncearcă în `SameCategoryStrategy`) și engine-ul trece la următorul candidat.
6. **"De ce `AFTER_COMMIT` pe `LocalAssetDamagedListener`?"**
   -> Dacă salvarea incidentului eșuează și dă rollback, reasignarea nu pornește niciodată; dacă reasignarea are o problemă la notificare, incidentul rămâne salvat.
7. **"De ce returnați `404` și nu `403` când un student accesează rezervarea altuia?"**
   -> `403` ar confirma unui atacator că ID-ul există (enumerare / IDOR). `404` ascunde existența resursei.
8. **"De ce `Clock` injectat peste tot?"**
   -> Fără `Clock`, testele rulate după ora `20:00` sau în weekend ar pica, iar AWS rulează în UTC în timp ce campusul e în `Europe/Bucharest`.
9. **"De ce ați folosit PITest dacă aveați deja >98% pe JaCoCo?"**
   -> JaCoCo măsoară doar dacă o linie a fost **executată**, nu dacă aserțiunile chiar **verifică** regula. PITest modifică bytecode-ul (`<` -> `<=`, `return null`) și ne-a arătat mutantii care supraviețuiau, pe care i-am eliminat cu teste exacte.
10. **"De ce `preventive cascade` nu scrie în `reassignment_log`?"**
    -> Pentru că `preventive cascade` trăiește în `reservation`, iar `reservation` nu are voie să depindă de `reassignment` (fără cicluri între module). Scrie în `audit_logs` și notifică studentul.
11. **"De ce `WaitlistService` face `peek` înainte să ia lock-urile?"**
    -> Nu știm `userId`-ul primului student din coadă înainte să citim `waitlist_entries`, dar DAG-ul cere `Quota(userId)` înainte de `Asset` și `Waitlist`. Dacă între `peek` și lock intră cineva mai vechi, `RETRY_FOR_EARLIER_HEAD` eliberează lock-urile și reia `peek`.
12. **"Ce faci dacă profesorul strică o linie și îți cere să găsești și să repari?"**
    -> Urmezi [`docs/testing/defense-playbook.md`](../../docs/testing/defense-playbook.md):
    1. `git status` / `git diff` (vezi ce s-a schimbat în 10 secunde).
    2. `cd backend && ./gradlew test --rerun` (începând cu `DemoFlowIT` sau primul test picat; mesajele `.as(...)` indică exact regula și metoda).
    3. Explici **de ce** s-a stricat regula și abia apoi repari.
