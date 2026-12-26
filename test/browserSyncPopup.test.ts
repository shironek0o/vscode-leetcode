import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(join(__dirname, '../browser-sync/popup.js'), 'utf8');

async function popup(tab: { cookieStoreId?: string; incognito?: boolean }, allowed = true) {
	const reads: string[] = [];
	const sent: string[] = [];
	let click: () => Promise<void>;
	const button = {
		disabled: true,
		dataset: {},
		classList: { add() {}, remove() {} },
		querySelector: () => ({}),
		addEventListener: (_: string, listener: typeof click) => {
			click = listener;
		},
	};
	const api = {
		permissions: {
			contains: async () => allowed,
			request: async () => (allowed = true),
		},
		tabs: { query: async () => [{ id: 8, url: 'https://leetcode.com/', ...tab }] },
		cookies: {
			getAllCookieStores: async () => [{ id: 'regular', tabIds: [1, 2] }],
			get: async ({ storeId, name }: { storeId: string; name: string }) => {
				reads.push(storeId);
				return { value: name + '-test' };
			},
		},
		runtime: {
			sendNativeMessage: async (_: string, message: { cookie: string }) => {
				sent.push(message.cookie);
				return { message: 'Session sent. Return to VS Code to finish signing in.' };
			},
		},
	};
	await runInNewContext(script, {
		[tab.cookieStoreId ? 'browser' : 'chrome']: api,
		document: { querySelector: (id: string) => (id === '#sync' ? button : { dataset: {} }) },
		URL,
		clearTimeout,
		setTimeout: () => {},
	});
	return { button, reads, sent, click: click! };
}

test('granting host permission does not sync automatically and Firefox reads the active container', async () => {
	const { button, reads, sent, click } = await popup(
		{ cookieStoreId: 'firefox-container-2' },
		false,
	);
	assert.deepEqual(reads, []);
	await click();
	assert.deepEqual(reads, ['firefox-container-2', 'firefox-container-2']);
	assert.deepEqual(sent, []);
	assert.equal(button.disabled, false);
	await click();
	assert.deepEqual(sent, ['csrftoken=csrftoken-test; LEETCODE_SESSION=LEETCODE_SESSION-test']);
});

test('an unavailable incognito cookie store cannot fall back to the regular account', async () => {
	const { button, reads, sent, click } = await popup({ incognito: true });
	assert.equal(button.disabled, true);
	await click();
	assert.deepEqual(reads, []);
	assert.deepEqual(sent, []);
});
