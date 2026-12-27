import {
	BASE_URL,
	USER_AGENT,
	type JudgeCheckResponse,
	type JudgeResult,
	type LeetCodeAdvanced,
} from '@leetnotion/leetcode-api';
import axios from 'axios';
import { setTimeout as delay } from 'node:timers/promises';
import { Contest, ContestError, loadContest, verifyLiveProblem } from './contest';

type Attempt = {
	slug: string;
	lang: string;
	questionId: number;
	code: string;
} & ({ action: 'run'; input: string } | { action: 'submit' });

type ContestReply = Omit<Partial<JudgeCheckResponse>, 'submission_id'> & {
	submission_id?: string | number;
	interpret_id?: string;
	interpret_expected_id?: string;
	correct_answer?: boolean;
};
type Request = (path: string, referer: string, body?: object) => Promise<ContestReply>;

function contestRequest(api: LeetCodeAdvanced): Request {
	return async (path, referer, body) => {
		// The registration query may have refreshed the CSRF token.
		const { csrf, session } = api.credential;
		if (!csrf || !session)
			throw new ContestError('Sign in to LeetCode and sync your browser session.');
		const { data } = await axios<ContestReply>(BASE_URL + path, {
			method: body ? 'POST' : 'GET',
			headers: {
				origin: BASE_URL,
				referer: BASE_URL + referer,
				'content-type': 'application/json',
				'user-agent': USER_AGENT,
				'x-requested-with': 'XMLHttpRequest',
				'x-csrftoken': csrf,
				cookie: `csrftoken=${csrf}; LEETCODE_SESSION=${session}`,
			},
			data: body,
			timeout: 15000,
			maxRedirects: 0,
		});
		return data;
	};
}

// Never include a server response, request headers or the solution in the error shown to the user.
function requestFailure(error: unknown): string {
	if (axios.isAxiosError(error)) {
		const { status, headers } = error.response ?? {};
		if (status) {
			const http = `HTTP ${status}.`;
			if (headers?.['cf-mitigated'] === 'challenge')
				return `${http} LeetCode requires a browser check. Open the contest on leetcode.com and sync again. If it persists, use the contest page.`;
			if (status === 401 || (status >= 300 && status < 400))
				return `${http} Sign in to LeetCode and sync your browser session.`;
			if (status === 403)
				return `${http} LeetCode denied access. Sync your browser session and reopen the contest.`;
			if (status === 429) return `${http} Too many requests. Wait a moment.`;
			if (status >= 500) return `${http} LeetCode is temporarily unavailable.`;
			return `${http} LeetCode rejected the contest request.`;
		}
		if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
			return 'The request to LeetCode timed out.';
	}
	return 'Could not reach LeetCode. Check your connection.';
}

export async function judgeContest(
	api: LeetCodeAdvanced,
	event: Contest,
	attempt: Attempt,
	request: Request = contestRequest(api),
): Promise<JudgeResult[]> {
	const { slug, questionId, lang, code } = attempt;
	const test = attempt.action === 'run';
	if (test ? typeof attempt.input !== 'string' : attempt.action !== 'submit')
		throw new ContestError('Invalid contest action or missing test input.');
	const action = test ? 'interpret_solution' : 'submit';
	const referer = `/contest/${event.slug}/problems/${slug}/`;
	verifyLiveProblem(event, slug, questionId);
	// Recheck registration, timing and question ownership immediately before sending.
	const current = await loadContest(api, event.slug).catch((error) => {
		if (error instanceof ContestError) throw error;
		throw new ContestError('Could not verify this contest with LeetCode. No code was sent.');
	});
	verifyLiveProblem(current, slug, questionId);

	const path = `/contest/api/${event.slug}/problems/${slug}/${action}/`;
	let response: ContestReply;
	try {
		response = await request(path, referer, {
			lang,
			question_id: questionId,
			typed_code: code,
			...(test ? { data_input: attempt.input } : {}),
		});
	} catch (error) {
		if (error instanceof ContestError) throw error;
		const reason = requestFailure(error);
		throw new ContestError(
			test
				? reason
				: `Contest submission status unknown. ${reason} Check LeetCode before resubmitting. No retry was sent.`,
		);
	}

	const id = test ? response?.interpret_id : response?.submission_id;
	if (!id)
		throw new ContestError(
			test
				? 'LeetCode did not return a run ID.'
				: 'No contest submission ID returned. Verify your entry before trying again.',
		);
	const ids = [id];
	if (test && response.interpret_expected_id) ids.push(response.interpret_expected_id);
	return Promise.all(
		ids.map(async (id) => {
			if (test ? !/^[\w-][\w.-]*$/.test(String(id)) : !/^[1-9]\d*$/.test(String(id)))
				throw new ContestError('Unexpected contest judge ID.');
			const deadline = Date.now() + 60000;
			while (Date.now() < deadline) {
				const result = await request(`/submissions/detail/${id}/check/`, referer).catch((error) => {
					throw new ContestError(
						`Could not confirm contest result ${id}. ${requestFailure(error)} Check LeetCode before trying again.`,
					);
				});
				if (result?.state === 'SUCCESS' && result.status_msg)
					return verdict(result, test, String(id), lang);
				if (result?.state !== 'PENDING' && result?.state !== 'STARTED') break;
				await delay(1000);
			}
			throw new ContestError(
				`Could not confirm contest result ${id}. Check LeetCode before trying again.`,
			);
		}),
	);
}

function verdict(raw: ContestReply, test: boolean, id: string, lang: string): JudgeResult {
	const error = [raw.compile_error, raw.runtime_error, raw.syntax_error].filter(
		(s): s is string => !!s,
	);
	const passed = raw.total_correct ?? 0;
	const total = raw.total_testcases ?? 0;
	// Some runs return only a boolean verdict. Missing counts alone do not mean 0/0 passed.
	const hasCounts = total > 0 && raw.total_correct != null;
	const accepted = test
		? hasCounts
			? passed === total && raw.correct_answer !== false
			: raw.correct_answer
		: passed === total;
	const unconfirmed = raw.status_msg === 'Accepted' && accepted == null;
	const output = test ? raw.code_output : raw.std_output;
	return {
		ok:
			raw.status_msg === 'Accepted' &&
			raw.run_success !== false &&
			accepted === true &&
			!error.length,
		state: unconfirmed ? 'Result unconfirmed' : raw.status_msg || 'Error',
		lang: raw.lang || lang,
		runtime: raw.status_runtime || '',
		runtime_percentile: raw.runtime_percentile ?? '',
		memory: raw.status_memory || '',
		memory_percentile: raw.memory_percentile ?? '',
		testcase: raw.input || raw.last_testcase || '',
		passed,
		total,
		error,
		stdout: Array.isArray(output) ? output.join('\n') : output || '',
		answer: (test ? raw.code_answer : raw.code_output) ?? '',
		expected_answer: (test ? raw.expected_code_answer : raw.expected_output) ?? '',
		submission_id: test ? '' : id,
	};
}
