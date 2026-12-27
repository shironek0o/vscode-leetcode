import type {
	LeetCodeAdvanced,
	ProblemDifficulty,
	QuestionDetailQuestion,
} from '@leetnotion/leetcode-api';
import { setTimeout as delay } from 'node:timers/promises';
import type { ContestDetail } from '../types';

export class ContestError extends Error {}

export interface ContestEvent extends ContestDetail {
	registered?: boolean | null;
}

interface ContestProblem {
	slug: string;
	title: string;
	questionId: string;
	credit: number;
	difficulty?: ProblemDifficulty;
}

export interface Contest extends ContestEvent {
	live: boolean;
	questions: ContestProblem[];
}

type ScheduledContest = Omit<ContestDetail, 'slug'> & {
	titleSlug: string;
	userRegistered?: boolean | null;
};
const fields = 'titleSlug title startTime duration userRegistered';

function fromSchedule({
	titleSlug,
	title,
	startTime,
	duration,
	userRegistered,
}: ScheduledContest): ContestEvent {
	return { slug: titleSlug, title, startTime, duration, registered: userRegistered };
}
const validSlug = (value: string) =>
	typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export function phase(event: ContestEvent, now = Date.now() / 1000) {
	if (now < event.startTime) return 'Upcoming';
	return now < event.startTime + event.duration ? 'Live' : 'Practice';
}

function validEvent(event: ContestEvent): boolean {
	return (
		!!event &&
		!!event.title &&
		validSlug(event.slug) &&
		Number.isFinite(event.startTime) &&
		event.startTime > 0 &&
		Number.isFinite(event.duration) &&
		event.duration > 0
	);
}

export async function contestSchedule(api: LeetCodeAdvanced): Promise<ContestEvent[]> {
	const { data } = await api.graphql({
		query: `query contestSchedule { allContests { ${fields} } }`,
	});
	const events: ContestEvent[] = (data?.allContests || []).map(fromSchedule).filter(validEvent);
	if (!events.length) throw new ContestError('Contest schedule unavailable.');
	return events;
}

export async function loadContest(api: LeetCodeAdvanced, slug: string): Promise<Contest> {
	if (!validSlug(slug)) throw new ContestError('Invalid contest name.');
	const { data } = await api.graphql({
		query: `query contestWorkspace($slug: String!) {
            contest(titleSlug: $slug) {
                ${fields}
                questions { titleSlug title questionId credit }
            }
        }`,
		variables: { slug },
	});
	const raw = data?.contest;
	if (!raw) throw new ContestError('This contest is unavailable.');
	const event = fromSchedule(raw);
	if (!validEvent(event) || event.slug !== slug)
		throw new ContestError('Could not verify this contest.');
	const status = phase(event);
	if (status === 'Upcoming') throw new ContestError('The contest has not started yet.');
	if (status === 'Live' && event.registered !== true)
		throw new ContestError('Register for this contest on LeetCode first.');
	const questions: ContestProblem[] = (raw.questions || []).map(
		({ titleSlug, title, questionId, credit }) => ({ slug: titleSlug, title, questionId, credit }),
	);
	if (
		!questions.length ||
		questions.some((q) => !validSlug(q.slug) || !/^\d+$/.test(q.questionId))
	) {
		throw new ContestError(
			'The contest problems are not available yet. Reopen the contest shortly.',
		);
	}
	return { ...event, questions, live: status === 'Live' };
}

export function contestDifficulty(value: unknown): ProblemDifficulty | undefined {
	if (value === 1 || value === 'Easy' || value === 'EASY') return 'Easy';
	if (value === 2 || value === 'Medium' || value === 'MEDIUM') return 'Medium';
	if (value === 3 || value === 'Hard' || value === 'HARD') return 'Hard';
}

// Only enrich the picker and navigation. Run and Submit recheck the contest independently.
export async function loadContestDifficulties(
	api: LeetCodeAdvanced,
	event: Contest,
	previous?: Contest,
) {
	if (previous?.slug === event.slug) {
		for (const q of event.questions) {
			q.difficulty = contestDifficulty(
				previous.questions.find((p) => p.slug === q.slug)?.difficulty,
			);
		}
		return;
	}
	try {
		const info = await Promise.race([
			api.getContestQuestions(event.slug),
			delay(2000, undefined, { ref: false }),
		]);
		if (!info) return;
		for (const q of event.questions) {
			const problem = info.questions.find((p) => p.title_slug === q.slug);
			q.difficulty = contestDifficulty(problem?.difficulty);
		}
	} catch {
		// An unavailable difficulty list must not prevent opening a problem.
	}
}

export function verifyLiveProblem(event: Contest, slug: string, questionId: number) {
	if (!event.live || event.registered !== true || phase(event) !== 'Live') {
		throw new ContestError(
			'The contest is no longer live. Reopen it in Practice to use the regular judge.',
		);
	}
	if (
		!validSlug(event.slug) ||
		!validSlug(slug) ||
		!event.questions.some((q) => q.slug === slug && Number(q.questionId) === questionId)
	) {
		throw new ContestError(
			'This solution does not match the contest problem. Reopen it from the trophy menu.',
		);
	}
}

export function officialContestUrl(
	event: Contest,
	problem?: { slug: string; questionId: string | number },
): string {
	if (!validEvent(event)) throw new ContestError('Could not verify this contest.');
	const base = `https://leetcode.com/contest/${event.slug}/`;
	if (phase(event) === 'Practice') return base + 'ranking/';
	if (!problem) throw new ContestError('This contest has not ended yet.');
	verifyLiveProblem(event, problem.slug, Number(problem.questionId));
	return `${base}problems/${problem.slug}/`;
}

export async function liveQuestion(
	api: LeetCodeAdvanced,
	event: Contest,
	slug: string,
	questionId: number,
): Promise<QuestionDetailQuestion> {
	verifyLiveProblem(event, slug, questionId);
	const { data } = await api.graphql({
		query: `query liveProblem($contest: String!, $slug: String!) {
            contestQuestion(contestSlug: $contest, questionSlug: $slug) {
                question {
                    title titleSlug questionId questionFrontendId content difficulty categoryTitle
                    exampleTestcaseList metaData enableRunCode enableSubmit codeSnippets { langSlug lang code }
                }
            }
        }`,
		variables: { contest: event.slug, slug },
	});
	const question = data?.contestQuestion?.question;
	if (
		!question?.content ||
		question.titleSlug !== slug ||
		Number(question.questionId) !== questionId
	) {
		throw new ContestError(
			'LeetCode did not release this contest problem to your account. Check registration and sign-in.',
		);
	}
	return question;
}
