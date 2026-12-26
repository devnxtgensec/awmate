<p align="center">
  <picture>
    <source srcset=".github/assets/awmate-logo-dark.svg" media="(prefers-color-scheme: dark)">
    <source srcset=".github/assets/awmate-logo.svg" media="(prefers-color-scheme: light)">
    <img src=".github/assets/awmate-logo.svg" alt="AWMate" width="420">
  </picture>
</p>
<p align="center"><strong>The AI coding agent by NxtGenSec.</strong></p>
<p align="center">
  <a href="https://www.npmjs.com/package/@awmate/cli"><img alt="npm" src="https://img.shields.io/npm/v/@awmate/cli?style=flat-square&label=%40awmate%2Fcli" /></a>
  <a href="https://github.com/devnxtgensec/awmate/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/devnxtgensec/awmate?style=flat-square" /></a>
  <a href="https://github.com/devnxtgensec/awmate/actions/workflows/awmate-release.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/devnxtgensec/awmate/awmate-release.yml?style=flat-square&branch=main" /></a>
  <a href="https://awmate.nxtgensec.org"><img alt="Website" src="https://img.shields.io/website?style=flat-square&url=https%3A%2F%2Fawmate.nxtgensec.org" /></a>
</p>

---

AWMate (Assistive Workmate) is an AI coding agent for your desktop and terminal. It
understands your codebase, edits files, runs commands, and handles multi-step work —
powered by the AWMate Gateway, with models like GLM 5.3 Flash (1M context) included.
Sign in with Google and start free: **10 credits of usage every day, no plan needed.**

- **Desktop app** — full GUI for Windows, macOS and Linux
- **CLI + TUI** — the same agent in your terminal, one binary, no dependencies
- **AWMate Gateway** — managed models, metered in credits, plans in rupees

## Download the desktop app

Get the latest build from [**awmate.nxtgensec.org/download**](https://awmate.nxtgensec.org/download)
or straight from the [releases page](https://github.com/devnxtgensec/awmate/releases/latest).

### Windows 10 / 11

1. Download **`awmate-desktop-win-x64.exe`**
2. Run the installer and follow the prompts
3. Open **AWMate** from the Start menu and sign in with Google

Updates arrive automatically inside the app.

### macOS

1. Download the build for your Mac:
   - **Apple Silicon** (M1–M4) → `awmate-desktop-mac-arm64.zip`
   - **Intel** → `awmate-desktop-mac-x64.zip`
   - Not sure? Open the **About This Mac** window from the Apple menu: "Chip: Apple M…" means Silicon, "Processor: Intel" means Intel
2. Double-click the `.zip` in Downloads to unzip it
3. Drag **AWMate.app** into **Applications**
4. First launch only (the build is not notarized): **right-click AWMate.app → Open → Open**,
   or run `xattr -cr /Applications/AWMate.app` in Terminal. macOS never asks again.

Prefer Homebrew? One command installs and opens without any warning:

```bash
brew install --cask nxtgensec/tap/awmate
```

### Linux

| Package | Install |
| --- | --- |
| AppImage (portable) | `chmod +x awmate-desktop-linux-x86_64.AppImage && ./awmate-desktop-linux-x86_64.AppImage` |
| Debian / Ubuntu | `sudo dpkg -i awmate-desktop-linux-amd64.deb` |
| Fedora / RHEL | `sudo dnf install awmate-desktop-linux-x86_64.rpm` |

## Install the CLI

One binary per platform — no Node.js, Python or Docker needed.

```bash
# macOS and Linux (installs to ~/.awmate/bin, verifies the SHA-256, sets up PATH)
curl -fsSL https://awmate.nxtgensec.org/install | bash

# Windows (PowerShell — installs to %USERPROFILE%\.awmate\bin and adds it to your PATH)
irm https://awmate.nxtgensec.org/install.ps1 | iex

# Homebrew (macOS and Linux)
brew install nxtgensec/tap/awmate

# npm (any OS with Node.js; works with pnpm, yarn and mise too)
npm install -g @awmate/cli
```

## Getting started

1. **Sign in** — run `awmate login` in the terminal (or click **Sign in with Google** in the
   desktop app). A browser opens, you approve, and you are back in. Every account gets
   **10 free credits daily**.
2. **Start a session** — launch `awmate` in your project folder, or open the desktop app.
   Describe what you want built; AWMate reads the codebase, proposes edits, and runs commands
   with your approval.
3. **Switch models** — the gateway serves GLM 5.3 Flash by default (1M context), plus
   DeepSeek V4.1 Flash, Gemma 4 and Sarvam 105B. Pick one in the model picker or
   `/models` in the TUI.

Two built-in agents switch with the `Tab` key:

- **build** — default, full-access agent for development work
- **plan** — read-only agent for analysis and code exploration (denies edits, asks before
  running commands)

A **general** subagent for complex searches and multi-step tasks is available with
`@general` in messages.

## Pricing and credits

Credits are the usage balance you see in the app; metering happens under the hood in the
gateway. Every signed-in account gets **10 free credits daily** — top up only when you
need more at [awmate.nxtgensec.org/account](https://awmate.nxtgensec.org/account).

| Plan | Price | Credits | Period | Daily ceiling |
| --- | ---: | ---: | --- | ---: |
| Free | ₹0 | 10/day | rolling | 10/day |
| Quick Start | ₹19 | 20 | 7 days | — |
| Exam | ₹99 | 100 | 30 days | — |
| Starter | ₹299 | 300 | 30 days | — |
| Heavy Plus | ₹999 | 1,000 | 30 days | 100/day |
| Pro | ₹2,999 | 3,000 | 30 days | 300/day |
| Ultra Pro | ₹9,999 | 10,000 | 30 days | 1,000/day |
| ProMax | ₹19,999 | 20,000 | 30 days | 2,000/day |

Buying a plan again while credits remain **stacks the unused balance** on top of the new
allowance — you never lose paid credits. The CLI, desktop app and website share one
account and one balance.

## Documentation

Configuration, providers, agents, plugins, skills, MCP, the SDK and the HTTP API are
documented at [**awmate.nxtgensec.org/docs**](https://awmate.nxtgensec.org/docs).
Questions or issues? [Open a GitHub issue](https://github.com/devnxtgensec/awmate/issues)
or write to [contact@nxtgensec.org](mailto:contact@nxtgensec.org).

## Building from source

The repository is a Bun + TypeScript monorepo (desktop app in `packages/desktop`, web app in
`packages/app`, terminal UI in `packages/tui`, Rust TUI in `packages/cli-rs`).

```bash
bun install
bun run check     # lint + typecheck
```

Development workflows and repo conventions live in [AGENTS.md](AGENTS.md); the release
pipeline and its runbook in [RELEASING.md](RELEASING.md). Pushes to `main` are built and
published automatically for Windows, macOS and Linux.

## Attribution

AWMate is built on [OpenCode](https://github.com/anomalyco/opencode) by Anomaly
Innovations, licensed under the MIT license. This repository is an independent product
maintained by [NxtGenSec](https://github.com/devnxtgensec) and is not built by, or
affiliated with, the OpenCode team.
