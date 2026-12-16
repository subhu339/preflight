import { describe, it, expect } from 'vitest';
import { adfToText, htmlToText } from '../src/core/adf.js';

describe('adfToText', () => {
  it('returns empty string for null', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText(undefined)).toBe('');
  });

  it('returns string as-is', () => {
    expect(adfToText('hello')).toBe('hello');
  });

  it('extracts text from a simple paragraph', () => {
    const adf = {
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [{ type: 'text', text: 'Hello world' }],
      }],
    };
    expect(adfToText(adf).trim()).toBe('Hello world');
  });

  it('extracts text from nested heading', () => {
    const adf = {
      type: 'doc',
      content: [{
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Acceptance Criteria' }],
      }],
    };
    expect(adfToText(adf)).toContain('Acceptance Criteria');
  });

  it('extracts bullet list items', () => {
    const adf = {
      type: 'doc',
      content: [{
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item 1' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item 2' }] }] },
        ],
      }],
    };
    const text = adfToText(adf);
    expect(text).toContain('Item 1');
    expect(text).toContain('Item 2');
  });

  it('handles task list items', () => {
    const adf = {
      type: 'doc',
      content: [{
        type: 'taskList',
        content: [{
          type: 'taskItem',
          attrs: { state: 'TODO' },
          content: [{ type: 'text', text: 'Write tests' }],
        }],
      }],
    };
    expect(adfToText(adf)).toContain('[ ] Write tests');
  });

  it('handles codeBlock', () => {
    const adf = {
      type: 'doc',
      content: [{
        type: 'codeBlock',
        content: [{ type: 'text', text: 'const x = 1;' }],
      }],
    };
    expect(adfToText(adf)).toContain('const x = 1;');
  });

  it('renders inlineCard as url', () => {
    const adf = {
      type: 'inlineCard',
      attrs: { url: 'https://example.com' },
    };
    expect(adfToText(adf)).toBe('https://example.com');
  });
});

describe('htmlToText', () => {
  it('strips HTML tags', () => {
    expect(htmlToText('<p>Hello <b>world</b></p>')).toBe('Hello world');
  });

  it('replaces br with newline', () => {
    expect(htmlToText('line1<br/>line2')).toContain('\n');
  });

  it('decodes entities', () => {
    // &nbsp; at end is stripped by trim(); test it mid-string
    expect(htmlToText('&amp;&lt;&gt;&quot;&#39;')).toBe("&<>\"'");
    expect(htmlToText('hello&nbsp;world')).toBe('hello world');
  });

  it('returns empty for null', () => {
    expect(htmlToText(null)).toBe('');
  });
});
