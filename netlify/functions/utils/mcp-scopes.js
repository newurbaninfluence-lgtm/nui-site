'use strict';
// Scope + preset registry for the NUI MCP bridge.
// Scopes are "<domain>:<read|write>". Add a domain by adding scopes here and
// tools in nui-mcp.js with a matching `scope` field. No auth code changes needed.
// Only the `site` domain is enabled today. Other domains are reserved names.

const SCOPES = {
  'site:read':  'Read website content edits',
  'site:write': 'Create/update website wording edits (text only)',
};

// Reserved for later (NOT implemented, NOT grantable yet):
//   finance:*  orders:*  customers:*  docs:*  flyers:*  vault:*  tax:*
const RESERVED_DOMAINS = ['finance', 'orders', 'customers', 'docs', 'flyers', 'vault', 'tax'];

const PRESETS = {
  // ChatGPT starts here: read edits + change wording only.
  'wording-only': ['site:read', 'site:write'],
  'read-only': ['site:read'],
};

// Actions an OAuth principal may use in save_site_edit, per scope level.
// Wording-only: plain text replacement. No html/css/attr/style/append etc.
const WORDING_ACTIONS = ['text'];

function isKnownScope(s) { return Object.prototype.hasOwnProperty.call(SCOPES, s); }

function normalizeScopes(list) {
  const out = [];
  for (const s of list || []) if (isKnownScope(s) && !out.includes(s)) out.push(s);
  return out;
}

function hasScope(granted, needed) {
  return !needed || (Array.isArray(granted) && granted.includes(needed));
}

module.exports = { SCOPES, PRESETS, RESERVED_DOMAINS, WORDING_ACTIONS, isKnownScope, normalizeScopes, hasScope };
