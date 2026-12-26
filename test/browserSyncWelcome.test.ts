import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, TestContext } from 'node:test';
import type { ExtensionContext } from 'vscode';

const messages: string[] = [];
const actions: string[] = [];
let offerChoice: string | undefined;
let browserChoice: string | undefined;
let signIn = false;
const vscode = {
	ExtensionMode: { Test: 3 },
	env: {
		remoteName: undefined as string | undefined,
		clipboard: { writeText: async (file: string) => actions.push('copy ' + file) },
	},
	commands: { executeCommand: async (id: string) => actions.push(id) },
	window: {
		showInformationMessage: async (
			message: string,
			options?: { modal?: boolean; detail?: string },
		) => {
			messages.push(options?.detail ?? message);
			return options?.modal ? { title: signIn ? 'Sign In' : 'Later' } : offerChoice;
		},
		showQuickPick: async (picks: { value: string }[]) => {
			actions.push('pick');
			return picks.find((p) => p.value === browserChoice);
		},
	},
};

// Keep real marker creation and UI control flow, but never touch the user's browser or clipboard.
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...rest) {
	switch (request) {
		case 'vscode':
			return vscode;
		case '../explorer/LeetCodeTreeDataProvider':
			return {};
		case '../utils/browserSyncSetup':
			return {
				installBrowserSync: async (_root: string, _storage: string, browser: string) => {
					actions.push('install ' + browser);
					return browser === 'firefox' ? 'manifest.json' : 'addon';
				},
			};
		case '../utils/errorUtils':
			return { handleBackgroundError: assert.fail, handleError: assert.fail };
		default:
			return originalLoad.call(this, request, ...rest);
	}
};
let plugin: typeof import('../src/commands/plugin');
try {
	plugin = createRequire(__filename)('../src/commands/plugin.ts');
} finally {
	loader._load = originalLoad;
}

async function setup(t: TestContext) {
	const dir = await mkdtemp(join(tmpdir(), 'leetcode-first-run-'));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
	Object.defineProperty(process, 'platform', { ...platform, value: 'linux' });
	t.after(() => Object.defineProperty(process, 'platform', platform));
	messages.length = actions.length = 0;
	offerChoice = browserChoice = vscode.env.remoteName = undefined;
	signIn = false;
	return (name: string) =>
		({
			extensionUri: { fsPath: dir },
			globalStorageUri: { fsPath: join(dir, name) },
		}) as ExtensionContext;
}

test('only one window offers setup, and dismissing the notification makes no installation', async (t) => {
	const context = (await setup(t))('fresh');
	await Promise.all([
		plugin.offerBrowserSync(context, false),
		plugin.offerBrowserSync(context, false),
	]);
	await plugin.offerBrowserSync(context, false);
	assert.equal(messages.length, 1);
	assert.match(messages[0], /Browser Sync/);
	assert.deepEqual(actions, []);
	assert.deepEqual(await readdir(context.globalStorageUri.fsPath), ['browser-sync-offered']);
});

test('remote windows do not consume the offer, and upgrades with an account or add-on skip it', async (t) => {
	const context = await setup(t);
	vscode.env.remoteName = 'ssh-remote';
	await plugin.offerBrowserSync(context('fresh'), false);
	vscode.env.remoteName = undefined;
	await plugin.offerBrowserSync(context('account'), true);
	await plugin.offerBrowserSync(context('account'), false);
	for (const folder of ['browser-sync', 'browser-sync-chromium']) {
		const upgrade = context(folder);
		const dir = join(upgrade.globalStorageUri.fsPath, folder);
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, 'manifest.json'), '{}');
		await plugin.offerBrowserSync(upgrade, false);
	}
	assert.deepEqual(messages, []);
	offerChoice = 'Not Now';
	await plugin.offerBrowserSync(context('fresh'), false);
	await plugin.offerBrowserSync(context('fresh'), false);
	assert.equal(messages.length, 1);
	assert.deepEqual(actions, []);
});

test('cancel leaves the clipboard alone, and a later manual setup can lead to sign-in', async (t) => {
	const context = (await setup(t))('fresh');
	offerChoice = 'Set Up';
	await plugin.offerBrowserSync(context, false);
	assert.deepEqual(actions, ['pick']);
	for (const browser of ['chrome', 'edge', 'firefox']) {
		actions.length = 0;
		browserChoice = browser;
		signIn = browser === 'edge';
		await plugin.setupBrowserSync(context);
		const expected = [
			'pick',
			'install ' + browser,
			browser === 'firefox' ? 'copy manifest.json' : 'copy addon',
		];
		if (signIn) expected.push('leetnotion.signin');
		assert.deepEqual(actions, expected);
		const detail = messages.at(-1)!;
		assert.ok(
			detail.includes(browser === 'firefox' ? 'about:debugging' : browser + '://extensions'),
		);
		assert.ok(detail.includes(browser === 'firefox' ? 'Load Temporary Add-on' : 'Load unpacked'));
	}
});
