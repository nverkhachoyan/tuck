import { useEffect, useRef } from "react";
import {
	type GestureResponderEvent,
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import Animated, {
	Easing,
	FadeInRight,
	FadeOutRight,
} from "react-native-reanimated";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { Surface } from "@/ui/controls/Surface";
import { isMac } from "@/ui/isMac";
import { BottomSheet, PanelHeader } from "@/ui/overlays/BottomSheet";
import { Text } from "@/ui/Text";
import { colors, radii, typography } from "@/ui/theme";
import type { EditorDocument, LayerGroup } from "../../document/document";
import type { Layer } from "../../layers/layer";
import type { EditorStoreActions } from "../../store/editorSlice";
import { FlatLayerList } from "./FlatLayerList";
import { GroupedLayerList } from "./GroupedLayerList";
import { type LayerRowActions, ROW_HEIGHT } from "./LayerRow";
import { layerRange } from "./layerListEntries";

const SIDEBAR_WIDTH = 340;
const SIDEBAR_MARGIN = 12;
// `webTransition`'s curve, for arriving, and its mirror for leaving.
const DECELERATE = Easing.bezier(0.2, 0, 0, 1);
const ACCELERATE = Easing.bezier(0.3, 0, 1, 1);
const SIDEBAR_IN = FadeInRight.duration(200).easing(DECELERATE);
const SIDEBAR_OUT = FadeOutRight.duration(150).easing(ACCELERATE);

// How far from the right an overlay beside the open sidebar should stop.
export const LAYERS_SIDEBAR_INSET = SIDEBAR_WIDTH + SIDEBAR_MARGIN * 2;

type LayerListProps = Omit<LayerRowActions, "onPress" | "selectsLocked"> & {
	layers: Layer[];
	groups: LayerGroup[];
	background: string | null;
	selectedLayerIds: readonly string[];
	onSelect: (ids: readonly string[]) => void;
	onMove: (id: string, toIndex: number) => void;
	onSetBackground: (background: string | null) => void;
	onSetGroupHidden: (id: string, hidden: boolean) => void;
	onSetGroupLocked: (id: string, locked: boolean) => void;
	onDeleteGroup: (id: string) => void;
	onRenameGroup: (id: string, name: string) => void;
};

// Stays mounted while closed so the card can animate out. The outer area is a
// plain View because Reanimated's inline styles drop `box-none` on web.
export function LayersPanel({
	layout,
	bottomInset,
	open,
	onClose,
	inert = false,
	...list
}: LayerListProps & {
	layout: "sidebar" | "sheet" | "inspector";
	bottomInset: number;
	open: boolean;
	onClose: () => void;
	inert?: boolean;
}) {
	const sidebarRef = useRef<ViewInstance>(null);
	const sheetRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const node = (layout === "sidebar" ? sidebarRef : sheetRef)
			.current as unknown as HTMLElement | null;
		node?.toggleAttribute("inert", inert);
	}, [inert, layout]);

	if (layout === "inspector") {
		return (
			<View style={styles.inspector}>
				<Text style={styles.inspectorTitle} accessibilityRole="header">
					Layers
				</Text>
				<LayerList {...list} compact inspector />
			</View>
		);
	}
	if (layout === "sheet") {
		return (
			<View
				ref={sheetRef}
				pointerEvents={inert ? "none" : "box-none"}
				aria-hidden={inert ? true : undefined}
				style={styles.sheetArea}
			>
				{open && (
					<BottomSheet
						title="Layers"
						closeLabel="Close layers"
						onClose={onClose}
					>
						<LayerList {...list} compact={false} />
					</BottomSheet>
				)}
			</View>
		);
	}
	return (
		<View
			ref={sidebarRef}
			pointerEvents={inert ? "none" : "box-none"}
			aria-hidden={inert ? true : undefined}
			style={[styles.sidebarArea, { bottom: bottomInset + SIDEBAR_MARGIN }]}
		>
			{open && (
				<Animated.View
					entering={SIDEBAR_IN}
					exiting={SIDEBAR_OUT}
					style={styles.sidebar}
				>
					<Surface style={styles.sidebarCard} contentStyle={styles.shrink}>
						<PanelHeader
							title="Layers"
							closeLabel="Close layers"
							onClose={onClose}
						/>
						<LayerList {...list} compact />
					</Surface>
				</Animated.View>
			)}
		</View>
	);
}

function LayerList({
	onSelect,
	onMove,
	onSetHidden,
	onSetLocked,
	onDelete,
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
	value: string | null;
	onPick: (background: string | null) => void;
}) {
	return (
		<View style={styles.row}>
			<Text style={styles.label}>Background</Text>
			<BackgroundPicker value={value} onPick={onPick} />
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
	sidebarArea: {
		position: "absolute",
		top: SIDEBAR_MARGIN,
		right: SIDEBAR_MARGIN,
		width: SIDEBAR_WIDTH,
		pointerEvents: "box-none",
	},
	inspector: {
		flex: 1,
		paddingTop: 12,
	},
	inspectorTitle: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		paddingHorizontal: 20,
		paddingBottom: 8,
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
	// Sized to the list until it fills the area, then scrolls: every view
	// down to the list gives way.
	sidebar: {
		maxHeight: "100%",
	},
	sidebarCard: {
		flexShrink: 1,
		borderRadius: radii.large,
	},
	shrink: {
		flexShrink: 1,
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
		height: ROW_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		marginHorizontal: 8,
		paddingLeft: 12,
		borderRadius: radii.medium,
		borderWidth: 1,
		borderColor: "transparent",
	},
	label: {
		...typography.body,
		flex: 1,
		color: colors.textPrimary,
	},
});
