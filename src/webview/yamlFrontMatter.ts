import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    yamlFrontMatter: {
      setYamlFrontMatter: (text: string) => ReturnType;
    };
  }
}

export const YamlFrontMatter = Node.create({
  name: 'yamlFrontMatter',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      text: {
        default: '',
        parseHTML: (element) => element.textContent ?? '',
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="yaml-front-matter"]',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'yaml-front-matter',
        class: 'yaml-front-matter',
      }),
      node.attrs.text || '',
    ];
  },

  addCommands() {
    return {
      setYamlFrontMatter:
        (text: string) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { text },
          }),
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const text = String(node.attrs.text ?? '');
          state.write('---\n');
          state.text(text, false);
          if (text.length > 0 && !text.endsWith('\n')) {
            state.write('\n');
          }
          state.write('---');
          state.closeBlock(node);
        },
      },
    };
  },
});
