import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { test } from 'node:test';

// Exercise the saved-session path without a real VS Code account or network.
let cookie: string | undefined;
let lookups = 0;
const events: string[] = [];
let reply: () => Promise<unknown>;
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...rest) {
	switch (request) {
		case 'vscode':
			return {
				EventEmitter: class {
					fire() {
						events.push('status');
					}
				},
				ProgressLocation: { Notification: 1 },
				window: {
					withProgress: (_: unknown, run: () => Promise<unknown>) => run(),
					showInformationMessage: (message: string) => {
						if (message.startsWith('Waiting')) events.push('waiting');
					},
					showWarningMessage: (message: string) => events.push(message),
				},
			};
		case './utils/browserCookieSync':
			return { supportsBrowserSync: () => true, receiveBrowserCookie: async () => 'from-browser' };
		case '../utils/uiUtils':
			return { promptForSignIn: () => events.push('prompt') };
		case '../globalState':
		case './globalState':
			return {
				globalState: {
					getCookie: () => cookie,
					setCookie: async (value: string) => {
						cookie = value;
					},
					setUserStatus: async () => {},
					removeAll: async () => {
						cookie = undefined;
					},
				},
			};
		case './leetCodeClient':
			return {
				leetcodeClient: {
					initialize: () => events.push('initialize ' + cookie),
					signOut: () => {},
				},
			};
		case './request/query-user-data':
			return {
				queryUserData: () => {
					lookups++;
					return reply();
				},
			};
		case './utils/errorUtils':
			return { handleError: async () => {} };
		default:
			return originalLoad.call(this, request, ...rest);
	}
};
let manager: typeof import('../src/leetCodeManager').leetCodeManager;
let withAuth: typeof import('../src/commands/shared').withAuth;
try {
	const load = createRequire(__filename);
	manager = load('../src/leetCodeManager.ts').leetCodeManager;
	withAuth = load('../src/commands/shared.ts').withAuth;
} finally {
	loader._load = originalLoad;
}

test('session restore is lazy, keeps credentials offline and ignores a stale response', async () => {
	lookups = 0;
	events.length = 0;
	await manager.getLoginStatus();
	assert.equal(lookups, 0);

	cookie = 'saved';
	reply = async () => {
		throw new Error('offline');
	};
	await Promise.all([manager.getLoginStatus(), manager.getLoginStatus()]);
	assert.equal(lookups, 1);
	assert.equal(cookie, 'saved');
	assert.equal(manager.getUser(), undefined);

	reply = async () => ({ isSignedIn: false });
	await manager.getLoginStatus();
	assert.equal(cookie, undefined);

	cookie = 'old';
	reply = async () => ({ isSignedIn: true, username: 'old-user' });
	const pending = manager.getLoginStatus();
	cookie = 'new';
	await pending;
	assert.equal(manager.getUser(), undefined);
	assert.equal(cookie, 'new');

	reply = async () => ({ isSignedIn: true, username: 'new-user' });
	await manager.getLoginStatus();
	await manager.getLoginStatus();
	assert.equal(manager.getUser(), 'new-user');
	assert.equal(lookups, 4);
	assert.deepEqual(events, ['initialize new', 'status']);
	await manager.signOut();
});

test('a browser sign-in initializes the client with the new session before publishing status', async () => {
	events.length = 0;
	reply = async () => ({ isSignedIn: true, username: 'first-login' });
	const pending = manager.signIn();
	await withAuth(() => events.push('command'))();
	await pending;
	assert.deepEqual(events, ['waiting', 'initialize from-browser', 'status']);
	assert.equal(manager.getUser(), 'first-login');
	await manager.signOut();
});

test('a protected command distinguishes a network error from an expired session', async () => {
	events.length = 0;
	const guarded = withAuth(() => events.push('command'));
	cookie = 'saved';
	reply = async () => {
		throw new Error('offline');
	};
	await guarded();
	assert.equal(cookie, 'saved');
	assert.equal(events.length, 1);
	assert.match(events[0], /connection/);
	reply = async () => ({ isSignedIn: false });
	await guarded();
	assert.equal(cookie, undefined);
	assert.deepEqual(events.slice(1), ['prompt']);
});
