import { EditorState } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

export interface MarkdownEditorOptions {
  initialDoc?: string;
  placeholderText?: string;
  onChange: (content: string) => void;
}

export interface MarkdownEditorController {
  view: EditorView;
  getValue(): string;
  setValue(content: string): void;
  resetValue(content: string): void;
  focus(): void;
  destroy(): void;
}

const mcEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--mc-bg-canvas)",
    color: "var(--mc-fg-primary)",
    fontFamily: "var(--mc-font-mono)",
    fontSize: "13.5px",
    lineHeight: "1.7",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--mc-font-mono)",
    lineHeight: "1.7",
    padding: "20px 0",
  },
  ".cm-content": {
    padding: "0 20px 0 8px",
    caretColor: "var(--mc-accent)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--mc-bg-canvas)",
    color: "var(--mc-fg-subtle)",
    borderRight: "none",
    paddingLeft: "12px",
    paddingRight: "8px",
    userSelect: "none",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--mc-fg-muted)",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in srgb, var(--mc-bg-hover) 45%, transparent)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--mc-accent)",
    borderLeftWidth: "2px",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--mc-accent-tint)",
  },
  ".cm-placeholder": {
    color: "var(--mc-fg-subtle)",
  },
});

const mcHighlightStyle = HighlightStyle.define([
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], color: "var(--mc-syntax-heading)", fontWeight: "600" },
  { tag: [tags.monospace, tags.processingInstruction], color: "var(--mc-syntax-code)" },
  { tag: [tags.link, tags.url], color: "var(--mc-syntax-link)", textDecoration: "underline" },
  { tag: tags.quote, color: "var(--mc-syntax-quote)" },
  { tag: tags.strong, fontWeight: "700", color: "var(--mc-fg-primary)" },
  { tag: tags.emphasis, fontStyle: "italic", color: "var(--mc-fg-primary)" },
  { tag: tags.strikethrough, textDecoration: "line-through", color: "var(--mc-fg-muted)" },
  { tag: [tags.meta, tags.punctuation, tags.contentSeparator], color: "var(--mc-fg-muted)" },
  { tag: [tags.list, tags.atom, tags.bool], color: "var(--mc-accent)" },
]);

export function createMarkdownEditor(
  container: HTMLElement,
  options: MarkdownEditorOptions
): MarkdownEditorController {
  container.innerHTML = "";

  const extensions = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    history(),
    markdown(),
    syntaxHighlighting(mcHighlightStyle),
    EditorView.lineWrapping,
    mcEditorTheme,
    placeholder(options.placeholderText ?? "开始写作…"),
    keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        options.onChange(update.state.doc.toString());
      }
    }),
  ];

  const state = EditorState.create({
    doc: options.initialDoc ?? "",
    extensions,
  });

  const view = new EditorView({
    state,
    parent: container,
  });

  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue: (content: string) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: content },
      });
    },
    resetValue: (content: string) => {
      view.setState(
        EditorState.create({
          doc: content,
          extensions,
        })
      );
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
