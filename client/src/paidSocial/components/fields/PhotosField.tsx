import {
	ActionIcon,
	Box,
	Flex,
	Image,
	List,
	Paper,
	SimpleGrid,
	Stack,
	Text,
	ThemeIcon,
	useMantineTheme,
} from "@mantine/core";
import { Dropzone, type FileRejection } from "@mantine/dropzone";
import { IconCheck, IconPhoto, IconTrash, IconUpload, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
	PAID_SOCIAL_MAX_PHOTO_BYTES,
	PAID_SOCIAL_MAX_PHOTOS,
	PAID_SOCIAL_PHOTO_TYPES,
} from "@/paidSocial/paidSocial.logic";

interface PhotosFieldProps {
	files: File[];
	onFilesChange: (files: File[]) => void;
	/** The practice uploads its own finished artwork instead of photos. */
	ownArtwork?: boolean;
	error?: string | null;
	disabled?: boolean;
}

/** The photo tips from the board's guide ("Taking your photos"). */
const PHOTO_TIPS = [
	"Your real team, smiling",
	"Natural light, no flash",
	"Tidy, uncluttered space",
	"Some upright, some wide",
	"Ask before showing patients",
	"Send a few to choose from",
];

const sameFile = (a: File, b: File) =>
	a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

function formatSize(bytes: number): string {
	if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/** Object URLs for the thumbnails, released when the photos change or the field unmounts. */
function usePreviews(files: File[]): (string | null)[] {
	const [urls, setUrls] = useState<(string | null)[]>([]);
	useEffect(() => {
		const list = (files ?? []).map((f) => {
			try {
				return URL.createObjectURL(f);
			} catch {
				return null;
			}
		});
		setUrls(list);
		return () => {
			for (const u of list) if (u) URL.revokeObjectURL(u);
		};
	}, [files]);
	return urls;
}

/**
 * Photos for the ads, or the practice's own finished artwork: JPEG, PNG or
 * WebP, 25 MB each, at most 12. Held as File objects and uploaded only when
 * the brief is sent. The consent tick lives in the form, which clears it
 * whenever the files change.
 */
export default function PhotosField({ files, onFilesChange, ownArtwork, error, disabled }: PhotosFieldProps) {
	const T = useMantineTheme();
	const list = Array.isArray(files) ? files : [];
	const previews = usePreviews(list);
	const full = list.length >= PAID_SOCIAL_MAX_PHOTOS;
	const noun = ownArtwork ? "files" : "photos";

	const handleDrop = (dropped: File[]) => {
		const fresh = (dropped ?? []).filter((f) => !list.some((x) => sameFile(x, f)));
		if (fresh.length === 0) return;
		const room = PAID_SOCIAL_MAX_PHOTOS - list.length;
		if (room <= 0) {
			toast.error(`You can add up to ${PAID_SOCIAL_MAX_PHOTOS} ${noun}.`);
			return;
		}
		if (fresh.length > room) {
			toast.error(
				`You can add up to ${PAID_SOCIAL_MAX_PHOTOS} ${noun}, so only the first ${room} were added.`,
			);
		}
		onFilesChange([...list, ...fresh.slice(0, room)]);
	};

	const handleReject = (rejections: FileRejection[]) => {
		const codes = (rejections ?? []).flatMap((r) => (r?.errors ?? []).map((e) => e.code));
		if (codes.includes("file-too-large")) {
			toast.error(
				ownArtwork
					? "A file is too large: the limit is 25 MB per file."
					: "A photo is too large: the limit is 25 MB per photo.",
			);
		} else if (codes.includes("too-many-files")) {
			toast.error(`You can add up to ${PAID_SOCIAL_MAX_PHOTOS} ${noun}.`);
		} else {
			toast.error(
				ownArtwork
					? "Only JPEG, PNG and WebP files can be added."
					: "Only JPEG, PNG and WebP photos can be added. iPhone HEIC photos need converting first.",
			);
		}
	};

	return (
		<Stack gap={12}>
			{!ownArtwork && (
				<>
					<Text size="sm" c="gray.7">
						Add photos of your team and practice. A phone is fine. Real team, natural
						light, tidy space.
					</Text>

					<Paper radius="md" p="sm" bg="gray.0" withBorder style={{ borderColor: T.colors.gray[2] }}>
						<Text size="xs" fw={700} c="gray.8" mb={6}>
							Taking your photos
						</Text>
						<SimpleGrid cols={{ base: 1, sm: 2 }} spacing={4} verticalSpacing={4}>
							{[PHOTO_TIPS.slice(0, 3), PHOTO_TIPS.slice(3)].map((tips, col) => (
								<List
									key={col}
									size="xs"
									spacing={4}
									c="gray.7"
									icon={
										<ThemeIcon size={16} radius="xl" variant="light" color="teal">
											<IconCheck size={11} />
										</ThemeIcon>
									}
								>
									{tips.map((tip) => (
										<List.Item key={tip}>{tip}</List.Item>
									))}
								</List>
							))}
						</SimpleGrid>
					</Paper>
				</>
			)}

			<Dropzone
				onDrop={handleDrop}
				onReject={handleReject}
				maxSize={PAID_SOCIAL_MAX_PHOTO_BYTES}
				accept={[...PAID_SOCIAL_PHOTO_TYPES]}
				disabled={disabled || full}
				radius="md"
				aria-label={ownArtwork ? "Upload your finished artwork" : "Add photos"}
				styles={{
					root: {
						border: `2px dashed ${error ? T.colors.red[4] : T.colors.blue[2]}`,
						backgroundColor: T.colors.gray[0],
						opacity: disabled || full ? 0.6 : 1,
					},
				}}
			>
				<Flex align="center" justify="center" gap="md" mih={70} style={{ pointerEvents: "none" }}>
					<Dropzone.Accept>
						<IconUpload size={30} color={T.colors.blue[6]} />
					</Dropzone.Accept>
					<Dropzone.Reject>
						<IconX size={30} color={T.colors.red[6]} />
					</Dropzone.Reject>
					<Dropzone.Idle>
						<IconPhoto size={28} color={T.colors.gray[5]} />
					</Dropzone.Idle>
					<Stack gap={0}>
						<Text size="sm" fw={500} c="gray.7">
							{full
								? `That's the most ${noun} you can add`
								: ownArtwork
									? "Upload your finished artwork"
									: "Drag photos here or click to choose"}
						</Text>
						<Text size="xs" c="gray.5">
							{ownArtwork
								? `Feed 1080×1350 and story 1080×1920. JPEG, PNG or WebP, up to 25 MB each, at most ${PAID_SOCIAL_MAX_PHOTOS} files`
								: `JPEG, PNG or WebP, up to 25 MB each, at most ${PAID_SOCIAL_MAX_PHOTOS} photos`}
						</Text>
					</Stack>
				</Flex>
			</Dropzone>
			{error && (
				<Text size="xs" c="red.6" role="alert">
					{error}
				</Text>
			)}

			{list.length > 0 && (
				<>
					<Text size="xs" c="gray.6">
						{list.length} of {PAID_SOCIAL_MAX_PHOTOS} {noun} added
					</Text>
					<SimpleGrid cols={{ base: 2, xs: 3, sm: 4 }} spacing="sm">
						{list.map((f, i) => (
							<Paper
								key={`${f.name}-${f.size}-${f.lastModified}-${i}`}
								radius="md"
								withBorder
								style={{ overflow: "hidden", borderColor: T.colors.gray[2] }}
							>
								<Box pos="relative">
									{previews[i] ? (
										<Image src={previews[i]} alt={f.name} h={110} fit="cover" />
									) : (
										<Flex h={110} align="center" justify="center" bg="gray.1">
											<IconPhoto size={28} color={T.colors.gray[5]} />
										</Flex>
									)}
									<ActionIcon
										pos="absolute"
										top={6}
										right={6}
										color="red"
										variant="white"
										size="sm"
										radius="xl"
										disabled={disabled}
										aria-label={`Remove ${f.name}`}
										onClick={() => onFilesChange(list.filter((_, idx) => idx !== i))}
									>
										<IconTrash size={14} />
									</ActionIcon>
								</Box>
								<Box px={8} py={6}>
									<Text size="xs" fw={500} truncate="end" title={f.name}>
										{f.name}
									</Text>
									<Text size="10px" c="gray.5">
										{formatSize(f.size)}
									</Text>
								</Box>
							</Paper>
						))}
					</SimpleGrid>
				</>
			)}
		</Stack>
	);
}
