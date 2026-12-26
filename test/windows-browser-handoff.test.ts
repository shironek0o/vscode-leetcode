import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, TestContext } from 'node:test';
import { promisify } from 'node:util';
import { findPython } from '../src/utils/windowsBrowserSync';

const vscode = {
	env: { openExternal: async () => true },
	Uri: { parse: (value: string) => value },
};

// The receiver only needs this small part of the VS Code API.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...rest) {
	return request === 'vscode' ? vscode : originalLoad.call(this, request, ...rest);
};
let receiveBrowserCookie: typeof import('../src/utils/browserCookieSync').receiveBrowserCookie;
try {
	({ receiveBrowserCookie } = createRequire(__filename)('../src/utils/browserCookieSync.ts'));
} finally {
	loader._load = originalLoad;
}

// Python launchers can read LOCALAPPDATA, so start the lookup before the tests replace it.
const pythonLookup = process.platform === 'win32' ? findPython(tmpdir()) : 'python3';

const COOKIE = 'csrftoken=test; LEETCODE_SESSION=test';
const NO_WINDOW = 'Start Sync from Browser in VS Code and try again.';

// Replacing the Linux receiver exercises the Windows handoff on either platform.
const SEND_COOKIE = `
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("helper", sys.argv[1])
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
helper.linux_receivers = helper.windows_receivers
print(helper.sync(sys.argv[2]))
`;

async function sendCookie(): Promise<string> {
	const python = await pythonLookup;
	assert.ok(python, 'Python 3 is required for this test');
	const { stdout } = await promisify(execFile)(python, [
		'-I',
		'-B',
		'-c',
		SEND_COOKIE,
		join(__dirname, '..', 'scripts', 'install-browser-sync.py'),
		COOKIE,
	]);
	return stdout.trim();
}

async function useTemporaryAppData(t: TestContext): Promise<string> {
	const localAppData = await mkdtemp(join(tmpdir(), 'leetnotion-handoff-'));
	const previous = process.env.LOCALAPPDATA;
	t.after(async () => {
		if (previous === undefined) delete process.env.LOCALAPPDATA;
		else process.env.LOCALAPPDATA = previous;
		await rm(localAppData, { recursive: true, force: true });
	});
	process.env.LOCALAPPDATA = localAppData;
	return join(localAppData, 'Leetnotion', 'browser-sync');
}

async function startSync(t: TestContext) {
	const events = new EventEmitter();
	const cancel = () => events.emit('cancel');
	t.after(cancel);
	const opened = new Promise<void>((resolve) => {
		vscode.env.openExternal = async () => {
			resolve();
			return true;
		};
	});

	const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
	Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
	let cookie: Promise<string | undefined>;
	try {
		cookie = receiveBrowserCookie({
			isCancellationRequested: false,
			onCancellationRequested: (listener) => {
				events.once('cancel', listener);
				return { dispose: () => events.off('cancel', listener) };
			},
		});
	} finally {
		Object.defineProperty(process, 'platform', platform);
	}
	// The endpoint is published before the browser opens.
	await Promise.race([opened, cookie]);
	return { cookie, cancel };
}

test('the Windows handoff sends the cookie only to a verified window', async (t) => {
	const directory = await useTemporaryAppData(t);
	const { cookie } = await startSync(t);
	const [name] = await readdir(directory);
	const file = join(directory, name);
	const endpoint = JSON.parse(await readFile(file, 'utf8'));

	for (const headers of [{}, { authorization: 'Bearer wrong' }]) {
		const response = await fetch(`http://127.0.0.1:${endpoint.port}/ready`, { headers });
		assert.equal(response.status, 403);
	}

	for (const change of [{ proof: 'wrong' }, { expires: 0 }]) {
		await writeFile(file, JSON.stringify({ ...endpoint, ...change }));
		assert.equal(await sendCookie(), NO_WINDOW);
	}

	// The receiver accepts one cookie, so this also shows that the attempts above sent none.
	await writeFile(file, JSON.stringify(endpoint));
	assert.equal(await sendCookie(), 'Session sent. Return to VS Code to finish signing in.');
	assert.equal(await cookie, COOKIE);
	assert.deepEqual(await readdir(directory), []);
});

test('the Windows handoff requires one waiting window and cleans up on cancellation', async (t) => {
	const directory = await useTemporaryAppData(t);
	const windows = [await startSync(t), await startSync(t)];
	assert.equal(
		await sendCookie(),
		'Leave only one VS Code window waiting for browser sync, then try again.',
	);

	for (const { cancel } of windows) cancel();
	assert.deepEqual(await Promise.all(windows.map(({ cookie }) => cookie)), [undefined, undefined]);
	assert.deepEqual(await readdir(directory), []);
	assert.equal(await sendCookie(), NO_WINDOW);
});
