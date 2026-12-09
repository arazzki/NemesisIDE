# VS Code Parity Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the highest-value VS Code features missing from Nemesis IDE (command palette, quick open, go to line, global search UI, git panel, session restore, problems indicator), each as its own `imp/feat-*` branch that cannot conflict with any other branch.

**Architecture:** One foundation branch (`imp/feat-extension-points`) adds a feature registry: every feature is a folder `src/features/<id>/` (plus optional `server/routes/<id>*.js`) that exports a module describing its commands, sidebar views, status-bar items and overlays. The registry auto-discovers folders (`import.meta.glob`) and server route files, so a feature branch only ever **adds new files** and never edits `App.jsx`, `Sidebar.jsx`, `ActivityBar.jsx`, `StatusBar.jsx`, `EditorArea.jsx` or `server/index.js`. A scope-check script enforces this per branch. Registry build fails on duplicate command ids or keybindings, so cross-feature collisions surface at build time, not at merge time.

**Tech Stack:** React 18 + Vite 6 + Tailwind, `@monaco-editor/react` 4.7 (`DiffEditor`), Express 4 (ESM), `node:test` for unit tests, git CLI via `child_process.spawn` (no shell).

**Spec:** None written. This plan was requested before a written design; the decisions below (Architecture, Global Constraints, per-task Interfaces) are the design. Out of scope and each needing their own brainstorm and plan: **split editor** (needs deep `EditorArea` surgery), **PTY terminal** (native `node-pty` dependency in Electron), **Markdown preview** (needs a previewer extension point in `EditorArea`), **Replace across files**.
Already exists, so not planned: **autosave** (`App.jsx` has a debounced 1s autosave behind `editorSettings.autoSave`; the earlier audit wrongly listed it as missing).

## Prerequisites (not code tasks; the user decides)

1. Commit or stash the uncommitted work on `main` (15 modified/untracked files) so branches can be rebased cleanly.
2. Merge the six existing `imp/*` branches into `main` in this order: `add-tests-and-eslint`, `fix-workspace-path-traversal`, `secure-local-server`, `async-search-and-file-tree`, `split-large-components-lazy-monaco`, `preview-iframe-and-electron-hardening`. A dry-run merge of all six onto the current working tree was conflict-free. This plan needs `npm test`, `npm run lint`, `resolveInside` and the async `/api/search` (with `truncated`) from them.
3. Every branch below is created from that updated `main`. After Task 0 is merged, Tasks 1-7 are independent of each other and can be merged in any order.

## Global Constraints

- UI copy in Bahasa Indonesia (existing UI: "Ukuran Font", "Memuat editor…"). Commands appear in the palette with Indonesian titles.
- Colors only through the `theme` object (`getTheme(id)`), never hard-coded hex. Use `theme.sidebar.*`, `theme.statusBar.*`, `theme.app.*`.
- Pure logic lives in plain `.js` files (no JSX) so `node --test` can import it; JSX files only render.
- No new npm dependencies in Tasks 0-7.
- Any new `spawn` call uses an argument array and never `shell: true`; user paths go after `--` and through `ctx.resolveInside`.
- Branch name `imp/feat-<id>`; one feature per branch; conventional commits (`feat(<id>): ...`).
- Every feature branch must pass `node scripts/check-branch-scope.mjs <id>`, `npm test`, `npm run lint` (0 errors) and `npm run build`.
- Keybinding strings are lowercase, `+`-joined, modifier order `ctrl+shift+alt+key` (e.g. `ctrl+shift+p`); `ctrl` also matches Cmd on macOS.

## Review Focus

1. Workspace with 10 000+ files: Quick Open must stay responsive (results capped at 50, ranking under 200 ms).
2. Paths with spaces, unicode, `#`, `%`, and commit messages with quotes/newlines must reach git and `/api/search` intact and never be shell-interpreted.
3. Shortcut collisions: two features (or a feature and Monaco) binding the same keys; IME composition (`e.isComposing`) must not trigger shortcuts.
4. Workspace that is not a git repository, or a machine without git: the git panel must show an explanation, not crash or spam errors.
5. Session restore when saved files were deleted/renamed, localStorage JSON is corrupt, or the workspace is switched during restore.

---

## File Structure

```
src/features/
  index.js                    glob-loads ./*/index.js -> FeatureModule[]            (Task 0)
  registry.js                 buildRegistry(modules) pure                           (Task 0)
  FeatureHost.jsx             context provider, key dispatcher, onReady runner      (Task 0)
  <id>/index.js               FeatureModule default export                          (Tasks 1-7)
  <id>/logic.js               pure functions, unit-tested                           (Tasks 1-7)
  <id>/*.jsx                  UI components                                         (Tasks 1-7)
src/utils/fuzzy.js            fuzzyScore, fuzzyFilter                               (Task 0)
src/utils/keybinding.js       matchesKeybinding, normalizeKeybinding                (Task 0)
src/utils/tree.js             flattenTree                                           (Task 0)
server/routes/loader.js       loadRoutes(app, ctx, dir)                             (Task 0)
server/routes/<id>*.js        default export register(app, ctx)                     (Task 5)
scripts/check-branch-scope.mjs  isAllowedPath, CLI                                  (Task 0)
tests/*.test.mjs              node:test files
```

**Shared contracts (defined once here, produced by Task 0, consumed by all):**

```js
// FeatureModule (default export of src/features/<id>/index.js)
{
  id: string,                                   // equals folder name
  commands?: Array<{ id: string, title: string, keybinding?: string, hidden?: boolean,
                     allowInModal?: boolean,   // keybinding may fire while a modal overlay is open
                                               // (only for commands that open a replacing overlay)
                     run: (api: FeatureApi) => void | Promise<void> }>,
  sidebarViews?: Array<{ id: string, title: string, icon: React.ComponentType<{size?: number}>,
                         component: React.ComponentType<{ api: FeatureApi, theme: object }> }>,
  statusItems?: Array<{ id: string, align: 'left' | 'right', priority: number,
                        replaces?: 'builtin-branch',   // hides the built-in branch indicator
                        component: React.ComponentType<{ api: FeatureApi, theme: object }> }>,
  overlays?: Array<React.ComponentType<{ api: FeatureApi, theme: object }>>,  // always mounted
  onReady?: (api: FeatureApi) => void | boolean | Promise<void | boolean>,   // true = "I opened the initial files"
}

// TreeNode (from /api/tree): { name: string, path: string, type: 'file'|'directory', children: TreeNode[]|null }
// Tab: { path: string, name: string, content: string, originalContent: string, isDirty: boolean }

// FeatureApi (stable object; getters return latest values)
{
  workspace: { path: string, name: string },
  tree: TreeNode[],
  tabs: Tab[],
  activeTabPath: string | null,
  commands: Command[],                          // all registered commands
  openFile(path: string, opts?: { line?: number, column?: number }): Promise<void>,
  runCommand(id: string): Promise<void>,
  setActiveView(id: string): void,
  getEditor(): import('monaco-editor').editor.IStandaloneCodeEditor | null,
  getMonaco(): typeof import('monaco-editor') | null,
  fetchApi(path: string, init?: RequestInit): Promise<any>,   // JSON; throws Error(message) on !success
  events: { on(name: string, fn: (payload?: any) => void): () => void, emit(name: string, payload?: any): void },
  overlays: {                                   // one-modal-at-a-time (added in the final fix wave)
    open(id: string, close: (reason: 'superseded' | 'escape') => void): void,
                                                // call when the overlay opens: closes every other
                                                // registered overlay with close('superseded'), then
                                                // emits 'overlay:open' {id}; host Esc -> close('escape')
    close(id: string): void,                    // call from the overlay's own close path
    closeTop(): boolean, isOpen(): boolean,
  },
  // events emitted by the host: 'tabs:changed' (only when tab paths, dirty flags or the active tab
  // change - not per keystroke), 'workspace:changed', 'editor:ready', 'overlay:open' {id}
  // Keybinding dispatch: while a modal is open (api.overlays.isOpen() or any [aria-modal="true"])
  // only commands with allowInModal run; others are swallowed. A window-level Esc (bubble phase,
  // skipped if an inner handler called preventDefault) closes the topmost registered overlay.
}
```

Server route context: `ctx = { getWorkspaceDir(): string, resolveInside(rel: string): string, broadcastSSE(data: object): void }`.

---

### Task 0: Extension points (branch `imp/feat-extension-points`)

**Files:**
- Create: `src/utils/fuzzy.js`, `src/utils/keybinding.js`, `src/utils/tree.js`, `src/features/registry.js`, `src/features/index.js`, `src/features/FeatureHost.jsx`, `server/routes/loader.js`, `scripts/check-branch-scope.mjs`
- Modify: `src/App.jsx` (build `FeatureApi`, wrap UI in `<FeatureHost>`, pass `onEditorReady` to `EditorArea`, gate the initial auto-open on `onReady`), `src/components/ActivityBar.jsx` (render contributed sidebar-view icons), `src/components/Sidebar.jsx` (render contributed view when `activeView` matches), `src/components/StatusBar.jsx` (render contributed status items), `src/components/EditorArea.jsx` (call `onEditorReady(editor, monaco)` inside `handleEditorDidMount`), `server/index.js` (`await loadRoutes(...)` before the `DIST_DIR` static/catch-all block)
- Test: `tests/fuzzy.test.mjs`, `tests/keybinding.test.mjs`, `tests/registry.test.mjs`, `tests/tree.test.mjs`, `tests/route-loader.test.mjs`, `tests/branch-scope.test.mjs`

**Interfaces:**
- Produces (exact):
  - `fuzzyScore(query: string, candidate: string): number | null`
  - `fuzzyFilter<T>(query: string, items: T[], getText: (item: T) => string): T[]`
  - `matchesKeybinding(e: {key: string, ctrlKey: boolean, metaKey: boolean, shiftKey: boolean, altKey: boolean, isComposing?: boolean}, combo: string): boolean`
  - `normalizeKeybinding(combo: string): string`
  - `flattenTree(tree: TreeNode[]): string[]`
  - `buildRegistry(modules: FeatureModule[]): { commands, sidebarViews, statusItems, overlays, onReadyHooks }`
  - `loadRoutes(app, ctx, dir: string): Promise<string[]>` (returns loaded file names)
  - `isAllowedPath(featureId: string, path: string): boolean`
  - `useFeatures(): { registry, api, theme }` from `FeatureHost.jsx`

- [ ] **Step 1: Write failing tests for the pure utilities** (`tests/fuzzy.test.mjs`, `tests/keybinding.test.mjs`, `tests/tree.test.mjs`)
  - fuzzy: `fuzzyScore('abc','xaxbxc') !== null`; `fuzzyScore('abd','abc') === null`; `fuzzyScore('', 'anything') === 0`; case-insensitive (`fuzzyScore('APP','app.js') !== null`); `fuzzyScore('app','app.js') > fuzzyScore('app','a_p_p.js')`; `fuzzyFilter('app',['zapper.js','App.jsx'],s=>s)` returns `['App.jsx','zapper.js']`; non-matches are dropped.
  - keybinding: `matchesKeybinding({key:'P',ctrlKey:true,shiftKey:true,metaKey:false,altKey:false},'ctrl+shift+p') === true`; `metaKey:true` also satisfies `ctrl`; extra modifier (alt held) → false; `isComposing:true` → false; `normalizeKeybinding('Shift+Ctrl+P') === 'ctrl+shift+p'`.
  - tree: `flattenTree` returns only `type:'file'` paths, depth-first in tree order, `[]` for `[]`, tolerates `children: null`.
- [ ] **Step 2: Run** `npm test` → FAIL (modules missing).
- [ ] **Step 3: Implement** the three utils with the signatures above. `fuzzyScore`: case-insensitive subsequence match; score rises for consecutive matches, matches at start, and matches after `/ . _ -` or camelCase boundaries; returns `null` when not a subsequence.
- [ ] **Step 4: Run** `npm test` → PASS. Commit `feat(extension-points): fuzzy, keybinding and tree utils`.
- [ ] **Step 5: Write failing registry tests** (`tests/registry.test.mjs`)
  - merges commands/views/statusItems/overlays from two modules; status items sorted by `align` (left first) then ascending `priority`.
  - duplicate command id → `assert.throws(..., /Duplicate command id: x/)`.
  - two commands with same normalized keybinding (`'Ctrl+P'` vs `'ctrl+p'`) → throws `/Duplicate keybinding: ctrl\+p/`.
  - duplicate sidebar view id → throws `/Duplicate sidebar view id/`; module without `id` → throws `/missing id/`.
  - empty `[]` → all arrays empty.
- [ ] **Step 6: Implement** `buildRegistry` in `src/features/registry.js` and `src/features/index.js` exporting `loadFeatureModules()` which returns `Object.values(import.meta.glob('./*/index.js', { eager: true })).map(m => m.default)` filtered to objects with an `id`.
- [ ] **Step 7: Run** `npm test` → PASS. Commit.
- [ ] **Step 8: Write failing tests** `tests/route-loader.test.mjs`: temp dir with `a.js` (default export records the call), `helper.js` (no default export), `loader.js`; `loadRoutes(fakeApp, ctx, dir)` calls `a`'s default with `(app, ctx)`, skips `helper.js` and `loader.js`, returns `['a.js']`; missing dir → `[]` and no throw. `tests/branch-scope.test.mjs`: `isAllowedPath('git-panel','src/features/git-panel/x.jsx')` true; `'server/routes/git-panel.js'`, `'server/routes/git-panel-ops.js'`, `'tests/git-panel.test.mjs'`, `'tests/git-panel-ops.test.mjs'`, `'docs/superpowers/plans/x.md'` true; `'src/App.jsx'`, `'package.json'`, `'src/features/other/x.js'` false.
- [ ] **Step 9: Implement** `loadRoutes` in `server/routes/loader.js` (dynamic `import(pathToFileURL(file))` of every `*.js` except `loader.js`; call default export if a function; log and continue if one route throws) and `scripts/check-branch-scope.mjs` (CLI: runs `git diff --name-only origin/main...HEAD` falling back to `main...HEAD`, exits 1 listing offending files; exports `isAllowedPath`). In `server/index.js` add, before `// Serve frontend build if dist folder exists`: `await loadRoutes(app, { getWorkspaceDir: () => WORKSPACE_DIR, resolveInside: getSafePath, broadcastSSE }, path.join(__dirname, 'routes'));`. The catch-all `app.get('*')` must stay after it.
- [ ] **Step 10: Run** `npm test` → PASS. Commit.
- [ ] **Step 11: Implement `FeatureHost.jsx` and wire the UI** (no unit test; verified in Step 12). `FeatureHost` props: `{ modules, api, theme, children }`; it builds the registry once, provides `useFeatures()`, mounts all `overlays`, installs one `window` `keydown` listener in the capture phase that runs the first command whose keybinding matches (`preventDefault()` + `stopPropagation()`), emits `tabs:changed` when `api.tabs`/`api.activeTabPath` change, and after the workspace has loaded runs every `onReady` and, only if none returned `true`, calls the existing first-file auto-open. `App.jsx`: build `api` with latest-ref pattern (same style as existing `handleSaveFileRef`), implement `openFile(path, {line, column})` as existing `handleOpenFile` then `editor.revealLineInCenter(line)` + `setPosition` (queue until `editor:ready` if the editor is not mounted). The three presentational components read `useFeatures()`; with zero features they render exactly as before.
- [ ] **Step 12: Verify manually with a throwaway feature** (do not commit): create `src/features/_probe/index.js` contributing one command with keybinding `ctrl+shift+9`, one status item, one sidebar view; run `npm run dev`; confirm the shortcut fires once while the cursor is inside Monaco, the status item and activity icon render, then delete `_probe`. Also confirm `ELECTRON`-free dev flow and `npm run build` still pass with zero features.
- [ ] **Step 13: Run** `npm test && npm run lint && npm run build` → all pass. Commit `feat(extension-points): feature registry, host and server route loader`.

---

### Task 1: Command Palette (branch `imp/feat-command-palette`)

**Files:** Create `src/features/command-palette/{index.js,logic.js,Palette.jsx}`; Test `tests/command-palette.test.mjs`.
**Interfaces:** Consumes `fuzzyFilter`, `api.commands`, `api.runCommand`, `api.events`. Produces `rankCommands(query: string, commands: Command[]): Command[]` (drops `hidden`, fuzzy on `title`, empty query keeps registration order).

- [ ] **Step 1: Write failing tests**: `rankCommands('', cmds)` excludes `hidden:true` and preserves order; `rankCommands('sav', [{title:'Simpan Semua'},{title:'Save File'}])` puts `Save File` first and drops non-matches.
- [ ] **Step 2: Run** `npm test` → FAIL. **Step 3: Implement** `rankCommands` in `logic.js`.
- [ ] **Step 4: Implement** `index.js`: id `command-palette`; command `palette.open` (title "Tampilkan Semua Perintah", keybinding `ctrl+shift+p`, `run: api => api.events.emit('command-palette:open')`); overlay `Palette` subscribes to that event, shows a centered input + list (↑/↓ select, Enter runs `api.runCommand(id)` and closes, Esc closes, click outside closes), keybinding shown right-aligned. Autofocus input; restore focus to editor on close via `api.getEditor()?.focus()`.
- [ ] **Step 5: Run** `npm test && npm run lint && npm run build && node scripts/check-branch-scope.mjs command-palette` → pass. Manual check: `Ctrl+Shift+P` from inside Monaco opens the palette and runs a command. Commit `feat(command-palette): add command palette`.

### Task 2: Quick Open (branch `imp/feat-quick-open`)

**Files:** Create `src/features/quick-open/{index.js,logic.js,QuickOpen.jsx}`; Test `tests/quick-open.test.mjs`.
**Interfaces:** Consumes `flattenTree`, `fuzzyScore`, `api.tree`, `api.tabs`, `api.openFile`. Produces `parseQuery(raw: string): { query: string, line?: number }` and `rankFiles(query: string, paths: string[], openPaths: string[], limit?: number): string[]` (default limit 50).

- [ ] **Step 1: Write failing tests**: `parseQuery('app.js:42')` → `{query:'app.js', line:42}`; `parseQuery('app.js:abc')` → `{query:'app.js:abc'}`; `rankFiles('', ['b.js','a.js','c.js'], ['c.js'])` → `['c.js','a.js','b.js']`; `rankFiles('app', ['src/zapper.js','src/App.jsx'], [])` ranks `src/App.jsx` first (basename match outranks directory match); result length ≤ 50; **Review Focus 1:** 10 000 generated paths rank in under 200 ms (`performance.now()`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** both functions; basename matches get a score bonus over full-path matches.
- [ ] **Step 4: Implement** `index.js` (command `quick-open.open`, title "Buka File Cepat…", keybinding `ctrl+p`) and `QuickOpen.jsx` (same overlay behavior as the palette; Enter → `api.openFile(path, {line})`; shows `path` with dimmed directory).
- [ ] **Step 5: Run** `npm test && npm run lint && npm run build && node scripts/check-branch-scope.mjs quick-open`; manual: `Ctrl+P`, type `app:10` opens the file at line 10. Commit `feat(quick-open): add Ctrl+P file switcher`.

### Task 3: Go to Line (branch `imp/feat-go-to-line`)

**Files:** Create `src/features/go-to-line/index.js`; Test `tests/go-to-line.test.mjs`.
**Interfaces:** Consumes `api.getEditor()`. Produces command `editor.gotoLine`.

- [ ] **Step 1: Write failing tests** (import the module; it must not import JSX): `commands[0].id === 'editor.gotoLine'`, keybinding `ctrl+g`; `run({getEditor: () => null})` resolves without throwing; with a fake editor, `run` calls `getAction('editor.action.gotoLine').run()` exactly once and focuses the editor first.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `index.js` (title "Pergi ke Baris…"); no overlay needed, Monaco provides the widget.
- [ ] **Step 4: Run** full checks + `node scripts/check-branch-scope.mjs go-to-line`; manual: `Ctrl+G` shows the widget once (the host dispatcher stops propagation so Monaco's own binding does not double-fire). Commit `feat(go-to-line): add Go to Line command`.

### Task 4: Global Search UI (branch `imp/feat-global-search`)

**Files:** Create `src/features/global-search/{index.js,logic.js,SearchView.jsx}`; Test `tests/global-search.test.mjs`.
**Interfaces:** Consumes existing `GET /api/search` → `{ success, results: [{path,name,matches:[{line,text}]}], totalMatches, truncated }` or `400 { error }`; `api.fetchApi`, `api.openFile`, `api.setActiveView`. Produces `buildSearchUrl(opts: {q: string, matchCase: boolean, wholeWord: boolean, isRegex: boolean}): string` and `summarize(res: {results: any[], totalMatches: number, truncated?: boolean}): string`.

- [ ] **Step 1: Write failing tests**: `buildSearchUrl({q:'a b#%',matchCase:true,wholeWord:false,isRegex:false})` equals `'/api/search?q=a%20b%23%25&matchCase=true&wholeWord=false&isRegex=false'` (**Review Focus 2**); `summarize` → `'5 hasil di 2 file'`, with `truncated:true` appends `' (hasil dipotong)'`, zero results → `'Tidak ada hasil'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `logic.js`.
- [ ] **Step 4: Implement** `index.js`: sidebar view id `search` (Lucide `Search` icon, title "Cari"), command `search.focus` (keybinding `ctrl+shift+f`, run → `api.setActiveView('search')`). `SearchView.jsx`: input + three toggles (Aa, ab, .*), 300 ms debounce, aborts the in-flight request when the query changes, shows server error text inline (invalid/overly complex regex), results grouped by file, click a match → `api.openFile(path, {line})`.
- [ ] **Step 5: Run** full checks + scope check; manual: search a term, click a hit, lands on the line; try regex `(a+)+` and see the inline error. Commit `feat(global-search): add search sidebar view`.

### Task 5: Git Panel (branch `imp/feat-git-panel`)

**Files:** Create `server/routes/git-panel.js` (default `register(app, ctx)`), `server/routes/git-panel-ops.js` (pure/IO helpers), `src/features/git-panel/{index.js,logic.js,GitView.jsx,BranchStatus.jsx,DiffOverlay.jsx}`; Test `tests/git-panel-ops.test.mjs`, `tests/git-panel.test.mjs`.
**Interfaces (server, all JSON `{success, ...}`; existing `/api/git/status` stays untouched):**
- `GET /api/git-panel/changes` → `{ isGit: boolean, branch: string, ahead: number, behind: number, files: [{ path, index, worktree, origPath? }] }`
- `POST /api/git-panel/stage` / `unstage` body `{ paths: string[] }`; `POST /api/git-panel/commit` body `{ message: string }` (400 on empty/whitespace); `GET /api/git-panel/show?path=` → `{ content }` (HEAD version, `''` if untracked).
- `git-panel-ops.js` exports `parsePorcelainZ(out: string): { branch: string, ahead: number, behind: number, files: Array<{path,index,worktree,origPath?}> }` and `runGit(cwd: string, args: string[]): Promise<{ code: number, stdout: string, stderr: string }>` (spawn, no shell).
- UI: sidebar view `git`, status item `BranchStatus` (left, shows branch and change count, click → `api.setActiveView('git')`), `DiffOverlay` using `DiffEditor` from `@monaco-editor/react` (original = HEAD content, modified = working file), opened by `api.events.emit('git-panel:diff', {path})`.

- [ ] **Step 1: Write failing parser tests**: input `'## main...origin/main [ahead 1, behind 2]\0 M a.txt\0?? b.txt\0R  new.txt\0old.txt\0'` → `branch:'main', ahead:1, behind:2` and files `[{path:'a.txt',index:' ',worktree:'M'},{path:'b.txt',index:'?',worktree:'?'},{path:'new.txt',origPath:'old.txt',index:'R',worktree:' '}]`; detached HEAD (`'## HEAD (no branch)\0'`) → `branch:'HEAD'`; empty string → no files.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `parsePorcelainZ` (`git status --porcelain=v1 -b -z` format) and `runGit`.
- [ ] **Step 4: Write failing integration tests** (temp repo via `mkdtemp`, `git init`, local `user.name/email`): stage then commit a file named `sp ace/ünï #1.txt` with message `'fix: "quoted"\nsecond line'`; afterwards `changes` is empty and `git log -1 --format=%B` equals the message (**Review Focus 2**); `unstage` returns it to untracked; empty message rejected; in a plain non-git temp dir `changes` yields `{isGit:false, files:[]}` (**Review Focus 4**); when `git` is not on PATH (`PATH=''`) the same `{isGit:false}` is returned.
- [ ] **Step 5: Implement** the route handlers in `git-panel.js` (paths through `ctx.resolveInside` then made relative, passed after `--`; commit via `git commit -m <message>`; map `ENOENT`/non-repo to `isGit:false`). Run → PASS. Commit `feat(git-panel): server routes`.
- [ ] **Step 6: Implement the UI**: `GitView` lists staged / changes sections with status letters, `+`/`−` buttons (stage/unstage), commit box (Ctrl+Enter commits, disabled when message empty or nothing staged), click file → diff overlay; refreshes on `api.events` `'tabs:changed'`, window focus, and after each action (and when SSE `tree-changed` arrives if `api` exposes it; otherwise 5 s poll while the view is visible). Non-git workspace shows "Folder ini bukan repository git". `BranchStatus` hidden when `isGit` is false. Command `git-panel.focus` (`ctrl+shift+g`).
- [ ] **Step 7: Run** `npm test && npm run lint && npm run build && node scripts/check-branch-scope.mjs git-panel`; manual: edit → appears in panel → stage → commit → status bar count drops; open diff. Commit `feat(git-panel): add source control view, branch status and diff`.

### Task 6: Session Restore (branch `imp/feat-session-restore`)

**Files:** Create `src/features/session-restore/{index.js,logic.js}`; Test `tests/session-restore.test.mjs`.
**Interfaces:** Consumes `flattenTree`, `api.workspace.path`, `api.tree`, `api.tabs`, `api.openFile`, event `tabs:changed`, `onReady` returning `true`. Produces `serializeSession(tabs: Tab[], activeTabPath: string|null): string`, `parseSession(raw: string|null): { paths: string[], active: string|null }`, `sessionKey(workspacePath: string): string` (`'nemesis.session:' + workspacePath`).

- [ ] **Step 1: Write failing tests**: round-trip keeps order and `active`; `parseSession(null)`, `'{not json'`, `'[]'`, and `{"paths":"x"}` all return `{paths:[], active:null}` (**Review Focus 5**); non-string entries are dropped; `active` not in `paths` becomes `null`; `serializeSession` stores paths only (no content).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `logic.js`.
- [ ] **Step 4: Implement** `index.js`: `onReady(api)` reads `localStorage[sessionKey(api.workspace.path)]`, keeps only paths still in `flattenTree(api.tree)` (deleted files skipped), opens them sequentially via `api.openFile`, then re-opens `active`; returns `true` iff at least one file was opened (so the host's default first-file open is skipped only then). Subscribes to `tabs:changed` and writes the session (debounced 300 ms) only after restore finished; ignores events whose workspace differs from the one being restored (**Review Focus 5**, workspace switch). Unsaved edits are intentionally not restored (non-goal).
- [ ] **Step 5: Run** full checks + scope check; manual: open 3 tabs, reload the page, tabs and active tab return; delete one file externally, reload, no error. Commit `feat(session-restore): reopen last tabs per workspace`.

### Task 7: Problems Indicator (branch `imp/feat-problems-panel`)

**Files:** Create `src/features/problems-panel/{index.js,logic.js,ProblemsStatus.jsx,ProblemsOverlay.jsx}`; Test `tests/problems-panel.test.mjs`.
**Interfaces:** Consumes `api.getMonaco()`, event `editor:ready`, `api.openFile`. Produces `countBySeverity(markers: Array<{severity: number}>): { errors: number, warnings: number, infos: number }` (Monaco `MarkerSeverity`: Error 8, Warning 4, Info 2, Hint 1 ignored) and `markerToPath(resourcePath: string): string` (strips the leading `/` Monaco adds to model URIs).

- [ ] **Step 1: Write failing tests**: counts for a mixed array; hints ignored; `[]` → zeros; `markerToPath('/src/a.js') === 'src/a.js'` and `markerToPath('src/a.js') === 'src/a.js'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `logic.js`.
- [ ] **Step 4: Verify the URI shape empirically before writing the UI**: with the dev server running, in the browser console `monaco.editor.getModels()[0].uri.path` for a file opened at tab path `src/a.js`; adjust `markerToPath` if the path differs and note the result in the commit message.
- [ ] **Step 5: Implement** a right-aligned status item `✖ N  ⚠ M` (hidden at zero) that updates on `monaco.editor.onDidChangeMarkers` (subscribed when `editor:ready` fires), click → `problems.open` (keybinding `ctrl+shift+m`) opens `ProblemsOverlay`: list grouped by file with message, `line:col`, click → `api.openFile(path, {line, column})`.
- [ ] **Step 6: Run** full checks + scope check; manual: type `const = ;` in a `.js` file, count appears, click navigates. Commit `feat(problems-panel): add problems counter and list`.

---

## Self-Review

- **Spec coverage:** audit items covered: command palette (1), quick open (2), go to line (3), global search UI (4), git panel + branch status bar + diff (5), session restore (6), problems (7). Deferred with reason: split editor, PTY terminal, Markdown preview, replace across files. Autosave already exists.
- **Conflict guarantee:** after Task 0 each branch adds only `src/features/<id>/**`, `server/routes/<id>*.js`, `tests/<id>*`; enforced by `check-branch-scope.mjs` and duplicate id/keybinding detection in `buildRegistry`. Residual risk: Task 0 itself edits six shared files, so it must land first and be rebased onto the final `main`.
- **Type consistency:** `FeatureApi`, `FeatureModule`, `Tab`, `TreeNode` are defined once in Shared contracts; helper names (`fuzzyFilter`, `flattenTree`, `matchesKeybinding`, `rankCommands`, `rankFiles`, `parseQuery`, `buildSearchUrl`, `summarize`, `parsePorcelainZ`, `runGit`, `serializeSession`, `parseSession`, `sessionKey`, `countBySeverity`, `markerToPath`) are used with the same signatures where consumed.
- **Known gaps:** JSX components have no unit tests (verified by build, lint and the manual checks listed); git panel refresh falls back to polling unless SSE events are exposed by the API.
