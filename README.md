# Scoreler

Scoreler 1.5.0 introduces Personal Agent, a dedicated chat for scheduling reminders, daily study summaries and hourly school checks. Set up your ManageBac classes in Settings → Personal Agent, then ask the agent to sync. It can organize files, add verified deadlines to the calendar and delegate practice tests, notes and videos to separate chats. Scheduled tasks run while Scoreler is open.

Scoreler is a personal AI agent focused on studying.

English | [简体中文](README.zh-CN.md)

Scoreler is a local-first desktop study companion for students. It combines planning, an AI study assistant, learning materials, and small study tools in one Windows application. The interface supports English and Simplified Chinese.

## Screenshots

The screenshots below use an isolated demonstration profile.

### Personal Agent

![Personal Agent chat with hourly School Sync and a daily study summary](docs/images/en/personal-agent.png)

### School Sync

![Personal Agent settings with an Economics class and hourly sync shortcut](docs/images/en/school-sync.png)

### Daily planning

![Daily planning](docs/images/en/home.png)

### Calendar

![Calendar](docs/images/en/calendar.png)

### Study assistant

![Study assistant](docs/images/en/assistant.png)

### Study workspace

![Study workspace](docs/images/en/workspace.png)

### Notes

![Notes](docs/images/en/notes.png)

### Teaching videos

![Teaching videos](docs/images/en/videos.png)

### Practice tests

![Practice tests](docs/images/en/practice.png)

### Mistake notebook

![Mistake notebook](docs/images/en/mistakes.png)

### Email setup

![Email setup](docs/images/en/email.png)

### Toolbox

![Toolbox](docs/images/en/toolbox.png)

### Dictation practice

![Dictation practice](docs/images/en/dictation.png)

### Toolbox plugins

The [offline Chinese–English translator](https://github.com/HansonFeng123/scoreler-offline-translator) bundles both OPUS-MT models and a browser CPU runtime. Update Scoreler to 1.3.2+, then install its catalogue entry. The package is large because all models are included. Translation text stays inside the isolated tool and no history is saved. Credits: University of Helsinki / OPUS-MT (English→Chinese Apache-2.0; Chinese→English CC-BY-4.0), Xenova ONNX conversions, Transformers.js (Apache-2.0) and ONNX Runtime (MIT). See the plugin README for full provenance, licences and quality limitations.


![Toolbox plugins](docs/images/en/plugins.png)

## Features

- **Planning:** calendar events, classes, homework and exam deadlines; task completion; upcoming reminders; elapsed classes hidden from the daily view.
- **AI study assistant:** conversations, image attachments, tool calls, connected-material search, explanations, and user-requested changes to supported study records. Model capabilities depend on the configured provider.
- **Study workspace:** connect local folders, import documents, browse materials and search indexed content. Connected originals remain in their original folders.
- **Create documents from chat:** Ask Scoreler for a Word document or, in the desktop app, a PDF. Scoreler chooses a relevant existing folder in your connected study workspace or uses the folder you specify. Open the finished file from chat.
- **Notes:** subject folders, drawing and text editing, saved note files, export, and editable “Send to AI” drafts.
- **Teaching videos:** AI-authored lesson scripts rendered locally with Remotion; a subject library, playback, export and lesson discussion. Windows narration uses installed system voices.
- **Practice tests:** subject folders, generated practice papers, attempts, marking guidance, exports and AI discussion. Generated tests are study practice, not official examination papers.
- **Mistake notebook:** subject folders, question/answer/correction screenshots, resolved status, batch selection, PDF/DOCX/PNG export and AI discussion.
- **Memory capsules:** short non-actionable facts in the toolbox that can be created, listed and deleted through the interface or scoped AI tools.
- **Email:** IMAP inbox, search, formatted message reading, clickable links, arrival notifications and AI-assisted summaries. Connection requires a compatible provider and client authorization credentials.
- **Optional campus browser:** explicitly enabled embedded browser, user-configured website shortcuts, persistent sessions and encrypted saved sign-ins. It is disabled initially.
- **Desktop companion:** a draggable pixel pet with daily tasks, completion buttons, reminders, image input, a chat entry point, opening the main window, and screen-edge auto-hide with hover reveal.
- **Appearance:** light/dark modes, four default palettes, and saved custom themes with an RGB background color or local picture and a chosen accent color. The loading screen and running app icon follow your saved appearance. Windows may cache pinned shortcut icons. Drag functions to reorder them or move them between the sidebar and toolbox; a collapsed sidebar keeps its icons accessible.
- **Conversation management:** right-click a recent conversation to delete it after confirmation. Saved study materials, notes and videos remain.
- **Countdown reminders:** the desktop app schedules a system notification when the timer finishes, including while another page is open or the renderer is busy. Windows notification settings apply; the application must remain running.
- **Dictation practice:** Create saved exercises from word-definition pairs in chat images, files or text. Open them from a chat shortcut or the toolbox, type answers, and submit for AI marking against the supplied meaning. Equivalent synonyms are accepted; incomplete definitions may be rejected. Subject folders and exercise cards organize the library. Draft answers and every submitted attempt are saved locally; earlier attempts open read-only. Deletion requires confirmation and removes only the selected exercise and its attempts. Supports PDF/PNG/DOCX export. Exported sheets omit answers unless explicitly selected. Uses the configured default model; generated content and marking need review.
- **Toolbox:** startup guide, countdown timer, stopwatch, choice wheel, random numbers and Markdown-to-PDF export. Clock state survives navigation; countdown completion produces an in-app reminder.
- **Source updates:** check the configured source branch and explicitly apply a reviewed fast-forward update while the app is closed.

### Status and practical limits

The application and its scoped study tools are implemented. Automated checks cover selected storage, UI, privacy and updater behavior; they do not prove compatibility with every AI model, email service, website or Windows configuration. Video rendering, provider capabilities and school-site login compatibility should be verified in the environment where they will be used.

The AI can read saved lesson scripts and sources; this is not equivalent to watching video frames. Email attachments are not read by the email agent, and email sending/deletion are not offered. Embedded-site automation by the AI is not implemented. The embedded browser cannot import passwords from another browser; use the system browser for its existing password manager. Installed-app updates download and build a reviewed source snapshot; they do not download a prebuilt installer.

## Windows requirements

- Windows 10/11, 64-bit; Windows 11 is the current development target.
- Node.js 24 or newer, npm, and Git for Windows.
- Network access to npm dependencies and any services you choose to configure.
- Windows PowerShell and a compatible installed speech voice for narrated videos.
- A Chromium browser for Remotion rendering. The renderer can prepare its required browser on first use, which may download browser files.

No separate Python or FFmpeg installation is required for the implemented local video pipeline. Remotion's platform dependencies supply its renderer and encoding tools. Optional document-conversion integrations may require additional tools; missing integrations should not be interpreted as working conversions.

## Install and run from source

Authenticate with GitHub using your own Git Credential Manager credentials if the repository is private. Never put a GitHub token in tracked files, URLs or chat messages.

```powershell
git clone --branch main https://github.com/HansonFeng123/Scoreler.git
cd Scoreler
npm ci
npm run build
npm run desktop
```

`npm ci` executes dependency installation scripts; Electron may download its runtime. Review dependency licenses and scripts before installation. `npm run desktop` rebuilds and launches the Electron application.

Build steps can also be run individually:

```powershell
npm --workspace inno-agent run build
node scripts/scoreler-video-build.mjs
npm --workspace inno-agent-web run build
```

For a browser-only local server, run `npm start` after building and open the loopback URL printed by the server. Desktop-only email, browser and pet integrations require Electron.

```powershell
npm test
npm run test:desktop
npm run test:integration
```

`test:desktop` includes the Electron helpers, CLI, plugins, updater and ChatGPT client tests. `test:integration` requires a completed build and uses temporary study data and a local synthetic model, including a restart. On Windows, set `$env:SCORELER_TEST_VIDEO='1'` before the integration command to include an actual narrated teaching-video render. Run credential and Electron checks from a normal Windows user session. See the [2026-11-04 verification report](docs/verification-2026-11-04.md) for coverage and limits.

Local Windows packaging is available with `npm run package:win`. It creates local build artifacts; source-repository contents and binary distribution have different licensing considerations. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Configure services

### AI models

Open Settings → Providers and models. Enter a provider name, its documented API type and base URL, your own API key if required, and the exact model ID. Save the provider and select its model in chat. Enable tool calling and image input only when supported by that model and endpoint. These switches do not add capabilities to a model. Provider prices, eligibility, quotas and data policies apply separately.

### Web search

Web research optionally uses a Tavily API key entered in Settings. A model-provider key is not a search key. Search requests go to the search provider; retrieved material may be included in an AI request.

### Email

Enable IMAP with your email provider and obtain an app password or client authorization code when required. Enter the mailbox address, IMAP host, TLS port 993 and authorization code in the email page. Configure an optional webmail URL yourself. OAuth-only or administrator-restricted mailboxes may not support this connection method. An email summary requires both a connected mailbox and a working AI model.

### Embedded browser

Enable the browser in Settings and enter your own HTTPS website addresses. Log in through the website, including any required multi-factor authentication. Saved sessions remain on this device. Website restrictions can prevent embedded login; the system-browser option remains useful for those sites.

### ChatGPT plan sign-in

Scoreler implements the published [OpenAI OAuth flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) and [Responses interface](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), subject to the [official terms](https://openai.com/policies/sign-in-with-chatgpt-terms/). The integration is Scoreler-owned code in packages/scoreler-chatgpt and calls the unmodified official OpenAI SDK through its public API. No Sign in with ChatGPT DevKit code is included or modified. Scoreler is a free, noncommercial, locally running open-source project. No OpenAI endorsement is claimed.

In desktop Settings, near Providers and models, read the privacy notice, explicitly enable plan-use authorization, then choose Continue with ChatGPT. Complete authorization yourself in the official browser page. No password, cookie, session token or another app's credentials should be pasted into Scoreler. Only eligible accounts, plans, workspaces and supported regions can use this feature; do not bypass eligibility or limits. Existing API-key providers remain available separately.

Refresh the account-specific model catalog and choose a model. Reasoning choices appear only when the catalog explicitly advertises them; otherwise the model default is used. The composer also offers model and supported reasoning selection. The official DeepSeek API exposes Off, Low, High and Max for deepseek-flash and deepseek-v4-pro. Reasoning changes give the mascot a different expression while preserving theme colors.

Sign-in and OS-protected encrypted credentials remain in Electron's main process. There is no plaintext fallback or local HTTP API proxy. A native dialog initially confirms each user chat turn, covering its response and tool follow-ups. Its optional “Don’t ask again for messages I send” choice is remembered locally for that connected account; Settings can restore confirmation. Only an active turn registered by the desktop chat UI can use that choice. Background study use requires its own express consent. Its native prompt offers a separate remember-permission checkbox for dictation generation/correction and study automations you enable; Settings can restore that prompt. This grant is bound to the connected account, persists locally and is cleared on disconnect. Saved chat permission alone never grants background access. Declining sends no inference content. Requests use the fixed official Responses endpoint with store:false and stream:true. Relevant instructions, conversation history, selected study memory/material excerpts, supported pictures and local function results are sent to OpenAI. Signing in does not import ChatGPT conversations. Credentials are never sent to the renderer or backend child. Local encrypted storage persists across restart; disconnect removes tokens and attempts revocation. If revocation fails, manage access in ChatGPT settings.

Subscription and app limits apply; this supplies neither unlimited usage nor general API credits. Manage usage/access at https://chatgpt.com/settings/usage. Unsupported account/model capabilities produce an error; hosted file search, image generation, Code Interpreter, hosted MCP, audio/video input and Files uploads are not offered through this flow. Documents use Scoreler's existing local extraction workflow. OS protection does not protect against malicious software already running as the user. Account suspension risk cannot be guaranteed away.

Glass transparency now spans 0–90% and saves locally. The slider changes only the glass tint opacity; blur, brightness and contrast stay fixed across 0–90%. Inputs and modal dialogs stay solid; system reduced-transparency/high-contrast preferences take precedence.

Verification: the user completed official browser authorization through the current adapter. Live checks passed for account-specific model discovery, a short study conversation, a synthetic picture, a local function call and its follow-up. The encrypted connection survived a separate process restart. A clean Windows 1.2.0 package launched and rendered Scoreler with isolated default settings. Automated checks also cover refresh, denial, quota errors, interrupted streams, storage, responsive controls and updater rollback. Simulated failures are not live-account tests, and these checks do not guarantee every account, model, Windows installation or external service will work.

ChatGPT connection settings let you save a SOCKS5/HTTP/HTTPS proxy and independently enable or disable it without losing the address. When disabled, choose system settings or direct access. The setting covers ChatGPT sign-in, account models and study inference only; external browser authorization uses browser settings, and other API providers keep their existing routing. Test connection checks public OpenAI configuration without credentials and does not authorize an account. Proxy credentials are not supported; the saved address stays in the local desktop profile and is excluded from study exports.

Terms review (2026-10-26): the modified DevKit draft was removed from the distribution. Scoreler's own protocol adapter now calls the documented service interfaces and unchanged official OpenAI SDK. Authorization, local encryption, consent, application-only use, subscription limits and disconnect behavior are covered by implementation checks and synthetic tests. This is not OpenAI approval or an account-suspension guarantee. Live verification is tracked separately from simulated failure, refresh and quota tests.

Release regression checks also exercise the actual frontend, preload bridge, backend and main-process flow with a synthetic model: study instructions and 42 tools are advertised, a real local note is created, and its result returns to the follow-up request. These synthetic checks make no OpenAI requests. Provider-selection tests retain configured API models alongside ChatGPT.

### Toolbox plugins

Open Toolbox → Plugins and select **Refresh plugin list** to fetch the independent [plugin catalog](https://github.com/HansonFeng123/scoreler-plugin-catalog), without updating Scoreler. The last valid list is cached locally; the bundled list is available for first use offline. Refreshing never installs or updates packages automatically. List refreshes use the GitHub update proxy option and send no study records or provider credentials. Search the available list. Review author, source, version, compatibility, permissions and checksum before installing. A checksum proves integrity, not safety. Local ZIP import is also available. Installed tools can be opened, disabled, uninstalled or updated from approved catalog sources. A failed update preserves the previous version.

Installed, enabled plugins appear directly in Toolbox. Open a card to run the offline, no-permission tool inside the Scoreler window in an isolated view; use All tools to return. It provides no study-record, provider-key, Node, Electron or network API. Tool state is in memory and disappears when you leave its view. The browser sandbox is not an OS container; browser flaws and resource exhaustion remain possible. Plugins cannot change the catalog. See [plugin format](docs/plugins.md).

The [graphing calculator plugin](https://github.com/HansonFeng123/scoreler-graphing-calculator) is based on Equation.io by Anthony Foster (MIT), with its full license and visible credit. It offers multiple expressions, sliders, implicit equations, inequalities, piecewise functions, parametric curves, derivatives and regression examples using Equation.io syntax. Exact Desmos compatibility is not promised. Cloud saving, file import/export, clipboard integration and background-worker solvers are unavailable; leaving the tool discards graph state. Downloads follow the proxy switch in App updates; proxy downloads require system curl. The proxy address is never passed to plugins.

## Data, backups and privacy

The desktop application normally stores its profile in `%APPDATA%\scoreler-desktop` and study records under `study`. This includes the SQLite database, chat sessions, generated files, notes, videos, configuration and logs. Browser sessions and local preferences also live in the profile. `SCORELER_HOME` or `--scoreler-home=` can select a different study-data home; use a consistent home when restarting.

The browser-only development server defaults to `runtime/scoreler` inside the checkout. It is a separate profile from the desktop default. An empty page after switching launch methods can mean a different data home, rather than deleted records.

To back up, close Scoreler and copy its entire profile, including the study directory and any SQLite companion files. Also back up connected original material folders separately. Keep backups private. Email/browser secrets encrypted by Windows may not be portable to another Windows account or machine; reconnect those services instead of assuming copied credentials will work.

The application uses a loopback backend, normally `127.0.0.1:3000`, with an alternate available port if occupied. This is local to the computer, not a public hosting address.

Local storage does not mean all processing is offline:

- Messages, selected images, relevant retrieved material, and tool results may be sent to the selected AI provider.
- Search queries go to the configured search provider.
- Email connections contact the configured mail server. Email text used in an AI summary is sent to the chosen AI model.
- Embedded websites contact their own servers and store their own cookies/session state.
- Dependency installation, browser preparation and update checks contact their configured download services.

API keys are saved in local provider configuration and should be protected as secrets. Email authorization codes and saved browser sign-ins use the desktop encryption facility. Do not put secrets in memory capsules, source files, screenshots or Git commits. Logs and exports can contain sensitive information; inspect them before sharing. Detailed model-body logging is off by default and should remain off unless deliberately debugging.

## Source updates

The source update channel is declared in `source-update.json`. This edition targets this repository's `main` branch. Each authorized user of a private repository needs their own Git authentication on their device; credentials are not part of the application or update channel file.

Check in Settings → Source updates, or run:

```powershell
npm run update:check
```

After reviewing the returned target commit, save your work and close Scoreler. In the clean checkout, apply exactly that commit:

```powershell
npm run update:apply -- --confirm --expected <40-character-target-commit>
```

The updater checks the checkout root, origin, branch and local modifications. It refuses local divergence and a target changed since review. It fast-forwards the source, runs `npm ci`, then runs the build. A build failure restores the previous source commit; run `npm ci` and `npm run build` again before reopening. User data outside the checkout is not migrated, uploaded or deleted by this updater.

Local Git integration tests cover fetch/apply, dirty-checkout refusal, target changes and source rollback. An installed Windows baseline has been tested through a private-repository source update, including automatic backup, activation and preservation of study-record counts. The installed Windows edition can download and build a reviewed source update from Settings > App updates. Save your work before choosing Update and restart. It closes the app, prepares a managed source runtime under the existing profile, and reopens it. The installed launcher follows that runtime on later launches. This requires Node.js, npm, Git, and access to dependency downloads; it is not a prebuilt EXE download service. Update status and diagnostic logs are stored in the profile updates directory. If a build fails, the previous ready runtime remains selected; review the update log before retrying.

The toolbox includes a calculator with parentheses, percentages, keyboard input and division-by-zero validation. Settings shows the running version and source commit.

## Everyday workflows

### Plan and complete work

Add classes, homework, exams or study sessions in the calendar. The Today page shows remaining classes and unfinished work. Mark tasks complete in the main app or desktop companion. Finished classes disappear from the current-day reminders; saved records remain in the local database.

### Ask the study agent

Choose a configured model and send a question, image or material reference. Models need tool-call support to change supported records and vision support to understand images. Review generated work before using it. Send to AI actions prepare an editable draft rather than sending immediately. Credentials belong in setup forms, not chat.

### Organize study materials

Connect a local folder or import documents, then let indexing finish. Create subject folders for notes, videos, practice tests and mistakes. Generated materials are listed newest first and saved independently of conversations. Use memory capsules for non-actionable facts. Homework, classes, deadlines and other tasks belong in the calendar, even when a request says “remember”.

### Use the toolbox

The calculator supports arithmetic precedence, parentheses, unary signs, percentages and scientific notation. Percent means division by 100; for example, 200 × 15% gives 30. It rejects division by zero and malformed expressions. Other tools include the countdown timer, stopwatch, spin wheel, random integer generator, Markdown PDF export and startup guide. Interface colors follow the chosen theme.

### Use the optional terminal CLI (1.4)

Install the CLI in Settings, open a new terminal, and run `scoreler`. Chat on the left while the daily calendar stays on the right. Use `/new`, `/model`, `/reasoning`, `/image` and `/help`. The component updates with Scoreler. See [setup, commands, privacy and limitations](docs/cli.md).

### Update an installed copy

1. Save open work and open Settings → App updates.
2. Check for updates using your GitHub credentials and repository permissions.
3. Review the available commit and choose Update and restart.
4. Keep the computer online while locked dependencies install and the source builds.
5. Confirm the version and commit shown in Settings after Scoreler reopens.

The installed updater downloads public GitHub source without sign-in. Private repositories use Git Credential Manager for authentication locally; credentials are not saved in the source snapshot or passed as command-line arguments. Enable Automatically prepare updates in Settings to check at startup and every six hours, build new source in the background, and activate it at the next restart. Automatic preparation is off initially. Each update builds in its own version directory. Before activation on restart, Scoreler automatically backs up the existing local profile, then switches the ready marker. If the backup fails, it keeps the previous version. The ready marker changes only after a successful build, so a failed build leaves the previous ready version selected. The installed launcher opens that ready version on subsequent launches. Your study database and configuration remain outside those source directories. Node.js, npm and Git must already be installed; private-repository users need their own authorized GitHub access.

## Update log

### 1.4.6

- Customize Home with resizable widgets, including upcoming events and recent email. Drag a widget to the Windows desktop, set its placement and appearance, or tuck it into a slim edge tab.
- Paste files from Explorer into chat. Attach up to 32 documents, or ask Scoreler to read or save files in Downloads or a location you name for the current turn.
- Read scanned PDFs with local OCR and verify uncertain text against the original page with a vision-capable model. Generate Word or PDF study documents and save interactive study tools to the Toolbox.

### 1.4.5

- Repeat a saved weekly class timetable across the full requested date range in one operation. Keep individual lesson times and room details, skip exact duplicates and specified exceptions, and undo the new lessons in one step.
- Check coverage before ending a scheduling request. If a lesson conflicts, roll back the batch and report the conflict.

### 1.4.4

- Add an optional **Open Scoreler when I sign in to Windows** switch in desktop Settings. It is off by default and uses the installed launcher to open the selected version.
- Retry when the desktop interface fails to load. If the retry fails, show a recovery screen and save local event codes for diagnosis.

### 1.4.3

- Fix session handling, study records, note validation, media downloads and multilingual request decoding. See the [verification report](docs/verification-2026-11-04.md).

### 1.4.2

- Fix update extraction when Windows PowerShell cannot load its optional Archive module. Use the .NET ZIP reader directly, preserve the running version on failure, and include the helper in source and packaged updates.

### 1.4.1

- Protect saved email configuration with atomic writes, encrypted backups and recovery instead of silently showing an empty account.
- Use the Node console runtime for the optional CLI and register an owned Windows Apps shim using native physical paths, including Windows package redirection. Node.js 24+ is required.
- Recognize exact Windows packaged-profile mirrors for standalone notes while retaining traversal/link checks.
- Brand newly prepared Windows runtimes with the saved theme icon and keep preview email notifications from registering production shortcuts.

### 1.4

- Refresh the independent GitHub plugin catalog without updating Scoreler; retain a validated offline cache and require separate review for package installation or updates.

- Add an optional terminal command with Chinese input, image/file attachments, streaming study chat, model/reasoning controls and a daily calendar beside the conversation.
- Reuse the desktop agent, tools, provider settings and saved records. Keep ChatGPT credentials and consent in the existing desktop main process. The terminal command follows the selected Scoreler update.
- Make plugin download progress visible, bring the completed download review into view, and retain the package for an installation retry while its review remains valid.
- Add bilingual Startup toolkit guides for the CLI, plugins, ChatGPT and both proxy settings. Let installed plugins follow the app mode and accent without sharing private settings.
- Publish Windows icons and shortcuts atomically, include native icon sizes, and avoid rewriting unchanged assets.
- See [CLI setup, commands and privacy](docs/cli.md) and the [verification record](docs/verification-1.4.md) for tested workflows and limitations.

### 1.3

- Add a plugin catalogue, reviewed installation and approved updates, including the graphing calculator and offline Chinese–English translator with upstream credits.
- Show installed tools in Toolbox and open them inside the app in isolated views. Simplify cards while retaining descriptions and credits in plugin details.
- Organize dictation by subject, preserve drafts and answer history, support deletion and optional grading instructions.
- Add a separate remembered permission for ChatGPT background study use. Historical release checks remain in the [verification records](docs/verification-1.3.md).

### 1.2

- Add optional ChatGPT plan sign-in, supported model/reasoning selection and retained API providers.
- Add saved proxy options, update download progress and failure recovery; improve glass transparency and the composer.

### 1.1

- Add custom backgrounds/themes, glass materials and theme-aware mascot/Windows icons; repair update startup and conversation deletion.

### 1.0

- Improve the study assistant, calendar, materials, notes, practice, video and local-data workflows.

### 0.8

- Establish the desktop app, bilingual UI, study planning and local materials foundation.

## Troubleshooting

- **Empty history:** check the data home and launch method before creating a new profile. Never delete the existing database as a troubleshooting step.
- **401/403 or missing model:** verify provider permissions, key, base URL and exact model ID.
- **Agent cannot perform actions:** use a model and endpoint with native tool-call support. Image analysis additionally requires vision support.
- **Email login failure:** check IMAP access, TLS host/port and the authorization code; do not repeatedly substitute the website password.
- **Website login failure:** try the system browser. Site compatibility and third-party restrictions vary.
- **Video rendering failure:** check the configured model, browser download access, available disk space and system voice. Generated lesson content needs review for accuracy.
- **Update failure:** run `git status`, confirm the configured origin/branch and authenticate through Git Credential Manager. Preserve local changes before retrying.

## Local music

Open Music from the sidebar. The main playlist includes every imported track. Use **Add MP3** to choose files, or drop supported audio and matching LRC, SRT, VTT, or text lyrics onto the page. Custom playlists can add existing library tracks or import new MP3s, which also appear in the main playlist. You can ask the agent to add music from a connected workspace or a Downloads location named in your request. Add Music from the Home widget picker to use the compact player or send it to the desktop.

## Credits and licensing

The Music player uses Chromium’s HTML audio implementation through Electron and Lucide icons (ISC). Its lyric parser and player interface are part of Scoreler. No songs, lyrics, or cover art are bundled.

Scoreler builds on [Inno Agent](https://github.com/hhyqhh/inno-agent), [Pi](https://github.com/earendil-works/pi), [Remotion](https://www.remotion.dev/), [Electron](https://www.electronjs.org/), [React](https://react.dev/), and [Lucide](https://lucide.dev/), together with the dependencies inventoried in [DEPENDENCIES.json](DEPENDENCIES.json).

Scoreler's own source license is in [LICENSE](LICENSE). Dependency licenses remain separate. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the full texts in `third-party-licenses`. Publishing source that references Remotion is distinct from distributing an installer containing Remotion, FFmpeg and other binaries. Review the relevant terms and corresponding-source requirements before binary distribution. The inventory and checks are not universal legal clearance.
