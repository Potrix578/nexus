/// <reference types="vite/client" />
/**
 * Bundles Monaco locally with workers and defines the NEXUS Obsidian Precision editor theme.
 */
import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import { loadMonoFont } from '@/lib/fonts';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    switch (label) {
      case 'json':
        return new JsonWorker();
      case 'css':
      case 'scss':
      case 'less':
        return new CssWorker();
      case 'html':
      case 'handlebars':
      case 'razor':
        return new HtmlWorker();
      case 'typescript':
      case 'javascript':
        return new TsWorker();
      default:
        return new EditorWorker();
    }
  },
};

export const NEXUS_MONACO_THEME = 'nexus-dark';

monaco.editor.defineTheme(NEXUS_MONACO_THEME, {
  base: 'vs-dark',
  inherit: false,
  rules: [
    { token: '', foreground: 'E4E4EC' },
    { token: 'comment', foreground: '6F6F80', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'FFFFFF', fontStyle: 'bold' },
    { token: 'storage', foreground: 'FFFFFF', fontStyle: 'bold' },
    { token: 'type', foreground: '93C5FD' },
    { token: 'string', foreground: '86EFAC' },
    { token: 'number', foreground: 'FCD34D' },
    { token: 'regexp', foreground: 'FCD34D' },
    { token: 'delimiter', foreground: '868696' },
    { token: 'operator', foreground: 'A4A4B2' },
    { token: 'function', foreground: 'F4F4F6' },
    { token: 'tag', foreground: '7DD3FC' },
    { token: 'attribute.name', foreground: 'C4C4D4' },
    { token: 'attribute.value', foreground: '86EFAC' },
  ],
  colors: {
    'editor.background': '#0A0A0D',
    'editor.foreground': '#E4E4EC',
    'editorLineNumber.foreground': '#4C4C59',
    'editorLineNumber.activeForeground': '#B8B8C6',
    'editor.lineHighlightBackground': '#131318',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#FFFFFF26',
    'editor.inactiveSelectionBackground': '#FFFFFF12',
    'editorCursor.foreground': '#F4F4F6',
    'editorGutter.background': '#0A0A0D',
    'editorIndentGuide.background1': '#1B1B22',
    'editorIndentGuide.activeBackground1': '#363642',
    'editorBracketMatch.background': '#FFFFFF16',
    'editorBracketMatch.border': '#666678',
    'editorBracketHighlight.foreground1': '#A4A4B2',
    'editorBracketHighlight.foreground2': '#A4A4B2',
    'editorBracketHighlight.foreground3': '#A4A4B2',
    'editorBracketHighlight.foreground4': '#A4A4B2',
    'editorBracketHighlight.foreground5': '#A4A4B2',
    'editorBracketHighlight.foreground6': '#A4A4B2',
    'editorWidget.background': '#131318',
    'editorWidget.border': '#282832',
    'scrollbarSlider.background': '#FFFFFF18',
    'scrollbarSlider.hoverBackground': '#FFFFFF30',
    'scrollbarSlider.activeBackground': '#FFFFFF45',
    'diffEditor.insertedTextBackground': '#34D39930',
    'diffEditor.insertedLineBackground': '#34D39914',
    'diffEditor.removedTextBackground': '#F8717134',
    'diffEditor.removedLineBackground': '#F8717116',
    'diffEditor.diagonalFill': '#16161C',
    'diffEditor.border': '#23232C',
  },
});

void loadMonoFont().then(() => monaco.editor.remeasureFonts());

loader.config({ monaco });
