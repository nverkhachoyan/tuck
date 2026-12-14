type GraphemeSegmenter = {
	segment: (input: string) => Iterable<{ index: number; segment: string }>;
};

type IntlWithSegmenter = typeof Intl & {
	Segmenter?: new (
		locale?: string,
		options?: { granularity: "grapheme" },
	) => GraphemeSegmenter;
};

const intlSegmenter: GraphemeSegmenter | null = (() => {
	const intl =
		typeof Intl !== "undefined" ? (Intl as IntlWithSegmenter) : undefined;
	if (!intl?.Segmenter) return null;
	return new intl.Segmenter(undefined, { granularity: "grapheme" });
})();

const EXTEND_RE = /[\p{Grapheme_Extend}\p{M}]/u;
const EXT_PICT_RE = /\p{Extended_Pictographic}/u;
const CONTROL_RE = /[\p{Cc}\p{Zl}\p{Zp}\p{Cf}]/u;
// Excludes Arabic-Indic/Extended digits (\u0660-\u0669, \u06F0-\u06F9) and combining marks (\u064B-\u065F).
const STRONG_RTL_RE =
	/[\u0590-\u064A\u066E-\u06EF\u06FA-\u08FF\u200F\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
const STRONG_LTR_RE =
	/[A-Za-z\u00C0-\u02B8\u0370-\u058F\u0900-\u1FFF\u200E\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFF21-\uFF5A]/u;

function isRegionalIndicator(cp: number): boolean {
	return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function isControlOrNewline(char: string, cp: number): boolean {
	if (cp === 0x200c || cp === 0x200d) return false;
	if (cp >= 0xe0020 && cp <= 0xe007f) return false;
	if (isPrepend(cp)) return false;
	return CONTROL_RE.test(char);
}

function isPrepend(cp: number): boolean {
	return (
		(cp >= 0x0600 && cp <= 0x0605) ||
		cp === 0x06dd ||
		cp === 0x070f ||
		cp === 0x0890 ||
		cp === 0x0891 ||
		cp === 0x08e2 ||
		cp === 0x110bd ||
		cp === 0x110cd
	);
}

function isExtend(char: string, cp: number): boolean {
	return (
		cp === 0xfe0e ||
		cp === 0xfe0f ||
		cp === 0x20e3 ||
		(cp >= 0x1f3fb && cp <= 0x1f3ff) ||
		(cp >= 0xe0020 && cp <= 0xe007f) ||
		EXTEND_RE.test(char)
	);
}

function isHangulL(cp: number): boolean {
	return (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0xa960 && cp <= 0xa97c);
}

function isHangulV(cp: number): boolean {
	return (cp >= 0x1160 && cp <= 0x11a7) || (cp >= 0xd7b0 && cp <= 0xd7c6);
}

function isHangulT(cp: number): boolean {
	return (cp >= 0x11a8 && cp <= 0x11ff) || (cp >= 0xd7cb && cp <= 0xd7fb);
}

function isHangulLV(cp: number): boolean {
	return cp >= 0xac00 && cp <= 0xd7a3 && (cp - 0xac00) % 28 === 0;
}

function isHangulLVT(cp: number): boolean {
	return cp >= 0xac00 && cp <= 0xd7a3 && (cp - 0xac00) % 28 !== 0;
}

/**
 * Pure-TS UAX #29 fallback for engines without `Intl.Segmenter` (e.g. Hermes).
 * Handles CRLF, surrogate pairs, combining marks, variation selectors,
 * skin-tone modifiers, ZWJ sequences, regional indicator pairs, and Hangul Jamo.
 */
export function graphemeBoundariesFallback(text: string): number[] {
	const boundaries: number[] = [0];
	const len = text.length;
	if (len === 0) return boundaries;

	let i = 0;
	let riRun = 0;
	let prevCp = -1;
	let prevChar = "";
	// GB11 state: 0 = none, 1 = Extended_Pictographic Extend*, 2 = ... ZWJ
	let extPictState: 0 | 1 | 2 = 0;

	while (i < len) {
		const cp = text.codePointAt(i) ?? 0;
		const size = cp > 0xffff ? 2 : 1;
		const char = text.slice(i, i + size);
		const extPict = EXT_PICT_RE.test(char);

		if (i > 0) {
			let join = false;
			if (prevCp === 0x0d && cp === 0x0a) {
				join = true;
			} else if (
				isControlOrNewline(prevChar, prevCp) ||
				isControlOrNewline(char, cp)
			) {
				join = false;
			} else if (extPictState === 2 && extPict) {
				join = true;
			} else if (cp === 0x200d || isExtend(char, cp)) {
				join = true;
			} else if (isPrepend(prevCp)) {
				join = true;
			} else if (isRegionalIndicator(cp) && riRun % 2 === 1) {
				join = true;
			} else if (
				(isHangulL(prevCp) &&
					(isHangulL(cp) ||
						isHangulV(cp) ||
						isHangulLV(cp) ||
						isHangulLVT(cp))) ||
				((isHangulLV(prevCp) || isHangulV(prevCp)) &&
					(isHangulV(cp) || isHangulT(cp))) ||
				((isHangulLVT(prevCp) || isHangulT(prevCp)) && isHangulT(cp))
			) {
				join = true;
			}

			if (!join) {
				boundaries.push(i);
				riRun = 0;
			}
		}

		if (isRegionalIndicator(cp)) {
			riRun++;
		} else {
			riRun = 0;
		}
		if (extPict) {
			extPictState = 1;
		} else if (extPictState === 1 && isExtend(char, cp)) {
			extPictState = 1;
		} else if (extPictState === 1 && cp === 0x200d) {
			extPictState = 2;
		} else {
			extPictState = 0;
		}
		prevCp = cp;
		prevChar = char;
		i += size;
	}

	boundaries.push(len);
	return boundaries;
}

/** True when every UTF-16 code unit is its own grapheme cluster (no CRLF, marks, or surrogates). */
export function isSimpleGraphemes(text: string): boolean {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code >= 0x0300 || code === 0x0d) return false;
	}
	return true;
}

/** Sorted UTF-16 grapheme cluster boundary offsets from `0` to `text.length`. */
export function graphemeBoundaries(text: string): number[] {
	if (text.length === 0) return [0];
	if (isSimpleGraphemes(text)) {
		const boundaries = new Array<number>(text.length + 1);
		for (let i = 0; i <= text.length; i++) boundaries[i] = i;
		return boundaries;
	}
	if (!intlSegmenter) return graphemeBoundariesFallback(text);
	const boundaries: number[] = [];
	for (const { index } of intlSegmenter.segment(text)) {
		boundaries.push(index);
	}
	boundaries.push(text.length);
	return boundaries;
}

/** Binary search for the largest index `k` with `boundaries[k] <= target`. */
function floorBoundaryIndex(
	boundaries: readonly number[],
	target: number,
): number {
	let lo = 0;
	let hi = boundaries.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (boundaries[mid] <= target) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/** Snaps `index` (clamped to `[0, text.length]`) to a grapheme boundary. */
export function snapToGrapheme(
	text: string,
	index: number,
	bias: "nearest" | "backward" | "forward" = "nearest",
	boundaries?: readonly number[],
): number {
	if (index <= 0) return 0;
	if (index >= text.length) return text.length;
	if (!boundaries && isSimpleGraphemes(text)) return index;
	const bounds = boundaries ?? graphemeBoundaries(text);
	const k = floorBoundaryIndex(bounds, index);
	const start = bounds[k];
	if (start === index) return index;
	const end = bounds[k + 1] ?? text.length;
	if (bias === "backward") return start;
	if (bias === "forward") return end;
	return index - start <= end - index ? start : end;
}

/** The UTF-16 `[start, end)` range of the grapheme cluster at `index`. */
export function graphemeAt(
	text: string,
	index: number,
	boundaries?: readonly number[],
): { start: number; end: number } {
	if (text.length === 0) return { start: 0, end: 0 };
	const clamped = Math.max(0, Math.min(index, text.length));
	if (clamped >= text.length) return { start: text.length, end: text.length };
	if (!boundaries && isSimpleGraphemes(text)) {
		return { start: clamped, end: clamped + 1 };
	}
	const bounds = boundaries ?? graphemeBoundaries(text);
	const k = floorBoundaryIndex(bounds, clamped);
	return { start: bounds[k], end: bounds[k + 1] ?? text.length };
}

/** The previous grapheme boundary before `index` (or `0`). */
export function prevGrapheme(
	text: string,
	index: number,
	boundaries?: readonly number[],
): number {
	if (index <= 0 || text.length === 0) return 0;
	const clamped = Math.min(index, text.length);
	if (!boundaries && isSimpleGraphemes(text)) return clamped - 1;
	const bounds = boundaries ?? graphemeBoundaries(text);
	const k = floorBoundaryIndex(bounds, clamped);
	if (bounds[k] < clamped) return bounds[k];
	return bounds[Math.max(0, k - 1)];
}

/** The next grapheme boundary after `index` (or `text.length`). */
export function nextGrapheme(
	text: string,
	index: number,
	boundaries?: readonly number[],
): number {
	if (index >= text.length || text.length === 0) return text.length;
	const clamped = Math.max(0, index);
	if (!boundaries && isSimpleGraphemes(text)) return clamped + 1;
	const bounds = boundaries ?? graphemeBoundaries(text);
	const k = floorBoundaryIndex(bounds, clamped);
	return bounds[Math.min(bounds.length - 1, k + 1)];
}

/**
 * Resolves the strong script direction of `segment`, or `null` for directionally
 * neutral text (digits, punctuation, whitespace, emoji).
 */
export function strongDirection(segment: string): "ltr" | "rtl" | null {
	for (const ch of segment) {
		if (STRONG_RTL_RE.test(ch)) return "rtl";
		if (STRONG_LTR_RE.test(ch)) return "ltr";
	}
	return null;
}
