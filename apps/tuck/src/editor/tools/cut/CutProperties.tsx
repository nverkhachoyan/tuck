import { PanelButton, PanelButtons } from "../../shell/PanelButton";
import { cutSpec } from "./cutSpec";
import { removeBgSpec } from "./removeBgSpec";
import type { CutController } from "./useCutTool";

export function CutProperties({ controller }: { controller: CutController }) {
	const { cutOut, edit, restore, removeBackground } = controller.selected;
	return (
		<PanelButtons>
			<PanelButton
				label={cutOut ? "Edit cutout" : "Cut out"}
				text={cutOut ? "Edit" : undefined}
				icon={cutSpec.icon}
				shortcut={cutSpec.key}
				disabled={!edit}
				onPress={() => edit?.()}
			/>
			{cutOut ? (
				<PanelButton
					label="Restore photo"
					text="Restore"
					icon="image-outline"
					onPress={() => restore?.()}
				/>
			) : (
				removeBackground && (
					<PanelButton
						label={removeBgSpec.label}
						icon={removeBgSpec.icon}
						shortcut={removeBgSpec.key}
						onPress={removeBackground}
					/>
				)
			)}
		</PanelButtons>
	);
}
