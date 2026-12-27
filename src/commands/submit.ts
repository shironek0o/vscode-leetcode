import * as vscode from 'vscode';
import { leetCodeTreeDataProvider } from '../explorer/LeetCodeTreeDataProvider';
import { leetCodeTreeItemDecorationProvider } from '../explorer/LeetCodeTreeItemDecorationProvider';
import { globalState } from '../globalState';
import { leetCodeChannel } from '../leetCodeChannel';
import { leetcodeClient } from '../leetCodeClient';
import { ContestError, verifyLiveProblem } from '../request/contest';
import { sessionManager } from '../sessionManager';
import { ProblemState } from '../shared';
import { handleError } from '../utils/errorUtils';
import { getActiveFilePath } from '../utils/workspaceUtils';
import { leetCodePreviewProvider } from '../webview/leetCodePreviewProvider';
import { leetCodeSubmissionProvider } from '../webview/leetCodeSubmissionProvider';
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
			const confirm = 'Submit to contest';
			const answer = await vscode.window.showWarningMessage(
				`Submit ${node.problemIndex} · ${node.name} to ${node.contest.title}?`,
				{
					modal: true,
					detail:
						'Live submission (experimental). A wrong answer may incur a time penalty. The official standings determine your score. Code Replay will not include edits made in your local file.',
				},
				confirm,
			);
			if (answer !== confirm) return;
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
