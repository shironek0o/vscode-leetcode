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

Use a local VS Code window (1.93 or later) on Windows or Linux with Python 3 and a standard local installation of Google Chrome, Microsoft Edge, Zen or Firefox. On Windows, make sure `py -3 --version` or `python --version` works in a new terminal. Browser Sync does not support Remote SSH, WSL or Dev Containers.

### 1. Install the extension

Browser Sync supports Chrome and Edge from version 2.7.0. Zen and Firefox on Windows need version 2.6.0 or later.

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

After installation, a one-time notification offers to set up the companion browser extension. Click **Set Up** to start. If you chose **Not Now**, open the **…** menu at the top of the Leetcode sidebar or press `Ctrl+Shift+P`, then run **Leetcode: Set Up Browser Sync**.

Choose your browser. VS Code prepares the files, registers a local helper for that browser and copies the path you need. Keep the setup dialog open while you add the extension in the browser.

**Chrome or Edge**

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Turn on **Developer mode** and click **Load unpacked**.
3. On Linux, choose **Home** and press `Ctrl+L`. On Windows, press `Alt+D`. Paste the path, press `Enter` and select the folder.

**Zen or Firefox**

1. Open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on...**.
2. Paste the copied path to `manifest.json` and open the file. On Linux, press `Ctrl+L` before pasting.

### 3. Sign in

1. Click **Sign In** in the VS Code setup dialog. If you closed it, run **Leetcode: Sign In** from the Command Palette.
2. Sign in to [leetcode.com](https://leetcode.com/) in the browser you set up. Any sign-in method works, including Google. If you’re already signed in, just open the site.
3. In the signed-in tab, open **Leetcode Browser Sync** from the browser’s Extensions menu and click **同步到 Leetcode** (Sync to Leetcode).

If Zen hides the Extensions button, hover over the address and click the sliders icon on the right. Then select the orange **Browser Sync** icon under **Extensions**.

VS Code opens LeetCode in your default browser. If it asks whether to open an external website, check that the address is on `leetcode.com` and click **Open**. If you set up a different browser, switch to it and continue there. You can keep your default browser as it is.

When VS Code confirms your username, run **Leetcode: Search Problem** to open your first problem. VS Code saves your session locally.

### Sync again later

- **Chrome or Edge** After updating this extension, run **Leetcode: Set Up Browser Sync** again. If the browser still uses the old version, click **Reload** on the Leetcode Browser Sync card on the extensions page.
- **Zen or Firefox** Restarting the browser removes the temporary add-on. Run the setup again the next time you need to sync.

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

### Contest Code Replay

Choose **Official editor** when you enter a live contest, then select a problem. Write, run and submit in the LeetCode editor from the start. It opens in [VS Code’s integrated browser](https://code.visualstudio.com/docs/debugtest/integrated-browser), which may ask you to sign in separately. If the integrated browser is unavailable, you can open the page in your default browser.

With **Open locally**, **Run** sends your current code and test cases to LeetCode. During a live contest, **Submit** gives you two options.

- **Copy & Open Editor** replaces your clipboard with the code prepared for the judge and opens the same contest problem on LeetCode. Check the account and language. In the editor, select all, paste your code, review it, then click **Submit** on LeetCode. The extension won't paste or submit for you.
- **Submit Directly** sends your current solution immediately. The official editor sees no paste or local edits, so Code Replay may be empty.

Pasting does not restore earlier local edits. LeetCode decides what appears in the replay.

After the contest, select **Rankings & Replay** to check the official standings for an available [Code Replay](https://leetcode.com/discuss/post/5736503/).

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
