(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LLMClients = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  async function callGemini({ apiKey, model, systemPrompt, history, toolDefinitions }) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error('Gemini API key is missing. Open Settings (gear icon) and enter your Google Gemini API key.');
    }

    const cleanModel = (model || 'gemini-3.5-flash-lite').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const body = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: history,
      tools: [
        {
          functionDeclarations: toolDefinitions.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ],
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || `HTTP ${res.status} ${res.statusText}`;
      throw new Error(`Gemini API error: ${msg}`);
    }

    const candidate = data && data.candidates && data.candidates[0];
    if (!candidate || !candidate.content) {
      throw new Error('Gemini returned no candidate content.');
    }

    const parts = Array.isArray(candidate.content.parts) ? candidate.content.parts : [];
    const textParts = [];
    const toolCalls = [];

    for (const part of parts) {
      if (part.text && !part.thought) {
        textParts.push(part.text);
      }
      if (part.functionCall) {
        toolCalls.push({
          name: part.functionCall.name,
          args: part.functionCall.args || {},
        });
      }
    }

    return {
      text: textParts.join('\n').trim(),
      toolCalls,
      rawAssistantMessage: candidate.content,
    };
  }

  async function callOllama({ baseUrl, model, systemPrompt, history, toolDefinitions }) {
    const cleanBase = (baseUrl || 'http://localhost:11434').trim().replace(/\/+$/, '');
    const cleanModel = (model || 'llama3.2').trim();
    const url = `${cleanBase}/api/chat`;

    const messages = [{ role: 'system', content: systemPrompt }, ...history];

    const body = {
      model: cleanModel,
      stream: false,
      options: {
        temperature: 0.2,
      },
      messages,
      tools: toolDefinitions.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
    };

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new Error(
        `Could not connect to Ollama at ${cleanBase}. Make sure Ollama is running locally (e.g. "ollama serve") and allows extension requests (OLLAMA_ORIGINS=*). Details: ${err.message}`
      );
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (data && data.error) || `HTTP ${res.status} ${res.statusText}`;
      throw new Error(`Ollama API error: ${msg}`);
    }

    const msg = data && data.message;
    if (!msg) {
      throw new Error('Ollama returned an empty response message.');
    }

    const toolCalls = [];
    if (Array.isArray(msg.tool_calls)) {
      for (const tc of msg.tool_calls) {
        if (tc && tc.function) {
          let parsedArgs = tc.function.arguments || {};
          if (typeof parsedArgs === 'string') {
            try {
              parsedArgs = JSON.parse(parsedArgs);
            } catch (_) {
              parsedArgs = {};
            }
          }
          toolCalls.push({
            name: tc.function.name,
            args: parsedArgs,
          });
        }
      }
    }

    // Fallback: some small Ollama models (e.g. llama3.2) emit tool JSON in content instead of tool_calls
    if (toolCalls.length === 0 && typeof msg.content === 'string' && msg.content.includes('{')) {
      const validNames = new Set(toolDefinitions.map((t) => t.name));
      const stripped = msg.content
        .replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1')
        .trim();
      const candidates = stripped.match(/\{[\s\S]*\}/g) || [];
      for (const rawJson of candidates) {
        try {
          const obj = JSON.parse(rawJson);
          const fnName = obj && (obj.name || (obj.function && obj.function.name));
          const fnArgs = obj && (obj.arguments || obj.parameters || (obj.function && obj.function.arguments) || {});
          if (fnName && validNames.has(fnName)) {
            toolCalls.push({
              name: fnName,
              args: typeof fnArgs === 'string' ? JSON.parse(fnArgs) : fnArgs,
            });
          }
        } catch (_) {
          // Ignore non-JSON text
        }
      }
    }

    return {
      text: toolCalls.length > 0 && !msg.tool_calls ? '' : (msg.content || '').trim(),
      toolCalls,
      rawAssistantMessage: msg,
    };
  }

  return {
    callGemini,
    callOllama,
  };
}));
