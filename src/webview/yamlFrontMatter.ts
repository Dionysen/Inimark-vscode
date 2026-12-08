import { InputRule, Node, mergeAttributes, textblockTypeInputRule } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    yamlFrontMatter: {
      setYamlFrontMatter: (text?: string) => ReturnType;
      insertYamlFrontMatter: () => ReturnType;
    };
  }
}

const yamlFrontMatterGuardKey = new PluginKey('yamlFrontMatterGuard');

/** True when the document already has a yamlFrontMatter block. */
export function docHasYamlFrontMatter(doc: PMNode): boolean {
  let found = false;
  doc.forEach((node) => {
    if (node.type.name === 'yamlFrontMatter') found = true;
  });
  return found;
}

export const YamlFrontMatter = Node.create({
  name: 'yamlFrontMatter',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  isolating: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [
      {
        tag: 'div[data-type="yaml-front-matter"]',
        preserveWhitespace: 'full',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'yaml-front-matter',
        class: 'yaml-front-matter',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setYamlFrontMatter:
        (text = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: text ? [{ type: 'text', text }] : [],
          }),
      insertYamlFrontMatter:
        () =>
        ({ state, chain }) => {
          const first = state.doc.firstChild;
          if (first?.type.name === this.name) {
            return chain().focus().setTextSelection(1).run();
          }
          return chain()
            .focus()
            .insertContentAt(0, { type: this.name })
            .setTextSelection(1)
            .run();
        },
    };
  },

  addInputRules() {
    const type = this.type;
    const base = textblockTypeInputRule({ find: /^---$/, type });
    return [
      new InputRule({
        find: base.find,
        handler: (props) => {
          const { state, range } = props;
          const $start = state.doc.resolve(range.from);
          // Only the first block may become front matter.
          if ($start.index(0) !== 0) return null;
          if (state.doc.firstChild?.type.name === type.name) return null;
          return base.handler(props);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const typeName = this.name;
    return [
      new Plugin({
        key: yamlFrontMatterGuardKey,
        appendTransaction: (_transactions, _oldState, newState) => {
          const found: { pos: number; node: PMNode }[] = [];
          newState.doc.forEach((node, offset) => {
            if (node.type.name === typeName) found.push({ pos: offset, node });
          });
          if (found.length === 0) return null;

          const firstIsFm = newState.doc.firstChild?.type.name === typeName;
          if (found.length === 1 && firstIsFm) return null;

          // Keep the earliest block's content; force it to document start; drop duplicates.
          const keep = found[0]!.node;
          let tr = newState.tr;
          for (let i = found.length - 1; i >= 0; i--) {
            const { pos, node } = found[i]!;
            tr = tr.delete(pos, pos + node.nodeSize);
          }
          tr = tr.insert(0, keep.copy(keep.content));
          return tr;
        },
      }),
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const text = String(node.textContent ?? '');
          state.write('---\n');
          if (text.length > 0) {
            state.text(text, false);
            if (!text.endsWith('\n')) state.write('\n');
          }
          state.write('---');
          state.closeBlock(node);
        },
      },
    };
  },
});
