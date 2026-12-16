import { Box, Chip, Collapse, Group, Stack, Text, Textarea } from "@mantine/core";
import { useId } from "react";
import { ARTWORK_CHANGE_OPTIONS, artworkAsksChanges, artworkOptions } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialArtwork, PaidSocialArtworkChange, PaidSocialRoute } from "@/paidSocial/paidSocial.models";
import OptionCards from "./OptionCards";

export interface ArtworkValue {
	artwork?: PaidSocialArtwork | null;
	artwork_changes?: PaidSocialArtworkChange[];
	artwork_note?: string;
}

interface ArtworkFieldProps {
	route: PaidSocialRoute;
	value: ArtworkValue;
	onChange: (patch: ArtworkValue) => void;
	error?: string | null;
	disabled?: boolean;
}

const CHANGE_VALUES = ARTWORK_CHANGE_OPTIONS.map((o) => o.value as string);

/**
 * What we do for the artwork. Alongside a campaign: adapt its artwork for
 * social, use it as it is, new artwork or the practice's own; stand-alone:
 * new artwork or the practice's own. When we make the artwork (adapt or new)
 * it also asks for the changes wanted and an optional note.
 */
export default function ArtworkField({ route, value, onChange, error, disabled }: ArtworkFieldProps) {
	const changesLabelId = useId();
	const asksChanges = artworkAsksChanges(value?.artwork);
	const changes = Array.isArray(value?.artwork_changes)
		? value.artwork_changes.filter((c) => CHANGE_VALUES.includes(c))
		: [];

	return (
		<Stack gap={12}>
			<OptionCards
				label="Artwork"
				value={value?.artwork}
				onChange={(artwork) => onChange({ artwork })}
				error={error}
				disabled={disabled}
				cols={{ base: 1, sm: 2 }}
				options={artworkOptions(route)}
			/>

			<Collapse in={asksChanges}>
				<Stack gap={10} pt={2}>
					<Box role="group" aria-labelledby={changesLabelId}>
						<Text id={changesLabelId} size="sm" fw={500} c="gray.8" mb={8}>
							Anything you'd like changed? Tap any that apply
						</Text>
						<Chip.Group
							multiple
							value={changes}
							onChange={(v) =>
								onChange({
									artwork_changes: v.filter((c) =>
										CHANGE_VALUES.includes(c),
									) as PaidSocialArtworkChange[],
								})
							}
						>
							<Group gap={6}>
								{ARTWORK_CHANGE_OPTIONS.map((o) => (
									<Chip
										key={o.value}
										value={o.value}
										color="blue.3"
										size="sm"
										fw={600}
										disabled={disabled}
										variant={changes.includes(o.value) ? "filled" : "outline"}
									>
										{o.label}
									</Chip>
								))}
							</Group>
						</Chip.Group>
					</Box>
					<Textarea
						radius={10}
						autosize
						minRows={2}
						maxLength={2000}
						disabled={disabled}
						label="Anything else? (optional)"
						placeholder="e.g. Please use the photo of our front window, and keep the campaign colours."
						value={value?.artwork_note ?? ""}
						onChange={(e) => onChange({ artwork_note: e.currentTarget.value })}
					/>
				</Stack>
			</Collapse>
		</Stack>
	);
}
