import { setupPages } from './pages.js';

(() => {
	const vscode = acquireVsCodeApi();
	const config = JSON.parse(document.body.dataset.problem);
	const { viewId, names, input } = config;
	const slug = config.contestSlug ? config.contestSlug + '/' + config.slug : config.slug;
	const send = (command, value) => vscode.postMessage({ viewId, command, value });
	const byId = (id) => document.getElementById(id);
	const main = document.querySelector('main');
	const panel = byId('console');
	const source = byId('source');
	const run = byId('run');
	const submit = byId('submit');
	const divider = byId('divider');
	const state = vscode.getState() || {};
	const saved = state.slug === slug ? state : {};
	const draft = state.drafts?.[slug];
	const examples = input ? input.split('\n') : [];
	const width = names.length;
	let active = saved.active || 0;
	let raw = !width || !!draft?.raw;
	let collapsed = !!main && (saved.collapsed ?? !run);
	let descriptionCollapsed = collapsed;
	const contestPage = byId('contest-page');
	const busy = (button) => {
		if (contestPage) contestPage.disabled = !!button;
		for (const action of [run, submit]) {
			if (!action) continue;
			action.disabled =
				!!button ||
				(config.live &&
					(Date.now() >= config.endTime * 1000 ||
						(action === run ? config.canRun : config.canSubmit) === false));
			if (action === button) action.setAttribute('aria-busy', 'true');
			else action.removeAttribute('aria-busy');
		}
	};
	if (contestPage && config.live) {
		contestPage.querySelector('span').textContent = 'Official editor';
		contestPage.title =
			'Write and submit on LeetCode for Code Replay. This opens a separate editor without your local edits.';
		contestPage.setAttribute('aria-description', contestPage.title);
	}
	if (config.live) {
		const clock = byId('countdown');
		const tick = () => {
			const seconds = Math.max(0, Math.ceil(config.endTime - Date.now() / 1000));
			clock.textContent = seconds
				? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
						.map((v) => String(v).padStart(2, '0'))
						.join(':')
				: 'Ended';
			clock.classList.toggle('failed', seconds < 300);
			if (seconds) setTimeout(tick, 1000);
			else {
				busy();
				if (contestPage) {
					contestPage.querySelector('span').textContent = 'Rankings & Replay';
					contestPage.removeAttribute('title');
					contestPage.removeAttribute('aria-description');
				}
				document.querySelector('.contest-mode').textContent = 'Closed';
				document
					.querySelectorAll('.contest-questions button')
					.forEach((button) => (button.disabled = true));
				byId('choose-contest').title = 'Contest ended. Reopen it for practice.';
			}
		};
		busy();
		tick();
	}
	let lastInput;
	let result;
	source.value = draft?.source ?? (input || Array(width).fill('').join('\n'));

	function save() {
		state.drafts ??= {};
		if (source.value === input && !raw) delete state.drafts[slug];
		else state.drafts[slug] = { source: source.value, raw };
		vscode.setState(
			Object.assign(state, {
				slug,
				active,
				collapsed: byId('description')?.hidden ? descriptionCollapsed : collapsed,
				scroll: byId('description')?.hidden ? state.scroll : main?.scrollTop,
				height: panel.style.height,
			}),
		);
	}

	function button(text, title, handler) {
		const element = document.createElement('button');
		element.textContent = text;
		element.title = title;
		element.onclick = handler;
		return element;
	}

	function showTab(showResults) {
		for (const tab of byId('tabs').children) {
			const selected = (tab.id === 'result') === showResults;
			tab.setAttribute('aria-selected', String(selected));
			tab.tabIndex = selected ? 0 : -1;
		}
		byId('inputs').hidden = showResults;
		byId('outputs').hidden = !showResults;
		byId('content').scrollTop = 0;
		if (!showResults) resizeFields();
	}

	function collapse(value) {
		if (!main) return;
		collapsed = value;
		document.body.classList.toggle('collapsed', collapsed);
		byId('toggle').title = collapsed ? 'Expand test console' : 'Collapse test console';
		byId('toggle').setAttribute('aria-expanded', String(!collapsed));
		if (!collapsed) resizeFields();
	}

	function openTab(showResults) {
		collapse(false);
		showTab(showResults);
		save();
	}

	byId('testcase').onclick = () => openTab(false);
	byId('result').onclick = () => openTab(true);
	byId('tabs').onkeydown = (event) => {
		if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
		event.preventDefault();
		const showResults =
			event.key === 'End' || (event.key !== 'Home' && event.target.id === 'testcase');
		openTab(showResults);
		byId(showResults ? 'result' : 'testcase').focus();
	};
	if (main) {
		new ResizeObserver(() => {
			const height = collapsed ? 0 : Math.round((panel.offsetHeight / window.innerHeight) * 100);
			divider.setAttribute('aria-valuenow', height);
		}).observe(panel);
		main.addEventListener('scrollend', save);
		byId('toggle').onclick = () => {
			collapse(!collapsed);
			save();
		};
		function resize(pixels) {
			collapse(false);
			const height = Math.min(80, Math.max(20, (pixels / window.innerHeight) * 100));
			panel.style.height = height + 'vh';
		}
		divider.onpointerdown = (event) => {
			divider.setPointerCapture(event.pointerId);
			divider.onpointermove = (e) => resize(window.innerHeight - e.clientY);
			divider.onlostpointercapture = () => {
				divider.onpointermove = null;
				save();
			};
		};
		divider.onkeydown = (event) => {
			if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
			event.preventDefault();
			resize(panel.offsetHeight + (event.key === 'ArrowUp' ? 30 : -30));
			save();
		};
		panel.style.height = saved.height || '';
	}

	function warn(message) {
		byId('warning').textContent = message;
	}

	function changed() {
		warn('');
		if (result) {
			result = undefined;
			showStatus('Inputs changed. Run again to see the new result.');
		}
		byId('reset').disabled = source.value === input;
		save();
	}

	function resizeFields() {
		for (const field of byId('fields').querySelectorAll('textarea')) {
			field.style.height = 'auto';
			field.style.height = field.scrollHeight + 2 + 'px';
		}
	}
	window.addEventListener('resize', resizeFields);

	function fields(lines) {
		const container = byId('fields');
		container.replaceChildren();
		names.forEach((name, i) => {
			const index = active * width + i;
			const label = document.createElement('label');
			label.textContent = name + ' =';
			const field = document.createElement('textarea');
			field.rows = 1;
			field.spellcheck = false;
			field.value = lines[index] ?? '';
			field.oninput = () => {
				lines[index] = field.value.replace(/\n/g, ' ');
				field.value = lines[index];
				source.value = lines.join('\n');
				resizeFields();
				changed();
			};
			label.append(field);
			container.append(label);
		});
		resizeFields();
	}

	function caseButton(index, selected, onClick) {
		const title = 'Case ' + (index + 1);
		const tab = button(title, title, onClick);
		tab.setAttribute('aria-pressed', String(index === selected));
		return tab;
	}

	function editCases() {
		const tabs = byId('cases');
		byId('raw').hidden = !raw;
		byId('mode').hidden = !width;
		byId('mode').querySelector('span').textContent = raw ? 'Cases' : 'Source';
		byId('reset').disabled = source.value === input;
		tabs.hidden = byId('fields').hidden = raw;
		if (raw) return;

		const lines = source.value.split('\n');
		const count = Math.ceil(lines.length / width);
		active = Math.min(active, count - 1);
		tabs.replaceChildren();
		for (let index = 0; index < count; index++) {
			const tab = caseButton(index, active, () => {
				active = index;
				editCases();
				save();
				tabs.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
			});
			tabs.append(tab);
			if (index === active && count > 1) {
				const remove = button('×', 'Delete ' + tab.title, () => {
					lines.splice(index * width, width);
					source.value = lines.join('\n');
					editCases();
					changed();
				});
				remove.className = 'remove';
				remove.setAttribute('aria-label', remove.title);
				tabs.append(remove);
			}
		}
		const add = button('+', 'Add a copy of this case', () => {
			lines.push(...lines.slice(active * width, (active + 1) * width));
			source.value = lines.join('\n');
			active = count;
			editCases();
			changed();
			byId('fields').querySelector('textarea').select();
		});
		add.setAttribute('aria-label', add.title);
		add.className = 'add';
		tabs.append(add);
		fields(lines);
		const selected = tabs.querySelector('[aria-pressed=true]');
		if (selected) tabs.scrollLeft = selected.offsetLeft - tabs.clientWidth / 2;
	}

	function valid() {
		const lines = (raw ? source.value.trimEnd() : source.value).split('\n');
		if (!source.value.trim()) {
			warn('Enter at least one testcase.');
			return false;
		}
		if (width && (lines.length % width || lines.some((line) => !line.trim()))) {
			const missing = lines.findIndex((line) => !line.trim());
			const index = missing < 0 ? lines.length : missing;
			active = Math.floor(index / width);
			if (!raw) {
				editCases();
				byId('fields').querySelectorAll('textarea')[index % width].focus();
			}
			warn(
				`Case ${active + 1} needs a value for ${names[index % width]}. Enter one value per line.`,
			);
			return false;
		}
		return true;
	}

	source.oninput = changed;
	byId('mode').onclick = () => {
		if (raw && !valid()) return;
		if (raw) source.value = source.value.trimEnd();
		raw = !raw;
		warn('');
		editCases();
		save();
	};
	byId('import').onclick = () => send('import');
	byId('reset').onclick = () => {
		source.value = input || Array(width).fill('').join('\n');
		active = 0;
		raw = !width;
		editCases();
		changed();
	};

	function showStatus(text, color = '') {
		const status = byId('status');
		status.textContent = text;
		status.className = color;
		byId('details').replaceChildren();
		byId('result-cases').replaceChildren();
	}

	function section(label, text, comparison) {
		const block = document.createElement('div');
		block.textContent = label;
		const value = document.createElement('pre');
		value.textContent = String(text);
		if (comparison !== undefined && text !== comparison) {
			const actual = String(text);
			const other = String(comparison);
			let start = 0;
			let end = actual.length;
			let otherEnd = other.length;
			while (start < end && actual[start] === other[start]) start++;
			while (end > start && otherEnd > start && actual[end - 1] === other[otherEnd - 1]) {
				end--;
				otherEnd--;
			}
			const difference = document.createElement('mark');
			difference.className = label === 'Output' ? 'failed' : 'passed';
			difference.textContent = actual.slice(start, end);
			value.replaceChildren(actual.slice(0, start), difference, actual.slice(end));
		}
		block.append(value);
		byId('details').append(block);
	}

	function renderResult() {
		showStatus(result.ok ? 'Tests passed' : result.state, result.ok ? 'passed' : 'failed');
		if (result.runtime) {
			const runtime = document.createElement('small');
			runtime.textContent = 'Runtime: ' + result.runtime;
			byId('status').append(runtime);
		}
		if (!config.live)
			byId('status').append(
				button('Full result', 'Open full result in a separate tab', () => send('fullResult')),
			);
		const lines = lastInput.split('\n');
		const count = width ? lines.length / width : 1;
		const output = result.answer;
		const expected = result.expected_answer;
		const joined = (value) => (Array.isArray(value) ? value.join('\n') : value);
		const error = joined(result.error);
		const stdout = result.stdout?.trimEnd();
		if (error) section('Error', error);
		if (
			!width ||
			error ||
			!Array.isArray(output) ||
			output.length !== count ||
			!Array.isArray(expected) ||
			expected.length !== count
		) {
			section('Input', lastInput);
			if (stdout) section('Stdout', stdout);
			if (output?.length) section('Output', joined(output));
			if (expected?.length) section('Expected', joined(expected));
			return;
		}

		const matches = output.map((value, i) => result.ok || value === expected[i]);
		function select(index, focus = false) {
			if (!raw && byId('inputs').hidden) {
				active = index;
				editCases();
				save();
			}
			const tabs = byId('result-cases');
			tabs.replaceChildren();
			matches.forEach((match, i) => {
				const tab = caseButton(i, index, () => select(i, true));
				tab.className = match ? 'match' : 'mismatch';
				tab.title += match ? ' · Passed' : ' · Different output';
				tab.setAttribute('aria-label', tab.title);
				tabs.append(tab);
			});
			tabs.scrollLeft = tabs.children[index].offsetLeft - tabs.clientWidth / 2;
			if (focus) tabs.children[index].focus({ preventScroll: true });
			byId('details').replaceChildren();
			const inputs = document.createElement('div');
			inputs.textContent = 'Input';
			names.forEach((name, i) => {
				const field = document.createElement('pre');
				const param = document.createElement('span');
				param.textContent = name + ' = ';
				field.append(param, lines[index * width + i]);
				inputs.append(field);
			});
			byId('details').append(inputs);
			section('Output', output[index], matches[index] ? undefined : expected[index]);
			section('Expected', expected[index], matches[index] ? undefined : output[index]);
			if (stdout) section(count === 1 ? 'Stdout' : 'Stdout (all cases)', stdout);
		}
		select(Math.max(0, matches.indexOf(false)));
	}

	function runTests() {
		if (!run || run.disabled) return;
		openTab(false);
		if (!valid()) return;
		busy(run);
		result = undefined;
		lastInput = source.value.trimEnd();
		showStatus('Running…');
		openTab(true);
		send('test', lastInput);
	}

	if (run) {
		run.onclick = runTests;
		submit.onclick = () => {
			if (submit.disabled) return;
			busy(submit);
			send('submit');
		};
		document.addEventListener('keydown', (event) => {
			if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
				event.preventDefault();
				runTests();
			}
		});
	}
	byId('solve')?.addEventListener('click', () => {
		collapsed = false;
		save();
		send('solve');
	});
	document.querySelectorAll('[data-command]').forEach((element) => {
		const { command, value } = element.dataset;
		element.onclick = () => {
			if (['topics', 'companies', 'hint'].includes(command)) {
				const details = byId(command).querySelector('details');
				details.open = true;
				details.scrollIntoView({ block: 'start' });
				details.querySelector('summary').focus({ preventScroll: true });
			} else if (
				[
					'tag',
					'company',
					'contest',
					'question',
					'chooseContest',
					'contestQuestion',
					'contestPage',
				].includes(command)
			)
				send(command, value);
		};
	});

	function prepareStatement(statement) {
		// Preserve column alignment in ASCII tables in database questions.
		statement.querySelectorAll('pre').forEach((pre) => {
			if (/^\s*\+[-+]+\+/m.test(pre.textContent)) pre.style.whiteSpace = 'pre';
		});
		statement.querySelectorAll('p').forEach((p) => {
			if (!p.textContent.trim() && !p.querySelector('img, svg, video, iframe')) p.remove();
			const match = p.textContent.trim().match(/^(?:Example|範例|示例)\s*(\d+)\s*[:：]?$/i);
			if (!match || !width) return;
			const start = (Number(match[1]) - 1) * width;
			if (start < 0 || start >= examples.length) return;
			const example = examples.slice(start, start + width).join('\n');
			const use = button('Testcase ↘', 'Open this example in Testcase', () => {
				openTab(false);
				if (source.value.trim() && !valid()) return;
				source.value = source.value.trimEnd();
				const lines = source.value.split('\n');
				const cases = [];
				for (let i = 0; i < lines.length; i += width)
					cases.push(lines.slice(i, i + width).join('\n'));
				active = cases.indexOf(example);
				if (active === -1) {
					if (!source.value.trim()) cases.length = 0;
					active = cases.push(example) - 1;
					source.value = cases.join('\n');
					changed();
				}
				raw = false;
				editCases();
				save();
			});
			use.className = 'example-link';
			p.append(use);
		});
	}
	if (main) prepareStatement(byId('statement'));

	const pages =
		main &&
		setupPages(
			main,
			config,
			send,
			(request) => vscode.postMessage({ viewId, command: 'page', request }),
			(reading) => {
				if (reading) descriptionCollapsed = collapsed;
				collapse(reading || descriptionCollapsed);
			},
			{ state, save, prepareStatement },
		);
	window.addEventListener('message', ({ data }) => {
		if (data.viewId !== viewId) return;
		pages?.receive(data);
		if (data.command === 'submitDone') busy();
		if (data.command === 'run') runTests();
		if (data.command === 'import') {
			source.value = data.input;
			active = 0;
			raw = true;
			openTab(false);
			editCases();
			changed();
		}
		if (data.command === 'result' || data.command === 'error') {
			busy();
			if (source.value.trimEnd() !== lastInput) {
				showStatus('Inputs changed. Run again to see the new result.');
			} else if (data.command === 'error') {
				showStatus('Run failed', 'failed');
				section('Error', data.message);
			} else {
				result = data.result;
				renderResult();
			}
		}
	});

	showStatus(
		run ? 'Run your code to see the result here.' : 'Open the solution with Code Now to run tests.',
	);
	editCases();
	showTab(false);
	collapse(collapsed);
	if (main && !byId('description').hidden) main.scrollTop = saved.scroll || 0;
	// VS Code keeps the previous iframe visible while the new document is loading.
	// Start accepting Run requests once the replacement can receive messages.
	window.addEventListener('load', () => requestAnimationFrame(() => send('ready')), { once: true });
})();
