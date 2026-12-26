import { ensureDir, pathExists, writeFile } from 'fs-extra';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { leetCodeTreeDataProvider } from '../explorer/LeetCodeTreeDataProvider';
import { IQuickItemEx, SortingStrategy } from '../shared';
import { supportsBrowserSync } from '../utils/browserCookieSync';
import { installBrowserSync, MissingPythonError, SyncBrowser } from '../utils/browserSyncSetup';
import { handleError } from '../utils/errorUtils';

const SORT_ORDER: SortingStrategy[] = [
	SortingStrategy.None,
	SortingStrategy.AcceptanceRateAsc,
	SortingStrategy.AcceptanceRateDesc,
];

export async function switchSortingStrategy(): Promise<void> {
	const currentStrategy: SortingStrategy = getSortingStrategy();
	const picks: Array<IQuickItemEx<string>> = [];
	picks.push(
		...SORT_ORDER.map((s: SortingStrategy) => {
			return {
				label: `${currentStrategy === s ? '$(check)' : '    '} ${s}`,
				value: s,
			};
		}),
	);

	const choice: IQuickItemEx<string> | undefined = await vscode.window.showQuickPick(picks);
	if (!choice || choice.value === currentStrategy) {
		return;
	}

	const leetCodeConfig: vscode.WorkspaceConfiguration =
		vscode.workspace.getConfiguration('leetnotion');
	await leetCodeConfig.update('problems.sortStrategy', choice.value, true);
	await leetCodeTreeDataProvider.refresh();
}

export function getSortingStrategy(): SortingStrategy {
	const leetCodeConfig: vscode.WorkspaceConfiguration =
		vscode.workspace.getConfiguration('leetnotion');
	return leetCodeConfig.get<SortingStrategy>('problems.sortStrategy', SortingStrategy.None);
}

const SYNC_BROWSERS: Array<IQuickItemEx<SyncBrowser>> = [
	{ label: 'Google Chrome', value: 'chrome' },
	{ label: 'Microsoft Edge', value: 'edge' },
	{ label: 'Zen or Firefox', value: 'firefox' },
];

let settingUpBrowserSync = false;

export async function setupBrowserSync(context: vscode.ExtensionContext): Promise<void> {
	if (!supportsBrowserSync()) {
		vscode.window.showWarningMessage(
			'Open a local VS Code window on Windows or Linux to set up Browser Sync.',
		);
		return;
	}
	if (settingUpBrowserSync) {
		vscode.window.showInformationMessage('Browser Sync setup is already in progress.');
		return;
	}

	settingUpBrowserSync = true;
	let signIn = false;
	try {
		signIn = await runBrowserSyncSetup(context);
	} catch (error) {
		if (error instanceof MissingPythonError) {
			vscode.window.showErrorMessage(error.message);
		} else {
			await handleError(error, 'set up Browser Sync');
		}
	} finally {
		settingUpBrowserSync = false;
	}
	if (signIn) await vscode.commands.executeCommand('leetnotion.signin');
}

/** Returns whether the user chose to sign in after setup. */
async function runBrowserSyncSetup(context: vscode.ExtensionContext): Promise<boolean> {
	const browser = await vscode.window.showQuickPick(SYNC_BROWSERS, {
		title: 'Set Up Leetcode Browser Sync',
		placeHolder: 'Choose a browser to register the local helper and copy the extension path',
	});
	if (!browser) return false;

	const addonPath = await installBrowserSync(
		context.extensionUri.fsPath,
		context.globalStorageUri.fsPath,
		browser.value,
	);
	await vscode.env.clipboard.writeText(addonPath);

	const choice = await vscode.window.showInformationMessage<vscode.MessageItem>(
		`Add Leetcode Browser Sync to ${browser.label}`,
		{ modal: true, detail: browserSyncSteps(browser) },
		{ title: 'Sign In' },
		{ title: 'Later', isCloseAffordance: true },
	);
	return choice?.title === 'Sign In';
}

function browserSyncSteps({ label, value }: IQuickItemEx<SyncBrowser>): string {
	const linux = process.platform === 'linux';
	if (value === 'firefox') {
		return [
			'The path to the add-on’s manifest.json file is on your clipboard.\n',
			`1. Open about:debugging#/runtime/this-firefox in ${label}.`,
			'2. Click “Load Temporary Add-on...”.',
			linux
				? '3. Press Ctrl+L, paste the file path and press Enter.'
				: '3. Paste the path into File name and press Enter.',
			'4. Click Sign In below.\n',
			'If Zen hides the Extensions button, hover over the address, click the sliders icon on the right and select the orange Browser Sync icon.\n',
			'The browser removes temporary add-ons when it restarts. Run this setup again the next time you need to sync.',
		].join('\n');
	}
	return [
		'The path to the extension folder is on your clipboard.\n',
		`1. Open ${value}://extensions in ${label}.`,
		'2. Turn on Developer mode and click “Load unpacked”.',
		linux
			? '3. Choose Home, press Ctrl+L and paste the folder path.'
			: '3. Press Alt+D and paste the folder path.',
		'4. Press Enter, select the folder and return here to sign in.',
	].join('\n');
}

/** Offers Browser Sync once per user. Safe to call without awaiting. */
export async function offerBrowserSync(
	context: vscode.ExtensionContext,
	hasAccount: boolean,
): Promise<void> {
	if (!supportsBrowserSync() || context.extensionMode === vscode.ExtensionMode.Test) return;

	const storage = context.globalStorageUri.fsPath;
	await ensureDir(storage);
	try {
		// Only one window can create the marker, and it also prevents later prompts.
		await writeFile(path.join(storage, 'browser-sync-offered'), '', { flag: 'wx' });
	} catch (error) {
		if ((error as NodeJS.ErrnoException)?.code === 'EEXIST') return;
		throw error;
	}

	if (hasAccount || settingUpBrowserSync) return;
	for (const folder of ['browser-sync', 'browser-sync-chromium']) {
		if (await pathExists(path.join(storage, folder, 'manifest.json'))) return;
	}

	const choice = await vscode.window.showInformationMessage(
		'Install the Leetcode Browser Sync extension in Chrome, Edge, Zen or Firefox to sign in to LeetCode?',
		'Set Up',
		'Not Now',
	);
	if (choice === 'Set Up') await setupBrowserSync(context);
}
