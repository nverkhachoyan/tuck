export type HomeShortcut = "openPhoto" | "rename" | "duplicate" | "delete";

type KeyPress = Pick<
	KeyboardEvent,
	"key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
>;

export function homeShortcut(
	event: KeyPress,
	mac: boolean,
): HomeShortcut | null {
	const mod = mac ? event.metaKey : event.ctrlKey;
	const other = mac ? event.ctrlKey : event.metaKey;
	if (event.shiftKey || event.altKey || other) return null;
	if (mod) {
		if (keyIs(event, "o")) return "openPhoto";
		if (keyIs(event, "d")) return "duplicate";
		return null;
	}
	if (event.key === "F2") return "rename";
	if (event.key === "Backspace" || event.key === "Delete") return "delete";
	return null;
}

// `code`, so a non-Latin layout's letter keys still count.
function keyIs(event: KeyPress, letter: string) {
	return (
		event.key.toLowerCase() === letter ||
		event.code === `Key${letter.toUpperCase()}`
	);
}
