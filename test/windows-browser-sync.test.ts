import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, TestContext } from 'node:test';
import { findPython, registerWindowsHelper } from '../src/utils/windowsBrowserSync';

function commandError(code: string | number) {
	return Object.assign(new Error(`Command failed: ${code}`), { code });
}

async function temporaryDirectory(t: TestContext) {
	const directory = await mkdtemp(join(tmpdir(), 'leetnotion 測試 100%!&-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	return directory;
}

test('findPython returns the interpreter behind py -3', async () => {
	const commands: string[] = [];
	const executable = await findPython(tmpdir(), async (command, args) => {
		commands.push(command);
		assert.deepEqual(args.slice(0, 3), ['-3', '-I', '-c']);
		return { stdout: JSON.stringify('C:\\Python\\python.exe') + '\r\n' };
	});
	assert.equal(executable, 'C:\\Python\\python.exe');
	assert.deepEqual(commands, ['py']);
});

for (const code of ['ENOENT', 103]) {
	test(`findPython tries python when py -3 fails with ${code}`, async () => {
		const commands: string[] = [];
		const executable = await findPython(tmpdir(), async (command, _args, options) => {
			commands.push(command);
			assert.equal(options?.env?.PYLAUNCHER_ALLOW_INSTALL, undefined);
			assert.equal(options?.env?.PYTHON_MANAGER_AUTOMATIC_INSTALL, 'false');
			if (command === 'py') throw commandError(code);
			return { stdout: String.raw`"C:\\Users\\\u738b\\python.exe"` + '\r\n' };
		});
		assert.equal(executable, 'C:\\Users\\王\\python.exe');
		assert.deepEqual(commands, ['py', 'python']);
	});
}

test('findPython rejects the Store placeholder and unusable output', async () => {
	const placeholder = await findPython(tmpdir(), async (command) => {
		throw commandError(command === 'py' ? 'ENOENT' : 9009);
	});
	assert.equal(placeholder, undefined);

	const unsafePaths = ['"', '\r', '\n', '\0'].map((character) =>
		JSON.stringify(`C:\\Python${character}\\python.exe`),
	);
	for (const stdout of ['', 'null', '""', '"python.exe"', ...unsafePaths]) {
		assert.equal(await findPython(tmpdir(), async () => ({ stdout })), undefined);
	}
});

test('registerWindowsHelper writes the launcher and manifest before registering them', async (t) => {
	const directory = await temporaryDirectory(t);
	const helper = join(directory, 'install-browser-sync.py');
	const launcher = join(directory, 'leetnotion_browser_sync.bat');
	const manifest = join(directory, 'leetnotion_browser_sync.json');
	let registrations = 0;

	await registerWindowsHelper(
		helper,
		'C:\\王 100%!&\\python.exe',
		async (command, args, options) => {
			registrations++;
			assert.match(command, /^[a-z]:\\.+\\System32\\reg\.exe$/i);
			assert.deepEqual(args, [
				'add',
				'HKCU\\Software\\Mozilla\\NativeMessagingHosts\\leetnotion_browser_sync',
				'/ve',
				'/t',
				'REG_SZ',
				'/d',
				manifest,
				'/f',
			]);
			assert.ok(!options?.shell);
			assert.equal(
				await readFile(launcher, 'utf8'),
				'@echo off\r\nsetlocal DisableDelayedExpansion\r\nchcp 65001 >nul\r\n' +
					'"C:\\王 100%%!&\\python.exe" -I "%~sdp0install-browser-sync.py"\r\n',
			);
			assert.deepEqual(JSON.parse(await readFile(manifest, 'utf8')), {
				name: 'leetnotion_browser_sync',
				description: 'Leetcode browser sync',
				path: launcher,
				type: 'stdio',
				allowed_extensions: ['browser-sync@leetnotion.local'],
			});
			return { stdout: '' };
		},
	);
	assert.equal(registrations, 1);
});

test('a per-user interpreter can run without embedding a Unicode profile name in the launcher', async (t) => {
	const directory = await temporaryDirectory(t);
	const previous = process.env.USERPROFILE;
	t.after(() => {
		if (previous === undefined) delete process.env.USERPROFILE;
		else process.env.USERPROFILE = previous;
	});
	process.env.USERPROFILE = 'C:\\Users\\測試';
	const helper = join(directory, 'install-browser-sync.py');
	await registerWindowsHelper(helper, 'C:\\Users\\測試\\Python 100%\\python.exe', async () => ({
		stdout: '',
	}));
	const launcher = await readFile(join(directory, 'leetnotion_browser_sync.bat'), 'utf8');
	assert.ok(
		launcher.includes(
			'"%USERPROFILE%\\Python 100%%\\python.exe" -I "%~sdp0install-browser-sync.py"',
		),
	);
	assert.ok(!launcher.includes('測試'));
});

test('registerWindowsHelper reports a registry failure without retrying', async (t) => {
	const directory = await temporaryDirectory(t);
	const failure = commandError(1);
	let registrations = 0;
	await assert.rejects(
		registerWindowsHelper(
			join(directory, 'install-browser-sync.py'),
			'C:\\Python\\python.exe',
			async () => {
				registrations++;
				throw failure;
			},
		),
		(error) => error === failure,
	);
	assert.equal(registrations, 1);
});
