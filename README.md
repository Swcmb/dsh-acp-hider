# dsh-acp-hider

一个 [DSH (DeepSeek Harness)](https://www.deepseek.com/) 桌面端插件：把
`billion-context` 的 ACP 标签（`<acp tokens="74" type="text" time="...">m03984</acp>`）
及其被 Markdown 渲染截断后留下的各种残片，从聊天正文里隐藏掉。

**只做显示层过滤。** 不改 `billion-context`、不改代理请求、不改会话存档：
模型照常收到 ACP 标签（压缩功能不受影响），session JSONL 原样保留，
插件只保证你在界面上看不到这堆噪音。

## 背景

`billion-context` 代理给每条 text 消息前缀一个 `<acp ...>mXXXXX</acp>` 引用标签，
系统提示词要求模型 `NEVER echo`，但模型仍会回显。回显的标签经 Markdown 渲染后，
`<acp ...>` 与 `</acp>` 常被当作 HTML 标签吃掉，留下 `="2026-12-01 20:58:29">m00093`
这类千奇百怪的残片。本插件用一组锚定在 `m\d{4,6}` 引用 ID 上的正则，把这些形态
（完整标签、JSON 转义形态、各种截断残片、串联残片、孤立开/闭标签）统一清除。

## 正则策略

| 层 | 模式 | 处理对象 |
|---|---|---|
| 1 | `<\/?acp ...>mNNNNN<\/acp>` | 完整标签（含 JSON 转义形态） |
| 2 | ` debris >mNNNNN<\/acp>?` | 截断残片（`=`/引号/时间戳/type/time/tokens 碎片 + `>` + 引用 ID） |
| 3 | `<acp ...>` / `</acp>` | 孤立开/闭标签 |

防误伤设计：

- 残片字符集全部为 ASCII（引号、等号、数字、`-` `:` `.` `/` 空格、字母），
  中文正文天然构成边界，永远不会被吞进正则。
- 引用 ID 锚定 `m` + 4-6 位数字，普通英文单词与短数字不受影响。
- `script` / `style` / `textarea` 内的文本不处理。

## 安装（desktop profile 手工三步）

`desktop` profile 由 Electron 独占管理，需手工安装后重启 DSH：

1. profile `package.json` 的 `dependencies` 加
   `"@ianwusb/dsh-acp-hider": "link:D:/dsh-acp-hider"`（先备份）；
2. `dsh.profile.bundles` 末尾追加 `@ianwusb/dsh-acp-hider`；
3. `node_modules/@ianwusb/dsh-acp-hider` 建 junction 指向仓库。

重启 DSH 后，renderer console 会出现 `[dsh-acp-hider] installed` 诊断行。

## 边界

- 不修改 `billion-context` 的包文件与配置。
- 不修改 DSH 的会话事件流：存档里的标签保持原样（append-only log 无写入前过滤点）。
- 显示层过滤在 React 重渲染时可能被短暂还原，MutationObserver 会在下一帧重新清理。
- 复制消息文本走的是 DSH 自己的 copy 逻辑，复制到的仍是原始文本（含标签）；
  这是"只改显示"设计的固有边界。

## 测试

```bash
node --test tests/*.test.mjs
```

覆盖：完整标签、JSON 转义、用户报告的全部残片样本、串联残片、混合形态，
以及防误伤用例（普通数字、`m` 开头单词、尖括号比较、纯中文长文）。

## License

[GPL-3.0-or-later](COPYING)。
