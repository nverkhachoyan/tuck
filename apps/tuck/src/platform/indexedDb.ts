export function createIndexedDatabase({
	name,
	version,
	upgrade,
	onOpened,
}: {
	name: string;
	version: number;
	upgrade: (db: IDBDatabase) => void;
	onOpened?: (db: IDBDatabase) => void;
}) {
	let database: Promise<IDBDatabase> | null = null;

	function openDatabase(): Promise<IDBDatabase> {
		if (!database) {
			const opening = new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name, version);
				request.onupgradeneeded = () => {
					upgrade(request.result);
				};
				request.onsuccess = () => {
					const opened = request.result;
					onOpened?.(opened);
					// Close so another tab running a newer version can upgrade the DB.
					opened.onversionchange = () => {
						opened.close();
						if (database === opening) database = null;
					};
					resolve(opened);
				};
				request.onerror = () => reject(request.error);
				request.onblocked = () =>
					reject(new Error("Close this app's other tabs, then try again."));
			});
			// A failed open is tried again next time.
			opening.catch(() => {
				if (database === opening) database = null;
			});
			database = opening;
		}
		return database;
	}

	/** Runs `work` in a transaction, and resolves with its request's result once committed. */
	async function run<T>(
		stores: string[],
		mode: IDBTransactionMode,
		work: (transaction: IDBTransaction) => IDBRequest<T>,
	): Promise<T> {
		const transaction = (await openDatabase()).transaction(stores, mode);
		const request = work(transaction);
		return new Promise((resolve, reject) => {
			transaction.oncomplete = () => resolve(request.result);
			// A failed request aborts the transaction, which then holds the error.
			transaction.onabort = () => reject(transaction.error);
		});
	}

	/** Runs `work` on one store; resolves with its request's result once committed. */
	async function runStore<T>(
		store: string,
		mode: IDBTransactionMode,
		work: (objectStore: IDBObjectStore) => IDBRequest<T>,
	): Promise<T> {
		return run([store], mode, (transaction) =>
			work(transaction.objectStore(store)),
		);
	}

	return { run, runStore };
}
