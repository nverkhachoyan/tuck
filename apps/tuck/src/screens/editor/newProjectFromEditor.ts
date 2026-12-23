import { type HomeStart, homeHref } from "@/projects/projectRoute";

type HomeExit = {
	dismissTo: (href: ReturnType<typeof homeHref>) => void;
	end: () => Promise<void>;
};

// Home, under the editor, acts on `start` once it's in front.
export function leaveForHome({ dismissTo, end }: HomeExit, start: HomeStart) {
	dismissTo(homeHref(start));
	end().catch((error) => console.warn("Couldn't close the project", error));
}

export async function importTuckProject({
	pick,
	save,
	importArchive,
	...exit
}: HomeExit & {
	pick: () => Promise<Uint8Array | null>;
	save: () => Promise<void>;
	importArchive: (bytes: Uint8Array) => Promise<unknown>;
}): Promise<void> {
	// Nothing is awaited before this: a browser opens a file dialog only during
	// the click.
	const bytes = await pick();
	if (bytes === null) return;
	// Saved first, so ending the session doesn't write the open project after the
	// import and list it above.
	await save();
	await importArchive(bytes);
	leaveForHome(exit, "imported");
}
