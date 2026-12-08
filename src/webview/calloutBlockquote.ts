import Blockquote from '@tiptap/extension-blockquote';
import { mergeAttributes } from '@tiptap/core';
import { defaultMarkdownSerializer } from 'prosemirror-markdown';

/**
 * Blockquote with Inimark-web callout attrs (`alert` / `alertSource`).
 * Renders `.md-alert.md-alert-*` when folded; serializes `> [!TYPE]` back out.
 */
export const CalloutBlockquote = Blockquote.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      alert: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-alert'),
        renderHTML: (attributes) =>
          attributes.alert ? { 'data-alert': attributes.alert } : {},
      },
      alertSource: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-alert-source'),
        renderHTML: (attributes) =>
          attributes.alertSource
            ? { 'data-alert-source': attributes.alertSource }
            : {},
      },
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    const alert = node.attrs.alert as string | null;
    const source = node.attrs.alertSource as string | null;
    if (alert && source) {
      return [
        'blockquote',
        mergeAttributes(HTMLAttributes, {
          class: `md-alert md-alert-${alert}`,
          'data-alert': alert,
          'data-alert-source': source,
        }),
        0,
      ];
    }
    return ['blockquote', mergeAttributes(HTMLAttributes), 0];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          const source = node.attrs.alertSource as string | null;
          if (node.attrs.alert && source) {
            state.wrapBlock('> ', null, node, () => {
              state.write(`[!${source}]\n`);
              state.renderContent(node);
            });
            return;
          }
          defaultMarkdownSerializer.nodes.blockquote(state, node);
        },
        parse: {
          // handled by markdown-it → blockquote; fold plugin lifts markers
        },
      },
    };
  },
});
