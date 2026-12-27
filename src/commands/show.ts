import { CompanyTags, ListsWithQuestions, Sheets, TopicTags } from '@/types';
import {
	extractArrayElements,
	getCompanyTags,
	getContests,
	getListsWithQuestions,
	getSheets,
	getTopicTags,
} from '@/utils/dataUtils';
import * as fse from 'fs-extra';
import * as _ from 'lodash';
import * as path from 'path';
import * as vscode from 'vscode';
import { explorerNodeManager } from '../explorer/explorerNodeManager';
import { globalState } from '../globalState';
import { leetCodeChannel } from '../leetCodeChannel';
import { leetcodeClient } from '../leetCodeClient';
import { loadContestDifficulties, officialContestUrl, phase } from '../request/contest';
import type { ProblemTab } from '../request/problemPages';
import { Category, IProblem, IQuickItemEx, languages, ProblemState } from '../shared';
import { handleError } from '../utils/errorUtils';
import {
	buildCodeTemplate,
	genFileExt,
	genFileName,
	knownSolution,
	rememberSolution,
	solutionInfo,
} from '../utils/problemUtils';
import * as settingUtils from '../utils/settingUtils';
import { getCodeFooter, getCodeHeader, IDescriptionConfiguration } from '../utils/settingUtils';
import { DialogOptions, openSettingsEditor, promptHintMessage } from '../utils/uiUtils';
import { selectWorkspaceFolder } from '../utils/workspaceUtils';
import { leetCodePreviewProvider } from '../webview/leetCodePreviewProvider';
import { openContestPage } from './contestPage';
import * as list from './list';

export async function previewProblem(
	input?: IProblem | vscode.Uri,
	isSideMode: boolean = false,
	filePath?: string,
	page?: ProblemTab,
): Promise<void> {
	let node: IProblem;
	input ??= vscode.window.activeTextEditor?.document.uri;
	if (!input) {
		return;
	}

	if (input instanceof vscode.Uri) {
		filePath = input.fsPath;
		const source = (await vscode.workspace.openTextDocument(input)).getText();
		const info = solutionInfo(filePath, source);
		if (!info?.id) {
			vscode.window.showErrorMessage(`Failed to resolve the problem id from file: ${filePath}.`);
			return;
		}
		const cachedNode = info.contestProblem ?? explorerNodeManager.getNodeById(info.id);
		if (!cachedNode) {
			vscode.window.showErrorMessage(`Failed to resolve the problem with id: ${info.id}.`);
			return;
		}
		node = cachedNode;
		// Keep the editor and the matching problem side by side.
		isSideMode = true;
	} else {
		node = input;
		const { isPremium } = globalState.getUserStatus() ?? {};
		if (input.locked && !isPremium) {
			vscode.window.showInformationMessage('This problem requires LeetCode Premium.');
			return;
		}
	}

	try {
		if (node.contest?.live && phase(node.contest) === 'Practice') {
			const rankings = 'Rankings & Replay';
			const choice = await vscode.window.showInformationMessage(
				'This contest has ended. Reopen it from the trophy menu to practice. Code Replay does not include local edits.',
				rankings,
			);
			if (choice === rankings) await openContestPage(officialContestUrl(node.contest));
			return;
		}
		const totalStart = Date.now();

		const apiStart = Date.now();
		const problem = await leetCodePreviewProvider.getQuestion(node);
		// Restore difficulty dots for contest files saved by earlier versions.
		if (
			input instanceof vscode.Uri &&
			node.contest?.live &&
			!node.contest.questions.some((q) => q.difficulty)
		)
			await loadContestDifficulties(leetcodeClient.leetcode, node.contest);
		const apiTime = Date.now() - apiStart;
		leetCodeChannel.appendLine(`[${node.id}] ${node.name}: API call took ${apiTime}ms`);

		leetCodePreviewProvider.show(problem, node, { sideMode: isSideMode, filePath, page });

		const totalTime = Date.now() - totalStart;
		leetCodeChannel.appendLine(
			`[${node.id}] ${node.name}: Total time to show problem ${totalTime}ms (API: ${apiTime}ms, Render: ${totalTime - apiTime}ms)`,
		);
	} catch (error) {
		await handleError(error, 'preview the problem');
	}
}

export async function pickOne(): Promise<void> {
	try {
		const problems: IProblem[] = await list.listProblems();
		const randomProblem: IProblem = problems[Math.floor(Math.random() * problems.length)];
		await showProblemInternal(randomProblem);
	} catch (error) {
		await handleError(error, 'pick a random problem');
	}
}

export async function showProblem(node?: IProblem): Promise<void> {
	if (!node) {
		return;
	}
	await showProblemInternal(node);
}

export async function searchProblem(): Promise<void> {
	try {
		const choice: IQuickItemEx<IProblem> | undefined = await vscode.window.showQuickPick(
			parseProblemsToPicks(list.listProblems()),
			{
				matchOnDetail: true,
				placeHolder: 'Select one problem',
			},
		);
		if (!choice) {
			return;
		}
		await showProblemInternal(choice.value);
	} catch (error) {
		await handleError(error, 'search problems');
	}
}

export async function searchCompany(): Promise<void> {
	const companyTags = getCompanyTags();
	const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
		parseCompaniesToPicks(companyTags),
		{
			matchOnDetail: true,
			placeHolder: 'Select one company',
		},
	);
	if (!choice) {
		return;
	}
	explorerNodeManager.revealNode(`${Category.Company}#${choice.value}`);
}

export async function searchTag(): Promise<void> {
	try {
		const topicTags = await getTopicTags();
		const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
			parseTagsToPicks(topicTags),
			{
				matchOnDetail: true,
				placeHolder: 'Search for a tag',
			},
		);
		if (!choice) {
			return;
		}
		explorerNodeManager.revealNode(`${Category.Tag}#${choice.value}`);
	} catch (error) {
		await handleError(error, 'search tags');
	}
}

export async function searchContests(): Promise<void> {
	const contests = await getContests();
	if (!contests || Object.keys(contests).length === 0) {
		leetCodeChannel.appendLine('Failed to get leetcode contests');
		return;
	}
	const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
		parseContestsToPicks(contests),
		{
			matchOnDetail: true,
			placeHolder: 'Search for a contest',
		},
	);
	if (!choice) {
		return;
	}
	explorerNodeManager.revealNode(`${Category.Contests}#${choice.value}`);
}

export async function searchSheets(): Promise<void> {
	const sheets = getSheets();
	const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
		parseSheetsToPicks(sheets),
		{
			matchOnDetail: true,
			placeHolder: 'Search for a sheet',
		},
	);
	if (!choice) {
		return;
	}
	explorerNodeManager.revealNode(`${Category.Sheets}#${choice.value}`);
}

export async function searchLists(): Promise<void> {
	try {
		const listsWithQuestions = await getListsWithQuestions();
		const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(
			parseListsToPicks(listsWithQuestions),
			{
				matchOnDetail: true,
				placeHolder: 'Search for a list',
			},
		);
		if (!choice) {
			return;
		}
		explorerNodeManager.revealNode(`${Category.Lists}#${choice.value}`);
	} catch (error) {
		await handleError(error, 'search lists');
	}
}

async function fetchProblemLanguage(): Promise<string | undefined> {
	const leetCodeConfig: vscode.WorkspaceConfiguration =
		vscode.workspace.getConfiguration('leetnotion');
	let defaultLanguage: string | undefined = leetCodeConfig.get<string>('defaultLanguage');
	if (defaultLanguage && languages.indexOf(defaultLanguage) < 0) {
		defaultLanguage = undefined;
	}
	const language: string | undefined =
		defaultLanguage ||
		(await vscode.window.showQuickPick(languages, {
			placeHolder: 'Select the language you want to use',
			ignoreFocusOut: true,
		}));
	// fire-and-forget default language query
	(async (): Promise<void> => {
		if (language && !defaultLanguage && leetCodeConfig.get<boolean>('hint.setDefaultLanguage')) {
			const choice: vscode.MessageItem | undefined = await vscode.window.showInformationMessage(
				`Would you like to set '${language}' as your default language?`,
				DialogOptions.yes,
				DialogOptions.no,
				DialogOptions.never,
			);
			if (choice === DialogOptions.yes) {
				leetCodeConfig.update('defaultLanguage', language, true /* UserSetting */);
			} else if (choice === DialogOptions.never) {
				leetCodeConfig.update('hint.setDefaultLanguage', false, true /* UserSetting */);
			}
		}
	})();
	return language;
}

async function showProblemInternal(node: IProblem): Promise<void> {
	try {
		const contestQuestion = node.contest
			? await leetCodePreviewProvider.getQuestion(node)
			: undefined;
		if (contestQuestion) {
			if (
				contestQuestion.titleSlug !== node.slug ||
				Number(contestQuestion.questionId) !== node.questionId
			) {
				throw new Error('LeetCode returned a different contest problem.');
			}
			node = {
				...node,
				id: contestQuestion.questionFrontendId || node.id,
				difficulty: contestQuestion.difficulty || node.difficulty,
			};
		}
		const isDatabaseLanguage = node.tags.indexOf('Database') >= 0;
		let language: string | undefined;
		if (isDatabaseLanguage) {
			language = 'mysql';
		} else {
			language = await fetchProblemLanguage();
		}
		if (!language) {
			return;
		}

		const leetCodeConfig: vscode.WorkspaceConfiguration =
			vscode.workspace.getConfiguration('leetnotion');
		const workspaceFolder: string = await selectWorkspaceFolder();
		if (!workspaceFolder) {
			return;
		}

		const fileFolder: string = leetCodeConfig
			.get<string>(
				`filePath.${language}.folder`,
				leetCodeConfig.get<string>(`filePath.default.folder`, ''),
			)
			.trim();
		const fileName: string = leetCodeConfig
			.get<string>(
				`filePath.${language}.filename`,
				leetCodeConfig.get<string>(`filePath.default.filename`) || genFileName(node, language),
			)
			.trim();

		let finalPath: string = node.contest
			? path.join(
					workspaceFolder,
					'contests',
					node.contest.slug,
					`${node.problemIndex}.${node.slug}.${genFileExt(language)}`,
				)
			: path.join(workspaceFolder, fileFolder, fileName);

		if (finalPath && !node.contest) {
			finalPath = await resolveRelativePath(finalPath, node, language);
			if (!finalPath) {
				leetCodeChannel.appendLine('Showing problem canceled by user.');
				return;
			}
		}

		const descriptionConfig: IDescriptionConfiguration = settingUtils.getDescriptionConfiguration();

		if (!(await fse.pathExists(finalPath))) {
			const question = contestQuestion ?? (await leetCodePreviewProvider.getQuestion(node));
			const codeTemplate = buildCodeTemplate(
				question,
				language,
				!node.contest && descriptionConfig.showInComment,
			);
			const codeHeader: string = getCodeHeader(language);
			const codeFooter: string = getCodeFooter(language);
			await fse.outputFile(finalPath, codeHeader + codeTemplate + codeFooter, { flag: 'wx' });
		} else {
			const existing = knownSolution(finalPath, await fse.readFile(finalPath, 'utf8'));
			const previous = existing?.contestProblem;
			const wrongProblem = previous
				? previous.slug !== node.slug || previous.contest?.slug !== node.contest?.slug
				: existing && existing.id !== node.id;
			if (existing && wrongProblem) {
				vscode.window.showErrorMessage(
					`This path already belongs to problem ${existing.id}. Use a unique filename in leetnotion.filePath.`,
				);
				return;
			}
		}
		await rememberSolution(finalPath, {
			id: node.id,
			lang: language,
			contestProblem: node.contest ? node : undefined,
		});
		await vscode.window.showTextDocument(vscode.Uri.file(finalPath), {
			preview: false,
			viewColumn: vscode.ViewColumn.One,
		});

		if (contestQuestion) {
			leetCodePreviewProvider.show(contestQuestion, node, { sideMode: true, filePath: finalPath });
			return;
		}
		const promises: any[] = [
			promptHintMessage(
				'hint.commentDescription',
				'You can config how to show the problem description through "leetnotion.showDescription".',
				'Open settings',
				(): Promise<any> => openSettingsEditor('leetnotion.showDescription'),
			),
		];
		if (descriptionConfig.showInWebview) {
			promises.push(
				previewProblem(node, leetCodeConfig.get<boolean>('enableSideMode', true), finalPath),
			);
		}

		await Promise.all(promises);
	} catch (error) {
		await handleError(error, 'show the problem');
	}
}

async function parseProblemsToPicks(
	p: Promise<IProblem[]>,
): Promise<Array<IQuickItemEx<IProblem>>> {
	return new Promise(
		async (resolve: (res: Array<IQuickItemEx<IProblem>>) => void): Promise<void> => {
			const picks: Array<IQuickItemEx<IProblem>> = (await p).map((problem: IProblem) =>
				Object.assign(
					{},
					{
						label: `${parseProblemDecorator(problem.state, problem.locked)}${problem.id}.${problem.name}`,
						description: '',
						detail: `AC rate: ${problem.passRate}, Difficulty: ${problem.difficulty}`,
						value: problem,
					},
				),
			);
			resolve(picks);
		},
	);
}

async function parseCompaniesToPicks(companyTags: CompanyTags) {
	const lenMap = {};
	Object.keys(companyTags).forEach((key) => {
		lenMap[key] = extractArrayElements(companyTags[key]).length;
	});
	const picks: Array<IQuickItemEx<string>> = Object.keys(companyTags)
		.sort((a, b) => lenMap[b] - lenMap[a])
		.map((company: string) =>
			Object.assign(
				{},
				{
					label: company,
					description: '',
					detail: `No of Problems: ${lenMap[company]}`,
					value: company,
				},
			),
		);
	return picks;
}

async function parseSheetsToPicks(sheets: Sheets) {
	const picks: Array<IQuickItemEx<string>> = Object.keys(sheets).map((sheet: string) =>
		Object.assign(
			{},
			{
				label: sheet,
				description: '',
				detail: `No of Problems: ${extractArrayElements(sheets[sheet]).length}`,
				value: sheet,
			},
		),
	);
	return picks;
}

async function parseContestsToPicks(contests: Record<string, string[]>) {
	const picks: Array<IQuickItemEx<string>> = Object.keys(contests).map((contest: string) =>
		Object.assign(
			{},
			{
				label: contest,
				description: '',
				detail: `No of Problems: ${extractArrayElements(contests[contest]).length}`,
				value: contest,
			},
		),
	);
	return picks;
}

async function parseTagsToPicks(tags: TopicTags) {
	const picks: Array<IQuickItemEx<string>> = Object.keys(tags).map((tag: string) =>
		Object.assign(
			{},
			{
				label: tag,
				description: '',
				detail: `No of Problems: ${tags[tag].length}`,
				value: tag,
			},
		),
	);
	return picks;
}

async function parseListsToPicks(lists: ListsWithQuestions) {
	const picks: Array<IQuickItemEx<string>> = Object.keys(lists).map((name) =>
		Object.assign(
			{},
			{
				label: name,
				description: '',
				detail: `No of Problems: ${lists[name].length}`,
				value: name,
			},
		),
	);
	return picks;
}

function parseProblemDecorator(state: ProblemState, locked: boolean): string {
	switch (state) {
		case ProblemState.AC:
			return '$(check) ';
		case ProblemState.NotAC:
			return '$(x) ';
		default:
			return locked ? '$(lock) ' : '';
	}
}

async function resolveRelativePath(
	relativePath: string,
	node: IProblem,
	selectedLanguage: string,
): Promise<string> {
	let tag: string = '';
	if (/\$\{tag\}/i.test(relativePath)) {
		tag = (await resolveTagForProblem(node)) || '';
	}

	let company: string = '';
	if (/\$\{company\}/i.test(relativePath)) {
		company = (await resolveCompanyForProblem(node)) || '';
	}

	return relativePath.replace(/\$\{(.*?)\}/g, (_substring: string, ...args: string[]) => {
		const placeholder: string = args[0].toLowerCase().trim();
		switch (placeholder) {
			case 'id':
				return node.id;
			case 'name':
				return node.name;
			case 'camelcasename':
				return _.camelCase(node.name);
			case 'pascalcasename':
				return _.upperFirst(_.camelCase(node.name));
			case 'kebabcasename':
			case 'kebab-case-name':
				return node.slug;
			case 'snakecasename':
			case 'snake_case_name':
				return _.snakeCase(node.name);
			case 'ext':
				return genFileExt(selectedLanguage);
			case 'language':
				return selectedLanguage;
			case 'difficulty':
				return node.difficulty.toLocaleLowerCase();
			case 'tag':
				return tag;
			case 'company':
				return company;
			default:
				const errorMsg: string = `The config '${placeholder}' is not supported.`;
				leetCodeChannel.appendLine(errorMsg);
				throw new Error(errorMsg);
		}
	});
}

async function resolveTagForProblem(problem: IProblem): Promise<string | undefined> {
	if (problem.tags.length === 1) {
		return problem.tags[0];
	}
	return await vscode.window.showQuickPick(problem.tags, {
		matchOnDetail: true,
		placeHolder: 'Multiple tags available, please select one',
		ignoreFocusOut: true,
	});
}

async function resolveCompanyForProblem(problem: IProblem): Promise<string | undefined> {
	if (problem.companies.length === 1) {
		return problem.companies[0];
	}
	return await vscode.window.showQuickPick(problem.companies, {
		matchOnDetail: true,
		placeHolder: 'Multiple tags available, please select one',
		ignoreFocusOut: true,
	});
}
