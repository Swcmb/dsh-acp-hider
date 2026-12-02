// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientCode = readFileSync(path.join(__dirname, '..', 'lib', 'client.js'), 'utf8');

// Minimal DOM stubs: enough for createTreeWalker + text-node rewriting.
class TextNode {
  constructor(value) {
    this.nodeType = 3;
    this.nodeValue = value;
    this.parentElement = null;
  }
}
class ElementNode {
  constructor(tagName, text) {
    this.tagName = tagName.toUpperCase();
    this.child = new TextNode(text);
    this.child.parentElement = this;
  }
}

function makeEnv() {
  const registrations = [];
  const elements = [];
  let rafQueue = [];

  const doc = {
    readyState: 'complete',
    documentElement: {},
    // querySelectorAll is part of the scan() root guard in client.js.
    body: { querySelectorAll() { return []; } },
    addEventListener() {},
    createTreeWalker(root) {
      let idx = -1;
      return {
        nextNode() {
          idx += 1;
          while (idx < elements.length && elements[idx].child == null) idx += 1;
          return idx < elements.length ? elements[idx].child : null;
        },
      };
    },
  };

  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(reg) { registrations.push(reg); },
      },
    },
    document: doc,
    globalThis: {},
    MutationObserver: class {
      constructor(cb) { this.cb = cb; }
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame(fn) { rafQueue.push(fn); return rafQueue.length; },
    console: { info() {}, warn() {} },
    setTimeout,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(clientCode, sandbox);

  return {
    registrations,
    elements,
    sandbox,
    flush() {
      const q = rafQueue; rafQueue = [];
      q.forEach((fn) => fn());
    },
  };
}

function elementText(tag, text) {
  const e = new ElementNode(tag, text);
  return e;
}

test('client 注册唯一模块 id', () => {
  const env = makeEnv();
  assert.equal(env.registrations.length, 1);
  assert.equal(env.registrations[0].id, '@ianwusb/dsh-acp-hider');
  const exports = env.registrations[0].factory();
  assert.equal(exports.name, '@ianwusb/dsh-acp-hider');
  assert.equal(typeof exports.apply, 'function');
});

test('apply 后清理 assistant 文本节点中的完整标签', () => {
  const env = makeEnv();
  const e = elementText('div', '<acp tokens="74" type="text" time="2026-11-28 07:56:37">m03984</acp>正文正文');
  env.elements.push(e);
  const exports = env.registrations[0].factory();
  exports.apply({ slots: {} });
  env.flush();
  assert.equal(e.child.nodeValue, '正文正文');
});

test('apply 后清理残片文本节点', () => {
  const env = makeEnv();
  const e = elementText('div', '更好的做法="2026-12-01 20:58:29">m00093接下来');
  env.elements.push(e);
  const exports = env.registrations[0].factory();
  exports.apply({ slots: {} });
  env.flush();
  assert.equal(e.child.nodeValue, '更好的做法接下来');
});

test('apply 跳过 script/style 文本节点', () => {
  const env = makeEnv();
  const s = elementText('script', 'const x = "<acp>m00093</acp>";');
  env.elements.push(s);
  const exports = env.registrations[0].factory();
  exports.apply({ slots: {} });
  env.flush();
  assert.equal(s.child.nodeValue, 'const x = "<acp>m00093</acp>";');
});

test('apply 保留无 ACP 内容的文本节点', () => {
  const env = makeEnv();
  const e = elementText('div', '这是一段普通中文正文，包含 12345。');
  env.elements.push(e);
  const exports = env.registrations[0].factory();
  exports.apply({ slots: {} });
  env.flush();
  assert.equal(e.child.nodeValue, '这是一段普通中文正文，包含 12345。');
});

test('测试钩子暴露 stripAcpTags', () => {
  const env = makeEnv();
  assert.equal(typeof env.sandbox.__DSH_ACP_HIDER_TEST__.stripAcpTags, 'function');
  assert.equal(env.sandbox.__DSH_ACP_HIDER_TEST__.stripAcpTags('="2026-12-01 20:58:29">m00093'), '');
});

test('包元数据同时提供 host 与 client 入口', async () => {
  const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.main, 'lib/index.js');
  assert.equal(pkg.exports['.'], './lib/index.js');
  assert.equal(pkg.exports['./client'], './lib/client.js');
  const host = await import(new URL('../lib/index.js', import.meta.url).href);
  assert.equal(typeof host.apply, 'function');
});
