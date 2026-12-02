// dsh-acp-hider client — display-only filter for billion-context ACP tags in
// assistant messages. Uses a MutationObserver over chat text nodes; never
// touches the session log or the text handed to the model.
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

(function bootstrap() {
  if (typeof window === 'undefined' || !window.__ModuleLoader__) return;

  // ---- filter core (kept byte-identical to lib/acp-filter.js) ----
  const REF = 'm\\d{4,6}';
  const DEBRIS = '[A-Za-z0-9"=\\-:./ \\t]';
  const DSML_TAG = new RegExp(
    '<?<\\/?｜｜DSML｜｜[ \\t]*[A-Za-z0-9_\\-]+[ \\t]*>',
    'g',
  );
  const DSML_CLOSE = '(?:[ \\t]*<\\/?｜｜DSML｜｜[ \\t]*[A-Za-z0-9_\\-]+[ \\t]*>)+';
  const WHOLE_TAG = new RegExp(
    '<\\/?acp\\b' + DEBRIS + '*>' + REF + '\\s*(?:<\\/acp\\s*>|' + DSML_CLOSE + ')',
    'g',
  );
  const FRAGMENT = new RegExp(
    '<?' + DEBRIS + '{0,80}>[ \\t]*' + REF + '\\s*(?:<\\/acp\\s*>)?',
    'g',
  );
  // 3) Stray open tags with no closing bracket at all (deepest truncation).
  //    Requires an attribute `"`/`=` feature after `<acp` so literal prose
  //    like `<acp` followed by CJK text is never eaten. Line-anchored via `m`.
  const STRAY_OPEN = new RegExp(
    '<acp\\b[A-Za-z0-9:.\\- \\t]*["=][A-Za-z0-9"=\\-:./ \\t]*',
    'gm',
  );
  const STRAY_CLOSE = /<\/acp\s*>/g;
  // ACP closing tags are sometimes echoed only as their tail at the start of
  // an assistant paragraph: `p>\n正文`. Anchor to the text start and require a
  // line break or end-of-node so `p>5`, `p > b` and inline examples survive.
  const LEADING_ACP_TAIL = new RegExp('^p>[ \\t]*(?:\\r?\\n|$)');
  // Markdown renderers split `>m01815` into separate text nodes: one `>` node
  // followed by one ref-only node. Handle that shape at the DOM layer; the
  // string kernel intentionally still refuses to strip a bare `m01815`.
  const REF_ONLY = /^\s*m\d{4,6}\s*$/;

  function stripAcpTags(text) {
    if (typeof text !== 'string' || text.length === 0) return text;
    let out = text.replace(/\\"/g, '"');
    out = out.replace(WHOLE_TAG, '');
    out = out.replace(FRAGMENT, '');
    out = out.replace(DSML_TAG, '');
    out = out.replace(STRAY_OPEN, '');
    out = out.replace(STRAY_CLOSE, '');
    out = out.replace(LEADING_ACP_TAIL, '');
    return out;
  }

  // Expose a test hook so the same bundled code can be unit-tested without a
  // browser. Harmless in production (no consumer sets this global).
  if (typeof globalThis !== 'undefined') {
    globalThis.__DSH_ACP_HIDER_TEST__ = { stripAcpTags };
  }

  const MODULE_ID = '@ianwusb/dsh-acp-hider';

  window.__ModuleLoader__.load({
    id: MODULE_ID,
    factory: function factory() {
      return {
        name: MODULE_ID,
        apply: function apply(ctx) {
          const doc = typeof document !== 'undefined' ? document : null;
          if (!doc) return;

          const TAG = '[dsh-acp-hider]';
          let observer = null;
          let scheduled = false;

          // Suppress our own characterData mutations so the observer never
          // re-schedules because of a write it just caused.
          function writeText(node, value) {
            try {
              if (observer) observer.disconnect();
              node.nodeValue = value;
            } finally {
              if (observer) {
                observer.observe(doc.documentElement, {
                  childList: true,
                  subtree: true,
                  characterData: true,
                });
              }
            }
          }

          // Markdown renders `>m01815` as two adjacent text nodes: `>` and
          // `m01815`. Only treat a bare ref as ACP residue when the preceding
          // text node ends with `>`; ordinary prose refs stay untouched.
          function adjacentAngleNode(node) {
            let prev = node.previousSibling;
            while (prev && prev.nodeType === 3 && prev.nodeValue === '') prev = prev.previousSibling;
            return prev && prev.nodeType === 3 && />\s*$/.test(prev.nodeValue) ? prev : null;
          }

          // Match any text node carrying ACP debris. We deliberately target
          // text nodes rather than a specific assistant selector: ACP tags
          // have appeared in assistant prose, and the anchor-based regex is
          // precise enough that scanning all text nodes is safe.
          function cleanTextNode(node) {
            if (!node || node.nodeType !== 3) return false; // Node.TEXT_NODE
            const parent = node.parentElement;
            if (parent) {
              const p = parent.tagName;
              if (p === 'SCRIPT' || p === 'STYLE' || p === 'TEXTAREA') return false;
            }
            const raw = node.nodeValue;
            if (typeof raw !== 'string' || raw.length === 0) return false;

            if (REF_ONLY.test(raw)) {
              const angle = adjacentAngleNode(node);
              if (!angle) return false;
              writeText(angle, angle.nodeValue.replace(/>\s*$/, ''));
              writeText(node, '');
              return true;
            }

            // Fast pre-check avoids running the regexes on every text node.
            if (raw.indexOf('<acp') === -1 && raw.indexOf('</acp') === -1
                && raw.indexOf('>m') === -1 && raw.indexOf('｜｜DSML｜｜') === -1
                && raw.indexOf('p>') !== 0) return false;
            const cleaned = stripAcpTags(raw);
            if (cleaned === raw) return false;
            writeText(node, cleaned);
            return true;
          }

          function scan(root) {
            if (!root || typeof root.querySelectorAll !== 'function') return;
            const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, null, false);
            let n = walker.nextNode();
            while (n) {
              cleanTextNode(n);
              n = walker.nextNode();
            }
          }

          function flush() {
            scheduled = false;
            try {
              scan(doc.body);
            } catch (err) {
              if (typeof console !== 'undefined' && console.warn) {
                console.warn(TAG + ' scan failed:', err && err.message);
              }
            }
          }

          function schedule() {
            if (scheduled) return;
            scheduled = true;
            // rAF keeps the work off the mutation callback's critical path and
            // coalesces bursts emitted during streaming.
            const defer = (typeof requestAnimationFrame === 'function')
              ? requestAnimationFrame
              : (fn) => setTimeout(fn, 30);
            defer(flush);
          }

          // Initial pass for messages already on screen.
          if (doc.readyState === 'loading') {
            doc.addEventListener('DOMContentLoaded', schedule, { once: true });
          } else {
            schedule();
          }

          if (typeof MutationObserver === 'function') {
            observer = new MutationObserver(() => {
              // nodeValue writes happen while the observer is disconnected
              // (see cleanTextNode), so the callback only fires for real
              // chat-content changes.
              schedule();
            });
            observer.observe(doc.documentElement, {
              childList: true,
              subtree: true,
              characterData: true,
            });
          }

          // Diagnostic line so presence is observable from the renderer console.
          if (typeof console !== 'undefined' && console.info) {
            console.info(TAG + ' installed');
          }
        },
      };
    },
  });
})();
