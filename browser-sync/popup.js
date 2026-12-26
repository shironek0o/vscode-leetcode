const api = globalThis.browser ?? globalThis.chrome;

const button = document.querySelector('#sync');
const label = button.querySelector('.label');
const statusBox = document.querySelector('#status');
const statusText = document.querySelector('#status-text');

const IDLE_LABEL = '同步到 Leetcode';
const GRANT_LABEL = '授權存取 leetcode.com';

// Firefox treats MV3 host permissions as optional, and Chrome and Edge users can
// restrict them, so the add-on may need to ask before it can read cookies.
const leetcodeAccess = { origins: ['https://leetcode.com/*'] };

// Replies from scripts/install-browser-sync.py as [result, button label, status].
const hostMessages = {
	'Session sent. Return to VS Code to finish signing in.': [
		'ok',
		'已送出',
		'請回到 VS Code 完成登入',
	],
	'Start Sync from Browser in VS Code and try again.': [
		'err',
		'VS Code 未在等待同步',
		'請在 VS Code 執行「Leetcode: Sign In」，再同步一次',
	],
	'Leave only one VS Code window waiting for browser sync, then try again.': [
		'err',
		'多個 VS Code 視窗在等待',
		'請只保留一個等待登入的 VS Code 視窗，再同步一次',
	],
	'VS Code could not accept the session. Start sign-in again.': [
		'err',
		'VS Code 未接受',
		'請在 VS Code 重新執行「Leetcode: Sign In」',
	],
	'Could not send the session to VS Code. Start sign-in again.': [
		'err',
		'傳送失敗',
		'請在 VS Code 重新執行「Leetcode: Sign In」',
	],
};
const UNKNOWN_REPLY = ['err', '同步失敗', '請在 VS Code 重新執行「Leetcode: Sign In」'];
const HOST_UNAVAILABLE = [
	'err',
	'無法連線到 VS Code',
	'請在 VS Code 執行「Leetcode: Set Up Browser Sync」並選擇這個瀏覽器，再同步一次',
];

let hasAccess = false;
let session; // cookie string when the active tab is a signed-in leetcode.com tab
let resetTimer;

function setStatus(state, text) {
	statusBox.dataset.state = state;
	statusText.textContent = text;
}

async function readSession() {
	const [tab] = await api.tabs.query({ active: true, currentWindow: true });
	if (!tab?.url || new URL(tab.url).origin !== 'https://leetcode.com') {
		return { state: 'off', text: '請切換到 leetcode.com 分頁' };
	}
	const cookieOptions = { url: 'https://leetcode.com/' };
	if (tab.cookieStoreId) {
		// Firefox containers and private windows keep their own cookies.
		cookieOptions.storeId = tab.cookieStoreId;
	} else if (tab.incognito) {
		// Chromium would otherwise read the regular window's cookies.
		const stores = await api.cookies.getAllCookieStores();
		const store = stores.find((item) => item.tabIds.includes(tab.id));
		if (!store) return { state: 'warn', text: '無法讀取無痕分頁，請在一般視窗重試' };
		cookieOptions.storeId = store.id;
	}
	const [csrf, leetcodeSession] = await Promise.all([
		api.cookies.get({ ...cookieOptions, name: 'csrftoken' }),
		api.cookies.get({ ...cookieOptions, name: 'LEETCODE_SESSION' }),
	]);
	if (!csrf?.value || !leetcodeSession?.value) {
		return { state: 'warn', text: 'leetcode.com · 未登入' };
	}
	return {
		state: 'ok',
		text: 'leetcode.com · 已登入',
		cookie: `csrftoken=${csrf.value}; LEETCODE_SESSION=${leetcodeSession.value}`,
	};
}

async function refresh() {
	hasAccess = await api.permissions.contains(leetcodeAccess).catch(() => false);
	if (!hasAccess) {
		session = undefined;
		setStatus('warn', '需要 leetcode.com 存取權');
		label.textContent = GRANT_LABEL;
		button.disabled = false;
		return;
	}
	const result = await readSession().catch(() => ({
		state: 'warn',
		text: '無法讀取分頁，請重新整理後再試',
	}));
	session = result.cookie;
	setStatus(result.state, result.text);
	label.textContent = IDLE_LABEL;
	button.disabled = !session;
}

function showOutcome(kind, text, detail) {
	button.dataset.result = kind;
	label.textContent = text;
	// The status box is a live region, so screen readers announce the next step.
	setStatus(kind, detail);
	resetTimer = setTimeout(() => {
		delete button.dataset.result;
		label.textContent = IDLE_LABEL;
	}, 3000);
}

button.addEventListener('click', async () => {
	if (!hasAccess) {
		// Must be the first call in the click handler to count as a user action.
		await api.permissions.request(leetcodeAccess).catch(() => false);
		await refresh();
		return;
	}
	if (!session) {
		return;
	}

	clearTimeout(resetTimer);
	delete button.dataset.result;
	button.disabled = true;
	button.classList.add('busy');
	label.textContent = '同步中…';
	setStatus('checking', '正在傳送到 VS Code…');
	let outcome = HOST_UNAVAILABLE;
	try {
		const result = await api.runtime.sendNativeMessage('leetnotion_browser_sync', {
			cookie: session,
		});
		outcome = hostMessages[result?.message] ?? UNKNOWN_REPLY;
	} catch {
		// Keep the native host error.
	} finally {
		button.disabled = false;
		button.classList.remove('busy');
		showOutcome(...outcome);
	}
});

refresh();
