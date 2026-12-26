import { execFile, ExecFileOptions } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { basename, dirname, join, win32 } from 'node:path';
import { promisify } from 'node:util';

export type Run = (
	file: string,
	args: string[],
	options?: ExecFileOptions,
) => Promise<{ stdout: string }>;

export const HOST = 'leetnotion_browser_sync';
const PYTHON_COMMANDS = [['py', '-3'], ['python']];
// A native host may have no console, so cmd.exe may ignore chcp. Prefer an ASCII
// alias when Windows provides one. JSON escapes any remaining non-ASCII text.
const PYTHON_PROBE = `
import json, sys
exe = sys.executable
if any(ord(char) > 127 for char in exe):
    import ctypes
    short = ctypes.create_unicode_buffer(32768)
    size = ctypes.windll.kernel32.GetShortPathNameW(exe, short, len(short))
    if 0 < size < len(short) and all(ord(char) < 128 for char in short.value):
        exe = short.value
print(json.dumps(exe))
`;

export const execFileAsync: Run = promisify(execFile);

/** Builds the native host manifest. Chromium identifies the add-on by origin, Firefox by ID. */
export function hostManifest(path: string, chromiumOrigin?: string): string {
	return (
		JSON.stringify(
			{
				name: HOST,
				description: 'Leetcode browser sync',
				path,
				type: 'stdio',
				...(chromiumOrigin
					? { allowed_origins: [chromiumOrigin] }
					: { allowed_extensions: ['browser-sync@leetnotion.local'] }),
			},
			null,
			2,
		) + '\n'
	);
}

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
 *
 * Registers for Zen and Firefox unless a Chromium browser is given.
 */
export async function registerWindowsHelper(
	helper: string,
	python: string,
	run: Run = execFileAsync,
	chromium?: { vendor: string; origin: string },
): Promise<void> {
	const directory = dirname(helper);
	const launcher = join(directory, `${HOST}.bat`);
	// Expand the profile at launch if the volume has no short name for the user directory.
	const profile = process.env.USERPROFILE;
	const relative = profile && win32.isAbsolute(profile) && win32.relative(profile, python);
	const interpreter =
		relative && !win32.isAbsolute(relative) && !relative.startsWith('..\\')
			? '%USERPROFILE%\\' + relative.replace(/%/g, '%%')
			: python.replace(/%/g, '%%');
	await writeFile(
		launcher,
		[
			'@echo off',
			'setlocal DisableDelayedExpansion',
			'chcp 65001 >nul',
			// %~sdp0 expands the launcher's directory using short names when available.
			`"${interpreter}" -I "%~sdp0${basename(helper)}"`,
			'',
		].join('\r\n'),
	);

	// Separate files let Firefox and Chromium setups coexist.
	const manifest = join(directory, chromium ? `${HOST}_chromium.json` : `${HOST}.json`);
	await writeFile(manifest, hostManifest(launcher, chromium?.origin));

	const reg = win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
	const key = `HKCU\\Software\\${chromium?.vendor ?? 'Mozilla'}\\NativeMessagingHosts\\${HOST}`;
	await run(reg, ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { windowsHide: true });
}
