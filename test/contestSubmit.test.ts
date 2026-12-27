import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { test } from 'node:test';
import { defaultHeaders, defaultProblem } from '../src/shared';

const question = { title: 'Example', slug: 'example-problem', questionId: '123', credit: 3 };
const event = {
	title: 'Weekly Contest 500',
	slug: 'weekly-contest-500',
	registered: true,
	live: true,
	startTime: Math.floor(Date.now() / 1000) - 600,
	duration: 5400,
	questions: [question],
};
const node = {
	...defaultProblem,
	name: question.title,
	slug: question.slug,
	questionId: 123,
	problemIndex: 'Q1',
	contest: event,
};
const problem = { enableSubmit: true, codeSnippets: [{ lang: 'C++', langSlug: 'cpp' }] };
const code = 'class Solution { /* local draft */ };\n';
const copy = 'Copy & Open Editor';
const direct = 'Submit Directly';
const calls: unknown[] = [];
let choose: () => string | undefined;
const vscode = {
	window: {
		showWarningMessage: async (
			_message: string,
			options: { modal: boolean; detail: string },
			...actions: string[]
		) => {
			assert.ok(options.modal);
			assert.match(options.detail, /C\+\+/);
			assert.match(options.detail, /Code Replay/);
			assert.deepEqual(actions, [copy, direct]);
			return choose();
		},
		setStatusBarMessage: (text: string) => calls.push(text),
		showErrorMessage: (text: string) => calls.push(text),
		withProgress: (_options: unknown, run: () => unknown) => run(),
	},
	Uri: { file: (path: string) => path },
	workspace: { openTextDocument: async () => ({ getText: () => defaultHeaders.cpp + code }) },
	env: {
		clipboard: {
			writeText: async (value: string) => {
				calls.push(['clipboard', value]);
			},
		},
	},
	commands: {
		getCommands: async () => ['workbench.action.browser.open'],
		executeCommand: async (...args: unknown[]) => {
			calls.push(args);
		},
	},
	ProgressLocation: { Notification: 1 },
};
const mocks: Record<string, unknown> = {
	vscode,
	'../utils/settingUtils': { getCodeHeader: () => defaultHeaders.cpp, getCodeFooter: () => '' },
	'../utils/workspaceUtils': { getActiveFilePath: () => '/contest/Q1.example-problem.cpp' },
	'../utils/errorUtils': {
		handleError: (error: Error) => {
			throw error;
		},
	},
	'../globalState': {
		globalState: { get: () => ({ lang: 'cpp', id: '123', contestProblem: node }) },
	},
	'../explorer/explorerNodeManager': {},
	'../explorer/LeetCodeTreeDataProvider': { leetCodeTreeDataProvider: { refresh: () => {} } },
	'../explorer/LeetCodeTreeItemDecorationProvider': {},
	'../leetCodeClient': {
		leetcodeClient: {
			submitCode: async (...args: unknown[]) => {
				calls.push(['submit', ...args]);
				return { ok: false };
			},
		},
	},
	'../sessionManager': { sessionManager: { isDefaultSession: () => true } },
	'../leetCodeChannel': { leetCodeChannel: { appendLine: () => {} } },
	'../webview/leetCodePreviewProvider': {
		leetCodePreviewProvider: { getQuestion: async () => problem, showSubmission: async () => true },
	},
	'../webview/leetCodeSubmissionProvider': {},
};
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const original = loader._load;
let submit: typeof import('../src/commands/submit').submitSolution;
try {
	loader._load = function (request, ...rest) {
		return mocks[request] ?? original.call(this, request, ...rest);
	};
	submit = createRequire(__filename)('../src/commands/submit.ts').submitSolution;
} finally {
	loader._load = original;
}

test('copy hands the extracted draft to the clipboard and opens only the contest URL', async () => {
	calls.length = 0;
	choose = () => copy;
	await submit();
	assert.deepEqual(calls.slice(0, 2), [
		['clipboard', code],
		[
			'workbench.action.browser.open',
			'https://leetcode.com/contest/weekly-contest-500/problems/example-problem/',
		],
	]);
	assert.match(String(calls[2]), /C\+\+.*paste.*submit/i);
	assert.equal(calls.length, 3);
});

test('a live submission requires an explicit direct choice and never writes the clipboard', async () => {
	calls.length = 0;
	choose = () => undefined;
	await submit();
	assert.deepEqual(calls, []);
	choose = () => direct;
	await submit();
	assert.deepEqual(calls, [['submit', node.slug, 'cpp', 123, code, event]]);
});

test('a failed clipboard write never falls back to submitting or exposes source', async (t) => {
	calls.length = 0;
	choose = () => copy;
	t.mock.method(vscode.env.clipboard, 'writeText', async () => {
		throw new Error(code);
	});
	await submit();
	assert.equal(calls.length, 1);
	assert.match(String(calls[0]), /clipboard.*nothing was submitted/i);
	assert.ok(!String(calls[0]).includes(code));
});

test('canceling the browser fallback after copying never submits', async (t) => {
	calls.length = 0;
	t.mock.method(vscode.commands, 'getCommands', async () => []);
	let dialogs = 0;
	t.mock.method(
		vscode.window,
		'showWarningMessage',
		async (_: string, options: { modal: boolean }, ...actions: string[]) => {
			assert.equal(options.modal, true);
			dialogs++;
			return actions.includes(copy) ? copy : undefined;
		},
	);
	for (let i = 0; i < 2; i++) {
		calls.length = 0;
		await submit();
		assert.equal(calls.length, 2);
		assert.deepEqual(calls[0], ['clipboard', code]);
		assert.match(String(calls[1]), /copied.*nothing was submitted/i);
	}
	assert.equal(dialogs, 4);
});

test('the submission dialog cannot outlive the contest or change the target', async () => {
	calls.length = 0;
	problem.enableSubmit = false;
	try {
		await assert.rejects(submit(), /disabled/);
	} finally {
		problem.enableSubmit = true;
	}
	await assert.rejects(submit(undefined, 'another-problem'), /another problem/);
	const start = event.startTime;
	for (const action of [copy, direct]) {
		choose = () => {
			event.startTime -= event.duration;
			return action;
		};
		try {
			await assert.rejects(submit(), /no longer live/);
		} finally {
			event.startTime = start;
		}
	}
	assert.deepEqual(calls, []);
});

test('practice keeps the regular judge without prompting or copying', async () => {
	calls.length = 0;
	choose = () => assert.fail('unexpected live confirmation');
	node.contest.live = false;
	try {
		await submit();
		assert.deepEqual(calls, [['submit', node.slug, 'cpp', 123, code, event]]);
	} finally {
		node.contest.live = true;
	}
});
