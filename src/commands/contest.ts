import * as vscode from 'vscode';
import { globalState } from '../globalState';
import { leetcodeClient } from '../leetCodeClient';
import {
	Contest,
	ContestEvent,
	contestSchedule,
	loadContest,
	loadContestDifficulties,
	officialContestUrl,
	phase,
} from '../request/contest';
import { ProblemState } from '../shared';
import { getContestDetails } from '../utils/dataUtils';
import { handleError } from '../utils/errorUtils';
import { openContestPage } from './contestPage';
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
		let useOfficialEditor = false;
		if (event.live && (!target || !acknowledged.has(event.slug))) {
			const local = 'Open locally';
			const official = 'Official editor';
			const choice = await vscode.window.showWarningMessage(
				`${event.title} is live. AI-generated solutions and external assistance are prohibited.`,
				{
					modal: true,
					detail:
						'For Code Replay, write and submit in the official editor from the start. It opens in VS Code and may require a separate sign-in.\n\nLocally, Run (experimental) sends your code to LeetCode. Submit lets you copy it to paste yourself or submit directly without edit history. Hints, solutions and AI actions are hidden. Editor completions keep their settings.',
				},
				local,
				official,
			);
			if (choice !== local && choice !== official) return;
			useOfficialEditor = choice === official;
			if (!useOfficialEditor) acknowledged.add(event.slug);
		}
		await loadContestDifficulties(leetcodeClient.leetcode, event, previous);
		const items: (vscode.QuickPickItem & { question?: Contest['questions'][number] })[] =
			event.questions.map((q, i) => ({
				label: `Q${i + 1}   ${q.title}`,
				description: [q.difficulty, q.credit ? `${q.credit} pts` : ''].filter(Boolean).join(' · '),
				question: q,
			}));
		if (!event.live) {
			items.push({
				label: '$(history) Rankings & Replay',
				description: 'Open the official contest standings',
			});
		}
		const selectedQuestion = target
			? items.find((item) => item.question?.slug === target)
			: await vscode.window.showQuickPick(items, {
					title: `${event.title} · ${event.live ? 'Live' : 'Practice'}`,
					placeHolder: useOfficialEditor
						? 'Choose a problem to open in the official LeetCode editor'
						: 'Choose a problem or contest action',
				});
		if (!selectedQuestion) return;
		const q = selectedQuestion.question;
		if (!q || useOfficialEditor) {
			await openContestPage(officialContestUrl(event, q));
			return;
		}
		const index = event.questions.indexOf(q) + 1;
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
