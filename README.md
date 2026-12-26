<p align="center">
  <img src="resources/LeetCode.png" alt="Leetcode icon" width="78">
</p>

<h1 align="center">Leetcode by shironek0o</h1>

<p align="center">
  Solve LeetCode problems, run test cases and review submissions in VS Code.
</p>

<p align="center">
  English | <a href="https://github.com/shironek0o/vscode-leetcode/blob/main/README.zh-TW.md">繁體中文</a>
  | <a href="https://marketplace.visualstudio.com/items?itemName=shironek0o.leetcode-shironek0o"><strong>Install from Marketplace</strong></a>
  | <a href="https://github.com/shironek0o/vscode-leetcode/releases/latest/download/leetcode-by-shironek0o.vsix">Download VSIX</a>
</p>

![C++ editor beside a problem statement and sample test results](docs/imgs/workspace.png)

## Quick start

Use a local VS Code window (1.93 or later) on Windows or Linux with Python 3 and Zen or Firefox. On Windows, make sure `py -3 --version` or `python --version` works in a new terminal. Browser Sync does not support Remote SSH, WSL or Dev Containers.

### 1. Install the extension

The published version 2.5.0 does not support Browser Sync on Windows. Until the next release, Windows users need to [build from source](#build-from-source) instead of using the Marketplace or VSIX download below.

> Upgrading from the original GitHub build? Disable `shironek0o.vscode-leetcode` and reload VS Code first. Your files and settings stay in place. Use Browser Sync to sign in again.

In VS Code, press `Ctrl+Shift+X` to open Extensions. Search for `@id:shironek0o.leetcode-shironek0o`, select [Leetcode by shironek0o](https://marketplace.visualstudio.com/items?itemName=shironek0o.leetcode-shironek0o) and click **Install**.

You can also install it from the terminal.

```bash
code --install-extension shironek0o.leetcode-shironek0o
```

<details>
<summary>Install from a VSIX file if the Marketplace is unavailable</summary>

1. [Download `leetcode-by-shironek0o.vsix`](https://github.com/shironek0o/vscode-leetcode/releases/latest/download/leetcode-by-shironek0o.vsix) from GitHub Releases.
2. In VS Code, press `Ctrl+Shift+P` to open the Command Palette. Type `VSIX`, select **Extensions: Install from VSIX...** and choose the downloaded file. Reload if prompted.

To update a manual installation, download the latest VSIX and install it again.

</details>

### 2. Set up Browser Sync

1. Open `about:debugging#/runtime/this-firefox` in Zen or Firefox and keep the tab open.
2. In VS Code, press `Ctrl+Shift+P` and run **Leetcode: Set Up Browser Sync**. Choose **Set Up and Copy Path** to register the local helper and copy the path to `manifest.json`.
3. Return to the browser tab and choose **Load Temporary Add-on...**. On Windows, paste the full path into **File name** and press `Enter`. On Linux, press `Ctrl+L` in the file picker, paste the path and press `Enter`.

### 3. Sign in

1. Sign in to [leetcode.com](https://leetcode.com/) in the same browser.
2. In VS Code, run **Leetcode: Sign In** from the Command Palette.
3. Return to the signed-in tab. From the browser’s Extensions menu, open **Leetcode Browser Sync** and click **同步到 Leetcode** (Sync to Leetcode).

When VS Code confirms your username, run **Leetcode: Search Problem** to open your first problem. VS Code saves your session locally.

After restarting the browser, repeat step 2 the next time you need to sync. This reloads the temporary add-on.

## Solve a problem

Click **繁中** beside the title to read the problem in Traditional Chinese, or **EN** to switch back. VS Code remembers your choice. The extension requests the public statement from LeetCode China anonymously and converts it locally. If no translation is available, the English statement stays visible. Live contests use the original statement.

1. **Open a problem.** Run `Leetcode: Search Problem` or pick a problem under **Problems** and click **Code Now**. To reopen the statement from a solution file, click the book icon in the editor toolbar.
2. **Run test cases.** Edit individual parameters in **Testcase**, paste raw input in **Source** or **Import** a text file. Click **Run** or press `Ctrl+Enter` in the panel. If a case fails, compare **Output** with **Expected**.
3. **Submit and review.** Click **Submit** to send your code to LeetCode. Open an **Accepted** result in **Submissions** and click a blue bar to see sample code in the same language at that runtime. A green bar marks your time if LeetCode includes it in the chart. Use the arrows to browse samples or click **My code** to return to your submission.
4. **Read solutions.** Open **Editorial** for the official explanation. **Solutions** shows public posts from LeetCode China by default. Use the source menu to switch to LeetCode.com. You can search by keyword, filter by language and read typeset math. The code toolbar lets you change the font size, wrap lines and copy the original code.

<details>
<summary>Example submission with sample judge data</summary>

![C++ submission beside a sample selected from the runtime chart](docs/imgs/submission.png)

</details>

New C++ files include `#include <bits/stdc++.h>` and `using namespace std;`. The extension recognizes names like `1.two-sum.cpp` without `@lc` comments. To clean an older file, run `Leetcode: Remove LeetCode Markers from Current File`. You can undo the edit.

## Contests

Click the trophy in **Problems** or run `Leetcode: Open Contest`. The list groups contests by status.

| Status       | What you can do                                                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Live**     | Open a contest you registered for on LeetCode. Switch between questions with **Q1**–**Q4** and track the remaining time. Each submission asks for confirmation. |
| **Upcoming** | Check the local start time or open the registration page. Questions become available when the contest starts.                                                   |
| **Practice** | Reopen a past contest and use the regular LeetCode judge.                                                                                                       |

C++ solutions go in `contests/<contest-slug>/Q1.<problem-slug>.cpp`. Opening a question again keeps your existing file.

During a live contest, the extension hides hints, editorials, community solutions and its AI tools. IntelliSense and other extensions keep their settings. [LeetCode’s contest rules](https://leetcode.com/discuss/post/951105/) prohibit code generation tools and outside help.

> [!WARNING]
> Live **Run** and **Submit** are experimental. Live scoring hasn’t been verified. If a contest submission fails, the extension never retries it as a regular submission. The last version before contest support is [v2.2.1](https://github.com/shironek0o/vscode-leetcode/tree/v2.2.1).

## Settings

| Setting                      | Example              | Purpose                   |
| ---------------------------- | -------------------- | ------------------------- |
| `leetnotion.workspaceFolder` | `/home/you/leetcode` | Folder for problem files  |
| `leetnotion.defaultLanguage` | `cpp`                | Language for new files    |
| `leetnotion.enableSideMode`  | `true`               | Open problems beside code |

The `leetnotion` prefix stays for compatibility.

## Help

If sync stops responding, check that the add-on is loaded and only one VS Code window is waiting for sign-in. If the problem persists, [open an issue](https://github.com/shironek0o/vscode-leetcode/issues) with your VS Code version, browser and reproduction steps, excluding cookies and session data.

## Build from source

To build your own installer, use Git, Node.js 24 or later and pnpm.

```bash
git clone https://github.com/shironek0o/vscode-leetcode.git
cd vscode-leetcode
pnpm install --frozen-lockfile
pnpm run build --out ./leetcode-by-shironek0o.vsix
code --install-extension ./leetcode-by-shironek0o.vsix
```

To check your changes, run the tests, linter and TypeScript compiler.

```bash
pnpm test
pnpm run lint
pnpm exec tsc --noEmit
```

## Credits

Maintained by [shironek0o](https://github.com/shironek0o). This independent fork of [LeetNotion](https://github.com/leetnotion/vscode-leetnotion) uses the [MIT License](LICENSE). The guide’s layout takes inspiration from [LeetCode for VS Code](https://github.com/LeetCode-OpenSource/vscode-leetcode).

The [LeetCode logo](https://leetcode.com/static/images/LeetCode_logo_rvs.png) belongs to LeetCode. This extension is unaffiliated with LeetCode.
