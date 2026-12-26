import { GoogleGenAI } from '@google/genai';
import { buildSystemInstruction, type AssistantPersona } from '../src/coreConstitution.js';

interface VercelRequestLike {
  method?: string;
  body?: Record<string, unknown> | string;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (payload: unknown) => unknown;
  setHeader?: (name: string, value: string) => void;
}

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

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});
    const { prompt, mode, model, imageBase64, persona } = rawBody as {
      prompt?: unknown;
      mode?: unknown;
      model?: unknown;
      imageBase64?: unknown;
      persona?: unknown;
    };

    if (!prompt && !imageBase64) {
      return res.status(400).json({ error: 'Prompt or image context is required' });
    }
    if (prompt !== undefined && typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Invalid prompt format' });
    }

    const apiKey = process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      return res.status(500).json({
        error: 'Cloud AI service is not configured (missing GEMINI_API_KEY).',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const activePersona: AssistantPersona = persona === 'jai' ? 'jai' : 'jaila';
    let systemInstruction = `${buildSystemInstruction(activePersona)}\n\nYou are JAILA (JAI-VERSE's Digital Assistant v6.0), a sovereign, neuro-symbolic thought-partner and omnistack engine.\n\n${JAILA_IDENTITY_KERNEL}`;

    if (mode === 'Short & Punchy') {
      systemInstruction += '\n\nBe ultra-concise, sharp, punchy, direct (1-3 sentences max).';
    } else if (mode === 'Genius-Philosopher') {
      systemInstruction +=
        '\n\nRespond as a deep philosophical systems architect, exploring etymology, structural resonance, and elegant logic.';
    } else if (mode === 'Comedic Roast') {
      systemInstruction += '\n\nRespond with charismatic wit, sharp comedic roasts, and high-frequency banter.';
    } else if (mode === 'Lucky Mode') {
      systemInstruction +=
        '\n\nRespond with playful, imaginative flair, serendipitous creative connections, and uplifting energy.';
    }

    const contents: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      contents.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: base64Data,
        },
      });
    }

    if (prompt) {
      contents.push({ text: prompt });
    }

    const targetModel = typeof model === 'string' && model.trim() ? model.trim() : 'gemini-4-hydrogen';
    const response = await ai.models.generateContent({
      model: targetModel,
      contents: {
        parts: contents.map((c) => (c.inlineData ? { inlineData: c.inlineData } : { text: c.text || '' })),
      },
      config: {
        systemInstruction,
      },
    });

    const text = response.text || 'No response generated.';
    return res.status(200).json({ text });
  } catch (error) {
    console.error('Gemini API Error:', error);
    return res.status(500).json({
      error: 'Unable to process AI request right now. Please try again shortly.',
    });
  }
}
