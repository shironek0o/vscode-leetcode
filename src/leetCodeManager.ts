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
	private restoring?: Promise<void>;

	private readonly _onStatusChanged = new vscode.EventEmitter<void>();
	public readonly onStatusChanged: vscode.Event<void> = this._onStatusChanged.event;

	// A command and the Problems view can request the saved session at the same time.
	public async getLoginStatus(): Promise<void> {
		const cookie = globalState.getCookie();
		if (!cookie || this.currentUser || this.signingIn) return;
		this.restoring ??= this.restoreSession(cookie).finally(() => {
			this.restoring = undefined;
		});
		return this.restoring;
	}

	private async restoreSession(cookie: string): Promise<void> {
		try {
			const data = await queryUserData(cookie);
			if (this.signingIn || cookie !== globalState.getCookie()) return;
			if (data?.isSignedIn === false) {
				await globalState.removeAll();
				return;
			}
			if (!data?.isSignedIn || !data.username) return;
			leetcodeClient.initialize();
			this.currentUser = data.username;
			this.userStatus = UserStatus.SignedIn;
			this._onStatusChanged.fire();
		} catch (error) {
			// A connection failure does not invalidate the saved session.
			await handleError(error, 'check login status', { showDialog: false });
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

	public get isSigningIn(): boolean {
		return this.signingIn;
	}

	public async signIn(): Promise<void> {
		if (!supportsBrowserSync()) {
			vscode.window.showWarningMessage(
				'Leetcode Browser Sync requires local VS Code on Windows or Linux and the Chrome, Edge, Zen or Firefox extension.',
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
