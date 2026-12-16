import { useEffect, useMemo, useState } from "react";
import { Badge, Flex, Group, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { useSearchParams } from "react-router-dom";
import { useIsMobile } from "@/shared/shared.hooks";
import { usePaidSocialAccessQueue, usePaidSocialAdminMeta } from "@/paidSocial/paidSocial.hooks";
import type { PaidSocialEnabledFor } from "@/paidSocial/paidSocial.models";
import AccessChecks from "./AccessChecks";
import PaidSocialCampaigns from "./PaidSocialCampaigns";
import PaidSocialSettings from "./PaidSocialSettings";
import { AdminTabBoundary, LoadingState, UnavailableState, normaliseSettings, slaDays } from "./paidSocialAdmin.shared";

type Tab = "access" | "campaigns" | "settings";

/**
 * The access-check emails link to /admin/paid-social?psPractice=<id>. Not
 * ?practice=, which PracticeProvider reads as "switch the active practice".
 */
const PRACTICE_PARAM = "psPractice";

const SWITCH_BADGE: Record<PaidSocialEnabledFor, { label: string; color: string }> = {
	off: { label: "Switched off", color: "gray" },
	pilot: { label: "Pilot", color: "violet" },
	all: { label: "On for everyone", color: "teal" },
};

/** Admin page for paid social: access checks, campaigns and results, and (super admins) settings. */
export default function PaidSocialAdmin() {
	const isMobile = useIsMobile();
	const meta = usePaidSocialAdminMeta();
	// Shared with the tabs (same query key); here only for the header's promise and pilot count.
	const queue = usePaidSocialAccessQueue();
	const [searchParams, setSearchParams] = useSearchParams();

	const urlPractice = searchParams.get(PRACTICE_PARAM);
	const [highlight, setHighlight] = useState<string | null>(() => urlPractice);
	const [tab, setTab] = useState<Tab>("access");

	useEffect(() => {
		if (urlPractice) {
			setHighlight(urlPractice);
			setTab("access");
		}
	}, [urlPractice]);

	const clearHighlight = () => {
		setHighlight(null);
		if (searchParams.has(PRACTICE_PARAM)) {
			const next = new URLSearchParams(searchParams);
			next.delete(PRACTICE_PARAM);
			setSearchParams(next, { replace: true });
		}
	};

	const settings = useMemo(() => normaliseSettings(queue.data?.settings), [queue.data?.settings]);
	const isSuperAdmin = !!meta.data?.is_super_admin;
	const enabledFor = meta.data?.enabled_for;
	const switchBadge = enabledFor && SWITCH_BADGE[enabledFor] ? SWITCH_BADGE[enabledFor] : null;

	const tabs = [
		{ value: "access", label: "Access checks" },
		{ value: "campaigns", label: "Campaigns & results" },
		...(isSuperAdmin ? [{ value: "settings", label: "Settings" }] : []),
	];
	// Settings is never shown to an admin who is not a super admin, even if the state says so.
	const activeTab: Tab = tab === "settings" && !isSuperAdmin ? "access" : tab;

	return (
		<Stack gap={25}>
			{/* Header */}
			<Flex justify="space-between" align="flex-start" wrap="wrap" gap={12}>
				<Stack gap={0}>
					<Group gap={10} align="center">
						<Title order={1}>Paid social</Title>
						{switchBadge && (
							<Badge variant="light" color={switchBadge.color} size="lg">
								{switchBadge.label}
								{enabledFor === "pilot" && queue.data
									? ` · ${settings.pilot_practice_ids.length} practice${settings.pilot_practice_ids.length === 1 ? "" : "s"}`
									: ""}
							</Badge>
						)}
					</Group>
					<Text c="gray.6">
						Check each practice in Meta Business Suite, then confirm. Aim: within {slaDays(settings)} working
						days.
					</Text>
				</Stack>
				{meta.data && (
					<SegmentedControl
						value={activeTab}
						onChange={(v) => setTab(v as Tab)}
						data={tabs}
						fullWidth={isMobile}
						w={isMobile ? "100%" : undefined}
						aria-label="Paid social admin sections"
					/>
				)}
			</Flex>

			{meta.isLoading ? (
				<LoadingState label="Loading paid social…" />
			) : meta.isError || !meta.data ? (
				<UnavailableState />
			) : (
				<AdminTabBoundary key={activeTab}>
					{activeTab === "access" && (
						<AccessChecks
							isSuperAdmin={isSuperAdmin}
							highlightPracticeId={highlight}
							onClearHighlight={clearHighlight}
						/>
					)}
					{activeTab === "campaigns" && <PaidSocialCampaigns />}
					{activeTab === "settings" && isSuperAdmin && <PaidSocialSettings />}
				</AdminTabBoundary>
			)}
		</Stack>
	);
}
