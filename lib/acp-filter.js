// dsh-acp-hider — strip billion-context ACP tags and their truncated fragments
// from rendered assistant text. Display-only: the session log and model input
// are never touched.
// Copyright (C) 2026 Swcmb
// SPDX-License-Identifier: GPL-3.0-or-later
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

'use strict';

// ACP ref IDs: a lowercase m followed by 4-6 digits (m00093, m03984, ...).
// The tight shape is what keeps ordinary prose ("room123", "m3") safe.
const REF = 'm\\d{4,6}';

// Characters that make up an ACP tag's attribute debris. All ASCII, so CJK
// prose acts as a natural boundary and we never eat into normal sentences.
// Includes: quotes, equals, tilde-free time/digits, dashes, colons, dots,
// slashes (XML close), spaces/tabs, and latin letters (type/time/tokens).
const DEBRIS = '[A-Za-z0-9"=\\-:./ \\t]';

// DSML markers echoed after an ACP ref instead of (or on top of) </acp>.
// Fullwidth bars make this shape unmistakable in normal prose.
//   </｜｜DSML｜｜ parameter> </｜｜DSML｜｜ invoke> </｜｜DSML｜｜ calls>
const DSML_TAG = new RegExp(
  '<?<\\/?｜｜DSML｜｜[ \\t]*[A-Za-z0-9_\\-]+[ \\t]*>',
  'g',
);
const DSML_CLOSE = '(?:[ \\t]*<\\/?｜｜DSML｜｜[ \\t]*[A-Za-z0-9_\\-]+[ \\t]*>)+';

// 1) Whole tags, raw or JSON-escaped (escapes normalized before matching),
//    closed either by </acp> or by echoed DSML markers. Handled first so
//    complete tags never fall through to the fragment pass.
const WHOLE_TAG = new RegExp(
  '<\\/?acp\\b' + DEBRIS + '*>' + REF + '\\s*(?:<\\/acp\\s*>|' + DSML_CLOSE + ')',
  'g',
);

// 2) Truncated fragment: attribute debris immediately before `>` and the ref.
//    Covers every observed form, including two fragments glued together:
//      ="2026-12-01 20:58:29">m00093
//      " type="text" time="2026-12-01 20:58:02">m00055
//      01 20:57:58">m00054
//    A bare `>m00093` (no debris) is also stripped — that shape does not occur
//    in normal prose, and matches the user's "just remove them all" goal.
const FRAGMENT = new RegExp(
  '<?' + DEBRIS + '{0,80}>[ \\t]*' + REF + '\\s*(?:<\\/acp\\s*>)?',
  'g',
);

// 3) Stray open tags with no closing bracket at all (deepest truncation).
//    Requires an attribute `"`/`=` feature after `<acp` so literal prose like
//    `<acp` followed by CJK text is never eaten. Line-anchored via `m`.
const STRAY_OPEN = new RegExp(
  '<acp\\b[A-Za-z0-9:.\\- \\t]*["=][A-Za-z0-9"=\\-:./ \\t]*',
  'gm',
);
const STRAY_CLOSE = /<\/acp\s*>/g;

// 4) The closing tag is sometimes echoed only as its tail at the very start of
//    an assistant paragraph: `p>\n正文`. Anchor to the text start and require a
//    line break or end-of-node so `p>5`, `p > b` and inline examples survive.
const LEADING_ACP_TAIL = new RegExp('^p>[ \\t]*(?:\\r?\\n|$)');

/**
 * Remove ACP tags and truncated fragments from a string.
 * @param {string} text
 * @returns {string}
 */
function stripAcpTags(text) {
  if (typeof text !== 'string' || text.length === 0) return text;
  let out = text;
  // JSON-escaped quotes use the same syntax as raw; normalizing lets one set
  // of regexes cover both. Since we only ever delete, no restore is needed.
  out = out.replace(/\\"/g, '"');
  out = out.replace(WHOLE_TAG, '');
  out = out.replace(FRAGMENT, '');
  out = out.replace(DSML_TAG, '');
  out = out.replace(STRAY_OPEN, '');
  out = out.replace(STRAY_CLOSE, '');
  out = out.replace(LEADING_ACP_TAIL, '');
  return out;
}

export { stripAcpTags };
