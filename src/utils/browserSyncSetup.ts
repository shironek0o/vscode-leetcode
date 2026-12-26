import { chmod, copy, outputFile, readFile, readJson, writeFile, writeJson } from 'fs-extra';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import {
	execFileAsync,
	findPython,
	HOST,
	hostManifest,
	registerWindowsHelper,
	Run,
} from './windowsBrowserSync';

const CHROMIUM_BROWSERS = {
	chrome: { vendor: 'Google\\Chrome', profile: 'google-chrome' },
	edge: { vendor: 'Microsoft\\Edge', profile: 'microsoft-edge' },
};

export type SyncBrowser = keyof typeof CHROMIUM_BROWSERS | 'firefox';

// This public key keeps the unpacked add-on's ID the same on every computer.
const CHROMIUM_KEY =
	'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApxWZFJcCSAp5BTpKRZJHEyJrh1JRxmHxdj6PZtghlZWn8YmAMyIB4R5xQvqn4TLo84qxsccb3v+oIk8mkkjAXU59u7zwCLDmBJev6iGoat8SsJbGtrDTr/xmujsaCQnCEiutYlRbUwQAihXwf4liahccgWRQ3vfTF77XzCEaqaO6FSlDU/DnVSJXHFiD8Pr88TYuOlIPc47C1lCVRnSEoaWYzVtrevUEtrkkPPEghTZAGMP6/oTDB/EdkJDTSXzKmHbwyvyONTxka9D8QHHOQZOUvTnwXga+PRZ9ujoj69d6iyj7/xKlXD4sPmb9A0SwSzpKlAB9bIvtaLByOXm0fQIDAQAB';

// Chromium IDs are the first 16 bytes of the key's SHA-256 hash, with hex digits written as a-p.
const chromiumId = createHash('sha256')
	.update(CHROMIUM_KEY, 'base64')
	.digest('hex')
	.slice(0, 32)
	.replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
const CHROMIUM_ORIGIN = `chrome-extension://${chromiumId}/`;

/** Its message tells the user how to fix the setup. */
export class MissingPythonError extends Error {}

/**
 * Copies the add-on and helper to stable paths, then registers the helper for one browser only.
 * Returns the path to load in the browser: a folder for Chrome and Edge, a file for Firefox.
 */
export async function installBrowserSync(
	extensionRoot: string,
	storage: string,
	browser: SyncBrowser,
	run: Run = execFileAsync,
): Promise<string> {
	const chromium = browser === 'firefox' ? undefined : CHROMIUM_BROWSERS[browser];

	// The browser needs stable paths when VS Code replaces a versioned extension directory.
	const addon = join(storage, chromium ? 'browser-sync-chromium' : 'browser-sync');
	const addonManifest = join(addon, 'manifest.json');
	await copy(join(extensionRoot, 'browser-sync'), addon);
	if (chromium) {
		const manifest = await readJson(addonManifest);
		await writeJson(
			addonManifest,
			{
				...manifest,
				browser_specific_settings: undefined,
				key: CHROMIUM_KEY,
				icons: { 128: 'icon.png' },
				action: { ...manifest.action, default_icon: 'icon.png' },
			},
			{ spaces: 2 },
		);
		// Chromium does not support SVG icons.
		await copy(join(extensionRoot, 'resources', 'LeetCode.png'), join(addon, 'icon.png'));
	}

	const helper = join(storage, 'install-browser-sync.py');
	const helperSource = await readFile(
		join(extensionRoot, 'scripts', 'install-browser-sync.py'),
		'utf8',
	);
	// Linux executes the helper directly and requires an LF-terminated shebang.
	await writeFile(helper, helperSource.replace(/\r\n/g, '\n'));

	if (process.platform === 'win32') {
		const python = await findPython(storage, run);
		if (!python) {
			throw new MissingPythonError(
				'Install Python 3, restart VS Code and run Leetcode: Set Up Browser Sync again.',
			);
		}
		await registerWindowsHelper(
			helper,
			python,
			run,
			chromium && { vendor: chromium.vendor, origin: CHROMIUM_ORIGIN },
		);
	} else {
		await chmod(helper, 0o700);
		try {
			// The helper registers itself for Firefox. Chromium only needs Python 3 to be available.
			await run('python3', chromium ? ['-I', '--version'] : ['-I', helper, '--install'], {
				cwd: storage,
			});
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
			throw new MissingPythonError(
				'Install Python 3, then run Leetcode: Set Up Browser Sync again.',
			);
		}
		if (chromium) {
			await outputFile(
				join(linuxConfigDirectory(), chromium.profile, 'NativeMessagingHosts', `${HOST}.json`),
				hostManifest(helper, CHROMIUM_ORIGIN),
			);
		}
	}

	return chromium ? addon : addonManifest;
}

/** Follows the order Chromium uses to find its default user profile. */
function linuxConfigDirectory(): string {
	const { CHROME_CONFIG_HOME, XDG_CONFIG_HOME } = process.env;
	return (
		[CHROME_CONFIG_HOME, XDG_CONFIG_HOME].find((directory) => directory && isAbsolute(directory)) ??
		join(homedir(), '.config')
	);
}
