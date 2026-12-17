import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Button } from "@/ui/controls/Button";
import { space } from "@/ui/theme";
import { InfoPage, Paragraph, Section } from "./InfoPage";

export default function NotFoundScreen() {
	const router = useRouter();
	return (
		<InfoPage title="Not found" noindex>
			<Section title="Page not found">
				<Paragraph>This page doesn't exist.</Paragraph>
				<View style={styles.action}>
					<Button
						label="Open Tuck"
						variant="primary"
						onPress={() => router.replace("/")}
					/>
				</View>
			</Section>
		</InfoPage>
	);
}

const styles = StyleSheet.create({
	action: {
		alignSelf: "flex-start",
		marginTop: space.xxs,
	},
});
