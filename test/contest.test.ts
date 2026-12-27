import type { JudgeCheckResponse, LeetCodeAdvanced } from '@leetnotion/leetcode-api';
import { USER_AGENT } from '@leetnotion/leetcode-api';
import axios from 'axios';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	Contest,
	contestSchedule,
	liveQuestion,
	loadContest,
	loadContestDifficulties,
	officialContestUrl,
	phase,
} from '../src/request/contest';
import { judgeContest } from '../src/request/contestJudge';

const now = Math.floor(Date.now() / 1000);
const slot = { slug: 'example-problem', title: 'Example', questionId: '123', credit: 3 };
const event: Contest = {
	title: 'Weekly Contest 500',
	slug: 'weekly-contest-500',
	registered: true,
	startTime: now - 300,
	duration: 5400,
	live: true,
	questions: [slot],
};
const attempt = {
	action: 'submit' as const,
	slug: slot.slug,
	questionId: 123,
	lang: 'cpp',
	code: 'snapshot',
};
const past = { ...event, startTime: now - 7200 };
const future = { ...event, startTime: now + 7200 };
function raw(c: Contest) {
	return {
		titleSlug: c.slug,
		title: c.title,
		startTime: c.startTime,
		duration: c.duration,
		userRegistered: c.registered,
		questions: c.questions.map((q) => ({ ...q, titleSlug: q.slug })),
	};
}
const api = (data: {
	contest?: Contest | null;
	allContests?: Contest[];
	contestQuestion?: unknown;
}) =>
	({
		graphql: async () => ({
			data: {
				...data,
				contest: data.contest && raw(data.contest),
				allContests: data.allContests?.map(raw),
			},
		}),
	}) as unknown as LeetCodeAdvanced;
const check: JudgeCheckResponse = {
	state: 'SUCCESS',
	status_msg: 'Accepted',
	run_success: true,
	total_correct: 3,
	total_testcases: 3,
};

test('contest windows include the start and exclude the end, including when restored from cache', async () => {
	assert.equal(phase(event, event.startTime - 1), 'Upcoming');
	assert.equal(phase(event, event.startTime), 'Live');
	assert.equal(phase(event, event.startTime + event.duration), 'Practice');
	const events = await contestSchedule(
		api({ allContests: [event, { ...event, slug: '../unsafe' }, past, future] }),
	);
	assert.deepEqual(
		events.map((e) => [e.slug, phase(e)]),
		[
			[event.slug, 'Live'],
			[past.slug, 'Practice'],
			[future.slug, 'Upcoming'],
		],
	);
	assert.equal((await loadContest(api({ contest: past }), event.slug)).live, false);
	await assert.rejects(loadContest(api({ contest: future }), event.slug), /has not started/);
	await assert.rejects(loadContest(api({ contest: event }), '..'), /Invalid contest/);
	await assert.rejects(
		loadContest(api({ contest: { ...event, questions: [] } }), event.slug),
		/not available/,
	);
});

test('official contest pages use the verified live slot and switch to rankings at expiry', () => {
	const editor = 'https://leetcode.com/contest/weekly-contest-500/problems/example-problem/';
	const ranking = 'https://leetcode.com/contest/weekly-contest-500/ranking/';
	assert.equal(officialContestUrl(event, slot), editor);
	assert.equal(officialContestUrl(event, attempt), editor);
	assert.equal(officialContestUrl(past, slot), ranking);
	assert.equal(officialContestUrl({ ...past, live: false }), ranking);
	assert.throws(() => officialContestUrl(event), /not ended/);
	assert.throws(() => officialContestUrl(future, slot));
	assert.throws(() => officialContestUrl({ ...event, registered: false }, slot));
	assert.throws(() => officialContestUrl(event, { ...slot, questionId: 999 }));
	assert.throws(() => officialContestUrl(event, { ...slot, slug: '../other' }));
	assert.throws(() => officialContestUrl({ ...past, slug: '//example.org' }));
});

test('contest difficulties come from matching slugs, never position or points', async () => {
	const session = api({ contest: event });
	const contest = {
		...event,
		questions: ['a', 'b', 'c', 'd', 'e'].map((slug) => ({ ...slot, slug })),
	};
	let calls = 0;
	session.getContestQuestions = async (slug) => {
		calls++;
		assert.equal(slug, event.slug);
		return {
			questions: ['b', 'a', 'c', 'd'].map((title_slug, i) => ({
				...slot,
				title_slug,
				category_slug: 'algorithms',
				difficulty: [2, 1, 3, 99][i],
			})),
		};
	};
	await loadContestDifficulties(session, contest);
	assert.deepEqual(
		contest.questions.map((q) => q.difficulty),
		['Easy', 'Medium', 'Hard', undefined, undefined],
	);
	const next = { ...event, questions: [{ ...slot, slug: 'b' }] };
	await loadContestDifficulties(session, next, contest);
	assert.equal(next.questions[0].difficulty, 'Medium');
	assert.equal(calls, 1);
	session.getContestQuestions = async () => {
		throw new Error('Unavailable');
	};
	const bare = await loadContest(session, event.slug);
	await loadContestDifficulties(session, bare);
	assert.equal(bare.questions[0].difficulty, undefined);
	assert.equal(bare.questions[0].credit, slot.credit);
});

test('live question must match the selected slot and be visible to the account', async () => {
	const q = { titleSlug: slot.slug, questionId: '123', content: '<p>Test</p>' };
	const session = api({ contestQuestion: { question: q } });
	assert.deepEqual(await liveQuestion(session, event, slot.slug, 123), q);
	await assert.rejects(liveQuestion(session, event, slot.slug, 124), /does not match/);
	await assert.rejects(
		liveQuestion(api({ contestQuestion: null }), event, slot.slug, 123),
		/did not release/,
	);
	await assert.rejects(
		liveQuestion(
			api({ contestQuestion: { question: { ...q, questionId: '124' } } }),
			event,
			slot.slug,
			123,
		),
		/did not release/,
	);
});

test('live attempts cannot use an unregistered, expired, upcoming or mismatched event', async () => {
	let posts = 0;
	for (const contest of [
		past,
		future,
		{ ...event, registered: false },
		{ ...event, slug: 'another' },
		{ ...event, questions: [{ ...slot, questionId: '124' }] },
		null,
	]) {
		await assert.rejects(
			judgeContest(api({ contest }), event, attempt, async () => {
				posts++;
				return check;
			}),
		);
	}
	assert.equal(posts, 0);
});

test('a live submit posts one snapshot to the contest and only polls its judge ID', async () => {
	const paths: string[] = [];
	const result = await judgeContest(
		api({ contest: event }),
		event,
		attempt,
		async (path, referer, body) => {
			paths.push(path);
			assert.equal(referer, '/contest/weekly-contest-500/problems/example-problem/');
			if (body) {
				assert.deepEqual(body, { lang: 'cpp', question_id: 123, typed_code: 'snapshot' });
				return { submission_id: 542 };
			}
			return { ...check, status_runtime: '3 ms', runtime_percentile: 25 };
		},
	);
	assert.deepEqual(paths, [
		'/contest/api/weekly-contest-500/problems/example-problem/submit/',
		'/submissions/detail/542/check/',
	]);
	assert.equal(result[0].ok, true);
	assert.equal(result[0].submission_id, '542');
	assert.equal(result[0].runtime, '3 ms');
});

test('contest run supports reference IDs and preserves all cases and compiler diagnostics', async () => {
	const ids = { interpret_id: 'runcode_1.23_X', interpret_expected_id: 'expected_1' } as const;
	const result = await judgeContest(
		api({ contest: event }),
		event,
		{ ...attempt, action: 'run', input: '6\n9' },
		async (path, _, body) => {
			if (body) {
				assert.match(path, /\/contest\/api\/.+\/interpret_solution\/$/);
				assert.deepEqual(body, {
					lang: 'cpp',
					question_id: 123,
					typed_code: 'snapshot',
					data_input: '6\n9',
				});
				return ids;
			}
			return path.includes('expected_1')
				? { ...check, code_answer: ['6', '9'] }
				: {
						...check,
						code_output: ['log'],
						status_msg: 'Compile Error',
						compile_error: 'Missing token',
					};
		},
	);
	assert.equal(result[0].ok, false);
	assert.deepEqual(result[0].error, ['Missing token']);
	assert.deepEqual(result[1].answer, ['6', '9']);
});

test('uncertain or malformed replies never retry a submission or switch to practice', async () => {
	for (const response of [
		undefined,
		{},
		{ submission_id: '../invalid' },
		{ submission_id: 'unexpected' },
	]) {
		let attempts = 0;
		await assert.rejects(
			judgeContest(api({ contest: event }), event, attempt, async () => {
				attempts++;
				if (!response) throw new Error('disconnect');
				return { state: 'PENDING', ...response };
			}),
		);
		assert.equal(attempts, 1);
	}
});

test('incomplete or interrupted judging never reports a verdict or repeats a live submission', async () => {
	for (const reply of [{ state: 'SUCCESS' }, undefined] as const) {
		let posts = 0;
		let checks = 0;
		await assert.rejects(
			judgeContest(api({ contest: event }), event, attempt, async (_path, _referer, body) => {
				if (body) {
					posts++;
					return { submission_id: 654 };
				}
				checks++;
				if (!reply) throw new Error('Offline');
				return reply;
			}),
			/Could not confirm contest result 654/,
		);
		assert.equal(posts, 1);
		assert.equal(checks, 1);
	}
});

test('a completed run with a wrong answer does not pass the testcase panel', async () => {
	const [result] = await judgeContest(
		api({ contest: event }),
		event,
		{ ...attempt, action: 'run', input: '1' },
		async (_path, _referer, body) =>
			body
				? { interpret_id: 'runcode_271' }
				: {
						...check,
						total_correct: 0,
						total_testcases: 1,
						code_answer: ['3'],
						expected_code_answer: ['2'],
					},
	);
	assert.equal(result.ok, false);
	assert.deepEqual(result.answer, ['3']);
	assert.deepEqual(result.expected_answer, ['2']);
});

test('contest requests use the current CSRF token and standard judge headers without redirects', async (t) => {
	const original = axios.defaults.adapter;
	t.after(() => {
		axios.defaults.adapter = original;
	});
	const client = api({ contest: event });
	const credential = { csrf: 'old', session: 'fixture' };
	const graphql = client.graphql;
	Object.assign(client, {
		credential,
		graphql: async (...args: Parameters<typeof graphql>) => {
			credential.csrf = 'fresh';
			return graphql(...args);
		},
	});
	const calls: string[] = [];
	axios.defaults.adapter = async (config) => {
		const { method, url, headers, maxRedirects } = config;
		calls.push(`${method} ${url}`);
		assert.equal(maxRedirects, 0);
		assert.equal(headers.get('user-agent'), USER_AGENT);
		assert.equal(headers.get('x-requested-with'), 'XMLHttpRequest');
		assert.equal(headers.get('x-csrftoken'), 'fresh');
		assert.equal(headers.get('cookie'), 'csrftoken=fresh; LEETCODE_SESSION=fixture');
		assert.equal(headers.get('origin'), 'https://leetcode.com');
		assert.equal(
			headers.get('referer'),
			'https://leetcode.com/contest/weekly-contest-500/problems/example-problem/',
		);
		if (method === 'post') assert.equal(JSON.parse(config.data).data_input, '');
		return {
			status: 200,
			statusText: 'OK',
			headers: {},
			config,
			data: method === 'post' ? { interpret_id: 'run_1' } : check,
		};
	};
	const [result] = await judgeContest(client, event, { ...attempt, action: 'run', input: '' });
	assert.equal(result.ok, true);
	assert.deepEqual(calls, [
		'post https://leetcode.com/contest/api/weekly-contest-500/problems/example-problem/interpret_solution/',
		'get https://leetcode.com/submissions/detail/run_1/check/',
	]);
	credential.session = '';
	await assert.rejects(judgeContest(client, event, attempt), /Sign in/);
	assert.equal(calls.length, 2);
});

test('missing contest test input cannot turn Run into a real submission', async () => {
	let posts = 0;
	await assert.rejects(
		judgeContest(
			api({ contest: event }),
			event,
			{ ...attempt, action: 'run', input: undefined! },
			async () => {
				posts++;
				return { submission_id: 1 };
			},
		),
		/missing test input/,
	);
	assert.equal(posts, 0);
});

test('contest failures identify the cause without leaking response bodies or retrying', async () => {
	for (const [status, message] of [
		[302, /Sign in/],
		[401, /Sign in/],
		[403, /denied/],
		[429, /Too many/],
		[502, /unavailable/],
		[400, /rejected/],
	] as const) {
		let calls = 0;
		const request = async () => {
			calls++;
			throw { isAxiosError: true, response: { status, data: 'private body' }, message: 'secret' };
		};
		await assert.rejects(
			judgeContest(
				api({ contest: event }),
				event,
				{ ...attempt, action: 'run', input: '1' },
				request,
			),
			(e: Error) => {
				assert.match(e.message, new RegExp(`HTTP ${status}`));
				assert.match(e.message, message);
				assert.doesNotMatch(e.message, /secret|private body|snapshot/);
				return true;
			},
		);
		assert.equal(calls, 1);
	}
	const session = api({ contest: event });
	const run = { ...attempt, action: 'run' as const, input: '1' };
	await assert.rejects(
		judgeContest(session, event, run, async () => {
			throw {
				isAxiosError: true,
				response: { status: 403, headers: { 'cf-mitigated': 'challenge' } },
			};
		}),
		/403.*browser check/,
	);
	await assert.rejects(
		judgeContest(session, event, attempt, async () => {
			throw { isAxiosError: true, code: 'ECONNABORTED' };
		}),
		/status unknown.*timed out.*No retry/,
	);
	await assert.rejects(
		judgeContest(session, event, run, async (_path, _referer, body) => {
			if (body) return { interpret_id: 'run_21' };
			throw { isAxiosError: true, response: { status: 429 } };
		}),
		/result run_21.*429/,
	);
});

test('an accepted Run without counts needs an explicit verdict', async () => {
	for (const correct_answer of [undefined, false, true]) {
		const [result] = await judgeContest(
			api({ contest: event }),
			event,
			{ ...attempt, action: 'run', input: '1' },
			async (_path, _referer, body) =>
				body
					? { interpret_id: 'run_1' }
					: { state: 'SUCCESS', status_msg: 'Accepted', correct_answer },
		);
		assert.equal(result.ok, correct_answer === true);
		if (correct_answer === undefined) assert.equal(result.state, 'Result unconfirmed');
	}
});
