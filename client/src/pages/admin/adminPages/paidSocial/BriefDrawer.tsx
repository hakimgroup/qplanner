import { Box, Card, Drawer, Group, Stack, Text, useMantineTheme } from "@mantine/core";
import { IconSpeakerphone } from "@tabler/icons-react";
import BespokeBriefView from "@/components/assets/BespokeBriefView";
import { useIsMobile } from "@/shared/shared.hooks";
import type { PaidSocialAdminCampaignRow } from "@/paidSocial/paidSocial.models";
import { AdminTabBoundary, fmtDate } from "./paidSocialAdmin.shared";

interface Props {
	row: PaidSocialAdminCampaignRow | null;
	opened: boolean;
	onClose: () => void;
}

/** "View brief": the plain-English description and the structured brief, read-only. */
export default function BriefDrawer({ row, opened, onClose }: Props) {
	const T = useMantineTheme().colors;
	const isMobile = useIsMobile();
	const description = typeof row?.description === "string" ? row.description.trim() : "";
	const brief = row?.brief && typeof row.brief === "object" ? row.brief : null;

	return (
		<Drawer
			opened={opened}
			onClose={onClose}
			position="right"
			size={isMobile ? "100%" : "40rem"}
			offset={8}
			radius={10}
			overlayProps={{ backgroundOpacity: 0.55, blur: 4 }}
			title={
				<Group gap={10} wrap="nowrap">
					<Box
						style={{
							display: "flex",
							alignItems: "center",
							justifyContent: "center",
							width: 36,
							height: 36,
							borderRadius: 10,
							flexShrink: 0,
							background: `linear-gradient(135deg, ${T.blue[0]}, ${T.violet[0]})`,
						}}
					>
						<IconSpeakerphone size={18} color={T.violet[6]} />
					</Box>
					<Stack gap={0} style={{ minWidth: 0 }}>
						<Text fw={700} size="md" c="gray.9" lineClamp={2}>
							{row?.name || "Paid social brief"}
						</Text>
						<Text size="xs" c="gray.6">
							{[row?.practice_name, row ? `${fmtDate(row.from_date)} to ${fmtDate(row.to_date)}` : null]
								.filter(Boolean)
								.join(" · ")}
						</Text>
					</Stack>
				</Group>
			}
		>
			<Stack gap={16} pb={20}>
				<Card p="md" radius={10} style={{ border: `1px solid ${T.gray[2]}` }}>
					<Stack gap={6}>
						<Text size="xs" c="gray.6" fw={600} tt="uppercase">
							Description
						</Text>
						<Text size="sm" c="gray.8" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
							{description || "No description."}
						</Text>
					</Stack>
				</Card>

				{brief ? (
					// A malformed brief must not take the drawer down with it.
					<AdminTabBoundary
						key={row?.brief_id}
						fallback={
							<Text size="sm" c="gray.6">
								The brief could not be shown. The description above has the same answers.
							</Text>
						}
					>
						<BespokeBriefView brief={brief} />
					</AdminTabBoundary>
				) : (
					<Text size="sm" c="gray.6">
						This campaign has no structured brief.
					</Text>
				)}
			</Stack>
		</Drawer>
	);
}
