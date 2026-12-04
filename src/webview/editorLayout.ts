export function applyEditorMaxWidth(editorRoot: HTMLElement, editorMaxWidth: number): void {
  if (editorMaxWidth > 0) {
    editorRoot.style.maxWidth = `${editorMaxWidth}px`;
    editorRoot.style.marginLeft = 'auto';
    editorRoot.style.marginRight = 'auto';
    return;
  }
  editorRoot.style.maxWidth = '';
  editorRoot.style.marginLeft = '';
  editorRoot.style.marginRight = '';
}
