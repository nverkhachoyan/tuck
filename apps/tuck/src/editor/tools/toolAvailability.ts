import { canFillHoles, isCutOutAvailable } from "../detection/subjectDetection";
import type { ToolId } from "./toolSpec";

export function isToolAvailable(id: ToolId): boolean {
	switch (id) {
		case "removeBg":
			return isCutOutAvailable();
		case "fill":
			return canFillHoles();
		default:
			return true;
	}
}
