import * as vscode from 'vscode';
import { leetCodeTreeDataProvider } from '../explorer/LeetCodeTreeDataProvider';
import { leetCodeTreeItemDecorationProvider } from '../explorer/LeetCodeTreeItemDecorationProvider';
import { globalState } from '../globalState';
import { leetCodeChannel } from '../leetCodeChannel';
import { leetcodeClient } from '../leetCodeClient';
import { ContestError, officialContestUrl, verifyLiveProblem } from '../request/contest';
import { sessionManager } from '../sessionManager';
import { ProblemState } from '../shared';
import { handleError } from '../utils/errorUtils';
import { getActiveFilePath } from '../utils/workspaceUtils';
import { leetCodePreviewProvider } from '../webview/leetCodePreviewProvider';
import { leetCodeSubmissionProvider } from '../webview/leetCodeSubmissionProvider';
import { openContestPage } from './contestPage';
import { readSolution } from './solution';

const submitting = new Set<string>();

export async function submitSolution(uri?: vscode.Uri, expectedSlug?: string): Promise<void> {
	const filePath = uri?.fsPath ?? (await getActiveFilePath());
	if (!filePath || submitting.has(filePath)) {
		return;
	}

	submitting.add(filePath);
	try {
		const { node, lang, code } = await readSolution(filePath);
		const { slug, questionId, id: nodeId } = node;
		if (expectedSlug && slug !== expectedSlug) {
			throw new Error('This file belongs to another problem. Reopen the matching solution.');
		}

		if (node.contest?.live) {
			verifyLiveProblem(node.contest, slug, questionId);
			const problem = await leetCodePreviewProvider.getQuestion(node);
			if (problem.enableSubmit === false)
				throw new ContestError('Submission is disabled for this contest problem.');
			const language = problem.codeSnippets?.find((s) => s.langSlug === lang)?.lang || lang;
			const copy = 'Copy & Open Editor';
			const direct = 'Submit Directly';
			const answer = await vscode.window.showWarningMessage(
				`Submit ${node.problemIndex} · ${node.name} to ${node.contest.title}?`,
				{
					modal: true,
					detail:
						`${copy} replaces your clipboard with your ${language} solution. On LeetCode, check your account and language, select all in the editor, paste and submit.\n\n` +
						`${direct} (experimental) sends your code now without a paste. Code Replay may be empty.\n\n` +
						'A wrong answer may incur a time penalty. Official standings determine your score.',
				},
				copy,
				direct,
			);
			if (answer !== copy && answer !== direct) return;
			verifyLiveProblem(node.contest, slug, questionId);
			if (answer === copy) {
				const url = officialContestUrl(node.contest, node);
				try {
					await vscode.env.clipboard.writeText(code);
				} catch {
					vscode.window.showErrorMessage(
						'Could not copy the solution to the clipboard. Nothing was submitted.',
					);
					return;
				}
				const opened = await openContestPage(url);
				// A notification pauses the integrated browser and blocks pasting.
				vscode.window.setStatusBarMessage(
					opened
						? `$(clippy) ${language} copied. Select all, paste, review and submit on LeetCode.`
						: `$(clippy) ${language} copied. Editor did not open. Nothing was submitted.`,
					15000,
				);
				return;
			}
		}

		leetCodeChannel.appendLine(`[Submit] file: ${filePath}`);
		leetCodeChannel.appendLine(`[Submit] slug: ${slug}, lang: ${lang}, questionId: ${questionId}`);

		const result = await vscode.window.withProgress(
			{ location: vscode.ProgressLocation.Notification, title: 'Submitting to LeetCode...' },
			() => leetcodeClient.submitCode(slug, lang, questionId, code, node.contest),
		);

		if (!(await leetCodePreviewProvider.showSubmission(filePath, node, result, code))) {
			if (node.contest?.live) {
				vscode.window.showInformationMessage(
					`${node.contest.title} · ${node.problemIndex}: ${result.state} (#${result.submission_id})`,
				);
			} else {
				leetCodeSubmissionProvider.show(result, false, undefined, code, slug, node.name);
			}
		}
		if (node.contest?.live) return;
		if (result.ok && nodeId === globalState.getDailyProblem()) {
			await globalState.markDailyChallengeCompleted();
			leetCodeTreeItemDecorationProvider.refresh();
		}

		// Update session-local status
		if (!sessionManager.isDefaultSession()) {
			await sessionManager.updateProblemStatus(
				nodeId,
				result.ok ? ProblemState.AC : ProblemState.NotAC,
			);
		}
	} catch (error) {
		await handleError(error, 'submit the solution');
		return;
	} finally {
		submitting.delete(filePath);
	}

	leetCodeTreeDataProvider.refresh();
}
