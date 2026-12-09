import React, { useState, useEffect, useRef } from 'react';
import { 
  Folder, FolderOpen, FileCode, FileText, Trash2, 
  FilePlus, FolderPlus, RefreshCw, ChevronRight, ChevronDown,
  Edit2, Check, X, Terminal, Coffee, Sparkles, Layers,
  CornerDownRight
} from 'lucide-react';
import { getFileBadgeColor } from '../utils/languageHelper';
import { getTheme } from '../utils/themeHelper';
import FileTreeItem from './FileTreeItem';
import { useFeatures } from '../features/FeatureHost';

export default function Sidebar({
  activeView,
  tree,
  activeTabPath,
  workspaceInfo,
  onOpenFolder,
  onOpenFile,
  onRefresh,
  onCreateItem,
  onDeleteItem,
  onRenameItem,
  onMoveItem,
  editorSettings,
  setEditorSettings,
  theme: userTheme
}) {
  const theme = userTheme || getTheme(editorSettings?.theme || 'nemesis-dark');
  const { registry, api } = useFeatures();
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [newPrompt, setNewPrompt] = useState(null); // { type: 'file' | 'directory', targetDir: string }
  const [itemNameInput, setItemNameInput] = useState('');
  const [contextMenu, setContextMenu] = useState(null); // { x, y, item, isRoot }
  const [isRootDragOver, setIsRootDragOver] = useState(false);
  const contextMenuRef = useRef(null);

  // Close context menu on click outside
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target)) {
        setContextMenu(null);
      }
    };
    if (contextMenu) {
      window.addEventListener('click', handleOutsideClick);
      window.addEventListener('contextmenu', handleOutsideClick);
    }
    return () => {
      window.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('contextmenu', handleOutsideClick);
    };
  }, [contextMenu]);

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (!itemNameInput.trim() || !newPrompt) return;
    const cleanInput = itemNameInput.trim().replace(/^[\/\\]+/, '');
    const fullPath = newPrompt.targetDir ? `${newPrompt.targetDir}/${cleanInput}` : cleanInput;
    onCreateItem(fullPath, newPrompt.type);
    setNewPrompt(null);
    setItemNameInput('');
  };

  const openContextMenu = (e, item) => {
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 200),
      item,
      isRoot: false
    });
  };

  const openRootContextMenu = (e) => {
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 180),
      y: Math.min(e.clientY, window.innerHeight - 150),
      item: null,
      isRoot: true
    });
  };

  const contributedView = registry.sidebarViews.find((v) => v.id === activeView);
  if (contributedView) {
    const ViewComponent = contributedView.component;
    return <ViewComponent api={api} theme={theme} />;
  }

  if (activeView === 'about') {
    return (
      <div 
        style={{ 
          backgroundColor: theme.sidebar.bg, 
          borderColor: theme.sidebar.border, 
          color: theme.sidebar.text 
        }} 
        className="w-64 border-r p-4 flex flex-col justify-between select-none transition-colors"
      >
        <div>
          <div 
            style={{ 
              backgroundColor: theme.sidebar.cardBg, 
              borderColor: theme.sidebar.cardBorder 
            }} 
            className="flex items-center space-x-2.5 mb-4 p-2.5 rounded-lg border shadow-sm"
          >
            <img src="/emblem.png" alt="Nemesis Logo" className="w-10 h-10 rounded-full object-contain shadow-sm" />
            <div>
              <h2 style={{ color: theme.sidebar.inputText }} className="text-sm font-bold leading-tight">Nemesis IDE</h2>
              <span className="text-[10px] text-blue-500 font-mono">v0.1.1 Desktop</span>
            </div>
          </div>
          <div 
            style={{ 
              backgroundColor: theme.sidebar.cardBg, 
              borderColor: theme.sidebar.cardBorder, 
              color: theme.sidebar.text 
            }} 
            className="p-3 rounded-lg border text-xs space-y-2 mb-4 shadow-sm"
          >
            <p className="font-semibold text-blue-500">Arsitektur Nemesis IDE:</p>
            <ul style={{ color: theme.sidebar.textMuted }} className="list-disc list-inside space-y-1">
              <li><strong style={{ color: theme.sidebar.inputText }}>Editor:</strong> Monaco Engine (Multi-Language Highlight)</li>
              <li><strong style={{ color: theme.sidebar.inputText }}>Frontend:</strong> React + Vite + Tailwind CSS</li>
              <li><strong style={{ color: theme.sidebar.inputText }}>Backend:</strong> Node.js Express (File System & Process Runner)</li>
              <li><strong style={{ color: theme.sidebar.inputText }}>Runtime:</strong> GCC MinGW, Python, Node.js, Java, Dart, PowerShell</li>
            </ul>
          </div>
          <div style={{ color: theme.sidebar.textMuted }} className="text-xs leading-relaxed">
            Dukung 80+ bahasa pemrograman dengan live streaming runner di panel terminal!
          </div>
        </div>
        <div style={{ color: theme.sidebar.textMuted, borderColor: theme.sidebar.border }} className="text-[11px] border-t pt-3">
          Status: Production Ready ⚡
        </div>
      </div>
    );
  }

  if (activeView === 'settings') {
    return (
      <div 
        style={{ 
          backgroundColor: theme.sidebar.bg, 
          borderColor: theme.sidebar.border, 
          color: theme.sidebar.text 
        }} 
        className="w-64 border-r p-4 select-none transition-colors"
      >
        <h2 
          style={{ color: theme.sidebar.headerText }} 
          className="text-sm font-semibold tracking-wide uppercase mb-4"
        >
          Pengaturan Editor
        </h2>

        <div className="space-y-4 text-xs">
          <div>
            <label style={{ color: theme.sidebar.textMuted }} className="block mb-1.5 font-medium">Tema Warna Sintaks & UI</label>
            <select
              value={editorSettings.theme}
              onChange={(e) => setEditorSettings({ ...editorSettings, theme: e.target.value })}
              style={{
                backgroundColor: theme.sidebar.inputBg,
                borderColor: theme.sidebar.inputBorder,
                color: theme.sidebar.inputText
              }}
              className="w-full border rounded px-2.5 py-1.5 outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="nemesis-dark">Nemesis Dark (Vivid Colors)</option>
              <option value="light">Light (Clean Modern)</option>
              <option value="tokyo-night">Tokyo Night (Cyber Neon)</option>
              <option value="vs-dark">Dark (VS Code Default)</option>
              <option value="hc-black">High Contrast</option>
            </select>
          </div>

          <div>
            <label style={{ color: theme.sidebar.textMuted }} className="block mb-1.5 font-medium">Ukuran Font ({editorSettings.fontSize}px)</label>
            <input
              type="range"
              min="11"
              max="24"
              value={editorSettings.fontSize}
              onChange={(e) => setEditorSettings({ ...editorSettings, fontSize: Number(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </div>

          <div>
            <label style={{ color: theme.sidebar.textMuted }} className="block mb-1.5 font-medium">Tab Size</label>
            <select
              value={editorSettings.tabSize}
              onChange={(e) => setEditorSettings({ ...editorSettings, tabSize: Number(e.target.value) })}
              style={{
                backgroundColor: theme.sidebar.inputBg,
                borderColor: theme.sidebar.inputBorder,
                color: theme.sidebar.inputText
              }}
              className="w-full border rounded px-2.5 py-1.5 outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value={2}>2 Spasi</option>
              <option value={4}>4 Spasi</option>
            </select>
          </div>

          <div style={{ borderColor: theme.sidebar.border }} className="pt-2 border-t">
            <label style={{ color: theme.sidebar.text }} className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editorSettings.wordWrap === 'on'}
                onChange={(e) => setEditorSettings({ ...editorSettings, wordWrap: e.target.checked ? 'on' : 'off' })}
                className="accent-blue-500 rounded"
              />
              <span>Word Wrap</span>
            </label>
          </div>

          <div>
            <label style={{ color: theme.sidebar.text }} className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editorSettings.minimap}
                onChange={(e) => setEditorSettings({ ...editorSettings, minimap: e.target.checked })}
                className="accent-blue-500 rounded"
              />
              <span>Tampilkan Minimap</span>
            </label>
          </div>

          <div>
            <label style={{ color: theme.sidebar.text }} className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editorSettings.formatOnSave ?? true}
                onChange={(e) => setEditorSettings({ ...editorSettings, formatOnSave: e.target.checked })}
                className="accent-blue-500 rounded"
              />
              <span>Format Dokumen on Save</span>
            </label>
          </div>

          <div>
            <label style={{ color: theme.sidebar.text }} className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editorSettings.autoSave ?? true}
                onChange={(e) => setEditorSettings({ ...editorSettings, autoSave: e.target.checked })}
                className="accent-blue-500 rounded"
              />
              <span>Auto Save (Simpan Otomatis saat mengetik)</span>
            </label>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div 
      style={{ 
        backgroundColor: theme.sidebar.bg, 
        borderColor: theme.sidebar.border, 
        color: theme.sidebar.text 
      }} 
      className="w-64 border-r flex flex-col h-full select-none relative transition-colors"
    >
      {/* Workspace Header */}
      <div 
        style={{ borderColor: theme.sidebar.border }} 
        className="flex items-center justify-between px-3 py-2.5 border-b"
      >
        {selectedFolder ? (
          <div className="flex items-center space-x-1.5 min-w-0">
            <span style={{ color: theme.sidebar.textMuted }} className="text-[10px] font-bold uppercase tracking-wider">LOKASI:</span>
            <div 
              className="flex items-center space-x-1 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] px-1.5 py-0.5 rounded truncate max-w-[105px]" 
              title={`Target Folder: /${selectedFolder} (Klik 'x' untuk batal)`}
            >
              <Folder size={11} className="text-amber-400 shrink-0" />
              <span className="truncate">{selectedFolder.split('/').pop()}</span>
              <button 
                onClick={(e) => { e.stopPropagation(); setSelectedFolder(null); }} 
                className="hover:text-white ml-0.5"
                title="Batal pilih folder (kembali ke root)"
              >
                <X size={10} />
              </button>
            </div>
          </div>
        ) : (
          <div 
            className="flex items-center space-x-1.5 truncate max-w-[125px] cursor-pointer group/title"
            onClick={() => onOpenFolder && onOpenFolder()}
            title={`Project: ${workspaceInfo?.path || 'Workspace'}\nKlik untuk ganti folder project (Ctrl+O)`}
          >
            <FolderOpen size={14} className="text-blue-400 shrink-0 group-hover/title:text-blue-300" />
            <span 
              style={{ color: theme.sidebar.headerText }} 
              className="text-xs font-bold tracking-wider uppercase truncate"
            >
              {workspaceInfo?.name || 'WORKSPACE'}
            </span>
          </div>
        )}

        <div className="flex items-center space-x-1">
          <button
            onClick={() => onOpenFolder && onOpenFolder()}
            title="Buka Folder Project (Desktop / PC) [Ctrl+O]"
            style={{ color: theme.isLight ? '#4b5563' : '#a1a1aa' }}
            className="p-1 hover:bg-zinc-500/20 hover:text-white rounded transition-colors"
          >
            <FolderOpen size={14} />
          </button>
          <button
            onClick={() => {
              setNewPrompt({ type: 'file', targetDir: selectedFolder || '' });
              setItemNameInput('');
            }}
            title={selectedFolder ? `File Baru di /${selectedFolder}` : 'File Baru di Root'}
            style={{ color: theme.isLight ? '#4b5563' : '#a1a1aa' }}
            className="p-1 hover:bg-zinc-500/20 hover:text-white rounded transition-colors"
          >
            <FilePlus size={14} />
          </button>
          <button
            onClick={() => {
              setNewPrompt({ type: 'directory', targetDir: selectedFolder || '' });
              setItemNameInput('');
            }}
            title={selectedFolder ? `Folder Baru di /${selectedFolder}` : 'Folder Baru di Root'}
            style={{ color: theme.isLight ? '#4b5563' : '#a1a1aa' }}
            className="p-1 hover:bg-zinc-500/20 hover:text-white rounded transition-colors"
          >
            <FolderPlus size={14} />
          </button>
          <button
            onClick={onRefresh}
            title="Refresh File Tree"
            style={{ color: theme.isLight ? '#4b5563' : '#a1a1aa' }}
            className="p-1 hover:bg-zinc-500/20 hover:text-white rounded transition-colors"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Input Modal for New File / Folder */}
      {newPrompt && (
        <form 
          onSubmit={handleCreateSubmit} 
          style={{ 
            backgroundColor: theme.sidebar.cardBg, 
            borderColor: theme.sidebar.border 
          }}
          className="p-2 border-b transition-colors"
        >
          <div className="flex items-center justify-between mb-1 text-[11px]">
            <span style={{ color: theme.sidebar.text }} className="font-medium truncate">
              Buat {newPrompt.type === 'directory' ? 'Folder' : 'File'} di: <span className="text-blue-400 font-mono">{newPrompt.targetDir ? `/${newPrompt.targetDir}` : 'Root'}</span>
            </span>
            <button
              type="button"
              onClick={() => setNewPrompt(null)}
              className="text-zinc-400 hover:text-zinc-200 ml-1"
            >
              <X size={12} />
            </button>
          </div>
          <div className="flex items-center space-x-1">
            <input
              type="text"
              autoFocus
              placeholder={newPrompt.type === 'directory' ? 'components atau sub/folder' : 'index.js atau sub/index.js'}
              value={itemNameInput}
              onChange={(e) => setItemNameInput(e.target.value)}
              style={{
                backgroundColor: theme.sidebar.inputBg,
                borderColor: theme.sidebar.inputBorder,
                color: theme.sidebar.inputText
              }}
              className="flex-1 border rounded px-2 py-1 text-xs outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-500 text-white px-2 py-1 rounded text-xs font-medium"
            >
              Buat
            </button>
          </div>
        </form>
      )}

      {/* File Tree List */}
      <div 
        onContextMenu={openRootContextMenu}
        onDragOver={(e) => {
          e.preventDefault();
          setIsRootDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsRootDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsRootDragOver(false);
          const sourcePath = e.dataTransfer.getData('text/plain');
          if (sourcePath && onMoveItem) {
            onMoveItem(sourcePath, '');
          }
        }}
        className={`flex-1 overflow-y-auto py-2 px-1 transition-colors ${
          isRootDragOver ? 'bg-blue-950/20 border-2 border-dashed border-blue-500/50' : ''
        }`}
      >
        {tree.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs space-y-3" style={{ color: theme.sidebar.emptyText }}>
            <p style={{ color: theme.sidebar.textMuted }}>Folder project ini kosong.</p>
            <div className="flex flex-col space-y-2">
              <button
                onClick={() => {
                  setNewPrompt({ type: 'file', targetDir: '' });
                  setItemNameInput('');
                }}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white py-1.5 px-3 rounded flex items-center justify-center space-x-1.5 font-medium transition-colors"
              >
                <FilePlus size={14} />
                <span>Buat File Baru</span>
              </button>
              <button
                onClick={() => onOpenFolder && onOpenFolder()}
                style={{
                  backgroundColor: theme.sidebar.cardBg,
                  borderColor: theme.sidebar.cardBorder,
                  color: theme.sidebar.text
                }}
                className="w-full py-1.5 px-3 rounded flex items-center justify-center space-x-1.5 border transition-colors hover:opacity-90"
              >
                <FolderOpen size={14} className="text-amber-400" />
                <span>Buka Folder Lain (Desktop / PC)</span>
              </button>
            </div>
          </div>
        ) : (
          tree.map((item) => (
            <FileTreeItem
              key={item.path}
              item={item}
              level={0}
              activeTabPath={activeTabPath}
              selectedFolder={selectedFolder}
              onSelectFolder={setSelectedFolder}
              onOpenFile={onOpenFile}
              onDelete={onDeleteItem}
              onRename={onRenameItem}
              onCreate={onCreateItem}
              onMove={onMoveItem}
              onContextMenu={openContextMenu}
              theme={theme}
            />
          ))
        )}
      </div>

      {/* Floating Context Menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          style={{ 
            top: `${contextMenu.y}px`, 
            left: `${contextMenu.x}px`,
            backgroundColor: theme.sidebar.contextMenuBg,
            borderColor: theme.sidebar.contextMenuBorder,
            color: theme.sidebar.text
          }}
          className="fixed border rounded-md shadow-2xl py-1 text-xs z-50 min-w-[160px] select-none"
        >
          {contextMenu.isRoot ? (
            <>
              <button
                onClick={() => {
                  onOpenFolder && onOpenFolder();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FolderOpen size={13} className="text-amber-400" />
                <span>Buka Folder Project...</span>
              </button>
              <div style={{ borderColor: theme.sidebar.border }} className="border-t my-1" />
              <button
                onClick={() => {
                  setNewPrompt({ type: 'file', targetDir: '' });
                  setItemNameInput('');
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FilePlus size={13} className="text-blue-400" />
                <span>File Baru</span>
              </button>
              <button
                onClick={() => {
                  setNewPrompt({ type: 'directory', targetDir: '' });
                  setItemNameInput('');
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FolderPlus size={13} className="text-amber-400" />
                <span>Folder Baru</span>
              </button>
              <div style={{ borderColor: theme.sidebar.border }} className="border-t my-1" />
              <button
                onClick={() => {
                  onRefresh();
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <RefreshCw size={13} className="text-zinc-400" />
                <span>Refresh</span>
              </button>
            </>
          ) : contextMenu.item.type === 'directory' ? (
            <>
              <button
                onClick={() => {
                  setSelectedFolder(contextMenu.item.path);
                  setNewPrompt({ type: 'file', targetDir: contextMenu.item.path });
                  setItemNameInput('');
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FilePlus size={13} className="text-blue-400" />
                <span>File Baru di Sini</span>
              </button>
              <button
                onClick={() => {
                  setSelectedFolder(contextMenu.item.path);
                  setNewPrompt({ type: 'directory', targetDir: contextMenu.item.path });
                  setItemNameInput('');
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FolderPlus size={13} className="text-amber-400" />
                <span>Folder Baru di Sini</span>
              </button>
              <div style={{ borderColor: theme.sidebar.border }} className="border-t my-1" />
              <button
                onClick={() => {
                  const newName = prompt('Nama baru:', contextMenu.item.name);
                  if (newName && newName !== contextMenu.item.name) {
                    const parts = contextMenu.item.path.split('/');
                    parts.pop();
                    const parentDir = parts.join('/');
                    const newPath = parentDir ? `${parentDir}/${newName}` : newName;
                    onRenameItem(contextMenu.item.path, newPath);
                  }
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <Edit2 size={13} className="text-zinc-400" />
                <span>Ubah Nama</span>
              </button>
              <button
                onClick={() => {
                  if (confirm(`Yakin ingin menghapus folder ${contextMenu.item.name}?`)) {
                    onDeleteItem(contextMenu.item.path);
                  }
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-red-600 hover:text-white flex items-center space-x-2 text-red-400"
              >
                <Trash2 size={13} />
                <span>Hapus Folder</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  onOpenFile(contextMenu.item.path);
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <FileCode size={13} className="text-blue-400" />
                <span>Buka File</span>
              </button>
              <button
                onClick={() => {
                  const newName = prompt('Nama baru:', contextMenu.item.name);
                  if (newName && newName !== contextMenu.item.name) {
                    const parts = contextMenu.item.path.split('/');
                    parts.pop();
                    const parentDir = parts.join('/');
                    const newPath = parentDir ? `${parentDir}/${newName}` : newName;
                    onRenameItem(contextMenu.item.path, newPath);
                  }
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center space-x-2"
              >
                <Edit2 size={13} className="text-zinc-400" />
                <span>Ubah Nama</span>
              </button>
              <div style={{ borderColor: theme.sidebar.border }} className="border-t my-1" />
              <button
                onClick={() => {
                  if (confirm(`Yakin ingin menghapus file ${contextMenu.item.name}?`)) {
                    onDeleteItem(contextMenu.item.path);
                  }
                  setContextMenu(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-red-600 hover:text-white flex items-center space-x-2 text-red-400"
              >
                <Trash2 size={13} />
                <span>Hapus File</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
