import * as vscode from 'vscode';
import { globalState } from '../globalState';
import { leetCodeManager } from '../leetCodeManager';
import { promptForSignIn } from '../utils/uiUtils';

/** Restore a saved session before running a command that requires a signed-in user. */
export function withAuth<T extends (...args: any[]) => any>(
	handler: T,
): (...args: Parameters<T>) => Promise<void> {
	return async (...args: Parameters<T>): Promise<void> => {
		await leetCodeManager.getLoginStatus();
		if (!leetCodeManager.getUser()) {
			if (leetCodeManager.isSigningIn) {
				vscode.window.showInformationMessage('Waiting for Leetcode Browser Sync.');
			} else if (globalState.getCookie()) {
				vscode.window.showWarningMessage(
					'Could not verify your saved LeetCode session. Check your connection and try again.',
				);
			} else {
				promptForSignIn();
			}
			return;
		}
		await handler(...args);
	};
}
