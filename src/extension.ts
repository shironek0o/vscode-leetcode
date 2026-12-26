import * as vscode from 'vscode';
import { codeLensController } from './codelens/CodeLensController';
import * as cache from './commands/cache';
import { openContest } from './commands/contest';
import { switchDefaultLanguage } from './commands/language';
import * as plugin from './commands/plugin';
import * as session from './commands/session';
import { withAuth } from './commands/shared';
import * as show from './commands/show';
import { cleanSolution } from './commands/solution';
import * as star from './commands/star';
import * as submit from './commands/submit';
import * as test from './commands/test';
import { explorerNodeManager } from './explorer/explorerNodeManager';
import { LeetCodeNode } from './explorer/LeetCodeNode';
import { leetCodeTreeDataProvider } from './explorer/LeetCodeTreeDataProvider';
import { leetCodeTreeItemDecorationProvider } from './explorer/LeetCodeTreeItemDecorationProvider';
import { leetCodeChannel } from './leetCodeChannel';

import { globalState } from './globalState';
import { leetcodeClient } from './leetCodeClient';
import { leetCodeManager } from './leetCodeManager';
import { sessionManager } from './sessionManager';
import { UserStatus } from './shared';
import { leetCodeStatusBarController } from './statusbar/leetCodeStatusBarController';
import {
	refreshTopicTags,
	setProblemRatingMap,
	syncContests,
	syncLists,
	syncListsIfNeeded,
} from './utils/dataUtils';
import { handleBackgroundError, handleError } from './utils/errorUtils';
import { clearIntervals, repeatAction } from './utils/toolUtils';
import { leetCodePreviewProvider } from './webview/leetCodePreviewProvider';
import { leetCodeSubmissionProvider } from './webview/leetCodeSubmissionProvider';
import { markdownEngine } from './webview/markdownEngine';

let intervals: NodeJS.Timeout[] = [];
export let leetcodeTreeView: vscode.TreeView<LeetCodeNode> | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
	try {
		leetCodeManager.onStatusChanged(() => {
			leetCodeStatusBarController.updateStatusBar(
				leetCodeManager.getStatus(),
				leetCodeManager.getUser(),
			);
			leetCodeTreeDataProvider.refresh();

			const status = leetCodeManager.getStatus();
			if (status === UserStatus.SignedIn && intervals.length === 0) {
				startRecurringTasks();
				leetcodeClient
					.setTitleSlugQuestionNumberMapping()
					.catch((error) => handleBackgroundError(error, 'load question numbers'));
			} else if (status === UserStatus.SignedOut) {
				intervals = clearIntervals(intervals);
			}
		});

		leetCodeTreeDataProvider.initialize(context);
		await globalState.initialize(context);

		explorerNodeManager.setOnNewProblemsDetected(async () => {
			try {
				await refreshTopicTags();
				leetCodeTreeDataProvider.refresh();
			} catch (error) {
				handleBackgroundError(error, 'process new problems');
			}
		});

		sessionManager.onDidChangeSession(() => {
			leetCodeStatusBarController.updateStatusBar(
				leetCodeManager.getStatus(),
				leetCodeManager.getUser(),
			);
			leetCodeTreeDataProvider.refresh();
		});

		leetcodeTreeView = vscode.window.createTreeView('leetnotionExplorer', {
			treeDataProvider: leetCodeTreeDataProvider,
			showCollapseAll: true,
		});

		context.subscriptions.push(
			leetCodeStatusBarController,
			leetCodeChannel,
			leetCodePreviewProvider,
			leetCodeSubmissionProvider,

			markdownEngine,
			codeLensController,
			explorerNodeManager,
			vscode.window.registerFileDecorationProvider(leetCodeTreeItemDecorationProvider),
			leetcodeTreeView,
			vscode.commands.registerCommand(
				'leetnotion.deleteCache',
				withAuth(() => cache.deleteCache()),
			),
			vscode.commands.registerCommand(
				'leetnotion.refreshData',
				withAuth(() => cache.refreshData()),
			),
			vscode.commands.registerCommand('leetnotion.openContest', withAuth(openContest)),
			vscode.commands.registerCommand('leetnotion.setupBrowserSync', () =>
				plugin.setupBrowserSync(context),
			),
			vscode.commands.registerCommand('leetnotion.signin', () => leetCodeManager.signIn()),
			vscode.commands.registerCommand('leetnotion.signout', () => leetCodeManager.signOut()),
			vscode.commands.registerCommand(
				'leetnotion.previewProblem',
				withAuth((node: vscode.Uri) => show.previewProblem(node)),
			),
			vscode.commands.registerCommand(
				'leetnotion.showProblem',
				withAuth((node: LeetCodeNode) => show.showProblem(node)),
			),
			vscode.commands.registerCommand(
				'leetnotion.pickOne',
				withAuth(() => show.pickOne()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchProblem',
				withAuth(() => show.searchProblem()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchCompany',
				withAuth(() => show.searchCompany()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchTag',
				withAuth(() => show.searchTag()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchSheets',
				withAuth(() => show.searchSheets()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchContests',
				withAuth(() => show.searchContests()),
			),
			vscode.commands.registerCommand(
				'leetnotion.searchList',
				withAuth(() => show.searchLists()),
			),
			vscode.commands.registerCommand(
				'leetnotion.showSolution',
				withAuth((input?: LeetCodeNode | vscode.Uri) =>
					show.previewProblem(input, false, undefined, 'solutions'),
				),
			),
			vscode.commands.registerCommand(
				'leetnotion.showSubmissions',
				withAuth((input?: LeetCodeNode | vscode.Uri) =>
					show.previewProblem(input, false, undefined, 'submissions'),
				),
			),
			vscode.commands.registerCommand(
				'leetnotion.refreshExplorer',
				withAuth(() => {
					return leetCodeTreeDataProvider.refresh();
				}),
			),
			vscode.commands.registerCommand(
				'leetnotion.syncLists',
				withAuth(async () => {
					try {
						await vscode.window.withProgress(
							{
								location: vscode.ProgressLocation.Notification,
								title: 'Syncing LeetCode lists...',
							},
							async () => {
								await syncLists();
								await leetCodeTreeDataProvider.refresh();
							},
						);
					} catch (error) {
						await handleError(error, 'sync lists');
					}
				}),
			),
			vscode.commands.registerTextEditorCommand('leetnotion.cleanSolution', cleanSolution),
			vscode.commands.registerCommand('leetnotion.testSolution', withAuth(test.testSolution)),
			vscode.commands.registerCommand('leetnotion.submitSolution', withAuth(submit.submitSolution)),
			vscode.commands.registerCommand('leetnotion.switchDefaultLanguage', () =>
				switchDefaultLanguage(),
			),
			vscode.commands.registerCommand(
				'leetnotion.addFavorite',
				withAuth((node: LeetCodeNode) => star.addFavorite(node)),
			),
			vscode.commands.registerCommand(
				'leetnotion.removeFavorite',
				withAuth((node: LeetCodeNode) => star.removeFavorite(node)),
			),
			vscode.commands.registerCommand('leetnotion.problems.sort', () =>
				plugin.switchSortingStrategy(),
			),
			vscode.commands.registerCommand('leetnotion.clearAllData', async () => {
				try {
					await leetCodeManager.signOut();
					await globalState.clearAllExtensionData();
				} catch (error) {
					handleBackgroundError(error, 'clear all data');
				}
			}),
			vscode.commands.registerCommand('leetnotion.createSession', () => session.createSession()),
			vscode.commands.registerCommand('leetnotion.switchSession', () => session.switchSession()),
			vscode.commands.registerCommand('leetnotion.deleteSession', () => session.deleteSession()),
			{
				dispose: () => {
					intervals = clearIntervals(intervals);
				},
			},
		);

		// The welcome prompt must not hold up activation or contact LeetCode in unrelated windows.
		const hasAccount = !!globalState.getCookie() || !!globalState.getUserStatus()?.username;
		plugin
			.offerBrowserSync(context, hasAccount)
			.catch((error) => handleBackgroundError(error, 'offer Browser Sync'));

		if (globalState.getCookie()) {
			context.subscriptions.push(
				leetcodeTreeView.onDidChangeVisibility(({ visible }) => {
					if (visible) void leetCodeManager.getLoginStatus();
				}),
			);
			if (
				leetcodeTreeView.visible ||
				(await vscode.workspace.findFiles('[0-9]*.*.cpp', null, 1)).length
			) {
				await leetCodeManager.getLoginStatus();
			}
		}
	} catch (error) {
		await handleError(error, 'initialize extension');
	}
}

export function deactivate(): void {
	intervals = clearIntervals(intervals);
}

function startRecurringTasks() {
	intervals.push(
		repeatAction(
			async () => {
				try {
					await Promise.all([
						leetcodeClient.checkIn(),
						leetcodeClient.collectEasterEgg(),
						leetcodeClient.setDailyProblem(),
					]);
					leetCodeTreeDataProvider.refresh();
				} catch (error) {
					handleBackgroundError(error, '30-min interval tasks');
				}
			},
			1000 * 60 * 30,
		),
	);

	const twoHoursMs = 1000 * 60 * 60 * 2;
	intervals.push(
		repeatAction(async () => {
			try {
				await Promise.all([syncListsIfNeeded(twoHoursMs), setProblemRatingMap(), syncContests()]);
				leetCodeTreeDataProvider.refresh();
			} catch (error) {
				handleBackgroundError(error, '2-hour interval tasks');
			}
		}, twoHoursMs),
	);
}
