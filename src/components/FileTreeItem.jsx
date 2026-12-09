import React, { useState } from 'react';
import {
  Folder, FolderOpen, FileCode, FileText, Trash2,
  FilePlus, FolderPlus, ChevronRight, ChevronDown,
  Edit2, Check, Terminal, Coffee, Sparkles
} from 'lucide-react';
import { getFileBadgeColor } from '../utils/languageHelper';
import { getTheme } from '../utils/themeHelper';

export default function FileTreeItem({ 
  item, 
  level = 0, 
  activeTabPath, 
  selectedFolder,
  onSelectFolder,
  onOpenFile, 
  onDelete, 
  onRename,
  onCreate,
  onMove,
  onContextMenu,
  theme: userTheme
}) {
  const theme = userTheme || getTheme('nemesis-dark');
  const [isOpen, setIsOpen] = useState(true);
  const [isRenaming, setIsRenaming] = useState(false);
  const [newName, setNewName] = useState(item.name);
  const [inlineCreate, setInlineCreate] = useState(null); // { type: 'file' | 'directory' }
  const [inlineName, setInlineName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const isDirectory = item.type === 'directory';
  const isSelected = activeTabPath === item.path;
  const isFolderActive = selectedFolder === item.path;

  const handleRenameSubmit = (e) => {
    e.stopPropagation();
    if (newName && newName !== item.name) {
      const parts = item.path.split('/');
      parts.pop();
      const parentDir = parts.join('/');
      const newPath = parentDir ? `${parentDir}/${newName}` : newName;
      onRename(item.path, newPath);
    }
    setIsRenaming(false);
  };

  const handleInlineSubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!inlineName.trim()) return;
    const targetPath = `${item.path}/${inlineName.trim()}`;
    onCreate(targetPath, inlineCreate.type);
    setInlineCreate(null);
    setInlineName('');
  };

  const getFileIcon = (filePath) => {
    const ext = filePath.split('.').pop().toLowerCase();
    const badgeColor = getFileBadgeColor(filePath).split(' ')[0] || 'text-zinc-400';

    if (ext === 'java') return <Coffee size={15} className="text-orange-500 shrink-0" />;
    if (ext === 'dart') return <Sparkles size={15} className="text-cyan-400 shrink-0" />;
    if (ext === 'sh' || ext === 'ps1' || ext === 'bat' || ext === 'cmd') {
      return <Terminal size={15} className="text-lime-400 shrink-0" />;
    }
    if (ext === 'md' || ext === 'txt') return <FileText size={15} className="text-teal-300 shrink-0" />;
    return <FileCode size={15} className={`${badgeColor} shrink-0`} />;
  };

  return (
    <div>
      <div
        draggable={!isRenaming}
        onDragStart={(e) => {
          e.stopPropagation();
          e.dataTransfer.setData('text/plain', item.path);
        }}
        onDragOver={(e) => {
          if (isDirectory) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (isDirectory) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
          }
        }}
        onDrop={(e) => {
          if (isDirectory) {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
            const sourcePath = e.dataTransfer.getData('text/plain');
            if (sourcePath && sourcePath !== item.path) {
              onMove(sourcePath, item.path);
            }
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(e, item);
        }}
        onClick={() => {
          if (isDirectory) {
            setIsOpen(!isOpen);
            onSelectFolder(isFolderActive ? null : item.path);
          } else {
            onOpenFile(item.path);
          }
        }}
        style={{ 
          paddingLeft: `${level * 12 + 10}px`,
          color: isSelected ? undefined : theme.sidebar.text
        }}
        className={`group flex items-center justify-between py-1.5 pr-2 text-sm cursor-pointer rounded transition-all ${
          isDragOver
            ? 'bg-blue-600/30 border border-dashed border-blue-400 text-blue-200'
            : isSelected
            ? theme.sidebar.itemActive
            : isFolderActive
            ? (theme.isLight ? 'bg-amber-100 text-amber-900 border-l-2 border-amber-500 font-medium' : 'bg-amber-500/10 text-amber-200 border-l-2 border-amber-400')
            : `${theme.sidebar.itemHover}`
        }`}
      >
        <div className="flex items-center space-x-2 truncate flex-1 min-w-0 mr-1">
          {isDirectory ? (
            <span className="text-zinc-400 flex items-center shrink-0">
              {isOpen ? <ChevronDown size={14} className="mr-0.5" /> : <ChevronRight size={14} className="mr-0.5" />}
              {isOpen ? <FolderOpen size={15} className="text-amber-400" /> : <Folder size={15} className="text-amber-400" />}
            </span>
          ) : (
            getFileIcon(item.path)
          )}

          {isRenaming ? (
            <div className="flex items-center space-x-1" onClick={(e) => e.stopPropagation()}>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameSubmit(e);
                  if (e.key === 'Escape') setIsRenaming(false);
                }}
                autoFocus
                style={{
                  backgroundColor: theme.sidebar.inputBg,
                  borderColor: theme.sidebar.inputBorder,
                  color: theme.sidebar.inputText
                }}
                className="border rounded px-1.5 py-0.5 text-xs outline-none w-28"
              />
              <button onClick={handleRenameSubmit} className="text-emerald-400 hover:text-emerald-300 p-0.5">
                <Check size={13} />
              </button>
              <button onClick={() => setIsRenaming(false)} className="text-zinc-400 hover:text-zinc-200 p-0.5">
                <X size={13} />
              </button>
            </div>
          ) : (
            <span className="truncate text-xs select-none">{item.name}</span>
          )}
        </div>

        {/* Hover Action Buttons */}
        {!isRenaming && (
          <div className="hidden group-hover:flex items-center space-x-1 opacity-90">
            {isDirectory && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(true);
                    setInlineCreate({ type: 'file' });
                    setInlineName('');
                  }}
                  title={`File Baru di /${item.name}`}
                  className="p-1 hover:bg-[#3f3f46] text-zinc-400 hover:text-white rounded"
                >
                  <FilePlus size={13} />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(true);
                    setInlineCreate({ type: 'directory' });
                    setInlineName('');
                  }}
                  title={`Folder Baru di /${item.name}`}
                  className="p-1 hover:bg-[#3f3f46] text-zinc-400 hover:text-white rounded"
                >
                  <FolderPlus size={13} />
                </button>
              </>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsRenaming(true);
              }}
              title="Ubah Nama"
              className="p-1 hover:bg-[#3f3f46] text-zinc-400 hover:text-white rounded"
            >
              <Edit2 size={12} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(`Yakin ingin menghapus ${item.name}?`)) {
                  onDelete(item.path);
                }
              }}
              title="Hapus"
              className="p-1 hover:bg-red-900/50 text-zinc-400 hover:text-red-400 rounded"
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>

      {/* Directory Contents & Inline Creation */}
      {isDirectory && isOpen && (
        <div>
          {/* Inline input directly inside this folder */}
          {inlineCreate && (
            <div
              style={{ paddingLeft: `${(level + 1) * 12 + 10}px` }}
              className="flex items-center space-x-1.5 py-1 pr-2 bg-blue-950/40 border-l-2 border-blue-500 rounded my-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-zinc-400 shrink-0">
                {inlineCreate.type === 'directory' ? (
                  <Folder size={14} className="text-amber-400" />
                ) : (
                  <FileCode size={14} className="text-blue-400" />
                )}
              </span>
              <input
                type="text"
                value={inlineName}
                onChange={(e) => setInlineName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleInlineSubmit(e);
                  if (e.key === 'Escape') setInlineCreate(null);
                }}
                autoFocus
                placeholder={inlineCreate.type === 'directory' ? 'nama-folder' : 'nama-file.ext'}
                style={{
                  backgroundColor: theme.sidebar.inputBg,
                  borderColor: theme.sidebar.inputBorder,
                  color: theme.sidebar.inputText
                }}
                className="border rounded px-1.5 py-0.5 text-xs outline-none flex-1 min-w-0"
              />
              <button
                onClick={handleInlineSubmit}
                title="Konfirmasi"
                className="text-emerald-400 hover:text-emerald-300 p-0.5"
              >
                <Check size={13} />
              </button>
              <button
                onClick={() => setInlineCreate(null)}
                title="Batal"
                className="text-zinc-400 hover:text-zinc-200 p-0.5"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* Children items */}
          {item.children && item.children.length > 0 ? (
            item.children.map((child) => (
              <FileTreeItem
                key={child.path}
                item={child}
                level={level + 1}
                activeTabPath={activeTabPath}
                selectedFolder={selectedFolder}
                onSelectFolder={onSelectFolder}
                onOpenFile={onOpenFile}
                onDelete={onDelete}
                onRename={onRename}
                onCreate={onCreate}
                onMove={onMove}
                onContextMenu={onContextMenu}
                theme={theme}
              />
            ))
          ) : (
            !inlineCreate && (
              <div
                style={{ 
                  paddingLeft: `${(level + 1) * 12 + 10}px`,
                  color: theme.sidebar.emptyText
                }}
                className="py-1 px-2 text-[11px] italic flex items-center justify-between group/empty"
              >
                <span>(folder kosong)</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setInlineCreate({ type: 'file' });
                    setInlineName('');
                  }}
                  className="hidden group-hover/empty:inline-flex items-center text-blue-400 hover:text-blue-300 text-[10px] ml-2"
                >
                  + buat file
                </button>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
