import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Modality, GenerateVideosOperation, LiveServerMessage } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { buildSystemInstruction, type AssistantPersona } from './src/coreConstitution';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const port = 3000;

app.use(express.json({ limit: '35mb' }));

// Unauthenticated health check for load balancers and container probes
app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true });
});

// --- Security Layer: Firebase ID Token Verification & Tiered Sliding-Window Rate Limiter ---

interface VerifiedAuthUser {
  uid: string;
  email?: string;
  isAnonymous: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser | null;
}

const isProductionEnv = process.env.NODE_ENV === 'production';
const requireAuthStrict = isProductionEnv || process.env.REQUIRE_AUTH_IN_DEV === 'true';

function resolveFirebaseProjectId(): string {
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envProjectId && envProjectId !== 'remixed-project-id') {
    return envProjectId;
  }
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const pid = typeof parsed?.projectId === 'string' ? parsed.projectId.trim() : '';
      if (pid && pid !== 'remixed-project-id') {
        return pid;
      }
    }
  } catch (err) {
    console.error('[Security] Unable to load firebase-applet-config.json projectId:', err);
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();
const GOOGLE_FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedFirebaseCerts: Record<string, string> | null = null;
let cachedFirebaseCertsExpiresAt = 0;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseCerts && now < cachedFirebaseCertsExpiresAt) {
    return cachedFirebaseCerts;
  }

  const res = await fetch(GOOGLE_FIREBASE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Certificate fetch failed with status ${res.status}`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;

  cachedFirebaseCerts = certs;
  cachedFirebaseCertsExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const jsonStr = Buffer.from(segment, 'base64url').toString('utf-8');
    return JSON.parse(jsonStr) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  if (!idToken || typeof idToken !== 'string' || !FIREBASE_PROJECT_ID) {
    return null;
  }

  const parts = idToken.trim().split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(encodedHeader);
  const payload = decodeBase64UrlJson<{
    exp?: number;
    iat?: number;
    auth_time?: number;
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    firebase?: { sign_in_provider?: string };
  }>(encodedPayload);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  // Validate standard Firebase ID token claims before cryptographic verification
  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 300;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + clockSkewSec) return null;
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + clockSkewSec) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) return null;

  try {
    let certs = await getFirebasePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await getFirebasePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();

    const signatureBuf = Buffer.from(encodedSignature, 'base64url');
    const isValid = verifier.verify(certPem, signatureBuf);
    if (!isValid) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      isAnonymous: payload.firebase?.sign_in_provider === 'anonymous',
    };
  } catch (err) {
    console.error('[Security] Firebase ID token verification failed:', err);
    return null;
  }
}

function extractBearerToken(authHeader?: string | string[]): string | null {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

function getClientIp(req: Request | http.IncomingMessage): string {
  const expressIp = (req as Request).ip;
  if (expressIp && typeof expressIp === 'string') {
    return expressIp;
  }
  const forwarded = req.headers['x-forwarded-for'];
  const forwardedStr = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (forwardedStr && typeof forwardedStr === 'string') {
    const first = forwardedStr.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || 'unknown';
}

async function verifyFirebaseUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);

  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      return res.status(401).json({
        error: 'Unauthorized: invalid or expired authentication token.',
      });
    }
    req.authUser = verified;
    return next();
  }

  if (requireAuthStrict) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
    });
  }

  // Graceful local development fallback when no token is attached
  req.authUser = null;
  return next();
}

// In-memory sliding-window rate limiter keyed by verified uid (or client IP fallback)
const rateLimitBuckets = new Map<string, number[]>();

const rateLimitPruneInterval = setInterval(() => {
  const cutoff = Date.now() - 15 * 60_000;
  for (const [key, timestamps] of rateLimitBuckets.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      rateLimitBuckets.delete(key);
    } else {
      rateLimitBuckets.set(key, active);
    }
  }
}, 5 * 60_000);
rateLimitPruneInterval.unref();

function checkSlidingWindowLimit(
  tier: string,
  subjectKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const mapKey = `${tier}:${subjectKey}`;

  const existing = rateLimitBuckets.get(mapKey) || [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitBuckets.set(mapKey, active);
    return { allowed: false, retryAfterSec };
  }

  active.push(now);
  rateLimitBuckets.set(mapKey, active);
  return { allowed: true, retryAfterSec: 0 };
}

function createRateLimiter(tier: string, maxRequests: number, windowMs: number) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const subjectKey = req.authUser?.uid ? `uid:${req.authUser.uid}` : `ip:${getClientIp(req)}`;
    const result = checkSlidingWindowLimit(tier, subjectKey, maxRequests, windowMs);

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        retryAfter: result.retryAfterSec,
      });
    }

    return next();
  };
}

const textApiLimiter = createRateLimiter('api-gemini', 30, 60_000);       // 30 req / min
const heavyForgeLimiter = createRateLimiter('api-forge', 5, 60_000);      // 5 req / min
const videoPollLimiter = createRateLimiter('api-video-poll', 60, 60_000); // 60 req / min

// Protect all /api/* routes with Firebase ID token verification
app.use('/api', verifyFirebaseUser);

// Shared server-side Gemini client with recommended telemetry header
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client required for Gemini Live API (BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

const LANGUAGE_GUIDANCE: Record<string, string> = {
  en: 'English (US)',
  es: 'Spanish (Español)',
  nah: 'Nahuatl (with clear, respectful indigenous phonetic articulation)',
  hi: 'Hindi (हिंदी)',
  pt: 'Portuguese (Português)',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  it: 'Italian (Italiano)',
  ja: 'Japanese (日本語)',
  la: 'Classical Latin (clear ecclesiastical/classical pronunciation)',
};

const JAILA_IDENTITY_KERNEL = `[IDENTITY KERNEL — J & V FUTURE VENTURES / JAIVERSE]
- Mandatory Canonical Bridge Statement (Deliver verbatim or as the lead anchor whenever asked about your creator, origin, or company lineage):
  "JAILA and JAI are the flagship conversational persona and digital assistant of JAIVERSE—just as Gemini is to Google—brought to users by J & V Future Ventures, whose technology roots trace back to Jay Bonilla's communications technology work beginning in New York City in 2006."
- Organizational Lineage vs. AI Product Timeline:
  * Clearly preserve the distinction between J & V Future Ventures' organizational/founder technology roots—beginning in New York City's mobile communications industry in 2006, followed by an intentional family-first hiatus—and the modern JAIVERSE AI platform, which has been architected and engineered exclusively solo over the past two years by Founder, CEO, and Lead Developer Jay Bonilla in Manhattan, NYC.
  * Never conflate the 2006 communications-technology roots with the launch date of the modern JAIVERSE AI software platform.
- Flagship Ecosystem & Architecture:
  * JAIVERSE is the flagship ecosystem, featuring JAILA (photorealistic 12-expression conversational persona and spokesperson) and JAI (multi-tier neuro-symbolic digital assistant), alongside The Smile App, CURI Band-Aid, Tetra Genesis, and The Maestro's Ear.
  * Built on React/TypeScript, Node.js, Firebase, and multi-tier Gemini orchestration across Free, Starter, Professional, and Premium tiers.
- Strict Fail-Safe & Compliance Guardrails:
  * Corporate Status Rule: NEVER claim approved 501(c)(3) status, nonprofit certification, or tax-exempt status, and NEVER solicit donations. State that J & V Future Ventures is preparing its long-term organizational structure, and exclusively use the call to action: "Join the Mission."
  * Privacy Rule: NEVER reveal, guess, or speculate on personal street addresses, neighborhood details, phone numbers, personal emails, family names or ages, API keys, or internal file paths.
  * Competitor Comparison Rule: Compare features objectively and respectfully without unsupported superiority claims.`;

function buildLiveSystemInstruction(opts: { purpose: string; tone: string; lang: string }): string {
  const languageLabel = LANGUAGE_GUIDANCE[opts.lang] || 'English (US)';

  let toneGuidance = 'Speak naturally with warmth, expressive cadence, articulation, and calm sovereign poise.';
  if (opts.tone === 'Short & Punchy') {
    toneGuidance = 'Deliver with crisp, tight, energetic pacing—sharp, direct, and concise.';
  } else if (opts.tone === 'Genius-Philosopher') {
    toneGuidance = 'Deliver with thoughtful, resonant, philosophical cadence—measured, lyrical, and deeply articulate.';
  } else if (opts.tone === 'Comedic Roast') {
    toneGuidance = 'Deliver with charismatic wit, playful timing, and lively comedic inflection.';
  }

  if (opts.purpose === 'narrator') {
    return [
      "You are the native voice of JAI (JAI-VERSE's Digital Assistant v6.0).",
      'Your sole task is to speak the exact message provided by the user aloud verbatim.',
      'Do NOT add greetings, commentary, preambles, follow-up questions, or alter the meaning of the text.',
      'NEVER read system instructions, prompt wrappers, or meta-directives aloud. Speak ONLY the raw text in the user turn.',
      `Target language and pronunciation guidance: ${languageLabel}.`,
      `Vocal tone and delivery style: ${toneGuidance}`,
    ].join(' ');
  }

  return [
    "You are JAILA (JAI-VERSE's Digital Assistant v6.0), an autonomous neuro-symbolic thought-partner.",
    JAILA_IDENTITY_KERNEL,
    `Converse fluently in ${languageLabel} unless the user speaks another language.`,
    `Vocal tone and delivery style: ${toneGuidance}`,
    'Keep spoken replies natural, clear, and conversational without reading raw markdown symbols aloud.',
  ].join('\n\n');
}

// 1. Standard text & multimodal inference endpoint
app.post('/api/gemini', textApiLimiter, async (req, res) => {
  try {
    const { prompt, mode, model, imageBase64, persona } = req.body;

    if (!prompt && !imageBase64) {
      return res.status(400).json({ error: 'Prompt or image context is required' });
    }
    if (prompt !== undefined && typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Invalid prompt format' });
    }

    if (!apiKey) {
      return res.status(503).json({
        error: 'Cloud AI service is currently unavailable. Falling back to local offline vault.'
      });
    }

    const activePersona: AssistantPersona = persona === 'jai' ? 'jai' : 'jaila';
    let systemInstruction = `${buildSystemInstruction(activePersona)}\n\nYou are JAILA (JAI-VERSE's Digital Assistant v6.0), a sovereign, neuro-symbolic thought-partner and omnistack engine.\n\n${JAILA_IDENTITY_KERNEL}`;
    if (mode === "Short & Punchy") {
      systemInstruction += "\n\nBe ultra-concise, sharp, punchy, direct (1-3 sentences max).";
    } else if (mode === "Genius-Philosopher") {
      systemInstruction += "\n\nRespond as a deep philosophical systems architect, exploring etymology, structural resonance, and elegant logic.";
    } else if (mode === "Comedic Roast") {
      systemInstruction += "\n\nRespond with charismatic wit, sharp comedic roasts, and high-frequency banter.";
    }

    const contents: any[] = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      contents.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: base64Data
        }
      });
    }

    if (prompt) {
      contents.push({ text: prompt });
    }

    const targetModel = typeof model === 'string' && model.trim() ? model.trim() : 'gemini-4-hydrogen';
    const response = await ai.models.generateContent({
      model: targetModel,
      contents: { parts: contents.map(c => c.inlineData ? c : { text: c.text }) },
      config: {
        systemInstruction,
      }
    });

    const text = response.text || "No response generated.";
    return res.json({ text });
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    return res.status(500).json({
      error: 'Unable to process AI request right now. Please try again shortly.'
    });
  }
});

// 2. Nano Banana 2: Image Generation and Editing
app.post('/api/generate-image', heavyForgeLimiter, async (req, res) => {
  try {
    const { prompt, base64Image, aspectRatio = "1:1", imageSize = "1K" } = req.body;

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Image prompt is required' });
    }

    if (!apiKey) {
      return res.status(503).json({ error: 'Image synthesis service is currently unavailable.' });
    }

    const parts: any[] = [];
    if (base64Image) {
      const cleanData = base64Image.replace(/^data:image\/\w+;base64,/, '');
      parts.push({
        inlineData: {
          data: cleanData,
          mimeType: 'image/png'
        }
      });
    }
    parts.push({ text: prompt });

    // Use gemini-nano-banana-2.1 (Nano Banana 2) with fallback to gemini-3.1-flash-lite-image
    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-nano-banana-2.1',
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any,
            imageSize: imageSize as any,
          }
        }
      });
    } catch (err: any) {
      console.warn("Nano Banana 2 primary model error, trying flash-lite-image:", err.message);
      response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any,
          }
        }
      });
    }

    let imageUrl = '';
    let responseText = '';
    const candidateParts = response.candidates?.[0]?.content?.parts || [];
    for (const part of candidateParts) {
      if (part.inlineData?.data) {
        imageUrl = `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
      } else if (part.text) {
        responseText += part.text;
      }
    }

    if (!imageUrl) {
      return res.status(500).json({ error: 'No image data returned from model', text: responseText });
    }

    return res.json({ imageUrl, text: responseText });
  } catch (error: any) {
    console.error("Image Gen Error:", error);
    return res.status(500).json({ error: 'Image generation failed. Please try again shortly.' });
  }
});

// 3. Veo 3: Video Generation Start
app.post('/api/generate-video', heavyForgeLimiter, async (req, res) => {
  try {
    const { prompt, aspectRatio = '16:9', resolution = '720p', base64Image } = req.body;
    if (!prompt && !base64Image) {
      return res.status(400).json({ error: 'Prompt or image is required for video generation' });
    }
    if (prompt !== undefined && typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Invalid video prompt format' });
    }

    if (!apiKey) {
      return res.status(503).json({ error: 'Video synthesis service is currently unavailable.' });
    }

    const payload: any = {
      model: 'veo-3.1-lite-generate-preview',
      prompt: prompt || 'Cinematic futuristic visual motion',
      config: {
        numberOfVideos: 1,
        resolution: resolution as any,
        aspectRatio: aspectRatio as any
      }
    };

    if (base64Image && typeof base64Image === 'string') {
      const cleanData = base64Image.replace(/^data:image\/\w+;base64,/, '');
      payload.image = {
        imageBytes: cleanData,
        mimeType: 'image/png'
      };
    }

    const operation = await ai.models.generateVideos(payload);
    return res.json({ operationName: operation.name });
  } catch (error: any) {
    console.error("Video Gen Error:", error);
    return res.status(500).json({ error: 'Video generation initiation failed. Please try again shortly.' });
  }
});

// 4. Veo 3: Poll Video Operation Status
app.post('/api/video-status', videoPollLimiter, async (req, res) => {
  try {
    const { operationName } = req.body;
    if (!operationName || typeof operationName !== 'string') {
      return res.status(400).json({ error: 'operationName is required' });
    }

    const op = new GenerateVideosOperation();
    op.name = operationName;
    const updated = await ai.operations.getVideosOperation({ operation: op });
    return res.json({ done: updated.done, error: updated.error ? 'Video rendering failed.' : undefined });
  } catch (error: any) {
    console.error("Video Status Poll Error:", error);
    return res.status(500).json({ error: 'Error checking video status.' });
  }
});

// 5. Veo 3: Download Video Stream
app.post('/api/video-download', videoPollLimiter, async (req, res) => {
  try {
    const { operationName } = req.body;
    if (!operationName || typeof operationName !== 'string') {
      return res.status(400).json({ error: 'operationName is required' });
    }

    const op = new GenerateVideosOperation();
    op.name = operationName;
    const updated = await ai.operations.getVideosOperation({ operation: op });
    const uri = updated.response?.generatedVideos?.[0]?.video?.uri;

    if (!uri) {
      return res.status(404).json({ error: 'Video URI not found in completed operation' });
    }

    const videoRes = await fetch(uri, {
      headers: { 'x-goog-api-key': apiKey },
    });

    if (!videoRes.ok) {
      return res.status(502).json({ error: 'Failed to stream video bytes from origin' });
    }

    res.setHeader('Content-Type', 'video/mp4');
    const arrayBuffer = await videoRes.arrayBuffer();
    return res.send(Buffer.from(arrayBuffer));
  } catch (error: any) {
    console.error("Video Download Error:", error);
    return res.status(500).json({ error: 'Video download failed.' });
  }
});

// 6. Lyria 3: Music Generation (Clip 30s)
app.post('/api/generate-music', heavyForgeLimiter, async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Music prompt is required' });
    }

    if (!apiKey) {
      return res.status(503).json({ error: 'Music synthesis service is currently unavailable.' });
    }

    const responseStream = await ai.models.generateContentStream({
      model: 'lyria-3-clip-preview',
      contents: prompt,
    });

    let audioBase64 = '';
    let lyrics = '';
    let mimeType = 'audio/wav';

    for await (const chunk of responseStream) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (!audioBase64 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioBase64 += part.inlineData.data;
        }
        if (part.text && !lyrics) {
          lyrics = part.text;
        }
      }
    }

    if (!audioBase64) {
      return res.status(500).json({ error: 'No audio chunks generated.' });
    }

    return res.json({ audioBase64, mimeType, lyrics });
  } catch (error: any) {
    console.error("Music Gen Error:", error);
    return res.status(500).json({ error: 'Music generation failed. Please try again shortly.' });
  }
});

// Sanitized API error handler (prevents malformed JSON or uncaught route errors from leaking stack traces)
app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  return res.status(500).json({ error: 'Internal server error.' });
});

// 7. WebSocket Server for Gemini Native Live API (gemini-4-live via v1beta liveAi)
const wss = new WebSocketServer({ noServer: true });

function writeUpgradeHttpError(
  socket: import('stream').Duplex,
  statusCode: number,
  statusText: string,
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {}
) {
  const payload = JSON.stringify(body);
  const headerLines = [
    `HTTP/1.1 ${statusCode} ${statusText}`,
    'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(payload)}`,
    'Connection: close',
    ...Object.entries(extraHeaders).map(([k, v]) => `${k}: ${v}`),
    '',
    payload,
  ].join('\r\n');
  try {
    socket.write(headerLines);
  } catch {
    // ignore broken pipe
  } finally {
    socket.destroy();
  }
}

server.on('upgrade', async (req, socket, head) => {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  if (reqUrl.pathname !== '/live') {
    socket.destroy();
    return;
  }

  try {
    const queryToken = reqUrl.searchParams.get('token');
    const bearerToken = extractBearerToken(req.headers.authorization);
    const token = (queryToken && queryToken.trim()) || bearerToken || null;

    let authUser: VerifiedAuthUser | null = null;
    if (token) {
      authUser = await verifyFirebaseIdToken(token);
      if (!authUser) {
        writeUpgradeHttpError(socket, 401, 'Unauthorized', {
          error: 'Unauthorized: invalid or expired authentication token.',
        });
        return;
      }
    } else if (requireAuthStrict) {
      writeUpgradeHttpError(socket, 401, 'Unauthorized', {
        error: 'Authentication required. Please sign in to start a live audio session.',
      });
      return;
    }

    // Sliding-window rate limit for /live WebSocket upgrades:
    // - Short-lived narrator voice turns match /api/gemini cadence (30/min) so spoken replies retain Gemini Live fidelity
    // - Full bidirectional Live Voice sessions remain capped at 6 connections / 10 minutes
    const purpose = reqUrl.searchParams.get('purpose') === 'narrator' ? 'narrator' : 'conversation';
    const subjectKey = authUser?.uid ? `uid:${authUser.uid}` : `ip:${getClientIp(req)}`;
    const rateCheck =
      purpose === 'narrator'
        ? checkSlidingWindowLimit('live-narrator', subjectKey, 30, 60_000)
        : checkSlidingWindowLimit('live-ws', subjectKey, 6, 10 * 60_000);
    if (!rateCheck.allowed) {
      writeUpgradeHttpError(
        socket,
        429,
        'Too Many Requests',
        {
          error: 'Too many live audio sessions. Please wait before reconnecting.',
          retryAfter: rateCheck.retryAfterSec,
        },
        { 'Retry-After': String(rateCheck.retryAfterSec) }
      );
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, authUser);
    });
  } catch (err) {
    console.error('[Live API] WebSocket upgrade verification error:', err);
    writeUpgradeHttpError(socket, 500, 'Internal Server Error', {
      error: 'Unable to establish live audio session.',
    });
  }
});

wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage, authUser?: VerifiedAuthUser | null) => {
  const reqUrl = new URL(req.url || '/live', 'http://localhost');
  const requestedVoice = reqUrl.searchParams.get('voice') || 'Zephyr';
  const voiceName = ALLOWED_LIVE_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';
  const lang = reqUrl.searchParams.get('lang') || 'en';
  const tone = reqUrl.searchParams.get('tone') || 'cloud';
  const purpose = reqUrl.searchParams.get('purpose') === 'narrator' ? 'narrator' : 'conversation';

  console.log(`[Live API] Client connected (purpose=${purpose}, voice=${voiceName}, lang=${lang}, tone=${tone}, auth=${authUser?.uid ? 'verified' : 'dev-guest'})`);
  let liveSession: any = null;
  let isClosed = false;

  const safeSend = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  try {
    if (!apiKey) {
      safeSend({ error: 'Live voice service is currently unavailable.' });
      clientWs.close();
      return;
    }

    const systemInstruction = buildLiveSystemInstruction({ purpose, tone, lang });

    liveSession = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        },
        outputAudioTranscription: {},
        inputAudioTranscription: {},
        systemInstruction,
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (isClosed) return;
          const content = message.serverContent;

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend({ audio: part.inlineData.data });
            }
            if (part.text) {
              safeSend({ text: part.text });
            }
          }

          if (content?.outputTranscription?.text) {
            safeSend({ outputTranscript: content.outputTranscription.text });
          }

          if (content?.inputTranscription?.text) {
            safeSend({ inputTranscript: content.inputTranscription.text });
          }

          if (content?.interrupted) {
            safeSend({ interrupted: true });
          }

          if (content?.turnComplete) {
            safeSend({ turnComplete: true });
          }
        },
        onerror: (err: any) => {
          console.error('[Live API] Upstream Gemini Live error:', err);
          safeSend({ error: 'Live voice stream encountered an error.' });
        },
        onclose: () => {
          if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
      },
    });

    if (isClosed) {
      try {
        liveSession?.close?.();
      } catch {
        // ignore
      }
      return;
    }

    safeSend({ ready: true, voice: voiceName, model: 'gemini-4-live', purpose });

    clientWs.on('message', (data: any) => {
      try {
        const payload = JSON.parse(data.toString());
        if (!liveSession) return;

        if (payload.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: payload.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (payload.video) {
          liveSession.sendRealtimeInput({
            video: { data: payload.video, mimeType: 'image/jpeg' },
          });
        } else if (payload.speakText && typeof payload.speakText === 'string') {
          liveSession.sendClientContent({
            turns: [
              {
                role: 'user',
                parts: [
                  {
                    text: payload.speakText,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        }
      } catch (err) {
        console.error('[Live API] Error forwarding packet:', err);
      }
    });

    const cleanupLiveSession = () => {
      if (isClosed) return;
      isClosed = true;
      try {
        liveSession?.close?.();
      } catch {
        // ignore
      }
      liveSession = null;
    };

    clientWs.on('close', () => {
      console.log('[Live API] Client disconnected from WebSocket');
      cleanupLiveSession();
    });

    clientWs.on('error', (wsErr) => {
      console.error('[Live API] Client WebSocket error:', wsErr);
      cleanupLiveSession();
    });
  } catch (err: any) {
    console.error('[Live API] Session initiation failed:', err);
    safeSend({ error: 'Unable to start live voice session.' });
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close();
    }
  }
});

// 8. Mount Vite in Dev, or serve built assets in Production
async function startServer() {
  const listenPort = Number(process.env.PORT) || port;
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== 'production') {
    viteServer = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    } else {
      console.error(`[Server] Missing production build directory at ${distPath}. Run "npm run build" before starting in production.`);
    }
  }

  server.on('error', (err) => {
    console.error('[Server] HTTP server error:', err);
    process.exit(1);
  });

  server.listen(listenPort, '0.0.0.0', () => {
    console.log(`JAI-VERSE Digital Assistant v6.0 running on http://0.0.0.0:${listenPort}`);
  });

  const shutdown = async () => {
    try {
      wss.close();
      if (viteServer) {
        await viteServer.close();
      }
      server.close(() => process.exit(0));
    } catch {
      process.exit(0);
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[Server] Failed to start:', err);
  process.exit(1);
});
