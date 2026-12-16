import { useEffect, useMemo, useState } from "react";
import {
	Alert,
	Button,
	Card,
	Group,
	List,
	NumberInput,
	Stack,
	Switch,
	Text,
	TextInput,
	ThemeIcon,
	Title,
	useMantineTheme,
} from "@mantine/core";
import { IconAlertTriangle, IconCheck, IconDeviceFloppy, IconListCheck, IconUserShare } from "@tabler/icons-react";
import { toast } from "sonner";
import { useUpdatePaidSocialSettings } from "@/paidSocial/paidSocial.hooks";
import type { PaidSocialSettingsAdmin } from "@/paidSocial/paidSocial.models";

const cardStyle = (border: string) => ({ border: `1px solid ${border}` });

interface CoverForm {
	backup_email: string;
	send_new_checks_to_backup: boolean;
	remind_after_working_days: number;
}

function toForm(s: PaidSocialSettingsAdmin): CoverForm {
	return {
		backup_email: s.backup_email ?? "",
		send_new_checks_to_backup: !!s.send_new_checks_to_backup,
		remind_after_working_days: s.remind_after_working_days,
	};
}

/**
 * "Cover when <name> is away": backup checker, routing of new checks and the
 * reminder delay. Super admins edit it; other admins see the values only.
 */
export function CoverCard({ settings, canEdit }: { settings: PaidSocialSettingsAdmin; canEdit: boolean }) {
	const T = useMantineTheme().colors;
	const update = useUpdatePaidSocialSettings();
	// Keyed on the values, not the object, so a refetch that changes nothing
	// here (e.g. after an access action) never wipes what is being typed.
	const originalKey = JSON.stringify(toForm(settings));
	const original = useMemo(() => JSON.parse(originalKey) as CoverForm, [originalKey]);
	const [form, setForm] = useState<CoverForm>(original);

	// Re-sync when a save (ours or someone else's) brings new values.
	useEffect(() => setForm(original), [original]);

	const who = settings.contact_name || "the checker";
	const backup = form.backup_email.trim();
	const backupInvalid = !!backup && !backup.includes("@");
	const remindInvalid =
		!Number.isInteger(form.remind_after_working_days) ||
		form.remind_after_working_days < 0 ||
		form.remind_after_working_days > 30;

	// Only the keys that changed go to the server; an empty backup is null.
	const patch = useMemo(() => {
		const p: Partial<PaidSocialSettingsAdmin> = {};
		const nextBackup = backup || null;
		if (nextBackup !== (original.backup_email.trim() || null)) p.backup_email = nextBackup;
		if (form.send_new_checks_to_backup !== original.send_new_checks_to_backup) {
			p.send_new_checks_to_backup = form.send_new_checks_to_backup;
		}
		if (form.remind_after_working_days !== original.remind_after_working_days) {
			p.remind_after_working_days = form.remind_after_working_days;
		}
		return p;
	}, [backup, form, original]);
	const dirty = Object.keys(patch).length > 0;

	const save = async () => {
		if (!dirty || backupInvalid || remindInvalid) return;
		try {
			await update.mutateAsync(patch);
			toast.success("Cover settings saved");
		} catch {
			// The hook has already shown the server's sentence; the Alert below keeps it on screen.
		}
	};

	const refusal = update.isError ? (update.error as { message?: string } | null)?.message : null;

	return (
		<Card p={25} radius={10} style={cardStyle(T.blue[0])} shadow="xs">
			<Stack gap={14}>
				<Group gap={8} align="center" wrap="nowrap">
					<IconUserShare size={20} color={T.violet[5]} />
					<Title order={4}>Cover when {who} is away</Title>
				</Group>

				<Text size="sm" c="gray.6">
					New access checks are emailed to <b>{settings.checker_email || "no one yet"}</b>
					{settings.send_new_checks_to_backup && settings.backup_email
						? `, but are going to the backup (${settings.backup_email}) at the moment.`
						: "."}
				</Text>

				{canEdit ? (
					<Stack gap={12}>
						<TextInput
							label="Backup checker email"
							placeholder="name@hakimgroup.co.uk"
							radius={10}
							value={form.backup_email}
							onChange={(e) => {
								const v = e.currentTarget.value;
								setForm((f) => ({ ...f, backup_email: v }));
							}}
							error={backupInvalid ? "Enter a full email address." : undefined}
						/>
						<Switch
							label="Send new checks to backup"
							description={backup ? undefined : "Add a backup email first."}
							color="violet"
							checked={form.send_new_checks_to_backup}
							disabled={!backup && !form.send_new_checks_to_backup}
							onChange={(e) => {
								const v = e.currentTarget.checked;
								setForm((f) => ({ ...f, send_new_checks_to_backup: v }));
							}}
						/>
						<NumberInput
							label="Remind after (working days)"
							description="A reminder email lists practices still waiting after this many working days. 0 turns reminders off."
							radius={10}
							min={0}
							max={30}
							allowDecimal={false}
							allowNegative={false}
							clampBehavior="strict"
							value={form.remind_after_working_days}
							onChange={(v) =>
								setForm((f) => ({
									...f,
									remind_after_working_days: typeof v === "number" ? v : 0,
								}))
							}
							error={remindInvalid ? "Use a whole number from 0 to 30." : undefined}
						/>
						{refusal && (
							<Alert variant="light" color="red" radius={10} icon={<IconAlertTriangle size={18} />}>
								{refusal}
							</Alert>
						)}
						<Group justify="flex-end">
							<Button
								radius={10}
								color="blue.5"
								leftSection={<IconDeviceFloppy size={14} />}
								disabled={!dirty || backupInvalid || remindInvalid}
								loading={update.isPending}
								onClick={save}
							>
								Save cover settings
							</Button>
						</Group>
					</Stack>
				) : (
					<Stack gap={6}>
						<Text size="sm">
							<Text span c="gray.6">
								Backup checker:{" "}
							</Text>
							{settings.backup_email || "None set"}
						</Text>
						<Text size="sm">
							<Text span c="gray.6">
								Send new checks to backup:{" "}
							</Text>
							{settings.send_new_checks_to_backup ? "On" : "Off"}
						</Text>
						<Text size="sm">
							<Text span c="gray.6">
								Remind after:{" "}
							</Text>
							{settings.remind_after_working_days > 0
								? `${settings.remind_after_working_days} working day${settings.remind_after_working_days === 1 ? "" : "s"}`
								: "Reminders off"}
						</Text>
						<Text size="xs" c="gray.5">
							Only super admins can change these.
						</Text>
					</Stack>
				)}
			</Stack>
		</Card>
	);
}

const META_CHECKS = [
	"Hakim Group is a partner",
	"Facebook Page shared",
	"Instagram account shared",
	"Ad account shared, with ad permissions",
];

/** The four things to check in Meta Business Suite (wording from the board). */
export function MetaChecklistCard({ metaBusinessId }: { metaBusinessId: string | null }) {
	const T = useMantineTheme().colors;
	return (
		<Card p={25} radius={10} style={cardStyle(T.blue[0])} shadow="xs">
			<Stack gap={14}>
				<Group gap={8} align="center" wrap="nowrap">
					<IconListCheck size={20} color={T.teal[6]} />
					<Title order={4}>What to check in Meta</Title>
				</Group>
				<List
					spacing={8}
					size="sm"
					icon={
						<ThemeIcon color="teal" size={20} radius="xl" variant="light">
							<IconCheck size={13} stroke={2.4} />
						</ThemeIcon>
					}
				>
					{META_CHECKS.map((c) => (
						<List.Item key={c}>{c}</List.Item>
					))}
				</List>
				<Text size="xs" c="gray.6">
					Hakim Group Meta Business ID:{" "}
					<Text span fw={600} c={metaBusinessId ? "gray.8" : "orange.7"}>
						{metaBusinessId || "not set yet"}
					</Text>
				</Text>
			</Stack>
		</Card>
	);
}
