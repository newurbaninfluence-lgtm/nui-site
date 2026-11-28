'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { validateEdit } = require('../netlify/functions/utils/mcp-edit-guard');
const { hasScope, normalizeScopes, PRESETS } = require('../netlify/functions/utils/mcp-scopes');

const oauth = { type: 'oauth', scopes: ['site:read', 'site:write'] };
const admin = { type: 'admin' };
const bad = (row, p) => assert.throws(() => validateEdit(row, p));
const good = (row, p) => assert.doesNotThrow(() => validateEdit(row, p));

test('oauth: wording only', () => {
  good({ page: '/', selector: 'h1', action: 'text', value: 'Build your system.' }, oauth);
  for (const action of ['html', 'css', 'attr', 'style', 'append', 'after', 'before', 'hide']) bad({ page: '/', selector: 'h1', action, value: 'x', name: 'class' }, oauth);
  bad({ page: '/', selector: 'h1', action: 'text', value: '<img src=x onerror=alert(1)>' }, oauth);
  bad({ page: '/', selector: 'h1', action: 'text', value: 'javascript:alert(1)' }, oauth);
  bad({ page: '/', selector: 'h1<script>', action: 'text', value: 'x' }, oauth);
  bad({ page: 'https://evil.com', selector: 'h1', action: 'text', value: 'x' }, oauth);
  bad({ page: '/', selector: 'h1', action: 'text', value: 'a'.repeat(2001) }, oauth);
});

test('admin: legitimate edits still work', () => {
  good({ page: '*', selector: '.hero p', action: 'text', value: 'Hello' }, admin);
  good({ page: '/', selector: '.x', action: 'html', value: '<b>Bold</b> <a href="/work">Work</a>' }, admin);
  good({ page: '/', selector: 'a.cta', action: 'attr', name: 'href', value: '/start' }, admin);
  good({ page: '/', selector: 'h1', action: 'style', name: 'color', value: '#ff0' }, admin);
  good({ page: '*', action: 'css', value: '.btn{background:#111;color:#fff}' }, admin);
});

test('admin: unsafe input blocked', () => {
  bad({ page: '/', selector: 'x', action: 'html', value: '<script>alert(1)</script>' }, admin);
  bad({ page: '/', selector: 'x', action: 'append', value: '<iframe src=//evil></iframe>' }, admin);
  bad({ page: '/', selector: 'x', action: 'html', value: '<img src=x onerror=alert(1)>' }, admin);
  bad({ page: '/', selector: 'x', action: 'attr', name: 'onclick', value: 'x' }, admin);
  bad({ page: '/', selector: 'x', action: 'attr', name: 'href', value: 'javascript:alert(1)' }, admin);
  bad({ page: '/', selector: 'x', action: 'attr', name: 'srcdoc', value: '<p>' }, admin);
  bad({ page: '*', action: 'css', value: '@import url(//evil/x.css);' }, admin);
  bad({ page: '*', action: 'css', value: 'a{background:url(javascript:alert(1))}' }, admin);
  bad({ page: '*', action: 'css', value: '</style><script>1</script>' }, admin);
  bad({ id: '1', value: '<script>x</script>' }, admin);
});

test('scopes', () => {
  assert.deepStrictEqual(PRESETS['wording-only'], ['site:read', 'site:write']);
  assert.deepStrictEqual(normalizeScopes(['site:read', 'finance:write', 'site:read']), ['site:read']);
  assert.ok(hasScope(['site:read'], 'site:read'));
  assert.ok(!hasScope(['site:read'], 'site:write'));
  assert.ok(!hasScope([], 'site:read'));
});
