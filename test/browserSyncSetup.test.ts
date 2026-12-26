import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, TestContext } from 'node:test';
import { installBrowserSync, MissingPythonError } from '../src/utils/browserSyncSetup';

const root = join(__dirname, '..');
// Verified against the ID shown by Chrome and Edge after loading the unpacked add-on.
const origin = 'chrome-extension://pimmmnfhaofalchmjigeegdncmkpgolf/';
const host = 'leetnotion_browser_sync';

async function json(path: string) {
	return JSON.parse(await readFile(path, 'utf8'));
}

async function sandbox(t: TestContext) {
	const home = await mkdtemp(join(tmpdir(), 'browser sync 測試-'));
	t.after(() => rm(home, { recursive: true, force: true }));
	const storage = join(home, 'VS Code');
	for (const key of ['HOME', 'XDG_CONFIG_HOME', 'CHROME_CONFIG_HOME']) {
		const value = process.env[key];
		t.after(() => {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		});
		delete process.env[key];
	}
	process.env.HOME = home;
	return { home, storage };
}

test(
	'Chrome and Edge use one stable unpacked folder with separate per-browser registrations',
	{
		skip: process.platform !== 'linux',
	},
	async (t) => {
		const { home, storage } = await sandbox(t);
		process.env.XDG_CONFIG_HOME = join(home, 'config');
		process.env.CHROME_CONFIG_HOME = 'relative';
		const directory = await installBrowserSync(root, storage, 'chrome');
		const manifest = await json(join(directory, 'manifest.json'));
		assert.equal(manifest.manifest_version, 3);
		assert.ok(manifest.key);
		assert.equal(manifest.browser_specific_settings, undefined);
		assert.deepEqual(manifest.host_permissions, ['https://leetcode.com/*']);
		assert.deepEqual(manifest.permissions, ['cookies', 'nativeMessaging']);
		assert.equal(manifest.action.default_icon, 'icon.png');
		assert.deepEqual(
			await readFile(join(directory, 'icon.png')),
			await readFile(join(root, 'resources', 'LeetCode.png')),
		);
		assert.deepEqual(await readdir(process.env.XDG_CONFIG_HOME), ['google-chrome']);

		process.env.CHROME_CONFIG_HOME = join(home, 'chromium config');
		assert.equal(await installBrowserSync(root, storage, 'edge'), directory);
		const helper = join(storage, 'install-browser-sync.py');
		assert.equal((await stat(helper)).mode & 0o777, 0o700);
		for (const profile of [
			join(home, 'config/google-chrome'),
			join(home, 'chromium config/microsoft-edge'),
		]) {
			assert.deepEqual(await json(join(profile, 'NativeMessagingHosts', host + '.json')), {
				name: host,
				description: 'Leetcode browser sync',
				path: helper,
				type: 'stdio',
				allowed_origins: [origin],
			});
		}

		const file = await installBrowserSync(root, storage, 'firefox');
		assert.equal(file, join(storage, 'browser-sync', 'manifest.json'));
		const gecko = await json(file);
		const firefox = await json(join(home, '.mozilla', 'native-messaging-hosts', host + '.json'));
		assert.deepEqual(firefox.allowed_extensions, [gecko.browser_specific_settings.gecko.id]);
		assert.equal(firefox.allowed_origins, undefined);
		assert.equal(firefox.path, helper);
		assert.deepEqual(await json(join(directory, 'manifest.json')), manifest);
	},
);

test('missing Python stops setup before a native host is registered', async (t) => {
	const { home, storage } = await sandbox(t);
	await assert.rejects(
		installBrowserSync(root, storage, 'chrome', async () => {
			throw Object.assign(new Error('python not installed'), { code: 'ENOENT' });
		}),
		MissingPythonError,
	);
	assert.deepEqual(await readdir(home), ['VS Code']);
});

test('Windows registers the selected Chromium browser without replacing the Mozilla host', async (t) => {
	const { storage } = await sandbox(t);
	const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
	Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
	t.after(() => Object.defineProperty(process, 'platform', platform));
	const registrations: Record<string, string> = {};
	const run = async (exe: string, args: string[]) => {
		if (exe === 'py') return { stdout: JSON.stringify('C:\\Python\\python.exe') };
		assert.match(exe, /System32\\reg\.exe$/i);
		registrations[args[1]] = args[6];
		return { stdout: '' };
	};
	await installBrowserSync(root, storage, 'firefox', run);
	const dir = await installBrowserSync(root, storage, 'chrome', run);
	assert.equal(dir, await installBrowserSync(root, storage, 'edge', run));
	assert.equal(Object.keys(registrations).length, 3);
	for (const vendor of ['Mozilla', 'Microsoft\\Edge', 'Google\\Chrome']) {
		const file = registrations[`HKCU\\Software\\${vendor}\\NativeMessagingHosts\\${host}`];
		const config = await json(file);
		assert.equal(config.path, join(storage, host + '.bat'));
		if (vendor === 'Mozilla') {
			assert.deepEqual(config.allowed_extensions, ['browser-sync@leetnotion.local']);
			assert.equal(config.allowed_origins, undefined);
		} else {
			assert.deepEqual(config.allowed_origins, [origin]);
			assert.equal(config.allowed_extensions, undefined);
		}
	}
});
