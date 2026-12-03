# @swcmb/dsh-acp-hider

**A display-only ACP residue cleaner for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).**

billion-context can prefix messages with ACP references such as:

~~~text
<acp tokens="74" type="text" time="2026-12-01 20:58:29">m03984</acp>
~~~

When a model echoes these references, DSH's Markdown/HTML rendering can consume part of the tag and leave timestamp, attribute, or reference fragments in the visible answer. This plugin removes those artifacts from rendered text nodes.

- **Package:** `@swcmb/dsh-acp-hider`
- **Runtime:** Node.js `>=22.19.0`
- **License:** GPL-3.0-or-later

[Features](#features) · [Requirements](#requirements) · [Installation](#installation) · [Limitations](#limitations) · [Tests](#tests)

## What it does

The plugin installs one DSH Client Module and scans rendered page text nodes. It removes ACP/DSML artifacts while preserving surrounding assistant prose.

### Filtered forms

| Form | Example shape |
|---|---|
| Complete ACP tags | `<acp ...>m03984</acp>` |
| JSON-escaped ACP attributes | `<acp tokens=\\"74\\">m03984</acp>` |
| Truncated attribute fragments | `="2026-12-01 20:58:29">m00093` |
| Concatenated fragments | Multiple timestamp/ref fragments joined together |
| Incomplete opening tags | An ACP opening tag whose closing angle bracket was lost |
| Stray closing tags | `</acp>` |
| ACP followed by echoed DSML closing markers | `</｜｜DSML｜｜ parameter>`, `</｜｜DSML｜｜ invoke>`, and related closing markers |
| Paragraph-leading closing-tag residue | `p>` at the start of a text node followed by a line break |
| Markdown-split references | A text node containing only `mNNNN` is removed when its preceding sibling text node ends with `>` |

The filter handles the observed raw and escaped forms, mixed ACP/DSML forms, and fragments that occur before or between normal text.

### How it works

1. DSH loads the package's single Client Module.
2. The module performs an initial scan of the page body.
3. A MutationObserver watches for newly rendered or updated DOM content.
4. Mutations are coalesced and cleaned on the next animation frame (with a timeout fallback).
5. The filter edits only matching DOM text nodes. It skips text inside `SCRIPT`, `STYLE`, and `TEXTAREA` elements.

The matching rules are anchored to ACP reference IDs shaped as a lowercase `m` followed by 4–6 digits and to the ASCII characters used by ACP attributes. This keeps ordinary Chinese prose, regular numbers, short identifiers such as `m3`, and unrelated comparison expressions outside the matched forms.

## Requirements

- DeepSeek Harness with the Client Module Loader and a browser renderer.
- Node.js 22.19.0 or newer for the package Host entry and scripts.
- billion-context when you need to filter billion-context ACP references. The plugin does not start or configure billion-context.
- A profile in which the package's DSH bundle is enabled.

The package declares no third-party npm runtime dependencies. Its Host entry is intentionally empty; it exists so DSH's bundle scanner can load the package's Client script.

## Installation

### A. Install into a regular CLI-managed profile

For a profile managed by the DSH CLI, install the hider into the profile that renders the conversation. When you use it to clean billion-context ACP markers, install both packages into that same profile:

~~~bash
dsh plugin --profile <profile> add billion-context@latest @swcmb/dsh-acp-hider@latest
~~~

If billion-context is already installed, add only the hider:

~~~bash
dsh plugin --profile <profile> add @swcmb/dsh-acp-hider@latest
~~~

For example:

~~~bash
dsh plugin --profile web add billion-context@latest @swcmb/dsh-acp-hider@latest
~~~

Inspect the resulting bundle composition and start or restart the profile:

~~~bash
dsh --profile web --dump-config
dsh --profile web
~~~

Replace `web` with the profile that actually renders your DSH chat. The `dsh plugin` command forwards package operations to pnpm, so pnpm must be on PATH.

### B. Install from a local checkout

From the repository directory:

~~~bash
git clone https://github.com/Swcmb/dsh-acp-hider.git
cd dsh-acp-hider
dsh plugin --profile <profile> add .
~~~

DSH/pnpm links the local checkout into the selected CLI-managed profile. Restart the profile after adding the bundle.

### C. Install into the Electron-managed Desktop profile

The Electron Desktop installation owns its `desktop` profile. The standalone npm DSH CLI does not manage that reserved profile. If billion-context is not installed yet, add it through the Desktop installation's bundled CLI or its plugin manager. The bundled CLI is typically at `<DSH_INSTALL>/resources/runtime/cli/bin/dsh.cmd`:

~~~powershell
& "<DSH_INSTALL>/resources/runtime/cli/bin/dsh.cmd" plugin --profile desktop add billion-context@latest
~~~

Then install the hider package link and bundle registration in the profile that the Desktop application actually uses.

1. Back up the Desktop profile's `package.json`.
2. Add the package dependency and bundle name to that file:

~~~json
{
  "dependencies": {
    "@swcmb/dsh-acp-hider": "link:D:/path/to/dsh-acp-hider"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@swcmb/dsh-acp-hider"
      ]
    }
  }
}
~~~

Merge these entries into the existing objects and existing bundle array. Preserve all other dependencies and bundle entries.

3. Create the package junction from an elevated or normal PowerShell session, depending on the permissions of the profile directory:

~~~powershell
$Profile = "<DSH_HOME>\profiles\desktop"
$Repo = "D:\path\to\dsh-acp-hider"
$PackageLink = Join-Path $Profile "node_modules\@swcmb\dsh-acp-hider"

New-Item -ItemType Directory -Force (Split-Path $PackageLink) | Out-Null
New-Item -ItemType Junction -Path $PackageLink -Target $Repo
~~~

4. Restart the DSH Desktop application. Open the renderer developer console and look for:

~~~text
[dsh-acp-hider] installed
~~~

Use the actual Desktop profile directory and repository path for your machine. Do not point the junction at a temporary clone that may later be moved.

## Limitations and data boundaries

This plugin intentionally changes the rendered DOM only.

- **Model input is unchanged.** ACP markers continue to reach the model; billion-context compression behavior is not modified.
- **Session history is unchanged.** The append-only session log and stored JSONL content retain the original text.
- **No upstream changes.** The plugin does not modify billion-context source files, configuration, proxy requests, or ledger data.
- **Copy behavior is unchanged.** DSH's own copy action may read the original message text, so copied text can still contain ACP markers even when the rendered message looks clean.
- **Rerender timing:** React can recreate a text node after the filter has cleaned it. The MutationObserver cleans the replacement on its next scheduled pass, so a brief flash of residue can occur.
- **Scope:** the observer scans page text nodes and applies narrow ACP/DSML patterns. It is not a general-purpose HTML sanitizer or markdown formatter.

## Tests

Run the test suite from the repository root:

~~~bash
node --test tests/*.test.mjs
~~~

Coverage includes:

- Complete and JSON-escaped ACP tags.
- Timestamp/attribute fragments, concatenated fragments, and mixed content.
- Incomplete opening tags, stray closing tags, and DSML closing markers.
- Markdown-split text nodes and paragraph-leading `p>` residue.
- Ordinary numbers, Chinese prose, unrelated `m` identifiers, and comparison expressions.
- Skipping script/style/textarea nodes.
- Client module registration and Host/Client package entry contracts.
- Consistency between the standalone filter and the filter code in the DSH Client bundle.

## Source layout

| Path | Purpose |
|---|---|
| `lib/index.js` | Empty Host entry required for bundle discovery |
| `lib/client.js` | DSH Client Module, DOM scan, observer, and inline filter |
| `lib/acp-filter.js` | Standalone filter implementation used by tests |
| `cordis.patch.yml` | Registers the package as a DSH bundle |
| `tests/acp-filter.test.mjs` | String-filter regression tests |
| `tests/client.test.mjs` | Client module and DOM behavior tests |

## License

[GPL-3.0-or-later](COPYING).
