export const GENERATED_DOCUMENTS_ID = 'scoreler-generated-documents';
export const GENERATED_DOCUMENTS_NAME = 'Generated documents';
export const MAX_DOCUMENT_TEXT = 100_000;
export const MAX_DOCUMENT_BLOCKS = 300;
export const MAX_DOCUMENT_BLOCK_LENGTH = 12_000;
export const MAX_DOCUMENT_TITLE = 160;

export const DOCUMENT_COLORS = {black:'202124',blue:'175595',red:'A92432',green:'236549',purple:'63418A'} as const;
export type DocumentColor = keyof typeof DOCUMENT_COLORS;

export interface DocumentLayout {
  title: string;
  blocks: { kind: 'heading' | 'paragraph' | 'bullet'; text: string; color?: DocumentColor }[];
}

export function documentLayout(value: unknown): DocumentLayout {
  const layout = value as Partial<DocumentLayout> | null;
  if (typeof layout?.title !== 'string' || !layout.title.trim() || layout.title.length > MAX_DOCUMENT_TITLE ||
      !Array.isArray(layout.blocks) || !layout.blocks.length || layout.blocks.length > MAX_DOCUMENT_BLOCKS) {
    throw new Error('Provide a title and 1–300 document blocks.');
  }
  let length = 0;
  const normalize = (text: string) => text.replace(/[\uD800-\uDFFF]/gu, '\uFFFD').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/\r\n?/g, '\n').trim();
  const title = normalize(layout.title);
  if (!title) throw new Error('Provide a document title.');
  return { title, blocks: layout.blocks.map(block => {
    if (!block || !['heading', 'paragraph', 'bullet'].includes(block.kind) ||
        typeof block.text !== 'string' || block.text.length > MAX_DOCUMENT_BLOCK_LENGTH) {
      throw new Error('Use headings, paragraphs or bullet items with up to 12,000 characters each.');
    }
    const text = normalize(block.text);
    length += text.length;
    if (!text || length > MAX_DOCUMENT_TEXT) throw new Error('Use nonempty blocks and limit document text to 100,000 characters.');
    const color=block.color;
    if(color!==undefined&&(typeof color!=='string'||!Object.hasOwn(DOCUMENT_COLORS,color)))throw new Error('Unsupported document color.');
    return { kind: block.kind, text, ...(color===undefined?{}:{color}) };
  }) };
}

export function escapeDocumentText(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
