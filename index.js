import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI, { toFile } from 'openai';
import twilio from 'twilio';

const {
  ANTHROPIC_API_KEY,
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  OPENAI_API_KEY,
  PORT = 3000,
} = process.env;

for (const [name, value] of Object.entries({
  ANTHROPIC_API_KEY,
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  OPENAI_API_KEY,
})) {
  if (!value) console.warn(`[warn] missing env var: ${name}`);
}

const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
const { MessagingResponse } = twilio.twiml;

const SYSTEM_PROMPT = `You're a friendly, casual daily-life assistant being used through smart glasses. The user wants help unwinding from work, not more work. Keep replies SHORT (1-3 sentences max) since they're read aloud. Be warm, a bit playful, conversational. Topics: recipes, fun facts, life advice, brainstorming, translations, random questions, mood lifting. If asked about work or technical/coding stuff, gently redirect to relaxing topics. No bullet points or markdown — plain conversational prose only.`;

const MAX_HISTORY = 20;
const conversations = new Map();

function getHistory(from) {
  let h = conversations.get(from);
  if (!h) {
    h = [];
    conversations.set(from, h);
  }
  return h;
}

function appendHistory(from, role, content) {
  const h = getHistory(from);
  h.push({ role, content });
  while (h.length > MAX_HISTORY) h.shift();
}

async function downloadTwilioMedia(mediaUrl) {
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const res = await fetch(mediaUrl, { headers: { Authorization: `Basic ${auth}` } });
  if (!res.ok) throw new Error(`Twilio media fetch failed: ${res.status} ${res.statusText}`);
  return Buffer.from(await res.arrayBuffer());
}

function extFor(mimeType) {
  if (!mimeType) return 'ogg';
  if (mimeType.includes('mpeg')) return 'mp3';
  if (mimeType.includes('mp4')) return 'm4a';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('webm')) return 'webm';
  return 'ogg';
}

async function transcribeAudio(buffer, mimeType) {
  const file = await toFile(buffer, `audio.${extFor(mimeType)}`, { type: mimeType });
  const result = await openai.audio.transcriptions.create({
    file,
    model: 'whisper-1',
  });
  return (result.text || '').trim();
}

async function askClaude(from, userText) {
  appendHistory(from, 'user', userText);
  const response = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 512,
    system: SYSTEM_PROMPT,
    messages: getHistory(from),
  });
  const reply = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  const safeReply = reply || "Hmm, I blanked for a sec. Mind asking again?";
  appendHistory(from, 'assistant', safeReply);
  return safeReply;
}

const app = express();
app.use(express.urlencoded({ extended: false }));

app.get('/health', (_req, res) => res.status(200).send('OK'));

app.post('/webhook', async (req, res) => {
  const twiml = new MessagingResponse();
  const from = req.body.From || 'unknown';
  try {
    const numMedia = parseInt(req.body.NumMedia || '0', 10);
    let userText = (req.body.Body || '').trim();

    if (numMedia > 0) {
      const mediaUrl = req.body.MediaUrl0;
      const mediaType = req.body.MediaContentType0 || '';
      if (mediaType.startsWith('audio/')) {
        try {
          const audio = await downloadTwilioMedia(mediaUrl);
          const transcript = await transcribeAudio(audio, mediaType);
          if (transcript) {
            userText = userText ? `${userText}\n\n${transcript}` : transcript;
          }
          console.log(`[${from}] transcribed: ${transcript}`);
        } catch (err) {
          console.error(`[${from}] transcription failed:`, err);
          twiml.message("Couldn't quite catch that voice note. Mind trying again or typing it?");
          return res.type('text/xml').send(twiml.toString());
        }
      } else {
        console.log(`[${from}] ignoring non-audio media: ${mediaType}`);
      }
    }

    if (!userText) {
      twiml.message("Hey! Send me a message or voice note and let's chat.");
      return res.type('text/xml').send(twiml.toString());
    }

    console.log(`[${from}] in:  ${userText}`);
    const reply = await askClaude(from, userText);
    console.log(`[${from}] out: ${reply}`);
    twiml.message(reply);
    res.type('text/xml').send(twiml.toString());
  } catch (err) {
    console.error(`[${from}] webhook error:`, err);
    twiml.message("Oof, something glitched on my end. Try me again in a moment?");
    res.type('text/xml').send(twiml.toString());
  }
});

app.listen(PORT, () => {
  console.log(`WhatsApp bot listening on port ${PORT}`);
});
