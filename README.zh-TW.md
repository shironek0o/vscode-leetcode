<p align="center">
  <img src="resources/LeetCode.png" alt="Leetcode 圖示" width="78">
</p>

<h1 align="center">Leetcode by shironek0o</h1>

<p align="center">
  在 VS Code 裡解 LeetCode 題目、跑測資，並檢視提交紀錄。
</p>

<p align="center">
  <a href="https://github.com/shironek0o/vscode-leetcode#readme">English</a> | 繁體中文
  | <a href="https://marketplace.visualstudio.com/items?itemName=shironek0o.leetcode-shironek0o"><strong>從 Marketplace 安裝</strong></a>
  | <a href="https://github.com/shironek0o/vscode-leetcode/releases/latest/download/leetcode-by-shironek0o.vsix">下載 VSIX</a>
</p>

![左側編輯 C++，右側顯示題目說明與範例測試結果](docs/imgs/workspace.png)

## 快速開始

請在同一台 Windows 或 Linux 電腦安裝 VS Code 1.93 以上版本、Python 3，以及 Chrome、Edge、Zen 或 Firefox 的一般桌面版。在 Windows 上，請確認新開的終端機可以執行 `py -3 --version` 或 `python --version`。Browser Sync 目前不支援在 Remote SSH、WSL 或 Dev Containers 視窗登入。

### 1. 安裝擴充功能

Browser Sync 從 2.7.0 版開始支援 Chrome 和 Edge。在 Windows 上使用 Zen 或 Firefox，需要 2.6.0 以上版本。

> 從 GitHub 初版升級時，請先停用 `shironek0o.vscode-leetcode` 並重新載入 VS Code。原本的解答檔和設定會保留，安裝後請用 Browser Sync 重新登入。

在 VS Code 按 `Ctrl+Shift+X` 開啟「擴充功能」，搜尋 `@id:shironek0o.leetcode-shironek0o`，選取 [Leetcode by shironek0o](https://marketplace.visualstudio.com/items?itemName=shironek0o.leetcode-shironek0o)，點選 **Install**。

也可以在終端機執行以下指令。

```bash
code --install-extension shironek0o.leetcode-shironek0o
```

<details>
<summary>無法使用 Marketplace 時，改用 VSIX 安裝</summary>

1. 從 GitHub Releases [下載 `leetcode-by-shironek0o.vsix`](https://github.com/shironek0o/vscode-leetcode/releases/latest/download/leetcode-by-shironek0o.vsix)。
2. 在 VS Code 按 `Ctrl+Shift+P` 開啟命令選擇區，輸入 `VSIX`，選擇 **Extensions: Install from VSIX...**，再選取剛下載的檔案。若出現提示，請按 **Reload** 重新載入。

手動安裝的版本要更新時，下載最新的 VSIX 再安裝一次即可。

</details>

### 2. 設定 Browser Sync

安裝後會出現一次通知，詢問是否設定搭配使用的瀏覽器擴充功能，按 **Set Up** 就能開始。如果先前按了 **Not Now**，可以從 Leetcode 側邊欄上方的 **…** 選單，或按 `Ctrl+Shift+P` 執行 **Leetcode: Set Up Browser Sync**。

選擇你要用的瀏覽器後，VS Code 會準備好檔案、為該瀏覽器註冊本機同步程式，並複製需要的路徑。接著讓設定視窗開著，到瀏覽器完成以下步驟。

**Chrome 或 Edge**

1. 在 Chrome 開啟 `chrome://extensions`，或在 Edge 開啟 `edge://extensions`。
2. 開啟 **Developer mode**（開發人員模式），點選 **Load unpacked**（載入未封裝項目）。
3. 在 Linux 上先選「家目錄」再按 `Ctrl+L`，Windows 則按 `Alt+D`。貼上剛才複製的路徑，按 `Enter` 並選取該資料夾。

**Zen 或 Firefox**

1. 開啟 `about:debugging#/runtime/this-firefox`，點選 **Load Temporary Add-on...**（載入暫用附加元件）。
2. 貼上剛才複製的 `manifest.json` 路徑，開啟該檔案。在 Linux 上，請先按 `Ctrl+L` 再貼上。

### 3. 登入 LeetCode

1. 在 VS Code 的設定視窗按 **Sign In**。如果視窗已經關閉，請從命令選擇區執行 **Leetcode: Sign In**。
2. 在剛才設定的瀏覽器登入 [leetcode.com](https://leetcode.com/)。用 Google 帳號或其他方式登入都可以，已經登入的話直接開啟網站即可。
3. 在已登入的分頁，從瀏覽器的擴充功能選單開啟 **Leetcode Browser Sync**，點選 **同步到 Leetcode**。

如果 Zen 沒有顯示擴充功能按鈕，請將滑鼠移到網址上，點選右側的滑桿圖示，再從 **Extensions**（擴充功能）區塊選取橘色的 **Browser Sync** 圖示。

VS Code 會用預設瀏覽器開啟 LeetCode。如果出現是否開啟外部網站的確認視窗，請先確認網址屬於 `leetcode.com`，再按 **Open**。如果你設定的是另一個瀏覽器，切換過去繼續操作即可，不必更改預設瀏覽器。

看到 VS Code 顯示你的使用者名稱後，就能執行 **Leetcode: Search Problem** 開始解題。VS Code 會在本機保留登入狀態。

### 之後需要重新同步時

- **Chrome 或 Edge**　更新本擴充功能後，請重新執行 **Leetcode: Set Up Browser Sync**。如果瀏覽器仍在使用舊版，請到擴充功能頁面，在 Leetcode Browser Sync 的卡片上按重新載入。
- **Zen 或 Firefox**　瀏覽器重新啟動後會移除暫用附加元件，下次需要同步時再執行一次設定即可。

## 解題流程

按題目標題旁的 **繁中** 切換成繁體中文，按 **EN** 切回英文。VS Code 會記住你的選擇。擴充功能會匿名向力扣中國站取得公開題面，在本機轉成繁中。沒有翻譯時會保留英文，進行中的比賽則沿用原始題面。

1. **開題**　執行 `Leetcode: Search Problem`，或在側邊欄的 **Problems** 選題後按 **Code Now**。已有解答檔時，按編輯器右上角的書本圖示就能重開題目。
2. **跑測資**　在 **Testcase** 修改各個參數，切到 **Source** 貼上原始輸入，或用 **Import** 匯入文字檔。按 **Run** 或在面板裡按 `Ctrl+Enter`，就能逐筆比對 **Output** 和 **Expected**。
3. **提交解答**　按 **Submit** 送交 LeetCode 評測。到 **Submissions** 開啟一筆 **Accepted** 紀錄，點選藍色長條就能看同語言、同執行時間的範例程式碼。綠色長條代表你的執行時間，資料不全時可能不會顯示。用左右箭頭切換範例，按 **My code** 切回自己的提交。
4. **閱讀題解**　在 **Editorial** 看官方解法。**Solutions** 預設顯示力扣中國站的公開題解，可從上方選單切回 LeetCode.com。你可以用關鍵字搜尋、依程式語言篩選，並直接閱讀排版好的數學公式。程式碼上方的工具列可調整字級、切換自動換行或複製原始碼。

<details>
<summary>展開提交結果範例（使用模擬評測資料）</summary>

![左側是提交的 C++ 解答，右側是從執行時間分布圖選取的範例](docs/imgs/submission.png)

</details>

新建的 C++ 檔案會包含 `#include <bits/stdc++.h>` 和 `using namespace std;`。只要檔名像 `1.two-sum.cpp`，就能辨識題目，不需要 `@lc` 註解。要清理舊檔，執行 `Leetcode: Remove LeetCode Markers from Current File` 即可，這項編輯可以復原。

## 比賽模式

按 **Problems** 右上角的獎盃，或執行 `Leetcode: Open Contest`。場次會依狀態分成三組。

| 狀態         | 可以做什麼                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------- |
| **Live**     | 開啟已在 LeetCode 報名的比賽，查看倒數計時，用 **Q1** 到 **Q4** 切換題目。每次提交前都會請你確認。 |
| **Upcoming** | 查看當地開賽時間或前往報名。開賽後就能選題。                                                       |
| **Practice** | 重新開啟已結束的比賽，用一般評測系統練習。                                                         |

C++ 解答會存到 `contests/<contest-slug>/Q1.<problem-slug>.cpp`。切回同一題時會直接開啟原檔，不會覆寫程式碼。

比賽進行中，擴充功能會隱藏提示、官方題解、社群解法和內建的 AI 工具，保留 IntelliSense 和其他擴充功能的設定。[LeetCode 比賽規則](https://leetcode.com/discuss/post/951105/)禁止使用程式碼生成工具或尋求外援。

> [!WARNING]
> **Live** 的 **Run** 和 **Submit** 仍在實驗階段，尚未驗證正式比賽的計分結果。比賽提交失敗時，不會自動改送一般評測。需要回到加入比賽功能前的版本，可以使用 [v2.2.1](https://github.com/shironek0o/vscode-leetcode/tree/v2.2.1)。

### 比賽程式碼回放

想在賽後看官方回放，進入比賽時請選 **Official editor**，選題後從一開始就在 LeetCode 編輯器裡寫程式、測試和提交。題目會在 [VS Code 內建瀏覽器](https://code.visualstudio.com/docs/debugtest/integrated-browser)開啟，可能需要另外登入。若無法開啟內建瀏覽器，可以改用預設瀏覽器。

選 **Open locally** 就能在本機寫程式。按 **Run** 會把當下的程式碼和測資送到 LeetCode。比賽期間按 **Submit**，可以選擇提交方式。

- **Copy & Open Editor** 會把準備送交評測的程式碼複製到剪貼簿，取代原本的內容，並開啟該題的官方比賽頁面。確認帳號和程式語言後，在編輯器裡全選、貼上，檢查無誤後再按頁面上的 **Submit**。外掛不會自動貼上或送出。
- **Submit Directly** 會立刻送出當下的解答。官方編輯器收不到貼上動作和本機編輯紀錄，回放可能是空白的。

貼上程式碼無法補回先前在本機的編輯過程。回放會顯示哪些操作，由 LeetCode 決定。

賽後按 **Rankings & Replay** 開啟該場的官方排名頁，查看有沒有 [Code Replay](https://leetcode.com/discuss/post/5736503/)。

## 設定

| 設定                         | 範例                 | 用途                     |
| ---------------------------- | -------------------- | ------------------------ |
| `leetnotion.workspaceFolder` | `/home/you/leetcode` | 存放題目檔案的資料夾     |
| `leetnotion.defaultLanguage` | `cpp`                | 新檔案使用的程式語言     |
| `leetnotion.enableSideMode`  | `true`               | 在程式碼旁邊開啟題目頁面 |

為了沿用既有設定，設定名稱仍以 `leetnotion` 開頭。

## 疑難排解

如果同步沒有反應，請確認瀏覽器已載入附加元件，而且只有一個 VS Code 視窗在等待登入。若仍無法同步，請到 [GitHub 回報問題](https://github.com/shironek0o/vscode-leetcode/issues)，附上 VS Code 版本、瀏覽器與重現步驟，勿貼出 cookie 或登入資訊。

## 從原始碼建置

如果想自行打包，請先安裝 Git、Node.js 24 以上版本和 pnpm。

```bash
git clone https://github.com/shironek0o/vscode-leetcode.git
cd vscode-leetcode
pnpm install --frozen-lockfile
pnpm run build --out ./leetcode-by-shironek0o.vsix
code --install-extension ./leetcode-by-shironek0o.vsix
```

修改程式碼後，可以用以下指令跑測試、檢查程式碼風格和型別。

```bash
pnpm test
pnpm run lint
pnpm exec tsc --noEmit
```

## 致謝與授權

本專案從 [LeetNotion](https://github.com/leetnotion/vscode-leetnotion) 分支而來，由 [shironek0o](https://github.com/shironek0o) 維護，採用 [MIT 授權](LICENSE)。說明文件的編排參考 [LeetCode for VS Code](https://github.com/LeetCode-OpenSource/vscode-leetcode)。

[LeetCode 圖示](https://leetcode.com/static/images/LeetCode_logo_rvs.png) 屬於 LeetCode。本擴充功能由社群獨立開發，與 LeetCode 官方無關。
