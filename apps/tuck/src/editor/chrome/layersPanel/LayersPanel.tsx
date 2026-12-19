import { useContext, useRef } from "react";
import { type GestureResponderEvent, StyleSheet, View } from "react-native";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { isMac } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import { ColorPaletteContext } from "../../controls/ColorControls";
import {
	type DocumentBackground,
	GRADIENT_PRESETS,
} from "../../document/background";
import type { EditorDocument, LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import type { EditorStoreActions } from "../../store/editorSlice";
import { InertArea } from "../InertArea";
import { FlatLayerList } from "./FlatLayerList";
import { GroupedLayerList } from "./GroupedLayerList";
import { type LayerRowActions, ROW_HEIGHT } from "./LayerRow";
import { layerRange } from "./layerListEntries";

type LayerListProps = Omit<LayerRowActions, "onPress" | "selectsLocked"> & {
	layers: Layer[];
	groups: LayerGroup[];
	background: DocumentBackground;
	selectedLayerIds: readonly string[];
	onSelect: (ids: readonly string[]) => void;
	onMove: (id: string, toIndex: number) => void;
	onSetBackground: (background: DocumentBackground) => void;
	onSetGroupHidden: (id: string, hidden: boolean) => void;
	onSetGroupLocked: (id: string, locked: boolean) => void;
	onDeleteGroup: (id: string) => void;
	onRenameGroup: (id: string, name: string) => void;
};

export function LayersPanel({
	layout,
	open,
	onClose,
	inert = false,
	showTitle = true,
	...list
}: LayerListProps & {
	layout: "sheet" | "inspector";
	bottomInset: number;
	open: boolean;
	onClose: () => void;
	inert?: boolean;
	showTitle?: boolean;
}) {
	if (layout === "inspector") {
		return (
			<View
				style={[styles.inspector, !showTitle && styles.inspectorWithoutTitle]}
			>
				{showTitle && (
					<Text style={styles.inspectorTitle} accessibilityRole="header">
						Layers
					</Text>
				)}
				<LayerList {...list} compact inspector />
			</View>
		);
	}
	return (
		<InertArea inert={inert} dimmed={false} style={styles.sheetArea}>
			{open && (
				<BottomSheet title="Layers" closeLabel="Close layers" onClose={onClose}>
					<LayerList {...list} compact={false} />
				</BottomSheet>
			)}
		</InertArea>
	);
}

function LayerList({
	onSelect,
	onMove,
	onSetHidden,
	onSetLocked,
	onDelete,
	onRename,
	background,
	onSetBackground,
	// Beside Properties, which shows a locked layer and has the background.
	inspector = false,
	...props
}: LayerListProps & { compact: boolean; inspector?: boolean }) {
	const { selectedLayerIds } = props;
	const anchorIds = useRef<readonly string[]>([]);
	const onPress = (
		ids: readonly string[],
		{ nativeEvent }: GestureResponderEvent,
	) => {
		const { shiftKey, metaKey, ctrlKey } =
			nativeEvent as unknown as Partial<MouseEvent>;
		// A Mac's Ctrl-click opens the context menu.
		if (isMac && ctrlKey) return;
		if (metaKey || ctrlKey) {
			anchorIds.current = ids;
			onSelect(
				ids.every((id) => selectedLayerIds.includes(id))
					? selectedLayerIds.filter((id) => !ids.includes(id))
					: [...selectedLayerIds, ...ids],
			);
		} else if (shiftKey) {
			const range = layerRange(
				props.layers,
				props.groups,
				selectedLayerIds,
				anchorIds.current,
				ids,
			);
			anchorIds.current = range.anchorIds;
			onSelect(range.layerIds);
		} else {
			anchorIds.current = ids;
			onSelect(ids);
		}
	};
	const rowActions = {
		onPress,
		selectsLocked: inspector,
		onSetHidden,
		onSetLocked,
		onDelete,
		onRename,
	};
	const contentContainerStyle = [styles.column, styles.content];
	const footer = inspector ? null : (
		<BackgroundRow value={background} onPick={onSetBackground} />
	);
	return props.groups.length > 0 ? (
		<GroupedLayerList
			{...props}
			rowActions={rowActions}
			contentContainerStyle={contentContainerStyle}
			footer={footer}
		/>
	) : (
		<FlatLayerList
			layers={props.layers}
			selectedLayerIds={props.selectedLayerIds}
			compact={props.compact}
			rowActions={rowActions}
			onMove={onMove}
			contentContainerStyle={contentContainerStyle}
			footer={footer}
		/>
	);
}

function BackgroundRow({
	value,
	onPick,
}: {
	value: DocumentBackground;
	onPick: (background: DocumentBackground) => void;
}) {
	const { documentColors, recentColors } = useContext(ColorPaletteContext);
	return (
		<View style={styles.row}>
			<Text style={styles.label}>Background</Text>
			<BackgroundPicker
				value={value}
				presets={GRADIENT_PRESETS}
				layout="sheet"
				fadeColor={colors.surface}
				documentColors={documentColors}
				recentColors={recentColors}
				onPick={onPick}
			/>
		</View>
	);
}

type LayerListActions = Pick<
	EditorStoreActions,
	| "selectLayers"
	| "moveLayer"
	| "setLayerHidden"
	| "setLayerLocked"
	| "deleteLayer"
	| "renameLayer"
	| "setLayerGroupHidden"
	| "setLayerGroupLocked"
	| "deleteLayerGroup"
	| "renameLayerGroup"
	| "setBackground"
>;

export function layerListProps({
	document,
	selectedLayerIds,
	actions,
	onClose,
	bottomInset,
}: {
	document: EditorDocument;
	selectedLayerIds: readonly string[];
	actions: LayerListActions;
	onClose: () => void;
	bottomInset: number;
}) {
	return {
		layers: document.layers,
		groups: document.groups ?? [],
		background: document.background,
		selectedLayerIds,
		onSelect: actions.selectLayers,
		onMove: actions.moveLayer,
		onSetHidden: actions.setLayerHidden,
		onSetLocked: actions.setLayerLocked,
		onDelete: actions.deleteLayer,
		onRename: actions.renameLayer,
		onSetGroupHidden: actions.setLayerGroupHidden,
		onSetGroupLocked: actions.setLayerGroupLocked,
		onDeleteGroup: actions.deleteLayerGroup,
		onRenameGroup: actions.renameLayerGroup,
		onSetBackground: actions.setBackground,
		onClose,
		bottomInset,
	};
}

const styles = StyleSheet.create({
	inspector: {
		flex: 1,
		paddingTop: 12,
	},
	inspectorWithoutTitle: {
		paddingTop: 4,
	},
	inspectorTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
		paddingHorizontal: 16,
		paddingBottom: 2,
	},
	sheetArea: {
		position: "absolute",
		top: "50%",
		left: 0,
		right: 0,
		bottom: 0,
		justifyContent: "flex-end",
		pointerEvents: "box-none",
	},
	column: {
		width: "100%",
		maxWidth: 560,
		alignSelf: "center",
	},
	content: {
		paddingVertical: 8,
	},
	row: {
		minHeight: ROW_HEIGHT,
		gap: space.xxs,
		marginHorizontal: 8,
		paddingHorizontal: 12,
		paddingVertical: space.xs,
		borderRadius: radii.small,
	},
	label: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
