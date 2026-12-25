import { useLayoutEffect, useState } from "react";

// Derived values follow the strokes only once their passive effects have run. The
// ones in a tree that landed a stroke may be new, and hold what was drawn when it
// rendered: a stroke begun since would be missing until React got to them, after
// whatever else it has to do. Setting state in a layout effect runs them at once.
export function FollowStrokes({ landedId }: { landedId: number }) {
	const [, setFollowed] = useState(landedId);
	useLayoutEffect(() => setFollowed(landedId), [landedId]);
	return null;
}
