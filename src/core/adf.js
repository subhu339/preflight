/**
 * ADF (Atlassian Document Format) → plain text converter.
 *
 * ADF is a JSON structure. We walk it recursively and extract text.
 * This is a best-effort converter; it handles the common node types
 * (paragraph, heading, bulletList, orderedList, listItem, text, link,
 * codeBlock, blockquote, rule, hardBreak, mention, emoji, inlineCard,
 * table, tableRow, tableCell, tableHeader, expand, panel, mediaSingle,
 * mediaGroup — unknown nodes fall back to recursing their content).
 *
 * @param {any} adf – ADF node or raw value. Returns '' for null/undefined.
 * @returns {string} plain text
 */
export function adfToText(adf) {
  if (!adf) return '';
  if (typeof adf === 'string') return adf;
  if (typeof adf !== 'object') return String(adf);

  // Top-level doc node or any node with content array
  const type = adf.type || '';
  const text = adf.text || '';

  // Pure text node
  if (type === 'text') {
    return text;
  }

  // Hard break
  if (type === 'hardBreak' || type === 'rule') {
    return '\n';
  }

  // Mention / emoji: use attrs.text if available
  if (type === 'mention' || type === 'emoji') {
    return (adf.attrs && (adf.attrs.text || adf.attrs.id)) || '';
  }

  // Inline card: show URL or title
  if (type === 'inlineCard') {
    return (adf.attrs && adf.attrs.url) || '[link]';
  }

  // Recurse into content array
  const children = Array.isArray(adf.content) ? adf.content : [];

  if (type === 'doc' || type === 'blockquote' || type === 'panel' ||
      type === 'expand' || type === 'nestedExpand') {
    return children.map(adfToText).join('\n').trim();
  }

  if (type === 'paragraph') {
    const inner = children.map(adfToText).join('');
    return inner ? inner + '\n' : '\n';
  }

  if (type === 'heading') {
    const level = (adf.attrs && adf.attrs.level) || 1;
    const inner = children.map(adfToText).join('');
    return '#'.repeat(level) + ' ' + inner + '\n';
  }

  if (type === 'codeBlock') {
    const inner = children.map(adfToText).join('');
    return '```\n' + inner + '\n```\n';
  }

  if (type === 'bulletList') {
    return children.map(item => '- ' + adfToText(item).trim()).join('\n') + '\n';
  }

  if (type === 'orderedList') {
    return children
      .map((item, i) => (i + 1) + '. ' + adfToText(item).trim())
      .join('\n') + '\n';
  }

  if (type === 'listItem') {
    // listItem children are block nodes; join with space
    return children.map(adfToText).join(' ').replace(/\n+/g, ' ').trim();
  }

  if (type === 'table') {
    return children.map(adfToText).join('\n') + '\n';
  }

  if (type === 'tableRow') {
    return children.map(adfToText).join(' | ');
  }

  if (type === 'tableCell' || type === 'tableHeader') {
    return children.map(adfToText).join(' ').replace(/\n+/g, ' ').trim();
  }

  if (type === 'mediaSingle' || type === 'mediaGroup' || type === 'media') {
    return '[media]\n';
  }

  if (type === 'taskList') {
    return children.map(adfToText).join('\n') + '\n';
  }

  if (type === 'taskItem') {
    const state = (adf.attrs && adf.attrs.state) || 'TODO';
    const mark = state === 'DONE' ? '[x]' : '[ ]';
    return mark + ' ' + children.map(adfToText).join(' ').replace(/\n+/g, ' ').trim();
  }

  // Fallback: recurse and join
  if (children.length > 0) {
    return children.map(adfToText).join('');
  }

  // Last resort: return any text property
  return text;
}

/**
 * Strip HTML tags and decode common entities.
 * Used for Jira fields that may contain HTML instead of ADF.
 * @param {string} html
 * @returns {string}
 */
export function htmlToText(html) {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
