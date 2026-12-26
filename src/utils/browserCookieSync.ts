import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { getuid } from 'node:process';
import * as vscode from 'vscode';
import { urls } from '../shared';
import { extractCookie } from './toolUtils';

const SYNC_TIMEOUT_MS = 300_000;

export function supportsBrowserSync(): boolean {
	return !vscode.env.remoteName && ['linux', 'win32'].includes(process.platform);
}

export function receiveBrowserCookie(token: vscode.CancellationToken): Promise<string | undefined> {
	if (token.isCancellationRequested) {
		return Promise.resolve(undefined);
	}

	const localAppData = process.platform === 'win32' ? process.env.LOCALAPPDATA : undefined;
	if (process.platform === 'win32' && !localAppData) {
		return Promise.reject(
			new Error('Browser sync requires a Windows user profile with LOCALAPPDATA.'),
		);
	}

	const id = randomUUID();
	const directory = localAppData && join(localAppData, 'Leetnotion', 'browser-sync');
	const windows = directory
		? {
				directory,
				endpoint: join(directory, `${id}.json`),
				temporaryEndpoint: join(directory, `${id}.tmp`),
				authorization: Buffer.from(`Bearer ${randomBytes(32).toString('hex')}`),
				proof: randomBytes(32).toString('hex'),
			}
		: undefined;

	return new Promise((resolve, reject) => {
		let received = false;
		let finished = false;
		const server = createServer(async (request, response) => {
			if (windows) {
				const header = Buffer.from(request.headers.authorization ?? '');
				if (
					header.length !== windows.authorization.length ||
					!timingSafeEqual(header, windows.authorization)
				) {
					response.writeHead(403).end();
					return;
				}
				if (request.method === 'GET' && request.url === '/ready' && !received) {
					response.writeHead(204, { 'X-Leetnotion-Sync-Proof': windows.proof }).end();
					return;
				}
			}

			const size = Number(request.headers['content-length']);
			if (request.method !== 'POST' || request.url !== '/sync' || !(size > 0 && size <= 8192)) {
				response.writeHead(400).end();
				return;
			}

			try {
				const chunks: Buffer[] = [];
				for await (const chunk of request) {
					chunks.push(chunk);
				}
				const cookie = Buffer.concat(chunks).toString('utf8');
				const { csrf, session } = extractCookie(cookie);
				if (!csrf || !session || /[\r\n]/.test(cookie)) {
					response.writeHead(400).end();
					return;
				}
				if (received) {
					response.writeHead(409).end();
					return;
				}
				received = true;
				response.writeHead(204).end(() => {
					cleanup();
					resolve(cookie);
				});
			} catch {
				response.destroy();
			}
		});
		server.setTimeout(5000, (socket) => socket.destroy());

		const cleanup = () => {
			if (finished) return;
			finished = true;
			clearTimeout(timeout);
			cancellation.dispose();
			server.close();
			server.closeAllConnections();
			if (windows) {
				for (const file of [windows.endpoint, windows.temporaryEndpoint]) {
					try {
						rmSync(file, { force: true });
					} catch {
						// The helper ignores expired endpoints if cleanup was interrupted.
					}
				}
			}
		};
		const fail = (error: unknown) => {
			cleanup();
			reject(error);
		};
		const timeout = setTimeout(
			() => fail(new Error('Browser sync timed out. Start sign-in again.')),
			SYNC_TIMEOUT_MS,
		);
		const cancellation = token.onCancellationRequested(() => {
			cleanup();
			resolve(undefined);
		});

		server.once('error', fail);
		const onListening = async () => {
			if (finished) return;
			try {
				if (windows) {
					const address = server.address();
					if (!address || typeof address === 'string') throw new Error('No browser sync port.');
					// LocalAppData inherits the Windows user profile's access controls.
					mkdirSync(windows.directory, { recursive: true });
					writeFileSync(
						windows.temporaryEndpoint,
						JSON.stringify({
							port: address.port,
							authorization: windows.authorization.toString(),
							proof: windows.proof,
							expires: Date.now() + SYNC_TIMEOUT_MS,
						}),
					);
					renameSync(windows.temporaryEndpoint, windows.endpoint);
				}
				const opened = await vscode.env.openExternal(vscode.Uri.parse(urls.login));
				if (!opened && !finished) {
					vscode.window.showWarningMessage(
						'Open leetcode.com in the browser with Leetcode Browser Sync to complete sign-in.',
					);
				}
			} catch (error) {
				fail(error);
			}
		};
		if (windows) {
			server.listen({ host: '127.0.0.1', port: 0 }, onListening);
		} else {
			// The Linux user runtime directory is accessible only to its owner.
			server.listen(`/run/user/${getuid?.()}/leetnotion-browser-${id}.sock`, onListening);
		}
	});
}
