import type { ReactNode } from "react";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { RAIL_WIDTH } from "./useEditorLayout";

/**
 * The editor's header. Back and Export stay through every tool and while
 * typing: leaving keeps the changes, as the browser's own Back does.
 * - `title`, `saved`: what the app calls the document, and whether it's
 *   kept, shown only on a wide screen, where there's room between Back and
 *   the actions.
 */
export function EditorHeader({
	wide,
	title,
	saved,
	onBack,
	children,
}: {
	wide: boolean;
	title: string;
	saved: boolean;
	onBack: () => void;
	children: ReactNode;
}) {
	return (
		<ScreenHeader
			backLabel="Back to projects"
			// Over the rail's tools.
			backColumn={wide ? RAIL_WIDTH : undefined}
			onBack={onBack}
			title={wide ? title : undefined}
			subtitle={
				wide ? (saved ? "Saved on this device" : "Not saved") : undefined
			}
			action={children}
		/>
	);
}
