import { Stack, Text, TextInput, Textarea } from "@mantine/core";
import { IconLink } from "@tabler/icons-react";
import { CTA_OPTIONS } from "@/paidSocial/paidSocial.logic";
import type { PaidSocialCta, PaidSocialFocus } from "@/paidSocial/paidSocial.models";
import OptionCards from "./OptionCards";

export interface OfferValue {
	offer?: string;
	offer_terms?: string;
	message?: string;
	cta?: PaidSocialCta | null;
	link?: string;
}

interface OfferFieldsProps {
	/** The offer is required when the ads are about an offer. */
	focus: PaidSocialFocus | null | undefined;
	value: OfferValue;
	onChange: (patch: OfferValue) => void;
	errors?: { offer?: string; link?: string; cta?: string };
	disabled?: boolean;
}

/** Step 2: the offer (if any), the main message, the next step and an optional link. */
export default function OfferFields({ focus, value, onChange, errors, disabled }: OfferFieldsProps) {
	const offerRequired = focus === "you_plus_offer" || focus === "offer_only";
	const linkRequired = value?.cta === "website";

	return (
		<Stack gap={16}>
			<Textarea
				radius={10}
				autosize
				minRows={2}
				maxLength={1000}
				disabled={disabled}
				withAsterisk={offerRequired}
				label={offerRequired ? "What's the offer?" : "Is there an offer to mention? (optional)"}
				description={
					offerRequired
						? "The offer, frame brand or service the ads should feature."
						: "Leave this empty if the ads are just about your practice."
				}
				placeholder="e.g. 20% off a second pair of glasses"
				value={value?.offer ?? ""}
				error={errors?.offer}
				onChange={(e) => onChange({ offer: e.currentTarget.value })}
			/>
			<Textarea
				radius={10}
				autosize
				minRows={1}
				maxLength={1000}
				disabled={disabled}
				label="Any terms or small print? (optional)"
				placeholder="e.g. Ends 31 March. Not with any other offer."
				value={value?.offer_terms ?? ""}
				onChange={(e) => onChange({ offer_terms: e.currentTarget.value })}
			/>
			<Textarea
				radius={10}
				autosize
				minRows={2}
				maxLength={1000}
				disabled={disabled}
				label="What's the main message? (optional)"
				description="The one thing you'd like local people to remember."
				placeholder="e.g. Your friendly local opticians, here since 1985."
				value={value?.message ?? ""}
				onChange={(e) => onChange({ message: e.currentTarget.value })}
			/>

			<Stack gap={8}>
				<Text size="sm" fw={500} c="gray.8">
					What should people do next?
				</Text>
				<OptionCards
					label="What should people do next?"
					value={value?.cta}
					onChange={(cta) => onChange({ cta })}
					error={errors?.cta}
					disabled={disabled}
					cols={{ base: 1, sm: 2 }}
					options={CTA_OPTIONS}
				/>
			</Stack>

			<TextInput
				radius={10}
				size="md"
				type="url"
				inputMode="url"
				maxLength={500}
				disabled={disabled}
				withAsterisk={linkRequired}
				leftSection={<IconLink size={16} />}
				label={linkRequired ? "Web page link" : "Web page link (optional)"}
				description="A full web address starting with https://"
				placeholder="https://"
				value={value?.link ?? ""}
				error={errors?.link}
				onChange={(e) => onChange({ link: e.currentTarget.value })}
			/>
		</Stack>
	);
}
