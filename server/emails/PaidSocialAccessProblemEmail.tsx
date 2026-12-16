import {
	Body,
	Button,
	Container,
	Head,
	Heading,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Text,
	Tailwind,
	Hr,
} from "@react-email/components";
import * as React from "react";

// Practice-facing: the access checker could not confirm Hakim Group's Meta
// partner access. The props are stored as the log payload so /preview-email
// can re-render them, so every field is read defensively.

export interface PaidSocialAccessProblemEmailProps {
	practiceName: string;
	practiceId: string;
	note?: string | null;
	contactName?: string | null;
	contactEmail?: string | null;
	appUrl: string;
}

export const PaidSocialAccessProblemEmail = ({
	practiceName,
	practiceId,
	note,
	contactName,
	contactEmail,
	appUrl,
}: PaidSocialAccessProblemEmailProps) => {
	// Opens the dashboard on that practice with setup step 2 showing the note.
	const fixUrl = `${appUrl}/dashboard?practice=${encodeURIComponent(
		String(practiceId ?? "")
	)}&paidSocialSetup=2`;
	const who = (contactName && String(contactName).trim()) || "Our paid social team";
	const noteText = note ? String(note).trim() : "";
	const email = contactEmail ? String(contactEmail).trim() : "";

	return (
		<Html>
			<Head />
			<Preview>
				Your Meta access needs fixing before your paid social ads can go live
			</Preview>
			<Tailwind
				config={{
					theme: {
						extend: {
							colors: {
								brand: "#7b2eda",
								offwhite: "#faf8fd",
							},
							spacing: {
								0: "0px",
								20: "20px",
								45: "45px",
							},
						},
					},
				} as any}
			>
				<Body className="bg-offwhite text-base font-sans">
					<Section style={logoContainer}>
						<div style={logoBox}>
							<Img
								src="https://i.postimg.cc/0Q5wP963/hg-icon-white-rgb.png"
								alt="HG"
								width="36"
								height="36"
								style={logoImg}
							/>
						</div>
					</Section>
					<Container className="bg-white p-45">
						<Section style={badgeContainer}>
							<span style={badge}>Action needed</span>
						</Section>

						<Heading className="text-center my-0 leading-8">
							Your Meta access needs fixing
						</Heading>

						<Section>
							<Text className="text-base">
								Hi <Link className="text-brand font-bold">{practiceName}</Link>,
								{" "}{who} checked your Meta Business Suite but couldn't confirm
								Hakim Group's partner access. Your paid social brief is safe,
								but your ads can't go live until this is fixed.
							</Text>
						</Section>

						{noteText ? (
							<Section style={noteBox}>
								<Text style={noteLabel}>What's missing</Text>
								<Text style={noteTextStyle}>{noteText}</Text>
							</Section>
						) : null}

						<Section style={actionBox}>
							<Text style={actionTitle}>How to fix it</Text>
							<Text style={actionText}>
								Open the planner and go through the access step of paid social
								setup again. It only takes a couple of minutes.
							</Text>
						</Section>

						<Section className="text-center">
							<Button
								href={fixUrl}
								className="bg-brand text-white rounded-md py-3 px-[18px] mt-20"
							>
								Fix access
							</Button>
						</Section>

						<Hr style={hr} />

						<Section>
							<Text style={paragraph}>
								{email ? (
									<>
										Questions? Reply to this email or email {who} at{" "}
										<Link href={`mailto:${email}`} style={linkStyle}>
											{email}
										</Link>
										.
									</>
								) : (
									<>Questions? Reply to this email.</>
								)}
							</Text>
						</Section>
					</Container>

					<Container className="mt-20">
						<Text className="text-center text-gray-400 mb-45">
							Unit 317, India Mill Business Centre, Bolton Rd, Darwen BB3 1AE
						</Text>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
};

export default PaidSocialAccessProblemEmail;

const logoContainer = {
	textAlign: "center" as const,
	padding: "40px 0 20px 0",
};

const logoBox = {
	display: "inline-block",
	borderRadius: "10px",
	background: "linear-gradient(130deg, rgba(114, 100, 233, 1) 11%, rgba(214, 76, 168, 1) 85%)",
	backgroundColor: "#7264e9",
	textAlign: "center" as const,
	padding: "14px",
};

const logoImg = {
	display: "block",
	margin: "0 auto",
};

const badgeContainer = {
	textAlign: "center" as const,
	marginBottom: "16px",
};

const badge = {
	display: "inline-block",
	backgroundColor: "#fee2e2",
	color: "#b91c1c",
	padding: "6px 12px",
	borderRadius: "16px",
	fontSize: "12px",
	fontWeight: "600" as const,
	textTransform: "uppercase" as const,
};

const noteBox = {
	backgroundColor: "#faf8fd",
	border: "1px solid #e5d5f8",
	borderRadius: "8px",
	padding: "16px",
	margin: "20px 0",
};

const noteLabel = {
	fontSize: "12px",
	fontWeight: "600" as const,
	color: "#7b2eda",
	margin: "0 0 8px 0",
	textTransform: "uppercase" as const,
};

const noteTextStyle = {
	fontSize: "14px",
	color: "#484848",
	margin: "0",
	whiteSpace: "pre-wrap" as const,
};

const actionBox = {
	backgroundColor: "#fffbeb",
	border: "1px solid #fcd34d",
	borderRadius: "12px",
	padding: "24px",
	margin: "24px 0",
	textAlign: "center" as const,
};

const actionTitle = {
	fontSize: "16px",
	fontWeight: "600" as const,
	color: "#d97706",
	margin: "0 0 8px 0",
};

const actionText = {
	fontSize: "14px",
	color: "#92400e",
	margin: "0",
};

const linkStyle = {
	color: "#7b2eda",
	textDecoration: "underline",
};

const paragraph = {
	fontSize: "14px",
	lineHeight: "1.5",
	color: "#666",
	textAlign: "center" as const,
};

const hr = {
	borderColor: "#e5d5f8",
	margin: "30px 0",
};
