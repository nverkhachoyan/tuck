export const RULERS_KEY = "rulers";

// Shown unless hidden on purpose.
export function parseRulers(saved: unknown): boolean {
	return saved !== false;
}
