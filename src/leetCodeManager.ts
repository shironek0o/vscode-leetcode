import * as vscode from 'vscode';
import { globalState } from './globalState';
import { leetcodeClient } from './leetCodeClient';
import { queryUserData } from './request/query-user-data';
import { UserStatus } from './shared';
import { receiveBrowserCookie, supportsBrowserSync } from './utils/browserCookieSync';
import { handleError } from './utils/errorUtils';

class LeetCodeManager {
	private currentUser: string | undefined;
	private userStatus = UserStatus.SignedOut;
	private signingIn = false;

	private readonly _onStatusChanged = new vscode.EventEmitter<void>();
	public readonly onStatusChanged: vscode.Event<void> = this._onStatusChanged.event;

	public async getLoginStatus(): Promise<void> {
		try {
			const cookie = globalState.getCookie();
			if (!cookie) {
				throw new Error('No cookie found');
			}
			leetcodeClient.initialize();
			const userInfo = await leetcodeClient.getUserInfo();
			if (userInfo && userInfo.username) {
				this.currentUser = userInfo.username;
				this.userStatus = UserStatus.SignedIn;
			} else {
				throw new Error('Failed to get user info');
			}
		} catch (error) {
			handleError(error, 'check login status', { showDialog: false });
			this.currentUser = undefined;
			this.userStatus = UserStatus.SignedOut;
			await globalState.removeAll();
			leetcodeClient.signOut();
		} finally {
			this._onStatusChanged.fire();
		}
	}

	private async updateUserStatusWithCookie(cookie: string): Promise<void> {
		const data = await queryUserData(cookie);
		if (!data.isSignedIn || !data.username) {
			throw new Error('The LeetCode session is invalid or expired. Sign in again on leetcode.com.');
		}
		await globalState.setCookie(cookie);
		await globalState.setUserStatus(data);
		leetcodeClient.initialize();
		vscode.window.showInformationMessage(`Successfully logged in to leetcode: ${data.username}.`);
		this.currentUser = data.username;
		this.userStatus = UserStatus.SignedIn;
		this._onStatusChanged.fire();
	}

	public async signIn(): Promise<void> {
		if (!supportsBrowserSync()) {
			vscode.window.showWarningMessage(
				'Leetcode Browser Sync requires local VS Code on Windows or Linux and the Zen or Firefox add-on.',
			);
			return;
		}
		if (this.signingIn) {
			vscode.window.showInformationMessage('Already waiting for Leetcode Browser Sync.');
			return;
		}

		this.signingIn = true;
		try {
			const cookie = await vscode.window.withProgress(
				{
					location: vscode.ProgressLocation.Notification,
					title: 'Sign in on leetcode.com, then click “同步到 Leetcode” in Leetcode Browser Sync.',
					cancellable: true,
				},
				(_, token) => receiveBrowserCookie(token),
			);
			if (!cookie) return;
			await vscode.window.withProgress(
				{ location: vscode.ProgressLocation.Notification, title: 'Fetching user data...' },
				() => this.updateUserStatusWithCookie(cookie),
			);
		} catch (error) {
			await handleError(error, 'sign in with Leetcode Browser Sync');
		} finally {
			this.signingIn = false;
		}
	}

	public async signOut(): Promise<void> {
		try {
			vscode.window.showInformationMessage('Successfully signed out.');
			this.currentUser = undefined;
			this.userStatus = UserStatus.SignedOut;
			await globalState.removeAll();
			leetcodeClient.signOut();
			this._onStatusChanged.fire();
		} catch (error) {
			handleError(error, 'sign out', { showDialog: false });
		}
	}

	public getStatus(): UserStatus {
		return this.userStatus;
	}

	public getUser(): string | undefined {
		return this.currentUser;
	}
}

export const leetCodeManager: LeetCodeManager = new LeetCodeManager();
