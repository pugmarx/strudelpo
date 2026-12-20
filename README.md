# Strudel PO (Chrome Extension MV3)

A simple Agentic AI Side Panel extension for live-coding music on [strudel.cc](https://strudel.cc/).

## Features
- **Providers**: Google Gemini (default: `gemini-3.5-flash-lite`) and Local Ollama (default: `llama3.2`).
- **Multi-turn Agent Loop**: Carries full interaction history across turns (`Query -> LLM -> tool call -> tool result -> ... -> final answer`).
- **Live Reasoning Chain**: Displays each tool call (name + arguments), tool result, intermediate thoughts, and final answer in the Side Panel.
- **4 Custom Tools**:
  - `get_active_pattern()`: Reads the current Strudel code from the active `strudel.cc` tab.
  - `music_math({ mode, ... })`: Exact calculations for `bpm_to_cps`, `euclidean`, `scale`, and `chord`.
  - `validate_strudel_code({ code })`: Checks balanced brackets/quotes/parens, mini-notation, and common Strudel syntax issues.
  - `apply_to_strudel({ code, play })`: Validates and writes code into the `strudel.cc` editor and optionally triggers Play/Update.

## Load in Chrome
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Open `https://strudel.cc/` and click the **Strudel Agent** extension icon to open the Side Panel.
4. Click **Settings** to enter your Gemini API key or select **Local Ollama** (if using Ollama, ensure `OLLAMA_ORIGINS=*` is set when starting Ollama).

## Run Unit Tests
```bash
npm test
```
