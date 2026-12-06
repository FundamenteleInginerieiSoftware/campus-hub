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
