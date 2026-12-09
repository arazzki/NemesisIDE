import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { getTemplateForFile } from './templates.js';
import { resolveInside } from './pathSafety.js';
import { loadRoutes } from './routes/loader.js';
import { buildAllowedOrigins, localOnlyGuard, LOOPBACK_BIND } from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

const userHome = process.env.USERPROFILE || process.env.HOME || '.';
const configDir = path.join(userHome, '.nemesis-ide');
const configFile = path.join(configDir, 'workspace.json');

function loadSavedWorkspace() {
  try {
    if (fs.existsSync(configFile)) {
      const data = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (data.workspace && fs.existsSync(data.workspace) && fs.statSync(data.workspace).isDirectory()) {
        return path.resolve(data.workspace);
      }
    }
  } catch (e) {
    console.warn('[Workspace] Failed to load saved config:', e.message);
  }
  return null;
}

function saveWorkspace(dir) {
  try {
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(configFile, JSON.stringify({ workspace: dir }, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Workspace] Failed to save config:', e.message);
  }
}

// Define workspace path (defaults to saved workspace, or local workspace folder)
const savedWorkspace = loadSavedWorkspace();
let WORKSPACE_DIR = savedWorkspace || path.resolve(__dirname, '..', 'workspace');
if (!savedWorkspace && __dirname.includes('app.asar')) {
  WORKSPACE_DIR = path.join(userHome, 'NemesisIDE_Workspace');
}

// Ensure workspace directory exists
if (!fs.existsSync(WORKSPACE_DIR)) {
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
}

const allowedOrigins = buildAllowedOrigins(PORT);

// Security: reject foreign Hosts/Origins before anything else (API runs shell commands).
app.use(localOnlyGuard(allowedOrigins));
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin) || origin === 'null'),
}));
app.use(express.json());

// Serve static workspace files for live web preview
app.use('/workspace-preview', (req, res, next) => {
  express.static(WORKSPACE_DIR)(req, res, next);
});

// Helper: validate and resolve safe paths inside WORKSPACE_DIR
function getSafePath(relativePath) {
  return resolveInside(WORKSPACE_DIR, relativePath);
}

// Helper: create directory only if missing.
// On Windows, fs.mkdirSync('E:\\', { recursive: true }) throws EPERM for drive roots,
// so we must skip mkdir when the directory already exists.
function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Recursively get file tree (async, depth-limited, does not follow symlinked dirs)
const MAX_TREE_DEPTH = 12;
const HIDDEN_EXT = ['.class', '.exe', '.o', '.obj'];

async function getFileTree(dir, relativeTo = WORKSPACE_DIR, depth = 0) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });

  const sortedEntries = entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  const visible = sortedEntries.filter(entry =>
    !entry.name.startsWith('.') &&
    entry.name !== 'node_modules' &&
    !HIDDEN_EXT.some(ext => entry.name.endsWith(ext))
  );

  return Promise.all(visible.map(async entry => {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(relativeTo, fullPath).replace(/\\/g, '/');
    const isDir = entry.isDirectory();

    let children = null;
    if (isDir) {
      children = depth >= MAX_TREE_DEPTH
        ? []
        : await getFileTree(fullPath, relativeTo, depth + 1).catch(() => []);
    }

    return {
      name: entry.name,
      path: relPath,
      type: isDir ? 'directory' : 'file',
      children
    };
  }));
}

// -------------------------------------------------------------
// Real-time File Watcher & Server-Sent Events (SSE)
// -------------------------------------------------------------
const sseClients = new Set();
let workspaceWatcher = null;
const recentlySavedFiles = new Map(); // normalizedRelPath -> timestamp
const pendingChanges = new Map();     // normalizedRelPath -> { eventType, timestamp }
let debounceTimer = null;

function normalizeWatchPath(p) {
  if (!p) return '';
  return p.replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase();
}

function broadcastSSE(data) {
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

function isIgnoredFile(relPath) {
  if (!relPath) return true;
  const n = relPath.replace(/\\/g, '/').toLowerCase();
  return (
    n.startsWith('.git') ||
    n.includes('/.git/') ||
    n.startsWith('node_modules') ||
    n.includes('/node_modules/') ||
    n.startsWith('.nemesis-ide') ||
    n.startsWith('dist/') ||
    n.startsWith('release/') ||
    n.startsWith('build/') ||
    n.endsWith('.tmp') ||
    n.endsWith('.swp') ||
    n.endsWith('~') ||
    n.endsWith('.crswap') ||
    n.endsWith('.blockmap')
  );
}

function processPendingChanges() {
  if (pendingChanges.size === 0) return;

  const entries = Array.from(pendingChanges.entries());
  pendingChanges.clear();

  let hasTreeChange = false;

  for (const [relPath, { eventType }] of entries) {
    // If saved by Nemesis IDE within 6000ms, ignore self-save echo (with case-insensitive normalization)
    const normKey = normalizeWatchPath(relPath);
    const lastSelfSave = recentlySavedFiles.get(normKey);
    if (lastSelfSave && Date.now() - lastSelfSave < 6000) {
      continue;
    }

    const fullPath = path.join(WORKSPACE_DIR, relPath);
    let exists = false;
    let isDir = false;

    try {
      if (fs.existsSync(fullPath)) {
        exists = true;
        isDir = fs.statSync(fullPath).isDirectory();
      }
    } catch (e) {
      exists = false;
    }

    if (eventType === 'rename' || !exists || isDir) {
      hasTreeChange = true;
    }

    if (exists && !isDir) {
      broadcastSSE({
        type: 'file-changed',
        path: relPath,
        name: path.basename(relPath),
        exists: true
      });
    } else if (!exists) {
      broadcastSSE({
        type: 'file-deleted',
        path: relPath,
        name: path.basename(relPath),
        exists: false
      });
    }
  }

  if (hasTreeChange) {
    broadcastSSE({ type: 'tree-changed' });
  }
}

function startWorkspaceWatcher(targetDir) {
  if (workspaceWatcher) {
    try {
      workspaceWatcher.close();
    } catch (e) {}
    workspaceWatcher = null;
  }

  if (!fs.existsSync(targetDir)) return;

  try {
    workspaceWatcher = fs.watch(targetDir, { recursive: true }, (eventType, filename) => {
      if (!filename || isIgnoredFile(filename)) return;

      const normalized = filename.replace(/\\/g, '/');
      pendingChanges.set(normalized, { eventType, timestamp: Date.now() });

      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(processPendingChanges, 150);
    });

    workspaceWatcher.on('error', (err) => {
      console.warn('[Watcher] Error:', err.message);
    });

    console.log(`[Watcher] Mengawasi perubahan file di: ${targetDir}`);
  } catch (err) {
    console.warn('[Watcher] Gagal memulai fs.watch:', err.message);
  }
}

// Start watcher for initial workspace
startWorkspaceWatcher(WORKSPACE_DIR);

// Clean up recentlySavedFiles periodically
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of recentlySavedFiles.entries()) {
    if (now - v > 15000) recentlySavedFiles.delete(k);
  }
}, 10000);

// SSE endpoint for real-time workspace file events
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive'
  });

  sseClients.add(res);

  // Send initial connected payload
  res.write(`data: ${JSON.stringify({ type: 'connected', workspace: WORKSPACE_DIR })}\n\n`);

  const pingInterval = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (e) {
      clearInterval(pingInterval);
      sseClients.delete(res);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(pingInterval);
    sseClients.delete(res);
  });
});

// 0. Get current active workspace
app.get('/api/workspace', (req, res) => {
  res.json({
    success: true,
    path: WORKSPACE_DIR,
    name: path.basename(WORKSPACE_DIR) || WORKSPACE_DIR,
  });
});

// 0. Set active workspace directory
app.post('/api/workspace', (req, res) => {
  try {
    const { dir } = req.body;
    if (!dir) return res.status(400).json({ error: 'Direktori folder wajib diisi.' });

    const targetDir = path.resolve(dir);
    if (!fs.existsSync(targetDir)) {
      return res.status(404).json({ error: 'Folder tidak ditemukan di sistem.' });
    }
    if (!fs.statSync(targetDir).isDirectory()) {
      return res.status(400).json({ error: 'Jalur yang dipilih bukan merupakan folder direktori.' });
    }

    WORKSPACE_DIR = targetDir;
    saveWorkspace(WORKSPACE_DIR);
    startWorkspaceWatcher(WORKSPACE_DIR);
    broadcastSSE({
      type: 'workspace-changed',
      path: WORKSPACE_DIR,
      name: path.basename(WORKSPACE_DIR) || WORKSPACE_DIR
    });

    res.json({
      success: true,
      message: 'Workspace berhasil diganti',
      path: WORKSPACE_DIR,
      name: path.basename(WORKSPACE_DIR) || WORKSPACE_DIR,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 0. Open native folder browser dialog via PowerShell fallback (if not in Electron)
app.post('/api/workspace/pick', (req, res) => {
  if (process.platform === 'win32') {
    const psScript = `
      Add-Type -AssemblyName System.Windows.Forms
      $f = New-Object System.Windows.Forms.FolderBrowserDialog
      $f.Description = "Pilih Folder Project untuk Nemesis IDE"
      $f.ShowNewFolderButton = $true
      if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $f.SelectedPath
      }
    `;
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript]);
    let out = '';
    child.stdout.on('data', d => out += d);
    child.on('close', () => {
      const selected = out.trim();
      if (selected && fs.existsSync(selected) && fs.statSync(selected).isDirectory()) {
        WORKSPACE_DIR = path.resolve(selected);
        saveWorkspace(WORKSPACE_DIR);
        startWorkspaceWatcher(WORKSPACE_DIR);
        broadcastSSE({
          type: 'workspace-changed',
          path: WORKSPACE_DIR,
          name: path.basename(WORKSPACE_DIR) || WORKSPACE_DIR
        });
        return res.json({
          success: true,
          path: WORKSPACE_DIR,
          name: path.basename(WORKSPACE_DIR) || WORKSPACE_DIR
        });
      }
      res.json({ success: false, message: 'Pemilihan folder dibatalkan.' });
    });
  } else {
    res.status(400).json({ error: 'Native dialog fallback hanya didukung di Windows.' });
  }
});

// 1. Get workspace directory tree
app.get('/api/tree', async (req, res) => {
  try {
    const tree = await getFileTree(WORKSPACE_DIR);
    res.json({ success: true, tree });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Read file content
app.get('/api/file', (req, res) => {
  try {
    const filePath = getSafePath(req.query.path);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'File not found' });
    }
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      return res.status(400).json({ success: false, error: 'Target is a directory' });
    }
    const content = fs.readFileSync(filePath, 'utf8');
    res.json({ success: true, content, path: req.query.path, name: path.basename(filePath) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Save / overwrite file
app.post('/api/file', (req, res) => {
  try {
    const { path: reqPath, content } = req.body;
    if (!reqPath) return res.status(400).json({ error: 'Path is required' });
    const filePath = getSafePath(reqPath);
    
    // Mark as self-saved so watcher ignores it
    const normKey = normalizeWatchPath(reqPath);
    recentlySavedFiles.set(normKey, Date.now());

    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, content ?? '', 'utf8');
    res.json({ success: true, message: 'File saved successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Create new file or folder
app.post('/api/create', (req, res) => {
  try {
    const { path: reqPath, type } = req.body;
    if (!reqPath) return res.status(400).json({ error: 'Path is required' });
    const targetPath = getSafePath(reqPath);

    if (fs.existsSync(targetPath)) {
      return res.status(400).json({ success: false, error: 'Item already exists' });
    }

    if (type === 'directory') {
      fs.mkdirSync(targetPath, { recursive: true });
    } else {
      ensureDir(path.dirname(targetPath));
      const fileName = path.basename(targetPath);
      const templateContent = getTemplateForFile(fileName);
      fs.writeFileSync(targetPath, templateContent, 'utf8');
    }

    broadcastSSE({ type: 'tree-changed' });
    res.json({ success: true, message: `${type} created successfully` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Delete file or folder
app.post('/api/delete', (req, res) => {
  try {
    const { path: reqPath } = req.body;
    const targetPath = getSafePath(reqPath);

    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ success: false, error: 'Item not found' });
    }

    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(targetPath);
    }

    broadcastSSE({ type: 'tree-changed' });
    res.json({ success: true, message: 'Item deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Rename file or folder
app.post('/api/rename', (req, res) => {
  try {
    const { oldPath, newPath } = req.body;
    const targetOld = getSafePath(oldPath);
    const targetNew = getSafePath(newPath);

    if (!fs.existsSync(targetOld)) {
      return res.status(404).json({ error: 'Source not found' });
    }
    if (fs.existsSync(targetNew)) {
      return res.status(400).json({ error: 'Target name already exists' });
    }

    ensureDir(path.dirname(targetNew));
    fs.renameSync(targetOld, targetNew);
    res.json({ success: true, message: 'Renamed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Move file or folder into another directory
app.post('/api/move', (req, res) => {
  try {
    const { sourcePath, targetDir } = req.body;
    if (!sourcePath) return res.status(400).json({ error: 'sourcePath is required' });

    const cleanSource = sourcePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const cleanTargetDir = (targetDir || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');

    // Prevent moving a folder into itself or its descendants
    if (cleanTargetDir === cleanSource || cleanTargetDir.startsWith(cleanSource + '/')) {
      return res.status(400).json({ error: 'Tidak dapat memindahkan folder ke dalam dirinya sendiri.' });
    }

    const sourceFullPath = getSafePath(cleanSource);
    const itemName = path.basename(sourceFullPath);
    const destDirFullPath = getSafePath(cleanTargetDir);
    const destFullPath = path.join(destDirFullPath, itemName);

    if (!fs.existsSync(sourceFullPath)) {
      return res.status(404).json({ error: 'Item sumber tidak ditemukan.' });
    }
    if (sourceFullPath === destFullPath) {
      return res.json({ success: true, message: 'Item sudah berada di lokasi tujuan.' });
    }
    if (fs.existsSync(destFullPath)) {
      return res.status(400).json({ error: `Item "${itemName}" sudah ada di folder tujuan.` });
    }

    ensureDir(destDirFullPath);
    fs.renameSync(sourceFullPath, destFullPath);

    res.json({ success: true, message: 'Item berhasil dipindahkan.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Search in workspace files (async, bounded in time/size to avoid blocking the server)
const SEARCH_MAX_RESULTS = 200;
const SEARCH_MAX_FILE_BYTES = 2 * 1024 * 1024;
const SEARCH_MAX_LINE_CHARS = 2000;   // lines longer than this are truncated before matching (ReDoS guard)
const SEARCH_MAX_QUERY_CHARS = 200;
const SEARCH_TIME_BUDGET_MS = 8000;
const SEARCH_SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'release']);
const SEARCH_BINARY_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'ico', 'pdf', 'zip', 'tar', 'gz', 'exe', 'dll', 'class', 'bin', 'woff', 'woff2', 'ttf', 'eot', 'mp4', 'mp3']);

// Heuristic ReDoS guard: reject groups whose body contains a quantifier and that are themselves quantified, e.g. (a+)+
function hasNestedQuantifier(src) {
  return /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*{]/.test(src);
}

app.get('/api/search', async (req, res) => {
  try {
    const query = req.query.q;
    if (!query || typeof query !== 'string' || query.trim() === '') {
      return res.json({ success: true, results: [] });
    }
    if (query.length > SEARCH_MAX_QUERY_CHARS) {
      return res.status(400).json({ success: false, error: 'Query terlalu panjang.' });
    }

    const matchCase = req.query.matchCase === 'true';
    const wholeWord = req.query.wholeWord === 'true';
    const isRegex = req.query.isRegex === 'true';

    let searchRegex;
    try {
      if (isRegex) {
        if (hasNestedQuantifier(query)) {
          return res.status(400).json({ success: false, error: 'Regex terlalu kompleks (quantifier bersarang).' });
        }
        searchRegex = new RegExp(query, matchCase ? 'g' : 'gi');
      } else {
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = wholeWord ? `\\b${escaped}\\b` : escaped;
        searchRegex = new RegExp(pattern, matchCase ? 'g' : 'gi');
      }
    } catch (e) {
      return res.status(400).json({ success: false, error: 'Invalid regular expression' });
    }

    const results = [];
    const deadline = Date.now() + SEARCH_TIME_BUDGET_MS;
    let matchCount = 0;
    let truncated = false;
    let aborted = false;
    req.on('close', () => { aborted = true; });

    const done = () => aborted || matchCount >= SEARCH_MAX_RESULTS || (truncated = Date.now() > deadline);

    async function searchFile(fullPath, name) {
      const stat = await fs.promises.stat(fullPath);
      if (stat.size > SEARCH_MAX_FILE_BYTES) return;

      const content = await fs.promises.readFile(fullPath, 'utf8');
      const lines = content.split(/\r?\n/);
      const fileMatches = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].length > SEARCH_MAX_LINE_CHARS ? lines[i].slice(0, SEARCH_MAX_LINE_CHARS) : lines[i];
        searchRegex.lastIndex = 0;
        if (searchRegex.test(line)) {
          fileMatches.push({
            line: i + 1,
            text: line.length > 200 ? line.slice(0, 200) + '...' : line
          });
          matchCount++;
          if (matchCount >= SEARCH_MAX_RESULTS) break;
        }
      }

      if (fileMatches.length > 0) {
        results.push({
          path: path.relative(WORKSPACE_DIR, fullPath).replace(/\\/g, '/'),
          name,
          matches: fileMatches
        });
      }
    }

    async function searchDir(currentDir) {
      if (done()) return;
      let entries;
      try {
        entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      } catch (e) {
        return;
      }

      for (const entry of entries) {
        if (done()) return;
        if (entry.name.startsWith('.') || SEARCH_SKIP_DIRS.has(entry.name)) continue;

        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await searchDir(fullPath);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).slice(1).toLowerCase();
          if (SEARCH_BINARY_EXTS.has(ext)) continue;
          try {
            await searchFile(fullPath, entry.name);
          } catch (e) {}
        }
      }
    }

    await searchDir(WORKSPACE_DIR);
    if (!aborted) res.json({ success: true, results, totalMatches: matchCount, truncated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Git status endpoint
app.get('/api/git/status', (req, res) => {
  const child = spawn('git', ['status', '--porcelain', '-b'], {
    cwd: WORKSPACE_DIR,
    shell: process.platform === 'win32'
  });

  let out = '';
  let err = '';
  child.stdout.on('data', d => out += d);
  child.stderr.on('data', d => err += d);

  child.on('close', code => {
    if (code !== 0) {
      return res.json({ success: true, isGit: false, branch: '', files: [] });
    }

    const lines = out.split(/\r?\n/).filter(Boolean);
    let branch = 'main';
    const files = [];

    for (const line of lines) {
      if (line.startsWith('## ')) {
        const branchMatch = line.slice(3).match(/^([^.\s]+)/);
        if (branchMatch) branch = branchMatch[1];
      } else if (line.length >= 3) {
        const status = line.slice(0, 2).trim();
        const filePath = line.slice(3).trim();
        files.push({ status, path: filePath, name: path.basename(filePath) });
      }
    }

    res.json({ success: true, isGit: true, branch, files });
  });

  child.on('error', () => {
    res.json({ success: true, isGit: false, branch: '', files: [] });
  });
});

// 9. Multi-Language Runner (Streaming via SSE)
app.get('/api/run', (req, res) => {
  const filePathParam = req.query.path;
  const customCmd = req.query.cmd;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (type, data) => {
    res.write(`data: ${JSON.stringify({ type, data })}\n\n`);
  };

  let command = '';
  let args = [];
  let runCwd = WORKSPACE_DIR;
  let useShell = false;

  if (customCmd) {
    command = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
    args = process.platform === 'win32' ? ['/c', customCmd] : ['-c', customCmd];
    runCwd = WORKSPACE_DIR;
    useShell = false;
    sendEvent('stdout', `> ${customCmd}\n`);
  } else if (filePathParam) {
    const fullPath = getSafePath(filePathParam);
    const ext = path.extname(fullPath).toLowerCase();
    const fileName = path.basename(fullPath);
    const fileNameWithoutExt = path.parse(fileName).name;
    const fileDir = path.dirname(fullPath);
    runCwd = fileDir;

    sendEvent('stdout', `> [Nemesis Runner] Menjalankan ${fileName}...\n----------------------------------------\n`);

    if (ext === '.py') {
      command = 'python';
      args = [fileName];
    } else if (ext === '.js' || ext === '.mjs') {
      command = 'node';
      args = [fileName];
    } else if (ext === '.ts' || ext === '.tsx' || ext === '.jsx') {
      command = 'node';
      const tsxCli = path.resolve(__dirname, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');
      if (fs.existsSync(tsxCli)) {
        args = [tsxCli, fileName];
      } else {
        args = ['--experimental-strip-types', fileName];
      }
    } else if (ext === '.java') {
      command = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
      // Detect if file has a package declaration
      let targetClassName = fileNameWithoutExt;
      try {
        const fileContent = fs.readFileSync(fullPath, 'utf8');
        const pkgMatch = fileContent.match(/^\s*package\s+([\w\.]+)\s*;/m);
        if (pkgMatch) {
          targetClassName = `${pkgMatch[1]}.${fileNameWithoutExt}`;
        }
      } catch (e) {}

      // Compile all .java in directory with javac so multi-class/multi-file projects resolve each other
      const compileCmd = `javac -encoding UTF-8 -d . *.java && java ${targetClassName}`;
      args = process.platform === 'win32' ? ['/c', compileCmd] : ['-c', compileCmd];
    } else if (ext === '.dart') {
      command = 'dart';
      args = ['run', fileName];
      useShell = process.platform === 'win32';
    } else if (ext === '.ps1') {
      command = 'powershell.exe';
      args = ['-ExecutionPolicy', 'Bypass', '-File', fileName];
    } else if (ext === '.bat' || ext === '.cmd') {
      command = 'cmd.exe';
      args = ['/c', fileName];
    } else if (ext === '.sh') {
      const gitBash = 'E:\\Git\\bin\\bash.exe';
      if (fs.existsSync(gitBash)) {
        command = gitBash;
        args = [fileName];
      } else {
        command = 'bash';
        args = [fileName];
      }
    } else if (ext === '.c') {
      command = 'cmd.exe';
      const binDir = path.join(fileDir, '.nemesis_bin');
      ensureDir(binDir);
      const outExe = path.join(binDir, `${fileNameWithoutExt}.exe`);
      const qFile = fileName.includes(' ') ? `"${fileName}"` : fileName;
      const qExe = `"${outExe}"`;
      args = ['/c', `gcc ${qFile} -O2 -s -o ${qExe} && ${qExe}`];
    } else if (ext === '.cpp' || ext === '.cc') {
      command = 'cmd.exe';
      const binDir = path.join(fileDir, '.nemesis_bin');
      ensureDir(binDir);
      const outExe = path.join(binDir, `${fileNameWithoutExt}.exe`);
      const qFile = fileName.includes(' ') ? `"${fileName}"` : fileName;
      const qExe = `"${outExe}"`;
      args = ['/c', `g++ ${qFile} -O2 -s -o ${qExe} && ${qExe}`];
    } else if (ext === '.go') {
      command = 'go';
      args = ['run', fileName];
    } else if (ext === '.rs') {
      command = 'cmd.exe';
      const binDir = path.join(fileDir, '.nemesis_bin');
      ensureDir(binDir);
      const outExe = path.join(binDir, `${fileNameWithoutExt}.exe`);
      const qFile = fileName.includes(' ') ? `"${fileName}"` : fileName;
      const qExe = `"${outExe}"`;
      args = ['/c', `rustc ${qFile} -O -o ${qExe} && ${qExe}`];
    } else if (ext === '.php') {
      command = 'php';
      args = [fileName];
    } else if (ext === '.html' || ext === '.htm') {
      sendEvent('stdout', `[Nemesis IDE] Membuka "${fileName}" di browser web default...\n`);
      if (process.platform === 'win32') {
        command = 'cmd.exe';
        args = ['/c', `start "" "${fileName}"`];
      } else if (process.platform === 'darwin') {
        command = 'open';
        args = [fileName];
      } else {
        command = 'xdg-open';
        args = [fileName];
      }
    } else {
      sendEvent('stderr', `Ekstensi "${ext}" belum memiliki konfigurasi runner otomatis.\nAnda dapat menjalankan perintah kustom lewat input terminal di bawah.\n`);
      sendEvent('exit', { code: 1 });
      res.end();
      return;
    }
  } else {
    sendEvent('stderr', 'Tidak ada file atau perintah yang dipilih.\n');
    sendEvent('exit', { code: 1 });
    res.end();
    return;
  }

  const knownBinPaths = [
    'E:\\msys64\\ucrt64\\bin',
    'E:\\msys64\\usr\\bin',
    'C:\\msys64\\ucrt64\\bin',
    'C:\\msys64\\usr\\bin',
    'E:\\Flutter\\flutter_windows_3.47.5-stable\\flutter\\bin',
  ].filter(p => fs.existsSync(p));

  const currentPath = process.env.PATH || process.env.Path || '';
  const augmentedPath = knownBinPaths.length > 0
    ? `${knownBinPaths.join(';')};${currentPath}`
    : currentPath;

  const spawnEnv = {
    ...process.env,
    PATH: augmentedPath,
    Path: augmentedPath,
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    PYTHONUNBUFFERED: '1',
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
  };

  const isWinCmd = process.platform === 'win32' && (command === 'cmd.exe' || command === 'cmd');

  const child = spawn(command, args, {
    cwd: runCwd,
    env: spawnEnv,
    shell: useShell,
    windowsVerbatimArguments: isWinCmd,
  });

  child.stdout.on('data', (chunk) => {
    sendEvent('stdout', chunk.toString());
  });

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    sendEvent('stderr', text);
    if (/blocked|Device Guard|Application Control|virus|tidak dapat diselesaikan/i.test(text)) {
      sendEvent('stderr', '\n💡 [Info Windows Security]: File executable baru sedang diverifikasi oleh Windows Security / Smart App Control.\nKlik "Run" sekali lagi untuk menjalankan program setelah pemindaian selesai.\nUntuk kenyamanan pengembangan, Anda juga dapat menambahkan folder workspace ke Exclusions di Windows Security (Virus & threat protection -> Exclusions).\n');
    }
  });

  child.on('error', (err) => {
    if (err.code === 'ENOENT') {
      const toolNames = {
        php: { name: 'PHP', url: 'https://windows.php.net/download/' },
        go: { name: 'Go (Golang)', url: 'https://go.dev/dl/' },
        python: { name: 'Python', url: 'https://www.python.org/downloads/' },
        py: { name: 'Python', url: 'https://www.python.org/downloads/' },
        rustc: { name: 'Rust (rustc/cargo)', url: 'https://www.rust-lang.org/tools/install' },
        gcc: { name: 'GCC (MinGW / C Compiler)', url: 'https://winlibs.com/' },
        'g++': { name: 'G++ (MinGW / C++ Compiler)', url: 'https://winlibs.com/' },
        dart: { name: 'Dart SDK', url: 'https://dart.dev/get-dart' },
        java: { name: 'Java JDK', url: 'https://adoptium.net/' },
        node: { name: 'Node.js', url: 'https://nodejs.org/' }
      };
      const info = toolNames[command] || { name: command, url: '' };
      sendEvent('stderr', `\n⚠️ [Runtime Not Found] Program "${info.name}" tidak ditemukan di komputer Anda (PATH)!\n\n` +
        `Penyebab: Bahasa ini membutuhkan compiler/interpreter "${command}" yang belum terpasang di sistem operasi Windows Anda.\n` +
        (info.url ? `Download & Install: ${info.url}\n\n` : '\n') +
        `Catatan: Setelah menginstall ${info.name}, restart Nemesis IDE agar PATH baru terbaca otomatis.\n`);
    } else {
      sendEvent('stderr', `Process error: ${err.message}\n`);
    }
    sendEvent('exit', { code: -1 });
    res.end();
  });

  child.on('close', (code) => {
    sendEvent('stdout', `\n----------------------------------------\nProses selesai dengan kode keluar: ${code}\n`);
    sendEvent('exit', { code });
    res.end();
  });

  req.on('close', () => {
    if (!child.killed) {
      child.kill();
    }
  });
});

// Auto-load feature routes (server/routes/*.js)
await loadRoutes(app, { getWorkspaceDir: () => WORKSPACE_DIR, resolveInside: getSafePath, broadcastSSE }, path.join(__dirname, 'routes'));

// Serve frontend build if dist folder exists (for production & Electron desktop app)
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Export app and server starter function
export { app };

export function startServer(port = PORT) {
  return new Promise((resolve) => {
    const server = app.listen(port, LOOPBACK_BIND, () => {
      console.log(`[Backend] Nemesis IDE berjalan di http://localhost:${port}`);
      console.log(`[Backend] Workspace folder: ${WORKSPACE_DIR}`);
      resolve(server);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`[Backend] Port ${port} sudah aktif.`);
        resolve(null);
      } else {
        console.error('[Backend] Gagal memulai server:', err);
        resolve(null);
      }
    });
  });
}

// Auto-run jika dieksekusi langsung via node server/index.js (bukan di-import oleh Electron)
if (!process.versions.electron) {
  startServer(PORT);
}
