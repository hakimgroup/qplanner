import { IconPlus } from "@tabler/icons-react";
import StyledButton from "@/components/styledButton/StyledButton";
import { PaidSocialBoundary, usePaidSocial } from "../PaidSocialProvider";

export interface PaidSocialButtonProps {
	buttonText?: string;
}

/** Sits next to the Bespoke Campaign and Event buttons; starts a stand-alone brief. */
function Trigger({ buttonText = "Paid Social" }: PaidSocialButtonProps) {
	const { enabled, start } = usePaidSocial();
	if (!enabled) return null;
	return (
		<StyledButton
			fw={500}
			leftSection={<IconPlus size={14} />}
			onClick={() => start({ route: "standalone" })}
		>
			{buttonText}
		</StyledButton>
	);
}

export default function PaidSocialButton(props: PaidSocialButtonProps) {
	return (
		<PaidSocialBoundary>
			<Trigger {...props} />
		</PaidSocialBoundary>
	);
}

export { PaidSocialButton };
