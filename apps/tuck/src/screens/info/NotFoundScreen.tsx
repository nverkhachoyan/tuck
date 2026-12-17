import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Button } from "@/ui/controls/Button";
import { space } from "@/ui/theme";
import { InfoPage, Paragraph } from "./InfoPage";

export default function NotFoundScreen() {
	const router = useRouter();
	return (
		<InfoPage title="Not found" noindex>
			<View style={styles.body}>
				<Paragraph>This page doesn't exist.</Paragraph>
				<View style={styles.action}>
					<Button
						label="Open Tuck"
						variant="primary"
						onPress={() => router.replace("/")}
					/>
				</View>
			</View>
		</InfoPage>
	);
}

const styles = StyleSheet.create({
	body: {
		gap: space.sm,
	},
	action: {
		alignSelf: "flex-start",
	},
});
