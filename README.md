# WhatsApp Glasses Bot

A casual, voice-friendly AI companion you talk to through your Ray-Ban Meta smart glasses via WhatsApp. Sends messages to Claude, replies come back as text that the glasses read aloud. Voice notes get transcribed by Whisper first.

## Stack

- **Node.js + Express** — HTTP server
- **Twilio (WhatsApp Sandbox)** — message ingress/egress
- **OpenAI Whisper** — voice note transcription
- **Anthropic Claude (`claude-opus-4-5`)** — the brain
- **Railway** — deploy target

## What it does

- `POST /webhook` — receives Twilio WhatsApp messages (text + audio)
- `GET /health` — returns `200 OK`
- Per-user conversation history (in-memory Map, last 20 messages)
- Audio messages → download from Twilio (basic auth) → Whisper → Claude → text reply

## Local setup

```bash
# 1. Install dependencies
npm install

# 2. Copy env template and fill it in
cp .env.example .env
# edit .env with your real keys

# 3. Run the server
npm run dev

# 4. In another terminal, expose port 3000 with ngrok
ngrok http 3000
```

Then in the **Twilio Console** → Messaging → Try WhatsApp → Sandbox Settings, set **"When a message comes in"** to your ngrok HTTPS URL + `/webhook` (e.g. `https://abc123.ngrok.io/webhook`), method `POST`.

Join the sandbox from your phone by sending the join code (e.g. `join elephant-purple`) to the Twilio sandbox WhatsApp number. Then start chatting.

## Push to GitHub

```bash
git init
git add .
git commit -m "Initial commit: WhatsApp glasses bot"
gh repo create whatsapp-glasses-bot --private --source=. --remote=origin --push
```

(If you don't have `gh`, create the repo manually on GitHub then:)

```bash
git remote add origin https://github.com/<you>/whatsapp-glasses-bot.git
git branch -M main
git push -u origin main
```

## Deploy to Railway

```bash
# Install the CLI if needed
npm i -g @railway/cli

# Authenticate and initialize
railway login
railway init

# Link to a new project, then set env vars
railway variables set ANTHROPIC_API_KEY=sk-ant-...
railway variables set TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
railway variables set TWILIO_AUTH_TOKEN=your_twilio_auth_token
railway variables set OPENAI_API_KEY=sk-...

# Deploy
railway up

# Get the public URL (use it as your Twilio webhook + /webhook)
railway domain
```

Alternatively: connect the GitHub repo in the Railway dashboard, add the env vars under **Variables**, and it'll auto-deploy on push.

Once deployed, update the Twilio Sandbox webhook URL to `https://<your-railway-domain>/webhook`.

## Env vars

| Name | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key |
| `TWILIO_ACCOUNT_SID` | Twilio account SID (also used to auth media downloads) |
| `TWILIO_AUTH_TOKEN` | Twilio auth token |
| `OPENAI_API_KEY` | OpenAI key for Whisper transcription |
| `PORT` | Server port (Railway sets this automatically) |

## Notes

- Conversation history lives in memory — restarts wipe it. Fine for personal use.
- The sandbox is single-tenant by design; for production WhatsApp, you'd want signed webhook validation and a real DB-backed history.
- Replies are kept short (1–3 sentences) because the glasses read them aloud.
