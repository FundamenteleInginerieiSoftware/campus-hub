# 92. Ghid de Defense — De Ce Există Liniile din Cod (Walkthrough Linie cu Linie)

Acest document completează [ghidul de defense (`defense-study-guide-ro.md`)](defense-study-guide-ro.md): dacă profesorul deschide în IDE una dintre metodele tale critice și întreabă **„Ce face linia asta și de ce e scrisă așa?”**, aici ai explicația exactă, pe baza codului real de pe `main`.

---

## 1. `ReservationService.createReservation(...)`
Fișier: [`backend/src/main/java/com/campus/reservation/service/ReservationService.java`](../../backend/src/main/java/com/campus/reservation/service/ReservationService.java#L74-L113)

1. **`@Transactional` (pe metodă) vs `@Transactional(readOnly = true)` (pe clasă):**
   - Clasa are `readOnly = true` implicit ca citirile să nu facă flush inutil și să fie optimizate. `createReservation` scrie în DB, deci suprascrie cu `@Transactional` normal.
2. **`Long userId = currentUser.id();`**
   - ID-ul studentului vine **exclusiv din JWT** (`CurrentUser`), niciodată din request body — astfel un student nu poate crea o rezervare în numele altuia.
3. **`LocalDateTime now = now();`**
   - Folosește `Clock`-ul injectat (`Europe/Bucharest`), nu `LocalDateTime.now()`, ca testele cu `Clock.fixed(...)` și deploy-ul pe AWS (UTC) să se comporte identic.
4. **`ReservationSlotValidator.validateSlotRules(req.startTime(), req.endTime(), now);`**
   - Validare rapidă în memorie *înainte* de a lua lock-uri în DB (program L–V `08:00–20:00`, aliniere la `:00`/`:30`, durată `30m–4h`, max 14 zile în avans, nu în trecut). Dacă e invalid, respinge imediat fără să blocheze nimic în PostgreSQL.
5. **`reservationRepository.lockUserQuota(userId);`**
   - **De ce primul lock?** Ia un `pg_advisory_xact_lock(1, userId)` în PostgreSQL **înainte** de orice alt lock. Fără el, același student ar putea trimite 2 request-uri simultane pe 2 echipamente diferite, ambele ar număra `1 < 2` rezervări active și ar trece de limita de 2.
   - **De ce chiar și pentru `ADMIN`?** Respectă DAG-ul global de lock-uri (`Quota -> Reservation -> Asset -> Transfer -> Waitlist -> Hold`) ca nicio cale să nu inverseze ordinea și să provoace deadlock.
6. **`Role activeRole = ReservationServiceSupport.requireActiveUserAfterLock(userApi, userId);`**
   - **De ce *după* `lockUserQuota`?** Dacă un admin îi dezactivează contul fix în același moment, `UserDisabledReservationListener` ia același lock pe quota userului înainte să-i anuleze rezervările; re-citind rolul activ (cu query scalar ce ocolește L1 cache-ul Hibernate) *după* lock, nu putem salva o rezervare pentru un user tocmai dezactivat.
7. **`ReservationSlotValidator.lockAndValidateSlotFree(...)`**
   - În interior apelează `catalogApi.lockForBooking(assetId)` (`SELECT ... FOR UPDATE` pe rândul din `assets`), verifică dacă asset-ul e `AVAILABLE`, verifică suprapunerile pe interval (`start < existingEnd && end > existingStart`) și hold-urile active ale altor studenți.
   - **De ce `FOR UPDATE` pe asset?** Chiar dacă verifici overlap-ul cu `SELECT`, două tranzacții simultane ar vedea amândouă „liber” și ar insera amândouă. Lock-ul pe rândul asset-ului obligă a doua tranzacție să aștepte până când prima face commit.
8. **`if (activeRole != Role.ADMIN) { ensureUnderActiveReservationLimit(...); }`**
   - Limita de max 2 rezervări active se aplică doar studenților; adminii pot rezerva fără plafon (ex. pentru mentenanță/test).
9. **`ReservationServiceSupport.confirmOwnedHoldsForSlots(...)`**
   - Dacă studentul avea un hold temporar de 1 minut pe acel slot, îl marchează `CONFIRMED` în aceeași tranzacție, ca să nu rămână hold-ul `ACTIVE` și să blocheze alte acțiuni.
10. **`reservationRepository.save(...)` + `auditService.record(...)`**
    - Salvează rezervarea și scrie în `audit_logs` în aceeași tranzacție.

---

## 2. `ReservationService.moveToAsset(...)` și `forceCancel(...)`
Fișier: [`backend/src/main/java/com/campus/reservation/service/ReservationService.java`](../../backend/src/main/java/com/campus/reservation/service/ReservationService.java#L489-L546)

1. **`@Transactional(noRollbackFor = SubstituteNoLongerFreeException.class)`**
   - **De ce `noRollbackFor`?** În Spring, o `RuntimeException` aruncată dintr-o metodă `@Transactional` marchează tranzacția curentă ca `rollback-only`. Când apelantul (`ReassignmentBookingProcessor`) prinde `SubstituteNoLongerFreeException` ca să încerce următorul candidat, tranzacția `REQUIRES_NEW` trebuie să rămână curată dacă nu s-a scris nimic, fără să dea `UnexpectedRollbackException`.
2. **`Reservation r = reservationRepository.findByIdForUpdate(reservationId).orElse(null);`**
   - Ia lock pesimist (`FOR UPDATE`) pe **rezervare înainte de asset** (respectă DAG-ul `Reservation -> Asset`). Astfel, dacă două evenimente (ex. incident + retire) încearcă simultan să mute aceeași rezervare, al doilea așteaptă.
3. **`if (r == null || r.getStatus() != CONFIRMED || (expectedSourceAssetId != null && !expectedSourceAssetId.equals(r.getAssetId()))) return Optional.empty();`**
   - **Garda dublă (idempotență):** dacă rezervarea a fost deja anulată, a trecut în `CHECKED_OUT`, sau a fost deja mutată de pe `expectedSourceAssetId` pe un alt asset de un alt fir de execuție, metoda nu face nimic și întoarce `Optional.empty()`.
4. **`catalogApi.lockForBooking(newAssetId);`**
   - Blochează și asset-ul înlocuitor ca nimeni altcineva să nu-l rezerve între verificarea disponibilității și `r.moveTo(newAssetId)`.
5. **`if (!catalogApi.isBookable(newAssetId) || !isAssetFreeExceptHoldsOf(...)) throw new SubstituteNoLongerFreeException(...);`**
   - Între momentul când `SameModelStrategy` a găsit candidatul și momentul când am luat lock-ul, alt student a putut ocupa înlocuitorul. Aruncând `SubstituteNoLongerFreeException`, procesorul știe să treacă la următorul candidat, **nu** să anuleze rezervarea.
6. **`r.moveTo(newAssetId);` + `transferService.cancelPendingTransferIfExists(...)`**
   - Mută rezervarea pe `newAssetId` (păstrând `original_asset_id` și statusul `CONFIRMED`) și anulează eventuala ofertă de transfer P2P care viza vechiul asset.
7. **`return Optional.of(r.getUserId());`**
   - Întoarce `userId`-ul citit **sub lock**, ca notificarea trimisă după commit să meargă la proprietarul real al rezervării.

---

## 3. `LocalAssetDamagedListener` și `ReassignmentBookingProcessor`
Fișiere:
- [`LocalAssetDamagedListener.java`](../../backend/src/main/java/com/campus/reassignment/service/LocalAssetDamagedListener.java#L14-L29)
- [`ReassignmentBookingProcessor.java`](../../backend/src/main/java/com/campus/reassignment/service/ReassignmentBookingProcessor.java#L38-L287)

### În `LocalAssetDamagedListener`:
1. **`@ConditionalOnProperty(name = "app.messaging.sqs.enabled", havingValue = "false", matchIfMissing = true)`**
   - **Observer Pattern comutabil:** local și în teste rulează listener-ul in-process. Dacă pe AWS se activează SQS (`true`), acest bean nu se mai încarcă, deci evenimentul nu se procesează de două ori.
2. **`@Async` + `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)`**
   - **`AFTER_COMMIT`:** dacă salvarea incidentului face rollback, reasignarea **nu** pornește.
   - **`@Async`:** reasignarea rulează pe un thread separat (din `AsyncConfig`), ca request-ul HTTP al studentului/adminului care a raportat defecțiunea să răspundă imediat și să nu pice dacă reasignarea are o eroare.

### În `ReassignmentBookingProcessor`:
1. **`TransactionTemplate` cu `TransactionDefinition.PROPAGATION_REQUIRES_NEW`**
   - **De ce nu o singură tranzacție pentru toate rezervările?** Dacă a 3-a rezervare din listă dă o eroare de concurență și ar face rollback pe o tranzacție comună, s-ar pierde și mutările reușite ale rezervărilor 1 și 2. Cu `REQUIRES_NEW`, fiecare rezervare are propria tranzacție independentă.
2. **`Set<Long> attemptedCandidateIds = new HashSet<>();`**
   - Ține minte ID-urile candidaților deja încercați între strategii (ca să nu încerce de două ori același asset dacă apare și în `SameModelStrategy` și în `SameCategoryStrategy`).
3. **`useLazyPool` + `strategy.isCandidateFree(booking, candidate)`**
   - Nu verifică disponibilitatea pentru toate 20 de unități din pool din start; le verifică pe rând (lazy) și se oprește la primul înlocuitor liber care reușește mutarea.
4. **`tryMoveWithRetry(...)`:**
   - Dacă prinde `SubstituteNoLongerFreeException` → întoarce `Optional.empty()` și trece la **următorul candidat**.
   - Dacă prinde o eroare tranzientă de concurență PostgreSQL (`40P01` deadlock, `55P03` lock not available, `40001` serialization failure) → așteaptă scurt (backoff) și reîncearcă de max **2 ori** (`MAX_TRANSIENT_CONCURRENCY_RETRIES = 2`), ca o simplă coliziune temporară de lock să nu arunce rezervarea direct în `forceCancel`.
   - Dacă niciun candidat nu reușește → apelează `forceCancel(...)`, care scrie în `reassignment_log` cu outcome `FORCE_CANCELLED` și întoarce `ReassignmentExecutionResult` (apoi `ReassignmentService.processAssetUnavailable` trimite notificarea către student).

---

## 4. `SameModelStrategy`
Fișier: [`SameModelStrategy.java`](../../backend/src/main/java/com/campus/reassignment/service/SameModelStrategy.java#L17-L54)

1. **`@Component` + `@Order(1)`**
   - Spring injectează automat lista `List<SubstituteStrategy>` sortată după `@Order`. `SameModelStrategy` are `@Order(1)` (încercată prima), iar `SameCategoryStrategy` are `@Order(2)` (fallback). Dacă mâine adăugăm o strategie nouă, nu modificăm `ReassignmentBookingProcessor` (Open/Closed Principle).
2. **`orderedPool(AssetSummary damaged)`:**
   - Cere prin `catalogApi.findAvailableByModel(...)`, filtrează strict `AssetStatus.AVAILABLE` (exclude `UNDER_MAINTENANCE` / `RETIRED`), și sortează cu `sameRoomFirst(damaged.labRoomId())` — adică preferă un aparat identic **în aceeași sală de laborator**, ca studentul să nu traverseze campusul.

---

## 5. Checklist rapid pentru tine înainte de mâine

- [ ] **PR #549:** primește 1 approval + merge pe `main` ([PR #549](https://github.com/FundamenteleInginerieiSoftware/campus-hub/pull/549)).
- [ ] **Verificare locală:** PostgreSQL 18 pornit (`pg_isready -h localhost`), `./gradlew test --tests DemoFlowIT --rerun` verde.
- [ ] **Plan B pregătit:** `bootRun` + `npm run dev` pornesc curat local, în caz că pică rețeaua / AWS-ul în sală.
- [ ] **Recitit rapid (10 min):** acest fișier (`92-defense-code-walkthrough-ro.md`) + secțiunile 1–3 din [defense-study-guide-ro.md](defense-study-guide-ro.md).
