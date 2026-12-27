import { commands, env, Uri, window } from 'vscode';

// Give the official editor its own browser session. Never forward local code or credentials.
export async function openContestPage(url: string): Promise<boolean> {
	const open = 'workbench.action.browser.open';
	try {
		if (
			(await commands.getCommands(true)).includes(open) &&
			(await commands.executeCommand(open, url)) !== false
		)
			return true;
	} catch {
		// Some VS Code builds expose the command without an available integrated browser.
	}
	const external = 'Open in default browser';
	const choice = await window.showWarningMessage(
		'Could not open LeetCode in the VS Code integrated browser.',
		{ modal: true },
		external,
	);
	if (choice !== external) return false;
	try {
		if (await env.openExternal(Uri.parse(url))) return true;
	} catch {
		// Some environments reject the request instead of returning false.
	}
	window.showErrorMessage(`Could not open ${url}`);
	return false;
}
