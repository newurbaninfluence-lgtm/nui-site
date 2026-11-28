'use strict';
// Server-side validation for site_edits written through MCP. Throws on unsafe input.
const { WORDING_ACTIONS } = require('./mcp-scopes');

const BAD_TAG = /<\s*\/?\s*(script|iframe|object|embed|link|meta|base|form|style|frame|frameset|applet)\b/i;
const BAD_JS = /javascript\s*:|vbscript\s*:|\bon[a-z]+\s*=|srcdoc\s*=|data\s*:\s*text\/html/i;
const BAD_CSS = /@import|expression\s*\(|javascript\s*:|behavior\s*:|-moz-binding|<\s*\/?\s*style|[<>]|url\(\s*['"]?\s*(javascript|vbscript|data\s*:\s*text)/i;
const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'data'];

function validateEdit(row, principal) {
  const oauth = principal && principal.type === 'oauth';
  const { action, selector, name, value } = row;
  if (oauth && action !== undefined && !WORDING_ACTIONS.includes(action)) throw new Error('This connection may only change wording (action "text")');
  if (typeof selector === 'string' && (selector.length > 300 || /[<{};`\\]/.test(selector))) throw new Error('Invalid selector');
  if (row.page !== undefined && !/^(\*|\/[A-Za-z0-9._~\/-]*)$/.test(String(row.page))) throw new Error('Invalid page path');
  if (value !== undefined && typeof value !== 'string') throw new Error('value must be text');
  const v = value || '';
  if (oauth) {
    if (v.length > 2000) throw new Error('Text too long (2000 max)');
    if (/<\s*[a-z!\/]/i.test(v) || BAD_JS.test(v)) throw new Error('Plain text only: HTML and scripts are not allowed');
    return;
  }
  switch (action) {
    case 'attr':
      if (!/^[a-z][a-z0-9:_-]*$/i.test(name || '') || /^on/i.test(name) || /^(srcdoc|style)$/i.test(name)) throw new Error('Attribute not allowed');
      if (URL_ATTRS.includes(String(name).toLowerCase()) && BAD_JS.test(v)) throw new Error('Unsafe URL in attribute');
      break;
    case 'style':
      if (!/^[a-z-]+$/i.test(name || '') || BAD_CSS.test(v) || /[{}]/.test(v)) throw new Error('Unsafe style');
      break;
    case 'css':
      if (v.length > 20000 || BAD_CSS.test(v)) throw new Error('Unsafe CSS');
      break;
    case 'html': case 'after': case 'before': case 'append':
      if (BAD_TAG.test(v) || BAD_JS.test(v)) throw new Error('Unsafe HTML (scripts, iframes, forms and event handlers are not allowed)');
      break;
    default:
      if (!action && v && (BAD_TAG.test(v) || BAD_JS.test(v))) throw new Error('Unsafe content'); // PATCH without action
  }
}

module.exports = { validateEdit };
