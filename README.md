# Strudel PO (Chrome Extension MV3)

An Agentic AI Side Panel extension with a retro hardware-inspired interface for live-coding music on [strudel.cc](https://strudel.cc/).

## Features
- **Providers**: Google Gemini (default: `gemini-3.5-flash-lite`) and Local Ollama (default: `llama3.2`).
- **Multi-turn Agent Loop**: Carries full interaction history across turns (`Query -> LLM -> tool call -> tool result -> ... -> final answer`).
- **Live Reasoning Chain**: Displays tool calls (name + arguments), tool results, intermediate thoughts, and final answers in the Side Panel, with a **Tools** toggle to hide/show behind-the-scenes details.
- **4 Custom Tools**:
  - `get_active_pattern()`: Reads the current Strudel code from `strudel.cc` (auto-switches to or opens `https://strudel.cc/` if needed).
  - `music_math({ mode, ... })`: Exact calculations for `bpm_to_cps`, `euclidean`, `scale`, and `chord`.
  - `validate_strudel_code({ code })`: Checks balanced brackets/quotes/parens, mini-notation, unstacked patterns, and common Strudel syntax issues.
  - `apply_to_strudel({ code, play })`: Validates and writes code into the `strudel.cc` editor and triggers Play/Update.
- **Starter Presets**: Collapsible categories (**Base Notes & Drums**, **Next Level**, **Full Mixes**) that load directly into `strudel.cc` without an API call, plus a **Home** button to return anytime.
- **Retro LCD & Hardware Controls**: Vintage segmented LCD displaying live BPM and active FX, transport/tempo buttons (`▶ PLAY`, `■ STOP`, `½×`, `2×`), and a collapsible **FX** drawer (`ROOM`, `DELAY`, `LPF`, `GAIN`).

## Load in Chrome
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Click the **Strudel PO** toolbar icon to open the Side Panel (it will automatically switch to or open `https://strudel.cc/` when needed).
4. Click **Settings** to enter your Gemini API key or select **Local Ollama** (if using Ollama, start it with `OLLAMA_ORIGINS="*" ollama serve`).

## Run Unit Tests
```bash
npm test
```
