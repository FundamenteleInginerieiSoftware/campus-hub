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
