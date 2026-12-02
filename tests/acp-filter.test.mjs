// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import { stripAcpTags } from '../lib/acp-filter.js';

test('完整标签（原始形态）被移除', () => {
  const input = '<acp tokens="74" type="text" time="2026-11-28 07:56:37">m03984</acp>\n工作树留下了未提交的修复';
  assert.equal(stripAcpTags(input), '\n工作树留下了未提交的修复');
});

test('完整标签（JSON 转义形态）被移除', () => {
  const input = '<acp tokens=\\"66\\" type=\\"text\\" time=\\"2026-11-27 20:47:06\\">m03055</acp>\n正文';
  assert.equal(stripAcpTags(input), '\n正文');
});

test('完整标签可出现在文本中部并保留两侧内容', () => {
  const input = '前缀 <acp tokens="2.1K" type="tool:bash">m00175</acp> 后缀';
  assert.equal(stripAcpTags(input).trim(), '前缀  后缀');
});

test('用户样本: ="2026-12-01 20:58:29">m00093', () => {
  assert.equal(stripAcpTags('="2026-12-01 20:58:29">m00093'), '');
});

test('用户样本: 两个残片串联', () => {
  const input = '" type="text" time="2026-12-01 20:58:02">m00055 ="2026-12-01 20:58:07">m00056';
  assert.equal(stripAcpTags(input), '');
});

test('用户样本: 01 20:57:58">m00054', () => {
  assert.equal(stripAcpTags('01 20:57:58">m00054'), '');
});

test('用户样本: ="2026-12-01 20:57:20">m00053', () => {
  assert.equal(stripAcpTags('="2026-12-01 20:57:20">m00053'), '');
});

test('多个残片夹带正常文本', () => {
  const input = '好的，我来处理。\n="2026-12-01 20:58:29">m00093\n这是正文。';
  // 正则会连同级联的换行空白一起吞掉，结果比保留空行更干净。
  assert.equal(stripAcpTags(input), '好的，我来处理。\n这是正文。');
});

test('不误伤普通数字与 m 开头单词', () => {
  const input = '模型 m3 有 3 台机器，room123 和 m1234567 都保留。';
  assert.equal(stripAcpTags(input), input);
});

test('不误伤普通尖括号比较表达式', () => {
  const input = '如果 a>5 且 b>10 则成立，x=>y 箭头函数';
  assert.equal(stripAcpTags(input), input);
});

test('空串与非字符串安全返回', () => {
  assert.equal(stripAcpTags(''), '');
  assert.equal(stripAcpTags(null), null);
  assert.equal(stripAcpTags(undefined), undefined);
});

test('孤立结束标签被移除', () => {
  assert.equal(stripAcpTags('正文</acp>继续'), '正文继续');
});

test('正文里单独的 m00093 引用不被误伤（无 > 锚点）', () => {
  const input = '参见历史消息 m00093 的内容。';
  assert.equal(stripAcpTags(input), input);
});

test('带空格的 > 与 ref 也处理', () => {
  assert.equal(stripAcpTags('="2026-12-01 20:58:29"> m00093'), '');
});

test('时间戳残片后接中文正文', () => {
  const input = '" type="text" time="2026-12-01 20:58:02">m00055这是正文';
  assert.equal(stripAcpTags(input), '这是正文');
});

test('完整 UTF-8 中文长文不含标签时原样返回', () => {
  const input = '这是一段普通的中文回复，包含数字 12345 和英文 m_foo，还有 a > b 的比较。没有任何 ACP 标签。';
  assert.equal(stripAcpTags(input), input);
});

test('连续多个完整标签', () => {
  const input = '<acp tokens="74" type="text" time="2026-11-28 07:56:37">m03984</acp><acp tokens="66" type="text" time="2026-11-28 07:56:38">m03985</acp>正文';
  assert.equal(stripAcpTags(input), '正文');
});

test('残片与完整标签混合', () => {
  const input = '<acp tokens="74" type="text" time="2026-11-28 07:56:37">m03984</acp>中间="2026-12-01 20:58:29">m00093尾';
  assert.equal(stripAcpTags(input), '中间尾');
});

test('内核一致性: client.js 内联副本与 acp-filter.js 保持同步', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const path = await import('node:path');
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const filterSrc = readFileSync(path.join(dir, '..', 'lib', 'acp-filter.js'), 'utf8');
  const clientSrc = readFileSync(path.join(dir, '..', 'lib', 'client.js'), 'utf8');

  const extract = (src, name) => {
    const m = src.match(new RegExp(`(?:const|var)\s+${name}\s*=\s*([^;\n]+)`));
    return m ? m[1].trim() : null;
  };

  for (const name of ['REF', 'DEBRIS', 'DSML_CLOSE']) {
    assert.equal(extract(clientSrc, name), extract(filterSrc, name), `${name} 漂移`);
  }
  // 正则定义跨行，逐个核对模式字符串与 flags。
  for (const name of ['DSML_TAG', 'WHOLE_TAG', 'FRAGMENT', 'STRAY_OPEN', 'LEADING_ACP_TAIL']) {
    const pat = (src) => {
      const re = new RegExp(`${name}\\s*=\\s*(?:new RegExp\\()\\s*'([^']*)'`, 'g');
      const m = re.exec(src);
      return m ? m[1] : null;
    };
    assert.equal(pat(clientSrc), pat(filterSrc), `${name} 模式漂移`);
  }
});

test('行中截断的开始标签（后接换行）也被清除', () => {
  const input = '<acp tokens="74" type="text"\n正文开始';
  assert.equal(stripAcpTags(input), '\n正文开始');
});

test('无闭合尖括号的 <acp 深残片被清除', () => {
  const input = '<acp tokens="74" type="text" time="2026-12-01 20:58:02" 正文';
  assert.equal(stripAcpTags(input), '正文');
});

test('用户样本: ACP 标签后跟多个 DSML 闭合标记', () => {
  const input = '<acp tokens="53" type="text" time="2026-12-02 16:23:25">m01778</｜｜DSML｜｜ parameter> </｜｜DSML｜｜ invoke> </｜｜DSML｜｜ calls>';
  assert.equal(stripAcpTags(input), '');
});

test('DSML 混合形态保留两侧正文', () => {
  const input = '开头<acp tokens="53" type="text" time="2026-12-02 16:23:25">m01778</｜｜DSML｜｜ calls>结尾';
  assert.equal(stripAcpTags(input), '开头结尾');
});

test('DSML 混合形态可只带一个闭合标记', () => {
  const input = '<acp tokens="53">m01778</｜｜DSML｜｜ parameter>';
  assert.equal(stripAcpTags(input), '');
});

test('独立 DSML 闭合标记（不伴随 ACP）也被清除', () => {
  assert.equal(stripAcpTags('正文</｜｜DSML｜｜ invoke>继续'), '正文继续');
});

test('DSML 混合形态的 JSON 转义变体被清除', () => {
  const input = '<acp tokens=\\"53\\" type=\\"text\\">m01778</｜｜DSML｜｜ parameter>';
  assert.equal(stripAcpTags(input), '');
});

test('DSML 标记后再出现 </acp> 不残留', () => {
  const input = '<acp tokens="53">m01778</｜｜DSML｜｜ parameter></acp>正文';
  assert.equal(stripAcpTags(input), '正文');
});

test('普通文本中的 ｜｜DSML｜｜ 字样（非标签）不被误伤', () => {
  const input = '文档里写的是 ｜｜DSML｜｜ 这种标记，不是标签。';
  assert.equal(stripAcpTags(input), input);
});

test('段落开头的 p> 残片被移除', () => {
  const input = 'p>\nOIDC 这步已经有清晰边界了：`--allow-publish` 需要本人确认。';
  assert.equal(stripAcpTags(input), 'OIDC 这步已经有清晰边界了：`--allow-publish` 需要本人确认。');
});

test('p> 后直接跟正文不算残片，保留原样', () => {
  const input = 'p>5 是普通文本，前文 p> 后文也是普通文本。';
  assert.equal(stripAcpTags(input), input);
});

test('HTML 示例与比较表达式中的 p> 不被误伤', () => {
  const input = '<p>标签</p>\n如果 a > b 则成立，代码里写 p> 也只是示例。';
  assert.equal(stripAcpTags(input), input);
});
