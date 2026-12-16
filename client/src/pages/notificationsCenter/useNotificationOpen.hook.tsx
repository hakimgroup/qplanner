// hooks/useNotificationOpen.ts
import { useCallback, useState, useEffect } from "react";
import { useDisclosure } from "@mantine/hooks";
import { toast } from "sonner";

import { useMarkNotificationRead } from "@/hooks/notification.hooks";
import { ActorNotificationType, SelectionStatus } from "@/shared/shared.models";
import PracticeRespondModal from "./practiceRespondModal/PracticeRespondModal";
import AdminReviewSubmissionModal from "@/components/assets/AdminReviewSubmissionModal";
import AdminConfirmedModal from "@/components/assets/AdminConfirmedModal";
import AdminFeedbackModal from "@/components/assets/AdminFeedbackModal";
import { useSelectionById } from "@/hooks/selection.hooks";
import { NotificationRow } from "@/models/notification.models";
import StaleNotificationModal from "./StaleNotificationModal";
import PracticeApprovalModal from "./practiceRespondModal/PracticeApprovalModal";
import ActorNotificationModal from "./ActorNotificationModal";

// Used ONCE, by NotificationOpenProvider. The bell and the notifications page
// reach it through useNotificationOpener(), so there is one pop-up for the
// whole planner, whichever of them was clicked.
export function useNotificationOpen() {
	// which notification are we interacting with right now?
	const [activeNotification, setActiveNotification] =
		useState<NotificationRow | null>(null);

	// we also separately remember "the one the user just clicked"
	// so we can show a loader badge/spinner on that card while resolving
	const [openingId, setOpeningId] = useState<string | null>(null);

	// live selection data (from query)
	const [selectionData, setSelectionData] = useState<any | null>(null);

	// which modal to show
	const [modalVariant, setModalVariant] = useState<
		"practiceRespond" | "adminReview" | "practiceApproval" | "adminConfirmed" | "adminFeedback" | "stale" | "actor" | null
	>(null);

	// modal open/close
	const [opened, { open, close }] = useDisclosure(false);

	const { mutate: markRead } = useMarkNotificationRead();

	// query live selection based on the active notification
	const {
		data: liveSelection,
		isLoading,
		isFetching,
	} = useSelectionById(activeNotification?.selection_id ?? null);

	// once the selection query resolves, decide which modal to show and open it
	useEffect(() => {
		if (!activeNotification) return;

		// still loading -> not ready yet
		if (isLoading || isFetching) return;

		// we've finished loading (either success or error) so we can clear UI spinner state
		setOpeningId(null);

		const sel = liveSelection ?? null;
		const currentStatus: SelectionStatus | null = sel?.status ?? null;

		// Check if this is an actor notification (just informational, no action needed)
		const actorNotificationTypes = Object.values(ActorNotificationType) as string[];
		const isActorNotification = actorNotificationTypes.includes(activeNotification.type);

		let variant:
			| "practiceRespond"
			| "adminReview"
			| "practiceApproval"
			| "adminConfirmed"
			| "adminFeedback"
			| "stale"
			| "actor";

		if (isActorNotification) {
			// Actor notifications are just confirmations - mark as read and show a simple view
			variant = "actor";
		} else if (activeNotification.type === SelectionStatus.Requested) {
			if (currentStatus === SelectionStatus.Requested) {
				variant = "practiceRespond";
			} else {
				variant = "stale";
			}
		} else if (activeNotification.type === SelectionStatus.InProgress) {
			variant = "adminReview";
		} else if (
			activeNotification.type === SelectionStatus.AwaitingApproval
		) {
			// Only show approval modal if selection is still awaiting approval
			if (currentStatus === SelectionStatus.AwaitingApproval) {
				variant = "practiceApproval";
			} else {
				variant = "stale";
			}
		} else if (activeNotification.type === SelectionStatus.Confirmed) {
			variant = "adminConfirmed";
		} else if (activeNotification.type === "feedbackRequested") {
			variant = "adminFeedback";
		} else {
			variant = "stale";
		}

		setModalVariant(variant);
		setSelectionData(sel ?? null);

		if (activeNotification.id) {
			markRead(
				{ notificationId: activeNotification.id },
				{
					onError: () => {
						/* non-blocking */
					},
				}
			);
		}

		open();
	}, [
		activeNotification,
		isLoading,
		isFetching,
		liveSelection,
		markRead,
		open,
	]);

	// click handler from the list (stable, so the screens that use it through
	// the provider do not re-render for nothing)
	const handleOpenNotification = useCallback(
		(n: NotificationRow, _isAdminView: boolean) => {
			try {
				// mark which card is being opened (for spinner UI)
				setOpeningId(n.id);

				// IMPORTANT FIX:
				// always create a new object reference so React treats it
				// as a state change, even if it's "the same" notification
				setActiveNotification({ ...n });

				// (if something blows up mid-flight we'll clear below in catch)
			} catch {
				toast.error("Couldn't open notification");
				setOpeningId(null);
			}
		},
		[],
	);

	// Closing also forgets the notification. While one stayed "active" after
	// its pop-up was closed, its selection query stayed subscribed, and a
	// re-fetch of it (which react-query does when the network comes back)
	// ran the effect above again and re-opened the pop-up by itself.
	// Forgetting it also means the next opening always reads the status afresh.
	const handleClose = useCallback(() => {
		close();
		setActiveNotification(null);
		setModalVariant(null);
		setSelectionData(null);
		setOpeningId(null);
	}, [close]);

	// The open modal, or null. A plain function that NotificationOpenProvider
	// CALLS ({renderNotificationModal()}): it must not be mounted as a component.
	// It is a new function on every render, so as a component React would throw
	// the open modal away and rebuild it on every re-render, losing typed
	// feedback. Each element is keyed by its notification, so a pop-up never
	// carries what was chosen for one notification over to another.
	function renderNotificationModal() {
		if (!opened || !activeNotification || !modalVariant) return null;

		if (modalVariant === "practiceRespond") {
			return (
				<PracticeRespondModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
				/>
			);
		}

		if (modalVariant === "adminReview") {
			return (
				<AdminReviewSubmissionModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
					selection={selectionData}
				/>
			);
		}

		if (modalVariant === "practiceApproval") {
			return (
				<PracticeApprovalModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
				/>
			);
		}

		if (modalVariant === "adminConfirmed") {
			return (
				<AdminConfirmedModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
					selection={selectionData}
				/>
			);
		}

		if (modalVariant === "adminFeedback") {
			return (
				<AdminFeedbackModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
					selection={selectionData}
				/>
			);
		}

		if (modalVariant === "actor") {
			return (
				<ActorNotificationModal
					key={activeNotification.id}
					opened={opened}
					onClose={handleClose}
					notification={activeNotification}
				/>
			);
		}

		return (
			<StaleNotificationModal
				key={activeNotification.id}
				opened={opened}
				onClose={handleClose}
				notification={activeNotification}
				selection={selectionData}
			/>
		);
	}

	// expose:
	// - openingId: which notification is "in flight"
	// - isOpening: true if we're currently fetching live status for that notification
	//   (only meaningful if openingId === that card's id)
	const isOpening = Boolean(openingId) && (isLoading || isFetching);

	return {
		handleOpenNotification,
		closeNotification: handleClose,
		renderNotificationModal,
		openingId,
		isOpening,
	};
}
