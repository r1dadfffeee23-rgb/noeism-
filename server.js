import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT || 3000);
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error('BODY_TOO_LARGE');
  }
  return JSON.parse(body || '{}');
}

async function askMistral(messages) {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) {
    const error = new Error('AI_NOT_CONFIGURED');
    error.status = 503;
    throw error;
  }
  const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: process.env.MISTRAL_MODEL || 'mistral-small-latest',
      messages,
      temperature: 0.7
    })
  });
  if (!response.ok) throw new Error(`AI_UPSTREAM_${response.status}`);
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI_EMPTY_RESPONSE');
  return content;
}

function extractSvg(content) {
  const match = content.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) throw new Error('AI_INVALID_RESPONSE');
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/href="https?:\/\/[^"]*"/gi, '');
}

function extractHtml(content) {
  const match = content.match(/<html[\s\S]*<\/html>/i)
    || content.match(/<body[\s\S]*<\/body>/i)
    || content.match(/<[\s\S]*>/);
  if (!match) throw new Error('AI_INVALID_RESPONSE');
  return match[0];
}

async function handleAi(req, res, path) {
  try {
    const body = await readBody(req);
    const prompt = String(body.prompt || body.content || '').trim();
    if (!prompt) return sendJson(res, 400, { error: 'PROMPT_REQUIRED' });
    if (path === '/api/ai/assistant') {
      const mode = body.mode === 'contradictions' ? 'contradictions' : 'tasks';
      const instruction = mode === 'contradictions'
        ? 'Find contradictions, uncertainties and repeated ideas in the user notes. Answer in Ukrainian with a short structured list.'
        : 'Turn the chaotic user notes into a concise actionable task list in Ukrainian. Return only the list.';
      const result = await askMistral([
        { role: 'system', content: instruction },
        { role: 'user', content: prompt }
      ]);
      return sendJson(res, 200, { result });
    }
    if (path === '/api/ai/sticker') {
      const emoji = String(body.emoji || '✴️').slice(0, 8);
      const color = String(body.color || '#c8ff4d').replace(/[^a-zA-Z0-9#]/g, '').slice(0, 7);
      const content = await askMistral([
        {
          role: 'system',
          content: 'You are an original sticker artist. Return only valid SVG code, without markdown. Create a square minimalist sticker with bold shapes. No scripts, no foreignObject, no external images, no external links.'
        },
        {
          role: 'user',
          content: `Sticker idea: ${prompt}. Preferred emoji: ${emoji}. Accent color: ${color}. Return only SVG.`
        }
      ]);
      return sendJson(res, 200, { svg: extractSvg(content) });
    }
    const content = await askMistral([
      {
        role: 'system',
        content: 'You are a mini web app developer. Return only a complete self-contained HTML file without markdown. Use inline CSS and JavaScript. No external resources, no network requests, no localStorage, no cookies, no libraries.'
      },
      {
        role: 'user',
        content: `Build a tiny interactive web app for this idea: ${prompt}. Return only HTML.`
      }
    ]);
    return sendJson(res, 200, { html: extractHtml(content) });
  } catch (error) {
    return sendJson(res, error.status || 500, { error: error.message });
  }
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'POST' && (pathname === '/api/ai/sticker' || pathname === '/api/ai/mini-app' || pathname === '/api/ai/assistant')) {
    return handleAi(req, res, pathname);
  }
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, aiConfigured: Boolean(process.env.MISTRAL_API_KEY) });
  }
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  const filePath = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!filePath.startsWith(`${root}${sep}`)) return sendJson(res, 403, { error: 'FORBIDDEN' });
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('NOT_FILE');
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  } catch {
    return sendJson(res, 404, { error: 'NOT_FOUND' });
  }
});

server.listen(port, () => {
  console.log(`noeism is running at http://localhost:${port}`);
});
