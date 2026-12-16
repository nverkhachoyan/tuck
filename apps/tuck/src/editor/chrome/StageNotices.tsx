import { Announcement } from "@/ui/overlays/Announcement";
import { EyedropperHint } from "../controls/ColorOptions";
import { SaveErrorBanner } from "./SaveErrorBanner";

/**
 * Notices pinned inside `CanvasStage`, shared by both phone and wide layouts.
 */
export function StageNotices({
	eyedropper,
	onCancelEyedropper,
	announcements,
	saveProblem,
	onRetrySave,
	saveErrorRightInset = 0,
}: {
	eyedropper: boolean;
	onCancelEyedropper: () => void;
	announcements: readonly (readonly [string, string | null])[];
	saveProblem?: string | null;
	onRetrySave?: () => void;
	saveErrorRightInset?: number;
}) {
	return (
		<>
			{eyedropper && <EyedropperHint onCancel={onCancelEyedropper} />}
			{announcements.map(([id, message]) => (
				<Announcement key={id} message={message} />
			))}
			{saveProblem && (
				<SaveErrorBanner
					message={saveProblem}
					onRetry={onRetrySave}
					rightInset={saveErrorRightInset}
				/>
			)}
		</>
	);
}
