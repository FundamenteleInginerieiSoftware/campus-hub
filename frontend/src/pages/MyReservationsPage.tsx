import { Button, Group, Modal, SegmentedControl, Stack, Text, Tooltip } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconCalendarShare, IconPlus } from '@tabler/icons-react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth.ts'
import CalendarBookingView from '../components/CalendarBookingView.tsx'
import ErrorAlert from '../components/ErrorAlert.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PagedTable from '../components/PagedTable.tsx'
import { MAX_ACTIVE_RESERVATIONS, hasReachedActiveBookingLimit } from '../components/reservation/bookingRules.ts'
import CancelBundleModal from '../components/reservation/CancelBundleModal.tsx'
import CancelReservationModal from '../components/reservation/CancelReservationModal.tsx'
import ExtendReservationModal from '../components/reservation/ExtendReservationModal.tsx'
import PhoneReservationList from '../components/reservation/PhoneReservationList.tsx'
import { buildReservationColumns } from '../components/reservation/reservationColumns.tsx'
import { formatSlotTime } from '../components/reservation/reservationFormatters.ts'
import ReservationQueueBanners from '../components/reservation/ReservationQueueBanners.tsx'
import ReservationSummaryCards from '../components/reservation/ReservationSummaryCards.tsx'
import TransferReservationModal from '../components/reservation/TransferReservationModal.tsx'
import { useMyReservationsState } from '../components/reservation/useMyReservationsState.ts'

export default function MyReservationsPage() {
  const { user } = useAuth()
  const isPhone = useMediaQuery('(max-width: 48em)')
  const {
    listState,
    summary,
    assetCache,
    sameModelAlternatives,
    reassignmentAlerts,
    dismissReassignmentAlert,
    answeredFeedbackIds,
    markFeedbackAnswered,
    activeModal,
    setActiveModal,
    feedback,
    setActionNotice,
    reloadReservations,
    handleTabChange,
    handlePageChange,
    handleAcceptTransfer,
    handleRejectTransfer,
    handleCancelWaitlist,
  } = useMyReservationsState()

  const isAdmin = user?.role === 'ADMIN'
  const limitReached = hasReachedActiveBookingLimit(summary.activeCount, isAdmin)

  const columns = buildReservationColumns({
    rows: listState.pageData?.content ?? [],
    assetCache,
    sameModelAlternatives,
    answeredFeedbackIds,
    onFeedbackAnswered: markFeedbackAnswered,
    onOpenModal: setActiveModal,
  })

  const emptyText = listState.error
    ? 'Could not load reservations.'
    : listState.filterTab === 'active'
      ? 'No active bookings. Browse the catalog to book equipment.'
      : listState.filterTab === 'past'
        ? 'No past bookings found.'
        : 'No reservations found.'

  const filterBar = (
    <Group justify="space-between" mb="sm">
      <SegmentedControl
        aria-label="Filter reservations"
        value={listState.filterTab}
        onChange={handleTabChange}
        data={[
          { label: 'All bookings', value: 'all' },
          { label: `Active (${summary.activeCount})`, value: 'active' },
          { label: 'Past', value: 'past' },
        ]}
      />
    </Group>
  )

  const bannerProps = {
    user,
    reassignmentAlerts,
    onDismissReassignmentAlert: dismissReassignmentAlert,
    onOpenModal: setActiveModal,
    actionNotice: feedback.actionNotice,
    pendingTransfers: feedback.pendingTransfers,
    transferRespondingId: feedback.transferRespondingId,
    transferActionError: feedback.transferActionError,
    waitlistEntries: feedback.waitlistEntries,
    waitlistCancellingId: feedback.waitlistCancellingId,
    waitlistActionError: feedback.waitlistActionError,
    assetCache,
    sameModelAlternatives,
    onDismissNotice: () => setActionNotice(null),
    onAcceptTransfer: (id: number) => void handleAcceptTransfer(id),
    onRejectTransfer: (id: number) => void handleRejectTransfer(id),
    onCancelWaitlist: (id: number) => void handleCancelWaitlist(id),
  }

  return (
    <>
      <PageHeader
        title="My reservations"
        description="View your lab bookings and manage upcoming slots. You can cancel any confirmed booking until its start time."
        actions={
          <Group gap="xs" wrap="wrap">
            <Button component={Link} to="/calendar-sync" variant="default" leftSection={<IconCalendarShare size={16} />}>
              Sync to my calendar
            </Button>
            <Tooltip
              label={`You already have ${MAX_ACTIVE_RESERVATIONS} active bookings (the maximum allowed). Return or cancel a booking before making a new reservation.`}
              disabled={!limitReached}
            >
              <Button
                component={Link}
                to="/catalog"
                leftSection={<IconPlus size={16} />}
                color={limitReached ? 'gray' : 'campus'}
              >
                Book equipment
              </Button>
            </Tooltip>
          </Group>
        }
      />

      {isPhone ? (
        <>
          <ReservationQueueBanners {...bannerProps} section="top" />
          <ErrorAlert error={listState.error} />
          {/* F2: on phones show bookings first as cards, with account/waitlist and stats below. */}
          {filterBar}
          <PhoneReservationList
            page={listState.pageData}
            assetCache={assetCache}
            sameModelAlternatives={sameModelAlternatives}
            answeredFeedbackIds={answeredFeedbackIds}
            onFeedbackAnswered={markFeedbackAnswered}
            onOpenModal={setActiveModal}
            onPageChange={handlePageChange}
            loading={listState.loading}
            emptyText={emptyText}
          />
          <Stack gap={0} mt="lg">
            <ReservationQueueBanners {...bannerProps} section="bottom" />
            <ReservationSummaryCards summary={summary} compactUsage isAdmin={isAdmin} />
          </Stack>
        </>
      ) : (
        <>
          <ReservationQueueBanners {...bannerProps} section="all" />
          <ErrorAlert error={listState.error} />
          <ReservationSummaryCards summary={summary} isAdmin={isAdmin} />
          {filterBar}
          <PagedTable
            page={listState.pageData}
            columns={columns}
            rowKey={(r) => r.id}
            onPageChange={handlePageChange}
            loading={listState.loading}
            emptyText={emptyText}
          />
        </>
      )}

      {activeModal?.kind === 'cancel' && (
        <CancelReservationModal
          reservation={activeModal.reservation}
          assetName={assetCache[activeModal.reservation.assetId]?.name}
          onClose={() => setActiveModal(null)}
          onCancelled={(cancelledId) => {
            setActiveModal(null)
            setActionNotice(`Reservation #${cancelledId} was successfully cancelled.`)
            reloadReservations()
          }}
        />
      )}

      {activeModal?.kind === 'cancelBundle' && (
        <CancelBundleModal
          bundleId={activeModal.bundleId}
          reservation={activeModal.reservation}
          onClose={() => setActiveModal(null)}
          onCancelled={() => {
            setActiveModal(null)
            setActionNotice('Bundle booking cancelled — remaining confirmed items released.')
            reloadReservations()
          }}
        />
      )}

      {activeModal?.kind === 'extend' && (
        <ExtendReservationModal
          reservation={activeModal.reservation}
          assetName={assetCache[activeModal.reservation.assetId]?.name}
          onClose={() => setActiveModal(null)}
          onExtended={(updated) => {
            setActiveModal(null)
            setActionNotice(
              `Reservation #${updated.id} extended successfully until ${formatSlotTime(updated.startTime, updated.endTime)}.`,
            )
            reloadReservations()
          }}
        />
      )}

      {activeModal?.kind === 'transfer' && (
        <TransferReservationModal
          reservation={activeModal.reservation}
          assetName={assetCache[activeModal.reservation.assetId]?.name}
          onClose={() => setActiveModal(null)}
          onTransferred={(resId, toId) => {
            setActiveModal(null)
            setActionNotice(`Transfer offer for Reservation #${resId} sent to Account #${toId}.`)
            reloadReservations()
          }}
        />
      )}

      {activeModal?.kind === 'rebook' && (
        <Modal
          opened
          onClose={() => setActiveModal(null)}
          title={
            <div>
              <Text fw={600} size="md">
                Book again — {activeModal.target.asset.name}
              </Text>
              <Text size="xs" c="dimmed">
                Pre-filled with {activeModal.target.day} at {activeModal.target.time} (
                {activeModal.target.durationMinutes} min). If taken, pick a substitute unit or next free slot below.
              </Text>
            </div>
          }
          size="xl"
          fullScreen={isPhone}
          centered
        >
          <CalendarBookingView
            asset={activeModal.target.asset}
            initialDay={activeModal.target.day}
            initialStartTime={activeModal.target.time}
            initialDurationMinutes={activeModal.target.durationMinutes}
            onBack={() => setActiveModal(null)}
            onSuccess={(created) => {
              setActiveModal(null)
              setActionNotice(
                `Booking confirmed! Reservation #${created.id} has been added to your upcoming bookings.`,
              )
              reloadReservations()
            }}
          />
        </Modal>
      )}
    </>
  )
}
