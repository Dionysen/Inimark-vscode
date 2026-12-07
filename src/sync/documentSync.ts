import * as vscode from 'vscode';
import { splitGfTableRow } from '../shared/markdownTablePipes';
import { WebviewToExtensionMessage, ExtensionToWebviewMessage } from './syncProtocol';
import { resolveLocalFileUri } from './resolveLocalFileUri';

export class DocumentSyncManager {
  private currentVersion: number = 0;
  private isApplyingEdit: boolean = false;
  private lastAppliedContent: string | null = null;
  private originalContent: string | null = null;
  private baselineContent: string | null = null;
  private document: vscode.TextDocument;
  private webview: vscode.Webview;
  private readonly isReadOnly: boolean;
  private readonly documentDirUri: string;
  private readonly workspaceRelativePath: string;
  private readonly getEditorMaxWidth: () => number;
  // Serialize async message handling so edits land before subsequent undo/redo/save
  private messageQueue: Promise<void> = Promise.resolve();

  constructor(
    document: vscode.TextDocument,
    webview: vscode.Webview,
    isReadOnly: boolean = false,
    documentDirUri: string = '',
    workspaceRelativePath: string = '',
    getEditorMaxWidth: () => number = () => 0,
  ) {
    this.document = document;
    this.webview = webview;
    this.isReadOnly = isReadOnly;
    this.documentDirUri = documentDirUri;
    this.workspaceRelativePath = workspaceRelativePath;
    this.getEditorMaxWidth = getEditorMaxWidth;
  }

  async handleWebviewMessage(msg: WebviewToExtensionMessage): Promise<void> {
    if (!this.isReadOnly && (msg.type === 'edit' || msg.type === 'save')) {
      this.isApplyingEdit = true;
    }
    this.messageQueue = this.messageQueue.then(() => this.processMessage(msg)).catch((err) => {
      console.error('[LiveMarkdown] messageQueue error:', err instanceof Error ? err.message : err);
    });
    return this.messageQueue;
  }

  private async processMessage(msg: WebviewToExtensionMessage): Promise<void> {
    switch (msg.type) {
      case 'ready':
        this.originalContent = this.document.getText();
        this.postMessage({
          type: 'init',
          markdown: this.document.getText(),
          isReadOnly: this.isReadOnly,
          documentDirUri: this.documentDirUri,
          workspaceRelativePath: this.workspaceRelativePath,
          editorMaxWidth: this.getEditorMaxWidth(),
        });
        break;

      case 'edit':
        if (this.isReadOnly) return;
        if (msg.version >= this.currentVersion) {
          await this.applyMarkdownEdit(msg.markdown);
        } else {
          this.isApplyingEdit = false;
        }
        break;

      case 'baseline':
        this.baselineContent = msg.markdown;
        break;

      case 'save':
        if (this.isReadOnly) return;
        await this.applyMarkdownEdit(msg.markdown);
        await this.document.save();
        break;

      case 'openFile': {
        const fileUri = resolveLocalFileUri(this.document.uri, msg.src);
        if (fileUri) {
          vscode.commands.executeCommand('vscode.open', fileUri);
        }
        break;
      }
    }
  }

  handleDocumentChange(document: vscode.TextDocument): void {
    if (this.isApplyingEdit) {
      return;
    }
    if (document.uri.toString() !== this.document.uri.toString()) {
      return;
    }

    const content = document.getText();
    if (this.lastAppliedContent !== null &&
        content.trimEnd() === this.lastAppliedContent.trimEnd()) {
      // keep lastAppliedContent for subsequent echoes
      return;
    }

    this.currentVersion++;
    this.postMessage({
      type: 'externalUpdate',
      markdown: content,
      version: this.currentVersion,
      documentDirUri: this.documentDirUri,
    });
    this.originalContent = content;
    this.baselineContent = null;
  }

  private async applyMarkdownEdit(markdown: string): Promise<void> {
    const edit = new vscode.WorkspaceEdit();
    let mergedContent: string | null = null;

    if (this.originalContent !== null && this.baselineContent !== null) {
      mergedContent = this.threeWayMerge(this.originalContent, this.baselineContent, markdown);
    }

    if (mergedContent !== null) {
      // Three-way merge succeeded — apply merged content
      const fullRange = new vscode.Range(0, 0, this.document.lineCount, 0);
      edit.replace(this.document.uri, fullRange, mergedContent);
    } else {
      // Fallback: full document replacement
      const fullRange = new vscode.Range(0, 0, this.document.lineCount, 0);
      edit.replace(this.document.uri, fullRange, markdown);
    }

    this.isApplyingEdit = true;
    await vscode.workspace.applyEdit(edit);
    this.currentVersion++;

    // Update all tracking from actual document state BEFORE releasing
    // the lock to prevent handleDocumentChange from sending spurious
    // externalUpdates. Use document.getText() (not contentToApply) so
    // lastAppliedContent matches exactly what VS Code stored, avoiding
    // mismatches from line-ending normalisation or trailing whitespace.
    const actualContent = this.document.getText();
    this.lastAppliedContent = actualContent;
    this.originalContent = actualContent;
    this.baselineContent = markdown;
    this.isApplyingEdit = false;
  }

  private threeWayMerge(original: string, baseline: string, edited: string): string | null {
    const baseLines = baseline.split('\n');
    const editLines = edited.split('\n');
    const origLines = original.split('\n');

    // Step 1: Find outer edit region (diff baseline vs edited)
    let editStart = 0;
    while (editStart < baseLines.length && editStart < editLines.length
           && baseLines[editStart] === editLines[editStart]) {
      editStart++;
    }

    let baseEnd = baseLines.length - 1;
    let editEnd = editLines.length - 1;
    while (baseEnd > editStart && editEnd > editStart
           && baseLines[baseEnd] === editLines[editEnd]) {
      baseEnd--;
      editEnd--;
    }

    // If nothing changed between baseline and edited, return original as-is
    if (editStart > baseEnd && editStart > editEnd) {
      return original;
    }

    // Step 2: Inner diff — separate truly new/changed content from shifted content.
    // When a user inserts a line, surrounding content shifts down but is unchanged.
    // Including that shifted content would duplicate it alongside the original.
    const baseEditRegion = baseLines.slice(editStart, baseEnd + 1);
    const editEditRegion = editLines.slice(editStart, editEnd + 1);

    let suffixLen = 0;
    while (suffixLen < baseEditRegion.length && suffixLen < editEditRegion.length
           && baseEditRegion[baseEditRegion.length - 1 - suffixLen] === editEditRegion[editEditRegion.length - 1 - suffixLen]) {
      suffixLen++;
    }

    let prefixLen = 0;
    const maxPrefix = Math.min(baseEditRegion.length, editEditRegion.length) - suffixLen;
    while (prefixLen < maxPrefix && baseEditRegion[prefixLen] === editEditRegion[prefixLen]) {
      prefixLen++;
    }

    const newContent = editEditRegion.slice(prefixLen, editEditRegion.length - suffixLen);
    const oldContent = baseEditRegion.slice(prefixLen, baseEditRegion.length - suffixLen);

    // Step 3: Build line mapping and find original positions
    const mapping = this.buildLineMapping(baseLines, origLines);
    const changeBaseStart = editStart + prefixLen;
    const changeBaseEnd = editStart + prefixLen + oldContent.length - 1;

    if (oldContent.length === 0) {
      // Pure insertion — find the insertion point in the original
      const insertAt = this.mapToOriginal(mapping, changeBaseStart, baseLines.length, origLines.length);
      if (insertAt < 0 || insertAt > origLines.length) return null;

      const result = [
        ...origLines.slice(0, insertAt),
        ...newContent,
        ...origLines.slice(insertAt),
      ];
      return result.join('\n');
    }

    // Replacement or deletion
    let origStart = this.mapToOriginal(mapping, changeBaseStart, baseLines.length, origLines.length);
    let origEnd = this.mapToOriginal(mapping, changeBaseEnd, baseLines.length, origLines.length);

    if (oldContent.length === 1) {
      const mergedBaseLine = oldContent[0];
      while (
        origEnd + 1 < origLines.length &&
        origLines[origEnd + 1].trim() !== '' &&
        mergedBaseLine.includes(origLines[origEnd + 1])
      ) {
        origEnd++;
      }
    }

    // TipTap emits unpadded GFM rows, so table lines rarely appear in the
    // exact-line mapping. Prefer matching baseline row cell cores to the
    // original table so a Gst edit cannot land on the Gap row via offset
    // interpolation.
    const tableRange = this.resolveTableRowRange(oldContent, origLines, origStart);
    if (tableRange) {
      origStart = tableRange.start;
      origEnd = tableRange.end;
    }

    if (origStart < 0 || origEnd < 0 || origEnd < origStart || origStart > origLines.length || origEnd >= origLines.length) {
      return null;
    }

    const origSlice = origLines.slice(origStart, origEnd + 1);
    const patched = this.patchTableRows(origSlice, oldContent, newContent);
    let replacement = patched ?? newContent;

    // TipTap table serialization is lossy (compact pipes, truncated cells when
    // raw `|` appears in code). Never fall back to writing those rows verbatim
    // when cell-core patching fails — keep the original table lines instead.
    if (
      patched === null &&
      (oldContent.some((l) => this.isGfTableRow(l)) || newContent.some((l) => this.isGfTableRow(l)))
    ) {
      if (origSlice.every((l) => this.isGfTableRow(l)) && origSlice.length > 0) {
        replacement = origSlice;
      }
    }

    const result = [
      ...origLines.slice(0, origStart),
      ...replacement,
      ...origLines.slice(origEnd + 1),
    ];

    return result.join('\n');
  }

  /**
   * When TipTap re-serialises a GFM table row (stripping column padding),
   * re-apply only the cell-text delta onto the original row's pipe layout so
   * a one-character cell edit does not rewrite the whole line.
   */
  private patchTableRows(
    originalRows: string[],
    baselineRows: string[],
    editedRows: string[],
  ): string[] | null {
    if (
      originalRows.length === 0 ||
      originalRows.length !== baselineRows.length ||
      baselineRows.length !== editedRows.length
    ) {
      return null;
    }

    const patched: string[] = [];
    for (let i = 0; i < originalRows.length; i++) {
      const row = this.patchTableRow(originalRows[i], baselineRows[i], editedRows[i]);
      if (row === null) return null;
      patched.push(row);
    }
    return patched;
  }

  private patchTableRow(original: string, baseline: string, edited: string): string | null {
    if (!this.isGfTableRow(original) || !this.isGfTableRow(baseline) || !this.isGfTableRow(edited)) {
      return null;
    }

    const oParts = this.splitTableCells(original);
    const bParts = this.splitTableCells(baseline);
    const eParts = this.splitTableCells(edited);
    if (oParts.length !== bParts.length || bParts.length !== eParts.length || oParts.length < 3) {
      return null;
    }

    const result = [...oParts];
    for (let i = 1; i < oParts.length - 1; i++) {
      if (this.cellCore(bParts[i]) === this.cellCore(eParts[i])) continue;

      const oCell = oParts[i];
      const eCell = eParts[i];
      const lead = oCell.match(/^\s*/)?.[0] ?? '';
      const trail = oCell.match(/\s*$/)?.[0] ?? '';
      const eLead = eCell.match(/^\s*/)?.[0] ?? '';
      const eTrail = eCell.match(/\s*$/)?.[0] ?? '';
      // TipTap sync may escape `|` inside code as `\|`; disk markdown keeps raw `|`.
      const eCore = eCell
        .slice(eLead.length, eCell.length - eTrail.length)
        .replace(/\\\|/g, '|');
      result[i] = lead + eCore + trail;
    }
    return result.join('|');
  }

  /** Split a GFM row into cells without treating `|` inside code spans as columns. */
  private splitTableCells(line: string): string[] {
    return splitGfTableRow(line);
  }

  private cellCore(cell: string): string {
    return cell.trim().replace(/\\\|/g, '|');
  }

  private isGfTableRow(line: string): boolean {
    const trimmed = line.trim();
    return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.includes('|', 1);
  }

  private tableRowCores(line: string): string[] | null {
    if (!this.isGfTableRow(line)) return null;
    const parts = this.splitTableCells(line);
    if (parts.length < 3) return null;
    return parts.slice(1, -1).map((cell) => this.cellCore(cell));
  }

  private resolveTableRowRange(
    baselineRows: string[],
    origLines: string[],
    hintStart: number,
  ): { start: number; end: number } | null {
    if (baselineRows.length === 0 || !baselineRows.every((row) => this.isGfTableRow(row))) {
      return null;
    }

    const firstCores = this.tableRowCores(baselineRows[0]);
    if (!firstCores) return null;

    const window = 40;
    const from = Math.max(0, hintStart - window);
    const to = Math.min(origLines.length - 1, hintStart + window);
    let matchStart = -1;
    let bestDist = Infinity;
    for (let i = from; i <= to; i++) {
      const cores = this.tableRowCores(origLines[i]);
      if (!cores || cores.length !== firstCores.length) continue;
      if (cores.every((c, idx) => c === firstCores[idx])) {
        const dist = Math.abs(i - hintStart);
        if (dist < bestDist) {
          bestDist = dist;
          matchStart = i;
        }
      }
    }
    if (matchStart < 0) return null;

    for (let k = 1; k < baselineRows.length; k++) {
      const expect = this.tableRowCores(baselineRows[k]);
      const actual = this.tableRowCores(origLines[matchStart + k] ?? '');
      if (!expect || !actual || expect.length !== actual.length) return null;
      if (!expect.every((c, idx) => c === actual[idx])) return null;
    }

    return { start: matchStart, end: matchStart + baselineRows.length - 1 };
  }

  /**
   * Greedy alignment: walk both arrays matching identical lines.
   * When lines differ, use lookahead to find the next match.
   */
  private buildLineMapping(baseLines: string[], origLines: string[]): Map<number, number> {
    const mapping = new Map<number, number>();
    let b = 0, o = 0;

    while (b < baseLines.length && o < origLines.length) {
      if (baseLines[b] === origLines[o]) {
        mapping.set(b, o);
        b++;
        o++;
      } else {
        const LOOK = 15;
        let bestB = -1, bestO = -1, bestCost = Infinity;
        let bestIsContent = false;

        for (let db = 0; db < LOOK && b + db < baseLines.length; db++) {
          for (let dj = 0; dj < LOOK && o + dj < origLines.length; dj++) {
            if (baseLines[b + db] === origLines[o + dj]) {
              const rawCost = db + dj;
              const isContent = baseLines[b + db].trim() !== '';

              // Content-line matches anchor the alignment better than blank
              // lines, which repeat frequently and cause misalignment when
              // baseline diverges from original (e.g. HTML normalisation).
              let shouldUpdate = false;
              if (bestB === -1) {
                shouldUpdate = true;
              } else if (isContent && !bestIsContent && rawCost <= bestCost + 4) {
                shouldUpdate = true;
              } else if (isContent === bestIsContent && rawCost < bestCost) {
                shouldUpdate = true;
              }

              if (shouldUpdate) {
                bestB = b + db;
                bestO = o + dj;
                bestCost = rawCost;
                bestIsContent = isContent;
              }
              break;
            }
          }
          if (bestIsContent && bestCost <= db) break;
        }

        if (bestB !== -1) {
          b = bestB;
          o = bestO;
        } else {
          b++;
          o++;
        }
      }
    }

    return mapping;
  }

  /**
   * Translate a baseline line number to the corresponding original line number
   * using the sparse mapping. Interpolates between nearest mapped lines.
   */
  private mapToOriginal(mapping: Map<number, number>, baseLine: number, baseTotal: number, origTotal: number): number {
    if (mapping.has(baseLine)) return mapping.get(baseLine)!;

    // Find nearest mapped lines before and after
    let beforeBase = -1, beforeOrig = -1;
    for (let b = baseLine - 1; b >= 0; b--) {
      if (mapping.has(b)) {
        beforeBase = b;
        beforeOrig = mapping.get(b)!;
        break;
      }
    }

    let afterBase = -1, afterOrig = -1;
    for (let b = baseLine + 1; b < baseTotal; b++) {
      if (mapping.has(b)) {
        afterBase = b;
        afterOrig = mapping.get(b)!;
        break;
      }
    }

    if (beforeBase !== -1 && afterBase !== -1) {
      // Interpolate between the two mapped lines
      const fraction = (baseLine - beforeBase) / (afterBase - beforeBase);
      return Math.round(beforeOrig + fraction * (afterOrig - beforeOrig));
    } else if (beforeBase !== -1) {
      // Only before: offset forward
      return Math.min(beforeOrig + (baseLine - beforeBase), origTotal);
    } else if (afterBase !== -1) {
      // Only after: use the mapped line directly — don't offset backwards
      // because opaque regions (HTML blocks etc.) have very different line counts
      return afterOrig;
    }

    // No mapping at all
    return Math.min(Math.round(baseLine / baseTotal * origTotal), origTotal - 1);
  }

  private postMessage(message: ExtensionToWebviewMessage): void {
    this.webview.postMessage(message);
  }
}
