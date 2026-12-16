// pages/notificationsCenter/NotificationOpenProvider.tsx
import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";

import { NotificationRow } from "@/models/notification.models";
import { useNotificationOpen } from "./useNotificationOpen.hook";

interface NotificationOpener {
	/** Open the pop-up that belongs to this notification. */
	handleOpenNotification: (n: NotificationRow, isAdminView: boolean) => void;
	/** The notification whose pop-up is being prepared (its status is being read). */
	openingId: string | null;
	/** True while that status is being read. */
	isOpening: boolean;
}

const NotificationOpenCtx = createContext<NotificationOpener | null>(null);

// Outside the provider nothing can be opened. App.tsx wraps the whole planner,
// so this only shows up if that wrapper is ever taken away.
const MISSING: NotificationOpener = {
	handleOpenNotification: () => {
		console.error(
			"NotificationOpenProvider is missing: the notification cannot be opened.",
		);
	},
	openingId: null,
	isOpening: false,
};

/** For anything that lists notifications: the bell and the notifications page. */
export function useNotificationOpener(): NotificationOpener {
	return useContext(NotificationOpenCtx) ?? MISSING;
}

/**
 * Holds the one notification pop-up for the whole planner.
 *
 * The bell and the notifications page each used to keep their own copy of this
 * state and render their own pop-up. That gave two problems:
 * - the top bar renders the bell in three different places (desktop user view,
 *   desktop admin view, phone), so the bell's pop-up was thrown away, with
 *   anything typed in it, when the window crossed the phone/tablet width;
 * - on a phone the notifications page shows the bell AND the list, and each
 *   could open a pop-up of its own.
 * Kept here, above both, the pop-up no longer depends on which bell or list is
 * on screen, and there can only be one.
 */
export default function NotificationOpenProvider({
	children,
}: {
	children: ReactNode;
}) {
	const {
		handleOpenNotification,
		closeNotification,
		renderNotificationModal,
		openingId,
		isOpening,
	} = useNotificationOpen();

	// A pop-up belongs to the page it was opened on. Leaving that page (the
	// browser's Back button, being signed out) closes it, and one that is still
	// being prepared is dropped. A change to the query string alone does not.
	// (When each host kept its own pop-up, the list's closed this way, and the
	// bell's closed whenever the bell itself was replaced: on a page without
	// one, and on desktop between the planner and the admin pages. On phones
	// and between admin pages the same bell stayed, and so did its pop-up.)
	const { pathname } = useLocation();
	useEffect(() => {
		closeNotification();
	}, [pathname, closeNotification]);

	const value = useMemo(
		() => ({ handleOpenNotification, openingId, isOpening }),
		[handleOpenNotification, openingId, isOpening],
	);

	return (
		<NotificationOpenCtx.Provider value={value}>
			{children}
			{/* Called, not mounted: see renderNotificationModal in the hook. */}
			{renderNotificationModal()}
		</NotificationOpenCtx.Provider>
	);
}
