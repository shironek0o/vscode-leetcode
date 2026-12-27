import { JudgeResult, QuestionDetailQuestion } from '@leetnotion/leetcode-api';
import { escape } from 'he';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { commands, env, Uri, ViewColumn, window } from 'vscode';
import { openContestPage } from '../commands/contestPage';
import { readSolution } from '../commands/solution';
import { explorerNodeManager } from '../explorer/explorerNodeManager';
import { globalState } from '../globalState';
import { leetcodeClient } from '../leetCodeClient';
import { contestDifficulty, liveQuestion, officialContestUrl } from '../request/contest';
import {
	PageRequest,
	ProblemPages,
	ProblemTab,
	solutionAuthor,
	submissionResult,
} from '../request/problemPages';
import { Category, IProblem, ProblemState } from '../shared';
import { handleError } from '../utils/errorUtils';
import { getWorkspaceConfiguration } from '../utils/settingUtils';
import { showFileSelectDialog } from '../utils/uiUtils';
import { ILeetCodeWebviewOption, LeetCodeWebview } from './LeetCodeWebview';
import { leetCodeSubmissionProvider } from './leetCodeSubmissionProvider';
import { markdownEngine } from './markdownEngine';
import { exampleInputs, testResult } from './testCases';

interface PreviewOptions {
	sideMode: boolean;
	filePath?: string;
	run?: boolean;
	testsOnly?: boolean;
	page?: ProblemTab;
}

const statementLanguageKey = 'leetcode-statement-language';

class LeetCodePreviewProvider extends LeetCodeWebview {
	protected readonly viewType = 'leetnotion.preview';
	protected readonly enableCommandUris = false;
	private node!: IProblem;
	private question!: QuestionDetailQuestion;
	private options: PreviewOptions = { sideMode: false };
	private viewId = '';
	private ready = false;
	private running = false;
	private submitting = false;
	private pages!: ProblemPages;
	private lastSubmission?: { result: JudgeResult; code: string };
	private lastRun?: { result: JudgeResult; input: string; code: string };

	public isSideMode(): boolean {
		return !!this.panel && this.options.sideMode;
	}

	private matches(node: IProblem): boolean {
		return (
			this.node?.slug === node.slug &&
			this.node.contest?.slug === node.contest?.slug &&
			this.node.contest?.live === node.contest?.live
		);
	}

	public async getQuestion(node: IProblem): Promise<QuestionDetailQuestion> {
		if (this.panel && this.matches(node)) return this.question;
		if (node.contest?.live)
			return liveQuestion(leetcodeClient.leetcode, node.contest, node.slug, node.questionId);
		const { question } = await leetcodeClient.leetcode.getQuestionDetailsByTitleSlug(node.slug);
		if (!question.exampleTestcaseList?.length && question.enableRunCode) {
			try {
				const { sampleTestCase, exampleTestcases } = await leetcodeClient.leetcode.problem(
					node.slug,
				);
				const input = exampleTestcases || sampleTestCase;
				if (input) {
					const lines = input.trim().split(/\r?\n/);
					const size = sampleTestCase?.trim().split(/\r?\n/).length || lines.length;
					const examples: string[] = [];
					for (let i = 0; i < lines.length; i += size) {
						examples.push(lines.slice(i, i + size).join('\n'));
					}
					return { ...question, exampleTestcaseList: examples };
				}
			} catch (error) {
				await handleError(error, 'load sample testcases', { showDialog: false });
			}
		}
		return question;
	}

	public show(question: QuestionDetailQuestion, node: IProblem, options: PreviewOptions): void {
		if (node.contest?.live) options.page = 'description';
		const reuse = this.matches(node) && !!this.options.testsOnly === !!options.testsOnly;
		this.question = question;
		this.node = node;
		if (this.panel && reuse && this.options.filePath === options.filePath) {
			this.options = options;
			const { title, viewColumn, preserveFocus } = this.getWebviewOption();
			this.panel.title = title;
			this.panel.reveal(viewColumn, preserveFocus);
			if (this.ready && options.run) this.startRun();
			if (this.ready && options.page) {
				this.panel.webview.postMessage({
					command: 'navigate',
					viewId: this.viewId,
					page: options.page,
				});
			}
			return;
		}
		this.options = options;
		this.showWebviewInternal();
	}

	private startRun(): void {
		this.options.run = false;
		this.panel?.webview.postMessage({ command: 'run', viewId: this.viewId });
	}

	protected getWebviewOption(): ILeetCodeWebviewOption {
		const { sideMode, testsOnly } = this.options;
		return {
			title: testsOnly ? 'Test Cases' : sideMode ? this.node.name : `${this.node.name}: Preview`,
			viewColumn: sideMode ? ViewColumn.Two : ViewColumn.One,
			preserveFocus: sideMode,
		};
	}

	protected getWebviewContent(): string {
		const webview = this.panel!.webview;
		const resource = (path: string) =>
			webview.asWebviewUri(Uri.joinPath(globalState.getExtensionUri(), 'public', path));
		const { question, node } = this;
		const { filePath, testsOnly } = this.options;
		const tab = (page: ProblemTab, title: string, path: string) =>
			`<button data-page="${page}" title="${title}" aria-label="${title}">${icon(path)}<span>${title}</span></button>`;
		this.pages = new ProblemPages(node.slug);
		this.lastSubmission = undefined;
		this.ready = false;
		this.running = false;
		this.submitting = false;
		this.lastRun = undefined;
		this.viewId = randomUUID();
		const data = {
			viewId: this.viewId,
			slug: node.slug,
			page: this.options.page,
			live: node.contest?.live,
			endTime: node.contest?.live ? node.contest.startTime + node.contest.duration : undefined,
			contestSlug: node.contest?.slug,
			canRun: question.enableRunCode,
			canSubmit: question.enableSubmit,
			language: getWorkspaceConfiguration().get<string>('defaultLanguage'),
			statementLanguage: globalState.get(statementLanguageKey),
			languages:
				question.codeSnippets?.map(({ langSlug, lang }) => ({ id: langSlug, name: lang })) ?? [],
			...exampleInputs(question),
		};
		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; script-src ${webview.cspSource} 'nonce-${this.viewId}'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource};">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	${markdownEngine.getStyles(webview)}
	<link rel="stylesheet" href="${resource('styles/problem.css')}">
	${markdownEngine.getKatexScripts(webview)}
</head>
<body data-problem="${escape(JSON.stringify(data))}" class="${testsOnly ? 'tests-only' : ''}">
	${
		testsOnly
			? `<header><strong>${escape(node.name)}</strong></header>`
			: `
    ${node.contest ? contestBar(node, question) : ''}
	<header${node.contest?.live ? ' class="live-pages"' : ''}>
		<div class="pages" role="group" aria-label="Problem pages">
			${tab('description', 'Description', 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3')}
			${
				node.contest?.live
					? '<button data-page="submission" hidden>Latest result</button>'
					: `${tab('editorial', 'Editorial', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14')}
			${tab('solutions', 'Solutions', 'M9 3h6 M10 3v7L4 20q0 1 2 1h12q2 0 2-1l-6-10V3 M8 14h8')}
			${tab('submissions', 'Submissions', 'M3 5v5h5 M3 10a9 9 0 1 1 2 8 M12 7v5l3 2')}`
			}
		</div>
		${filePath ? '' : '<button id="solve" class="primary">Code Now</button>'}
	</header>
	<main tabindex="0" aria-label="Problem">
		<article id="description">${renderDescription(question, node)}</article>
		<article id="reader" hidden></article>
	</main>
	<div id="divider" role="separator" tabindex="0" aria-label="Resize testcase panel" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="80"></div>`
	}
	<section id="console" aria-label="Test console">
		<nav aria-label="Test console">
			<div id="tabs" role="tablist" aria-label="Tests">
				<button id="testcase" role="tab" aria-controls="inputs">${icon('M20 11v9H4V4h12 M9 10l4 4 8-10')}Testcase</button>
				<button id="result" role="tab" aria-controls="outputs">${icon('M4 6l6 6-6 6 M12 18h8')}Test Result</button>
			</div>
			${
				filePath
					? `<div class="actions">
				<button id="run" title="Run ${escape(basename(filePath))} (Ctrl/⌘ + Enter)" aria-label="Run">${icon('M6 4l13 8-13 8z')}<span>Run</span></button>
				<button id="submit" title="Submit ${escape(basename(filePath))} to LeetCode" aria-label="Submit">${icon('M6 17a4.5 4.5 0 0 1-1-9A7 7 0 0 1 18.5 9a4 4 0 0 1-.5 8 M12 21V10 M8 14l4-4 4 4')}<span>Submit</span></button>
			</div>`
					: ''
			}
			${testsOnly ? '' : `<button id="toggle" aria-controls="content">${icon('M6 9l6 6 6-6')}</button>`}
		</nav>
		<div id="content">
			<div id="inputs" role="tabpanel" aria-labelledby="testcase">
				<div id="cases"></div>
				<div id="fields"></div>
				<label id="raw" hidden>One value per line, in parameter order
					<textarea id="source" spellcheck="false" rows="6"></textarea>
				</label>
				<div id="warning" role="alert"></div>
				<footer>
					<button id="mode">${icon('M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16')}<span>Source</span></button>
					<button id="import" title="Load cases from a text file">${icon('M6 17a4.5 4.5 0 0 1-1-9A7 7 0 0 1 18.5 9a4 4 0 0 1-.5 8 M12 21V10 M8 14l4-4 4 4')}Import</button>
					<button id="reset" title="Restore the example testcases">${icon('M3 4v6h6 M4 10a8 8 0 1 1 1 8')}Reset</button>
				</footer>
			</div>
			<div id="outputs" role="tabpanel" aria-labelledby="result" hidden>
				<div id="status" role="status"></div>
				<div id="result-cases"></div>
				<div id="details"></div>
			</div>
		</div>
	</section>
	<script nonce="${this.viewId}">${markdownEngine.getKatexRenderScript()}</script>
	<script type="module" src="${resource('scripts/problem.js')}"></script>
</body>
</html>`;
	}

	protected async onDidReceiveMessage(message: {
		command: string;
		viewId: string;
		value: string;
		request?: PageRequest;
	}): Promise<void> {
		const { command, value, viewId } = message;
		if (viewId !== this.viewId || !this.panel) return;
		const { filePath } = this.options;
		if (
			this.node.contest?.live &&
			['tag', 'company', 'contest', 'question', 'page', 'submissionReport', 'fullResult'].includes(
				command,
			)
		)
			return;
		switch (command) {
			case 'ready':
				this.ready = true;
				if (this.options.run) this.startRun();
				if (this.lastSubmission) this.postSubmission();
				break;
			case 'contestQuestion': {
				const event = this.node.contest;
				if (
					event &&
					!this.running &&
					!this.submitting &&
					event.questions.some((q) => q.slug === value)
				) {
					await commands.executeCommand('leetnotion.openContest', event, value);
				}
				break;
			}
			case 'chooseContest':
				if (this.node.contest) await commands.executeCommand('leetnotion.openContest');
				break;
			case 'contestPage':
				if (this.node.contest && !this.running && !this.submitting) {
					try {
						await openContestPage(officialContestUrl(this.node.contest, this.node));
					} catch (error) {
						await handleError(error, 'open the official contest page');
					}
				}
				break;
			case 'page':
				if (message.request && !this.options.testsOnly) await this.loadPage(message.request);
				break;
			case 'statementLanguage':
				if (
					!this.node.contest?.live &&
					!this.options.testsOnly &&
					(value === 'en' || value === 'zh-TW')
				)
					await globalState.update(statementLanguageKey, value);
				break;
			case 'submit':
				if (
					!filePath ||
					this.submitting ||
					this.running ||
					(this.node.contest?.live && this.question.enableSubmit === false)
				)
					return;
				this.submitting = true;
				try {
					await commands.executeCommand(
						'leetnotion.submitSolution',
						Uri.file(filePath),
						this.node.slug,
					);
				} finally {
					if (viewId === this.viewId) this.submitting = false;
					this.panel?.webview.postMessage({ command: 'submitDone', viewId });
				}
				break;
			case 'submissionReport':
				if (this.lastSubmission) {
					const { result, code } = this.lastSubmission;
					leetCodeSubmissionProvider.show(
						result,
						false,
						undefined,
						code,
						this.node.slug,
						this.node.name,
					);
				}
				break;
			case 'copy':
				if (typeof value === 'string') await env.clipboard.writeText(value);
				break;
			case 'solve':
				await commands.executeCommand('leetnotion.showProblem', this.node);
				break;
			case 'tag':
				explorerNodeManager.revealNode(`${Category.Tag}#${value}`);
				break;
			case 'company':
				explorerNodeManager.revealNode(`${Category.Company}#${value}`);
				break;
			case 'contest':
				explorerNodeManager.revealNode(`${Category.Contests}#${value}`);
				break;
			case 'question': {
				const id = globalState.getTitleSlugQuestionNumberMapping()?.[value];
				const node = id && explorerNodeManager.getNodeById(id);
				if (node) {
					await commands.executeCommand('leetnotion.previewProblem', node);
					explorerNodeManager.revealNode(id);
				}
				break;
			}
			case 'import': {
				try {
					const [file] = (await showFileSelectDialog(filePath)) || [];
					if (!file) return;
					const input = (await readFile(file.fsPath, 'utf8')).trim();
					if (!input) {
						window.showErrorMessage('The selected test file must not be empty.');
						return;
					}
					this.panel?.webview.postMessage({ command: 'import', viewId, input });
				} catch (error) {
					await handleError(error, 'import test cases');
				}
				break;
			}
			case 'test':
				if (
					filePath &&
					!this.running &&
					!this.submitting &&
					typeof value === 'string' &&
					value.trim()
				) {
					await this.runTests(filePath, value);
				}
				break;
			case 'fullResult':
				if (this.lastRun) {
					const { result, input, code } = this.lastRun;
					leetCodeSubmissionProvider.show(
						result,
						true,
						input,
						code,
						this.node.slug,
						this.node.name,
					);
				}
				break;
		}
	}

	public async showSubmission(
		filePath: string,
		node: IProblem,
		result: JudgeResult,
		code: string,
	): Promise<boolean> {
		// Submitting from the editor can finish with no problem tab open. Keep the
		// standalone report as a fallback if the question is unavailable.
		if (!this.panel && result.ok && !node.contest?.live) {
			const question = await this.getQuestion(node).catch(() => undefined);
			if (question && !this.panel) this.show(question, node, { sideMode: true, filePath });
		}
		if (
			!this.panel ||
			this.options.testsOnly ||
			(this.options.filePath && this.options.filePath !== filePath) ||
			!this.matches(node)
		)
			return false;
		this.lastSubmission = { result, code };
		this.panel.reveal(this.getWebviewOption().viewColumn, true);
		if (this.ready) this.postSubmission();
		return true;
	}

	private postSubmission(): void {
		const { result, code } = this.lastSubmission!;
		this.panel?.webview.postMessage({
			command: 'submitted',
			viewId: this.viewId,
			detail: highlightedSubmission(submissionResult(result, code)),
		});
	}

	private async loadPage(request: PageRequest): Promise<void> {
		const viewId = this.viewId;
		const response = { command: 'page', viewId, requestId: request.requestId };
		const china =
			request.source === 'cn' && (request.page === 'solution' || request.page === 'solutions');
		const requiresSession = request.page !== 'translation';
		try {
			if (requiresSession && !leetcodeClient.isSignedIn)
				throw new Error('Sign in to LeetCode to continue.');
			const page = await this.pages.load(
				leetcodeClient.leetcode,
				request,
				this.lastSubmission?.result,
			);
			if (this.viewId !== viewId) return;
			if (requiresSession && !leetcodeClient.isSignedIn)
				throw new Error('Sign in to LeetCode to continue.');
			if ('article' in page) {
				const article = page.article;
				this.panel?.webview.postMessage({
					...response,
					article: article && {
						title: article.title,
						...solutionAuthor(article.author),
						locked: article.canSee === false,
						html:
							article.canSee !== false && article.content
								? markdownEngine.renderArticle(
										article.content,
										china ? 'https://leetcode.cn' : 'https://leetcode.com',
									)
								: '',
					},
				});
			} else if ('detail' in page) {
				this.panel?.webview.postMessage({
					...response,
					detail: highlightedSubmission(page.detail),
				});
			} else {
				this.panel?.webview.postMessage({ ...response, ...page });
			}
		} catch (error) {
			await handleError(error, 'load ' + request.page, { showDialog: false });
			this.panel?.webview.postMessage({
				...response,
				error: china
					? 'Could not load this page from leetcode.cn. Retry or switch to LeetCode.com in Solutions.'
					: 'Could not load this page. Check your connection and sign-in, then retry.',
			});
		}
	}

	private async runTests(filePath: string, input: string): Promise<void> {
		const viewId = this.viewId;
		this.running = true;
		try {
			const { node, lang, code } = await readSolution(filePath);
			if (viewId !== this.viewId) return;
			if (!this.matches(node)) throw new Error('Reopen the solution for this problem.');
			if (node.contest?.live && this.question.enableRunCode === false)
				throw new Error('Run is disabled for this contest problem.');
			const result = testResult(
				await leetcodeClient.testCode(node.slug, lang, node.questionId, code, input, node.contest),
			);
			if (viewId !== this.viewId) return;
			this.lastRun = { result, input, code };
			this.panel?.webview.postMessage({ command: 'result', viewId, result });
		} catch (error) {
			await handleError(error, 'test the solution', { showDialog: false });
			this.panel?.webview.postMessage({
				command: 'error',
				viewId,
				message:
					error instanceof Error
						? error.message
						: 'Could not run the solution. See Leetcode output for details.',
			});
		} finally {
			if (viewId === this.viewId) this.running = false;
		}
	}
}

function icon(path: string): string {
	return `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>`;
}

function highlightedSubmission(detail: { lang: string; code?: string }) {
	return {
		...detail,
		highlighted: detail.code ? markdownEngine.highlightCode(detail.code, detail.lang) : undefined,
	};
}

function contestBar(node: IProblem, question: QuestionDetailQuestion): string {
	const event = node.contest!;
	const questions = event.questions
		.map((q, i) => {
			const active = q.slug === node.slug;
			const level =
				(active && contestDifficulty(question.difficulty)) || contestDifficulty(q.difficulty);
			const label = escape(
				[q.title, level, q.credit ? `${q.credit} pts` : ''].filter(Boolean).join(' · '),
			);
			const dot = level ? `<span aria-hidden="true" class="contest-dot ${level}"></span>` : '';
			return `<button data-command="contestQuestion" data-value="${escape(q.slug)}" title="${label}" aria-label="Q${i + 1} ${label}" aria-pressed="${active}">${dot}Q${i + 1}</button>`;
		})
		.join('');
	return `<div class="contest-bar">
        <button id="choose-contest" data-command="chooseContest" title="Choose a contest">
            ${icon('M7 3h10v5a5 5 0 0 1-10 0z M7 5H3v2a4 4 0 0 0 5 4 M17 5h4v2a4 4 0 0 1-5 4 M12 13v6 M7 21h10 M9 19h6')}
            <span>${escape(event.title)}</span>
        </button>
        <strong class="contest-mode">${event.live ? 'Live' : 'Practice'}</strong>
        ${event.live ? '<time id="countdown" aria-label="Time remaining"></time>' : ''}
        <div class="contest-questions" role="group" aria-label="Contest problems">${questions}</div>
    </div>`;
}

function renderDescription(q: QuestionDetailQuestion, node: IProblem) {
	const official = node.contest
		? `<button id="contest-page" data-command="contestPage">
			${icon('M14 3h7v7 M21 3L10 14 M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5')}
			<span>Rankings &amp; Replay</span>
		</button>`
		: '';
	if (node.contest?.live) {
		const slot = node.contest.questions.find((p) => p.slug === node.slug);
		const level = contestDifficulty(q.difficulty) ?? contestDifficulty(slot?.difficulty);
		return `<div class="title-row"><h1>${escape(node.problemIndex || '')}. ${escape(q.title)}</h1></div>
			<div class="metadata">
				${level ? `<span class="difficulty ${level}">${level}</span>` : ''}
				${slot?.credit ? `<span class="contest-credit">${escape(String(slot.credit))} pts</span>` : ''}
				${official}
			</div>
			<div id="statement">${q.content}</div>`;
	}
	const button = (command: string, value: string, label = escape(value)) =>
		`<button data-command="${command}" data-value="${escape(value)}">${label}</button>`;
	const details = (title: string, body: string) =>
		body ? `<details><summary>${title}</summary><div>${body}</div></details>` : '';
	const links = (
		questions:
			QuestionDetailQuestion['similarQuestionList'] | QuestionDetailQuestion['nextChallenges'],
	) =>
		(questions || [])
			.map((q) =>
				button(
					'question',
					q.titleSlug,
					`<span>${escape(q.title)}</span><span class="${escape(q.difficulty)}">${escape(q.difficulty)}</span>`,
				),
			)
			.join('');
	const tags = (node.tags || []).map((tag) => button('tag', tag)).join('');
	const companies = (node.companies || []).map((company) => button('company', company)).join('');
	const hints = (q.hints || []).map((hint, index) => details(`Hint ${index + 1}`, hint)).join('');
	let rate = node.passRate;
	try {
		rate = JSON.parse(q.stats)?.acRate || rate;
	} catch {
		// The explorer also provides a rate when statistics are unavailable.
	}
	const difficulty = escape(q.difficulty);
	const rating =
		node.rating ?? globalState.getProblemRatingMap()?.[q.questionFrontendId]?.Rating ?? 0;
	const ratingBadge =
		Number.isSafeInteger(rating) && rating > 0
			? `<span class="rating ${difficulty}" title="Problem rating" aria-label="Rating ${rating}">${rating}</span>`
			: '';
	const contest = node.contestName ? button('contest', node.contestName) : '';
	return `
		<div class="title-row">
			<h1>${escape(q.questionFrontendId)}. <span id="problem-title">${escape(q.title)}</span></h1>
			${node.state === ProblemState.AC ? `<span class="solved">Solved${icon('M21 12a9 9 0 1 1-9-9q2 0 3 .5 M8 11l4 4 9-10')}</span>` : ''}
			<button id="statement-language" type="button" aria-controls="statement" title="切換至繁體中文（力扣中國站）">
				${icon('M2 5h12 M8 3v2 M12 5c-1 6-5 10-10 12 M5 9c2 3 4 5 7 6 M13 21l4.5-11 4.5 11 M14.5 18h6')}
				<span>繁中</span>
			</button>
		</div>
		<div class="metadata">
			<span class="difficulty-group">
				<span class="difficulty ${difficulty}">${difficulty}</span>
				${ratingBadge}
			</span>
			${tags ? button('topics', 'Topics', icon('M3 3h9l9 9-9 9-9-9z M8 8h.1') + 'Topics') : ''}
			${companies ? button('companies', 'Companies', icon('M3 21V4h12v17 M15 10h6v11H2 M7 8h.1 M11 8h.1 M7 12h.1 M11 12h.1 M7 16h.1 M11 16h.1') + 'Companies') : ''}
			${hints ? button('hint', 'Hint', icon('M9 20h6 M9 16c0-3-4-3-4-8a7 7 0 0 1 14 0c0 5-4 5-4 8z') + 'Hint') : ''}
			${official}
		</div>
		<div id="statement-notice" role="status"></div>
		<div id="statement" lang="en">${q.content || '<p>Problem description unavailable.</p>'}</div>
		<div class="stats">
			${rate ? `<span>Acceptance <b>${escape(rate)}</b></span>` : ''}
			<span>${escape(q.categoryTitle || '')}</span>
			<span>${q.likes || 0} likes · ${q.dislikes || 0} dislikes</span>
			${contest} ${escape(node.problemIndex || '')}
		</div>
		<div id="topics">${details('Topics', tags)}</div>
		<div id="companies">${details('Companies', companies)}</div>
		<div id="hint">${hints}</div>
		${details('Similar Questions', links(q.similarQuestionList))}
		${details('Next Challenges', links(q.nextChallenges))}`;
}

export const leetCodePreviewProvider = new LeetCodePreviewProvider();
