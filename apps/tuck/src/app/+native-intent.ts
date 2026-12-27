import { type NativeIntent, router } from "expo-router";
import { hasSharedPhoto, sharedPhotoName } from "@/photos/sharedPhoto";
import { parseProjectLink } from "@/projects/projectRoute";
import { navigateToProjectLink } from "@/screens/editor/projectLink";

/**
 * Routes incoming native links so shared photos go to Home and project links
 * replace/reuse the single editor slot above Home instead of stacking editors.
 */
export const redirectSystemPath: NonNullable<
	NativeIntent["redirectSystemPath"]
> = ({ path, initial }) => {
	const shared = sharedPhotoName(path);
	if (shared !== null) {
		if (initial) {
			// After Android ends the app in the background, it starts it again with the
			// link that first opened it, whose photo may have been opened already.
			return hasSharedPhoto(shared)
				? `/?shared=${encodeURIComponent(shared)}`
				: "/";
		}
		// Following a link pushes its screen, even one already open: this goes
		// back to home instead, from the editor or anything else on top.
		router.dismissTo({ pathname: "/", params: { shared } });
		return null;
	}

	if (!initial) {
		const project = parseProjectLink(path);
		if (project !== null) {
			navigateToProjectLink(project, router);
			return null;
		}
	}

	return path;
};
