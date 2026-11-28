/**
 * Tests must never reach paid or external services (AI providers, e-mail, WhatsApp/Messenger, SMS, OAuth).
 * The developer's .env may hold real credentials, so they are blanked before any module reads them
 * (dotenv does not override variables that are already set). Tests that need a channel inject a mock
 * (e.g. setMailTransport with a jsonTransport) instead.
 * The only live Gemini call in this repo is `pnpm --filter @propbot/api check:gemini`.
 */
const EXTERNAL = [
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'EMBEDDING_API_KEY',
  'AI_DEFAULT_PROVIDER',
  'AI_FALLBACK_PROVIDER',
  'LLM_PROVIDER',
  'EMBEDDING_PROVIDER',
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'LEAD_ALERT_EMAIL',
  'DISABLE_EMAIL_AUTOMATIONS',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'META_LIVE_DISPATCH',
  'META_WHATSAPP_TOKEN',
  'META_WHATSAPP_PHONE_NUMBER_ID',
  'META_MESSENGER_PAGE_ACCESS_TOKEN',
  'META_MESSENGER_PAGE_ID',
  'META_APP_SECRET',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_WHATSAPP_FROM',
  'TWILIO_PHONE_NUMBER',
  'ELEVENLABS_COMPANY_ID',
  'ELEVENLABS_CHATBOT_ID',
  'ELEVENLABS_LLM_SECRET',
  'ELEVENLABS_API_KEY',
  'LANGFUSE_PUBLIC_KEY',
  'LANGFUSE_SECRET_KEY',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
];
for (const key of EXTERNAL) process.env[key] = '';
process.env.MOCK_PROVIDERS = 'true'; // use the deterministic offline grounded responder
