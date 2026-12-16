import { Anchor, Box, Card, Group, Stack, Text, TextInput } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { format } from "date-fns";
import {
	ARTWORK_CHANGE_OPTIONS,
	PAID_SOCIAL_NAME_MAX,
	agesText,
	artworkAsksChanges,
	artworkLabel,
	budgetDays,
	budgetSummary,
	cleanLinks,
	ctaLabel,
	focusLabel,
	interestsText,
	parseDateKey,
	radiusLabel,
} from "@/paidSocial/paidSocial.logic";
import type { PaidSocialAnswers, PaidSocialParentRef, PaidSocialRoute } from "@/paidSocial/paidSocial.models";

type StepNumber = 1 | 2 | 3 | 4 | 5;

interface CheckAndSendProps {
	route: PaidSocialRoute;
	/** Set on the accompany route: the campaign this paid social runs alongside. */
	parent: PaidSocialParentRef | null;
	answers: PaidSocialAnswers;
	/** Files attached on step 5 (photos, or the finished artwork). */
	photoCount: number;
	onNameChange: (name: string) => void;
	/** Takes the user back to a step to change its answers. */
	onEdit: (step: StepNumber) => void;
	nameError?: string;
	disabled?: boolean;
}

function text(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

function longDate(key: string | null | undefined): string {
	const d = parseDateKey(key);
	return d ? format(d, "d MMM yyyy") : "";
}

/**
 * Step 6: the campaign name (typed on a stand-alone brief, automatic
 * alongside a campaign), then every answer by step, each with a way back
 * to change it.
 */
export default function CheckAndSend({
	route,
	parent,
	answers,
	photoCount,
	onNameChange,
	onEdit,
	nameError,
	disabled,
}: CheckAndSendProps) {
	const a = answers ?? {};
	const accompany = route === "accompany";
	const parentName = accompany ? text(parent?.name) : "";
	const fromDate = parseDateKey(a.from);
	const defaultName = fromDate ? `Paid social – ${format(fromDate, "MMMM yyyy")}` : "Paid social";
	const from = longDate(a.from);
	const to = longDate(a.to);
	const photos = Math.max(0, Number(photoCount) || 0);
	const links = cleanLinks(a.links);
	const asksChanges = artworkAsksChanges(a.artwork);
	const changes = asksChanges
		? ARTWORK_CHANGE_OPTIONS.filter((o) => a.artwork_changes?.includes(o.value))
				.map((o) => o.label)
				.join(", ")
		: "";

	const groups: { step: StepNumber; title: string; items: [string, string][] }[] = [
		{
			step: 1,
			title: "Focus",
			items: [
				["Runs alongside", parentName],
				["Focus", focusLabel(a.focus)],
			],
		},
		{
			step: 2,
			title: "Offer and message",
			items: [
				["Offer", text(a.offer)],
				["Terms", text(a.offer_terms)],
				["Main message", text(a.message)],
				["What people should do next", ctaLabel(a.cta)],
				["Link", text(a.link)],
			],
		},
		{
			step: 3,
			title: "Who and where",
			items: [
				["Ages", agesText(a.ages)],
				["Area", radiusLabel(a.radius_miles)],
				["Interests", interestsText(a.interests)],
				["Towns or areas", text(a.area_notes)],
			],
		},
		{
			step: 4,
			title: "Budget and dates",
			items: [
				["Dates", from && to ? `${from} to ${to}` : from || to],
				["Ad spend", budgetSummary(a.total_budget, budgetDays(a.from, a.to))],
			],
		},
		{
			step: 5,
			title: "Artwork and photos",
			items: [
				["Artwork", artworkLabel(a.artwork)],
				["Changes", changes],
				["Anything else", asksChanges ? text(a.artwork_note) : ""],
				[a.artwork === "own" ? "Artwork files" : "Photos", photos ? `${photos} attached` : "None attached"],
				["Links", links.join("\n")],
				["Avoid", text(a.avoid)],
				...(photos || links.length
					? ([["Consent", a.photo_consent ? "Confirmed" : "Not confirmed yet"]] as [string, string][])
					: []),
			],
		},
	];

	return (
		<Stack gap={16}>
			{accompany ? (
				<Stack gap={2}>
					<Text size="sm" fw={500} c="gray.8">
						Campaign name
					</Text>
					<Text size="sm" c="gray.9" style={{ wordBreak: "break-word" }}>
						{parentName ? `Paid social – ${parentName}` : "Paid social"}
					</Text>
				</Stack>
			) : (
				<TextInput
					radius={10}
					size="md"
					maxLength={PAID_SOCIAL_NAME_MAX}
					disabled={disabled}
					label="Campaign name"
					description={`Leave it empty to use "${defaultName}".`}
					placeholder={defaultName}
					value={a.name ?? ""}
					error={nameError}
					onChange={(e) => onNameChange(e.currentTarget.value)}
				/>
			)}

			<Stack gap={10}>
				{groups.map((g) => {
					const items = g.items.filter(([, v]) => !!v);
					return (
						<Card key={g.step} radius="md" px="md" py="sm" bg="gray.0">
							<Group justify="space-between" align="center" mb={items.length ? 6 : 0} wrap="nowrap">
								<Text fw={700} size="sm" c="gray.8">
									{g.step} · {g.title}
								</Text>
								<Anchor
									component="button"
									type="button"
									size="xs"
									fw={600}
									disabled={disabled}
									onClick={() => onEdit(g.step)}
									aria-label={`Change ${g.title.toLowerCase()}`}
								>
									<Group gap={4} wrap="nowrap">
										<IconPencil size={12} />
										Change
									</Group>
								</Anchor>
							</Group>
							{items.length === 0 ? (
								<Text size="xs" c="gray.5">
									Nothing added
								</Text>
							) : (
								<Stack gap={4}>
									{items.map(([label, value]) => (
										<Box key={label}>
											<Text size="xs" c="gray.6" span>
												{label}:{" "}
											</Text>
											<Text size="xs" c="gray.9" fw={500} span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
												{value}
											</Text>
										</Box>
									))}
								</Stack>
							)}
						</Card>
					);
				})}
			</Stack>
		</Stack>
	);
}
