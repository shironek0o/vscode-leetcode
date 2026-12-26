import { execFile, ExecFileOptions } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join, win32 } from 'node:path';
import { promisify } from 'node:util';

type Run = (file: string, args: string[], options?: ExecFileOptions) => Promise<{ stdout: string }>;

const HOST = 'leetnotion_browser_sync';
const PYTHON_COMMANDS = [['py', '-3'], ['python']];
// JSON escapes non-ASCII paths, so the result does not depend on the console code page.
const PYTHON_PROBE = 'import json, sys; print(json.dumps(sys.executable))';

const execFileAsync: Run = promisify(execFile);

/** Returns the absolute path of the first Python 3 that runs, without changing the system. */
export async function findPython(
	cwd: string,
	run: Run = execFileAsync,
): Promise<string | undefined> {
	const options: ExecFileOptions = {
		cwd,
		timeout: 15_000,
		windowsHide: true,
		// Python launchers can be configured to download a missing runtime.
		env: {
			...process.env,
			PYLAUNCHER_ALLOW_INSTALL: undefined,
			PYLAUNCHER_ALWAYS_INSTALL: undefined,
			PYTHON_MANAGER_AUTOMATIC_INSTALL: 'false',
		},
	};
	for (const [command, ...args] of PYTHON_COMMANDS) {
		try {
			// Python 2 rejects -I. The Microsoft Store placeholder also fails when given arguments.
			const { stdout } = await run(command, [...args, '-I', '-c', PYTHON_PROBE], options);
			const executable: unknown = JSON.parse(stdout);
			if (
				typeof executable === 'string' &&
				win32.isAbsolute(executable) &&
				!/["\r\n\0]/.test(executable)
			) {
				return executable;
			}
		} catch {
			// Try the next command.
		}
	}
	return undefined;
}

/**
 * Registers the helper from the extension host. Microsoft Store builds of Python can redirect
 * registry and AppData writes to private storage that the browser cannot see.
 */
export async function registerWindowsHelper(
	helper: string,
	python: string,
	run: Run = execFileAsync,
): Promise<void> {
	const directory = dirname(helper);
	const launcher = join(directory, `${HOST}.bat`);
	await writeFile(
		launcher,
		[
			'@echo off',
			'setlocal DisableDelayedExpansion',
			'chcp 65001 >nul',
			// Batch files expand percent signs even inside quotes.
			`"${python}" -I "${helper}"`.replace(/%/g, '%%'),
			'',
		].join('\r\n'),
	);

	const manifest = join(directory, `${HOST}.json`);
	await writeFile(
		manifest,
		JSON.stringify(
			{
				name: HOST,
				description: 'Leetcode browser sync',
				path: launcher,
				type: 'stdio',
				allowed_extensions: ['browser-sync@leetnotion.local'],
			},
			null,
			2,
		) + '\n',
	);

	const reg = win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
	const key = `HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${HOST}`;
	await run(reg, ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { windowsHide: true });
}
