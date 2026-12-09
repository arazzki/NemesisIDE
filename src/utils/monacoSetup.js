import { registerAllSnippets } from './snippets';
import { registerHtmlCompletions } from './htmlHelper';

// Configure Monaco before the editor mounts: HTML defaults, custom themes and
// completion/snippet providers. Kept out of EditorArea so that component stays small.
export function setupMonaco(monaco, editorSettings = {}) {
  // HTML formatting defaults
  if (monaco.languages && monaco.languages.html) {
    monaco.languages.html.htmlDefaults.setOptions({
      format: {
        tabSize: editorSettings.tabSize || 2,
        insertSpaces: true,
        wrapLineLength: 120,
        unformatted: 'wbr',
        contentUnformatted: 'pre,code,textarea',
        indentInnerHtml: true,
        preserveNewLines: true,
        maxPreserveNewLines: 2,
        indentHandlebars: false,
        endWithNewline: false,
        extraLiners: 'head, body, /html',
        wrapAttributes: 'auto'
      }
    });
  }

  // Theme 1: Nemesis Dark (One Dark Pro inspired)
  monaco.editor.defineTheme('nemesis-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'c678dd', fontStyle: 'bold' },
      { token: 'keyword.control', foreground: 'c678dd', fontStyle: 'bold' },
      { token: 'type', foreground: 'e5c07b', fontStyle: 'bold' },
      { token: 'type.identifier', foreground: 'e5c07b' },
      { token: 'class', foreground: 'e5c07b', fontStyle: 'bold' },
      { token: 'identifier', foreground: 'abb2bf' },
      { token: 'function', foreground: '61afef', fontStyle: 'bold' },
      { token: 'method', foreground: '61afef' },
      { token: 'string', foreground: '98c379' },
      { token: 'string.escape', foreground: '56b6c2' },
      { token: 'number', foreground: 'd19a66' },
      { token: 'comment', foreground: '5c6370', fontStyle: 'italic' },
      { token: 'delimiter', foreground: '56b6c2' },
      { token: 'operator', foreground: '56b6c2' },
      { token: 'tag', foreground: 'e06c75' },
      { token: 'attribute.name', foreground: 'd19a66' },
      { token: 'attribute.value', foreground: '98c379' },
      { token: 'variable', foreground: 'e06c75' },
      { token: 'variable.parameter', foreground: 'd19a66' },
      { token: 'constant', foreground: 'd19a66', fontStyle: 'bold' },
      { token: 'annotation', foreground: 'e06c75' },
    ],
    colors: {
      'editor.background': '#1a1a1f',
      'editor.foreground': '#abb2bf',
      'editorCursor.foreground': '#528bff',
      'editor.lineHighlightBackground': '#24242d',
      'editorLineNumber.foreground': '#4b5263',
      'editorLineNumber.activeForeground': '#abb2bf',
      'editor.selectionBackground': '#3e4451',
      'editor.inactiveSelectionBackground': '#2c313a',
      'editorIndentGuide.background': '#2d3139',
      'editorIndentGuide.activeBackground': '#4e5666',
      'editorBracketMatch.background': '#515a6b',
      'editorBracketMatch.border': '#515a6b',
    }
  });

  // Theme 2: Tokyo Night (Neon Cyberpunk)
  monaco.editor.defineTheme('tokyo-night', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'bb9af7', fontStyle: 'bold' },
      { token: 'type', foreground: '2ac3de', fontStyle: 'bold' },
      { token: 'function', foreground: '7aa2f7', fontStyle: 'bold' },
      { token: 'string', foreground: '9ece6a' },
      { token: 'number', foreground: 'ff9e64' },
      { token: 'comment', foreground: '565f89', fontStyle: 'italic' },
      { token: 'delimiter', foreground: '89ddff' },
      { token: 'operator', foreground: '89ddff' },
      { token: 'variable', foreground: 'f7768e' },
      { token: 'annotation', foreground: 'f7768e' },
    ],
    colors: {
      'editor.background': '#16161e',
      'editor.foreground': '#a9b1d6',
      'editor.lineHighlightBackground': '#1f2335',
      'editorLineNumber.foreground': '#3b4261',
      'editorLineNumber.activeForeground': '#7aa2f7',
      'editor.selectionBackground': '#283457',
    }
  });

  // Theme 3: Light (Modern Crisp Light)
  monaco.editor.defineTheme('light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'd73a49', fontStyle: 'bold' },
      { token: 'keyword.control', foreground: 'd73a49', fontStyle: 'bold' },
      { token: 'type', foreground: '6f42c1', fontStyle: 'bold' },
      { token: 'class', foreground: '6f42c1', fontStyle: 'bold' },
      { token: 'function', foreground: '005cc5', fontStyle: 'bold' },
      { token: 'method', foreground: '005cc5' },
      { token: 'string', foreground: '22863a' },
      { token: 'number', foreground: '005cc5' },
      { token: 'comment', foreground: '6a737d', fontStyle: 'italic' },
      { token: 'variable', foreground: '24292e' },
      { token: 'annotation', foreground: 'd73a49' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#24292e',
      'editorCursor.foreground': '#0366d6',
      'editor.lineHighlightBackground': '#f6f8fa',
      'editorLineNumber.foreground': '#8c959f',
      'editorLineNumber.activeForeground': '#24292e',
      'editor.selectionBackground': '#b3d7ff',
      'editor.inactiveSelectionBackground': '#e1e4e8',
      'editorIndentGuide.background': '#d0d7de',
      'editorIndentGuide.activeBackground': '#57606a',
    }
  });

  // Register all default code snippets (sout + tab, clg + tab, pr + tab, etc.)
  registerAllSnippets(monaco);

  // Register rich HTML tag & attribute completion providers
  registerHtmlCompletions(monaco);
}
