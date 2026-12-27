import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { test } from 'node:test';
import type { IProblem } from '../src/shared';

const slot = { titleSlug: 'example-problem', title: 'Example', questionId: '123', credit: 3 };
const event = {
	titleSlug: 'weekly-contest-500',
	title: 'Weekly Contest 500',
	userRegistered: true,
	startTime: Math.floor(Date.now() / 1000) - 600,
	duration: 5400,
	questions: [slot],
};
const browser = 'workbench.action.browser.open';
const pages: string[] = [];
const files: IProblem[] = [];
let choice: string | undefined;
let useBrowser = true;
let selectRankings = false;
const vscode = {
	commands: {
		getCommands: async () => (useBrowser ? [browser] : []),
		executeCommand: async (command: string, ...args: unknown[]) => {
			assert.equal(command, browser);
			assert.equal(args.length, 1);
			pages.push(String(args[0]));
		},
	},
	window: {
		showWarningMessage: async () => choice,
		showErrorMessage: (message: string) => pages.push(message),
		showQuickPick: async (items: { label: string }[]) => (selectRankings ? items.at(-1) : items[0]),
	},
	env: {
		openExternal: async (url: string) => {
			pages.push('external ' + url);
			return true;
		},
	},
	Uri: { parse: (value: string) => value },
};
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const original = loader._load;
loader._load = function (request, ...rest) {
	switch (request) {
		case 'vscode':
			return vscode;
		case '../globalState':
			return { globalState: { getTitleSlugQuestionNumberMapping: () => ({}) } };
		case '../leetCodeClient':
			return {
				leetcodeClient: {
					leetcode: {
						graphql: async () => ({ data: { contest: event } }),
						getContestQuestions: async () => ({ questions: [] }),
					},
				},
			};
		case '../utils/dataUtils':
			return {};
		case '../utils/errorUtils':
			return {
				handleError: (error: Error) => {
					throw error;
				},
			};
		case './show':
			return { showProblem: (node: IProblem) => files.push(node) };
		default:
			return original.call(this, request, ...rest);
	}
};
let contest: typeof import('../src/commands/contest');
let page: typeof import('../src/commands/contestPage');
try {
	const load = createRequire(__filename);
	contest = load('../src/commands/contest.ts');
	page = load('../src/commands/contestPage.ts');
} finally {
	loader._load = original;
}

test('the editor choice routes only the selected URL or opens a local file, never both', async () => {
	const selected = { ...event, live: true, registered: true, slug: event.titleSlug, questions: [] };
	choice = undefined;
	await contest.openContest(selected);
	assert.equal(pages.length + files.length, 0);
	choice = 'Official editor';
	await contest.openContest(selected);
	assert.deepEqual(pages, [
		'https://leetcode.com/contest/weekly-contest-500/problems/example-problem/',
	]);
	assert.equal(files.length, 0);
	choice = 'Open locally';
	await contest.openContest(selected);
	assert.equal(files[0].slug, slot.titleSlug);
	assert.equal(files[0].problemIndex, 'Q1');
	assert.equal(pages.length, 1);
	selectRankings = true;
	event.startTime -= event.duration;
	await contest.openContest({ ...selected, live: false, startTime: event.startTime });
	assert.equal(pages.at(-1), 'https://leetcode.com/contest/weekly-contest-500/ranking/');
	assert.equal(files.length, 1);
});

test('opening the default browser requires a separate choice if no integrated browser exists', async () => {
	pages.length = 0;
	useBrowser = false;
	choice = undefined;
	const url = 'https://leetcode.com/contest/weekly-contest-500/ranking/';
	assert.equal(await page.openContestPage(url), false);
	assert.equal(pages.length, 0);
	choice = 'Open in default browser';
	assert.equal(await page.openContestPage(url), true);
	assert.deepEqual(pages, ['external ' + url]);
});

test('browser command and external failures are reported without an unhandled rejection', async (t) => {
	const url = 'https://leetcode.com/contest/weekly-contest-500/problems/example-problem/';
	useBrowser = true;
	choice = 'Open in default browser';
	const rejected = async () => {
		throw new Error('Browser unavailable');
	};
	for (const fail of [rejected, async () => false]) {
		pages.length = 0;
		t.mock.method(vscode.commands, 'executeCommand', fail);
		t.mock.method(vscode.env, 'openExternal', fail);
		assert.equal(await page.openContestPage(url), false);
		assert.deepEqual(pages, [`Could not open ${url}`]);
		t.mock.restoreAll();
	}
});
