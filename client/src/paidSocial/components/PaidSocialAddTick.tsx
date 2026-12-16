import { Card, Checkbox, Text } from "@mantine/core";
import { IconSpeakerphone } from "@tabler/icons-react";
import { useEffect, useId } from "react";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";
import { addTickText, canTickAtAdd } from "../paidSocial.logic";
import type { PaidSocialAddCandidate } from "../paidSocial.models";

export interface PaidSocialAddTickProps {
	/** The campaign being added. */
	candidate: PaidSocialAddCandidate;
	checked: boolean;
	onChange: (checked: boolean) => void;
	/** While the add is being sent. */
	disabled?: boolean;
}

/**
 * "Add paid social to this campaign", at the end of an add. Shows only when
 * paid social is on for the practice and the new campaign could have it;
 * otherwise nothing at all, and a box ticked earlier counts as not ticked.
 */
function Tick({ candidate, checked, onChange, disabled }: PaidSocialAddTickProps) {
	const { enabled, state, registerAddScreen } = usePaidSocial();
	const descriptionId = useId();
	const show = enabled && canTickAtAdd(candidate, state);

	// While this is mounted its add screen is open or closing: a ticked add
	// opens paid social only once it has gone.
	useEffect(() => registerAddScreen(), [registerAddScreen]);

	// e.g. the end date moved inside the notice period after ticking.
	useEffect(() => {
		if (!show && checked) onChange(false);
	}, [show, checked, onChange]);

	if (!show) return null;
	// The minimum spend, the notice and what opens next (setup first for a
	// practice that has not done it) come from the practice's own state.
	const words = addTickText(state);
	return (
		<Card radius="md" p="sm" bg="violet.0" style={{ border: "1px solid var(--mantine-color-violet-1)" }}>
			<Checkbox
				color="violet"
				radius="sm"
				checked={checked}
				disabled={disabled}
				onChange={(e) => onChange(e.currentTarget.checked)}
				aria-describedby={descriptionId}
				label={
					<Text
						component="span"
						size="sm"
						fw={600}
						c="gray.8"
						style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
					>
						<IconSpeakerphone size={16} color="var(--mantine-color-violet-6)" style={{ flexShrink: 0 }} aria-hidden />
						Add paid social to this campaign
					</Text>
				}
				description={
					<span id={descriptionId}>
						{words.about} {words.facts} {words.next}
					</span>
				}
			/>
		</Card>
	);
}

/** A fault inside shows nothing and counts as not ticked; the add carries on. */
export default function PaidSocialAddTick(props: PaidSocialAddTickProps) {
	return (
		<PaidSocialBoundary onError={() => props.onChange(false)}>
			<Tick {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialAddTick };
