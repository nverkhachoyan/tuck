// Native counterpart to projectTransfer.ts; files are shared and picked in the browser.

export async function exportTuckFile(
	fileName: string,
	bytes: Uint8Array,
): Promise<boolean> {
	const url = URL.createObjectURL(
		new Blob([bytes as Uint8Array<ArrayBuffer>], {
			type: "application/octet-stream",
		}),
	);
	const link = window.document.createElement("a");
	link.href = url;
	link.download = fileName;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
	return true;
}

export async function pickTuckFile(): Promise<Uint8Array | null> {
	return new Promise<Uint8Array | null>((resolve) => {
		const input = window.document.createElement("input");
		input.type = "file";
		input.accept = ".tuck,application/octet-stream";
		input.style.display = "none";
		let settled = false;
		let focusTimer: number | undefined;
		const finish = (value: Uint8Array | null) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(focusTimer);
			input.removeEventListener("change", onChange);
			input.removeEventListener("cancel", onCancel);
			window.removeEventListener("focus", onFocus);
			input.remove();
			resolve(value);
		};
		const onChange = () => {
			const file = input.files?.[0];
			if (!file) {
				finish(null);
				return;
			}
			void file.arrayBuffer().then(
				(buffer) => finish(new Uint8Array(buffer)),
				() => finish(null),
			);
		};
		const onCancel = () => finish(null);
		const onFocus = () => {
			window.clearTimeout(focusTimer);
			focusTimer = window.setTimeout(() => {
				if (!settled && !input.files?.length) finish(null);
			}, 300);
		};
		input.addEventListener("change", onChange);
		input.addEventListener("cancel", onCancel);
		window.addEventListener("focus", onFocus);
		window.document.body.append(input);
		input.click();
	});
}
