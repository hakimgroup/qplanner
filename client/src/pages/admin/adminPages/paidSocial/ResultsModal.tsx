import { useEffect, useState } from "react";
import { Button, Flex, Modal, NumberInput, SimpleGrid, Stack, Text, Textarea, useMantineTheme } from "@mantine/core";
import { IconChartBar } from "@tabler/icons-react";
import { toast } from "sonner";
import StyledButton from "@/components/styledButton/StyledButton";
import { useIsMobile } from "@/shared/shared.hooks";
import { useSavePaidSocialResults } from "@/paidSocial/paidSocial.hooks";
import type { PaidSocialAdminCampaignRow, PaidSocialResults } from "@/paidSocial/paidSocial.models";

const NOTE_MAX = 2000;

type NumKey = "reach" | "frequency" | "engagements" | "page_visits";

/** Labels from the board's "What you'll see in your results". */
const FIELDS: { key: NumKey; label: string; description: string; decimals: boolean }[] = [
	{ key: "reach", label: "People reached", description: "How many people saw the ads.", decimals: false },
	{ key: "frequency", label: "How often they saw it", description: "Average times each person saw them, e.g. 2.4.", decimals: true },
	{ key: "engagements", label: "Likes, comments, shares", description: "All three added together.", decimals: false },
	{ key: "page_visits", label: "Visits to your page", description: "Clicks through to the page or website.", decimals: false },
];

type Draft = Record<NumKey, number | string> & { note: string };

function toDraft(r: PaidSocialResults | null | undefined): Draft {
	const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : "");
	return {
		reach: num(r?.reach),
		frequency: num(r?.frequency),
		engagements: num(r?.engagements),
		page_visits: num(r?.page_visits),
		note: typeof r?.note === "string" ? r.note : "",
	};
}

/** NumberInput hands back a number or a string; only a real, non-negative number is kept. */
function toNumber(v: number | string): number | null {
	if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
	const s = String(v ?? "").trim();
	if (!s) return null;
	const n = Number(s);
	return Number.isFinite(n) && n >= 0 ? n : null;
}

interface Props {
	row: PaidSocialAdminCampaignRow | null;
	opened: boolean;
	onClose: () => void;
}

/** The four numbers and a note the practice sees once the campaign has run. */
export default function ResultsModal({ row, opened, onClose }: Props) {
	const T = useMantineTheme();
	const isMobile = useIsMobile();
	const save = useSavePaidSocialResults();
	const [draft, setDraft] = useState<Draft>(toDraft(null));

	useEffect(() => {
		if (opened) setDraft(toDraft(row?.results));
	}, [opened, row]);

	const tooLong = draft.note.length > NOTE_MAX;

	const submit = async () => {
		if (!row?.brief_id || tooLong) return;
		// Numbers go as JSON numbers or null, never strings.
		const results: PaidSocialResults = {
			reach: toNumber(draft.reach),
			frequency: toNumber(draft.frequency),
			engagements: toNumber(draft.engagements),
			page_visits: toNumber(draft.page_visits),
			note: draft.note.trim() || null,
		};
		try {
			await save.mutateAsync({ briefId: row.brief_id, results });
			toast.success("Results saved");
			onClose();
		} catch {
			// The hook has already shown the server's sentence.
		}
	};

	return (
		<Modal
			fullScreen={isMobile}
			opened={opened}
			onClose={save.isPending ? () => {} : onClose}
			title={
				<Stack gap={0}>
					<Flex align="center" gap={10}>
						<IconChartBar color={T.colors.blue[3]} size={21} />
						<Text fz="h4" fw={600}>
							Paid social results
						</Text>
					</Flex>
					<Text size="sm" c="gray.6">
						{[row?.name, row?.practice_name].filter(Boolean).join(" · ")}
					</Text>
				</Stack>
			}
			centered
			radius={10}
			size="40rem"
			overlayProps={{ backgroundOpacity: 0.7, blur: 4 }}
		>
			<Stack gap={18}>
				<Text size="sm" c="gray.6">
					Type the figures from Meta. The practice sees them on this campaign. Leave a box empty if you don't
					have that figure.
				</Text>

				<SimpleGrid cols={{ base: 1, sm: 2 }} spacing={14}>
					{FIELDS.map((f) => (
						<NumberInput
							key={f.key}
							label={f.label}
							description={f.description}
							radius={10}
							min={0}
							allowNegative={false}
							allowDecimal={f.decimals}
							decimalScale={f.decimals ? 2 : undefined}
							thousandSeparator=","
							value={draft[f.key]}
							onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))}
						/>
					))}
				</SimpleGrid>

				<Textarea
					label="Note for the practice"
					description="Optional. A sentence or two on how it went."
					autosize
					minRows={3}
					maxRows={8}
					radius={10}
					value={draft.note}
					onChange={(e) => {
						const v = e.currentTarget.value;
						setDraft((d) => ({ ...d, note: v }));
					}}
					error={tooLong ? `Keep it under ${NOTE_MAX} characters.` : undefined}
				/>

				<Flex justify="flex-end" gap={8}>
					<StyledButton onClick={onClose} disabled={save.isPending}>
						Cancel
					</StyledButton>
					<Button radius={10} color="blue.5" loading={save.isPending} disabled={!row || tooLong} onClick={submit}>
						Save results
					</Button>
				</Flex>
			</Stack>
		</Modal>
	);
}
