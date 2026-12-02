// dsh-acp-hider host half.
//
// This plugin is intentionally display-only. The real work happens in
// lib/client.js after DSH injects it into the renderer. This empty host entry
// exists so Cordis/DSH can create a loader fiber for the package; without an
// `apply` export the client-module scanner skips the row and the renderer
// never receives the client script.
// Copyright (C) 2026 Swcmb
// SPDX-License-Identifier: GPL-3.0-or-later

export function apply() {}
