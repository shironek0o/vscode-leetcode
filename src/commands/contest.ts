import * as vscode from 'vscode';
import { globalState } from '../globalState';
import { leetcodeClient } from '../leetCodeClient';
import {
	Contest,
	ContestEvent,
	contestSchedule,
	loadContest,
	loadContestDifficulties,
	phase,
} from '../request/contest';
import { ProblemState } from '../shared';
import { getContestDetails } from '../utils/dataUtils';
import { handleError } from '../utils/errorUtils';
import { showProblem } from './show';

async function chooseContest(): Promise<ContestEvent | undefined> {
	let events: ContestEvent[];
	try {
		events = await contestSchedule(leetcodeClient.leetcode);
	} catch {
		events = (await getContestDetails()).filter((c) => phase(c) === 'Practice');
		if (!events.length) throw new Error('Could not load the contest schedule.');
		vscode.window.showWarningMessage(
			'Could not refresh the schedule. Showing cached past contests only.',
		);
	}

	const items: (vscode.QuickPickItem & { event?: ContestEvent })[] = [];
	const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	for (const kind of ['Live', 'Upcoming', 'Practice'] as const) {
		const group = events
			.filter((c) => phase(c) === kind)
			.sort((a, b) =>
				kind === 'Upcoming' ? a.startTime - b.startTime : b.startTime - a.startTime,
			);
		if (!group.length) continue;
		items.push({ kind: vscode.QuickPickItemKind.Separator, label: kind });
		for (const event of group) {
			const registration =
				kind === 'Practice' || event.registered == null
					? ''
					: event.registered
						? ' · Registered'
						: ' · Registration required';
			items.push({
				label: event.title,
				description: time.format(event.startTime * 1000) + registration,
				event,
			});
		}
	}
	const picked = await vscode.window.showQuickPick(items, {
		title: 'Leetcode · Contests',
		placeHolder: 'Select a contest or search by number',
		matchOnDescription: true,
	});
	return picked?.event;
}

const acknowledged = new Set<string>();
let opening = false;

export async function openContest(previous?: Contest, target?: string): Promise<void> {
	if (opening) return;
	opening = true;
	try {
		if (previous?.live && phase(previous) !== 'Live') {
			vscode.window.showInformationMessage(
				'Contest ended. Reopen it from the trophy menu to practice.',
			);
			return;
		}
		const selected = previous?.slug ? previous : await chooseContest();
		if (!selected) return;
		const status = phase(selected);
		if (status === 'Upcoming' || (status === 'Live' && selected.registered === false)) {
			const message =
				status === 'Upcoming'
					? `${selected.title} starts ${new Date(selected.startTime * 1000).toLocaleString()}. Reopen the contest after it starts.`
					: `Register for ${selected.title} on LeetCode before opening live problems.`;
			const register = 'Open registration';
			if (
				(await vscode.window.showInformationMessage(
					message,
					...(selected.registered ? [] : [register]),
				)) === register
			) {
				await vscode.env.openExternal(
					vscode.Uri.parse(`https://leetcode.com/contest/${encodeURIComponent(selected.slug)}/`),
				);
			}
			return;
		}
		const event = await loadContest(leetcodeClient.leetcode, selected.slug);
		if (event.live && !acknowledged.has(event.slug)) {
			const proceed = 'Open live contest';
			const choice = await vscode.window.showWarningMessage(
				`${event.title} is live. AI-generated solutions and external assistance are prohibited.`,
				{
					modal: true,
					detail:
						'Leetcode hides hints, solutions and its AI actions. Editor completions and other extensions keep their own settings. Contest Run and Submit are experimental. Verify official standings on LeetCode.',
				},
				proceed,
			);
			if (choice !== proceed) return;
			acknowledged.add(event.slug);
		}
		await loadContestDifficulties(leetcodeClient.leetcode, event, previous);
		const items = event.questions.map((q, i) => ({
			label: `Q${i + 1}   ${q.title}`,
			description: [q.difficulty, q.credit ? `${q.credit} pts` : ''].filter(Boolean).join(' · '),
			question: q,
			index: i + 1,
		}));
		const selectedQuestion = target
			? items.find((q) => q.question.slug === target)
			: await vscode.window.showQuickPick(items, {
					title: `${event.title} · ${event.live ? 'Live' : 'Practice'}`,
					placeHolder: 'Choose a problem to open locally',
				});
		if (!selectedQuestion) return;
		const { question: q, index } = selectedQuestion;
		const id = globalState.getTitleSlugQuestionNumberMapping()?.[q.slug] || q.questionId;
		await showProblem({
			id,
			name: q.title,
			slug: q.slug,
			questionId: Number(q.questionId),
			contest: event,
			problemIndex: 'Q' + index,
			locked: false,
			isFavorite: false,
			state: ProblemState.Unknown,
			passRate: '',
			difficulty: q.difficulty ?? '',
			tags: [],
			companies: [],
		});
	} catch (error) {
		await handleError(error, 'open the contest');
	} finally {
		opening = false;
	}
}
