// ================================================
//  PhishGuard AI — Backend Server
//  Uses Google Gemini API (FREE)
//  Your API key is stored as environment variable
//  Users NEVER see your key
// ================================================

const express = require('express');
const cors    = require('cors');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50kb' }));

// Serve all files inside /public to the browser
app.use(express.static(path.join(__dirname, 'public')));

// Health check — Railway/Render uses this to confirm app is alive
app.get('/health', (req, res) => {
  res.json({ status: 'online', engine: 'Google Gemini Flash', project: 'PhishGuard AI' });
});

// ── THE MAIN ROUTE ──────────────────────────────────────
// Browser sends email → this server calls Gemini → returns result
// API key NEVER leaves this server
app.post('/api/analyze', async (req, res) => {
  const { email } = req.body;

  // Basic validation
  if (!email || typeof email !== 'string' || email.trim().length < 5) {
    return res.status(400).json({ error: 'Please paste a valid email to analyze.' });
  }
  if (email.length > 20000) {
    return res.status(400).json({ error: 'Email too long. Max 20,000 characters.' });
  }

  // Read API key from environment variable (set in Railway/Render dashboard)
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server is not configured yet. API key missing.' });
  }

  // The expert cybersecurity prompt
  const prompt = `You are PhishGuard AI, an elite cybersecurity threat intelligence system.
Analyze the following email with expert precision.
Respond ONLY with valid JSON — no markdown, no code fences, no text outside the JSON.

EMAIL TO ANALYZE:
"""
${email.trim()}
"""

Respond with EXACTLY this JSON:
{
  "riskScore": <integer 0-100>,
  "verdict": "<SAFE | LOW RISK | SUSPICIOUS | DANGEROUS | CRITICAL THREAT>",
  "verdictTagline": "<one sentence summary of threat level>",
  "threats": {
    "suspiciousLinks":   <integer 0-100>,
    "senderSpoofing":    <integer 0-100>,
    "urgencyTactics":    <integer 0-100>,
    "socialEngineering": <integer 0-100>
  },
  "explanation": "<3-4 sentences referencing specific evidence from the email. Use **bold** around key threat terms. Write for a non-technical reader.>",
  "redFlags": [
    {"severity": "critical|warning|info", "title": "<short title>", "description": "<one precise sentence>"}
  ],
  "recommendations": ["<action 1>", "<action 2>", "<action 3>", "<action 4>"]
}`;

  try {
    // Call Google Gemini 1.5 Flash (free tier)
    const geminiURL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

    const geminiRes = await fetch(geminiURL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature:     0.2,   // Low temp = more consistent/accurate
          maxOutputTokens: 1200
        }
      })
    });

    // Handle Gemini API errors
    if (!geminiRes.ok) {
      const errData = await geminiRes.json().catch(() => ({}));
      const errMsg  = errData?.error?.message || geminiRes.statusText;
      console.error('Gemini API Error:', geminiRes.status, errMsg);
      return res.status(502).json({ error: 'AI service error: ' + errMsg });
    }

    const geminiData = await geminiRes.json();

    // Extract the text response from Gemini's response structure
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) throw new Error('Empty response from Gemini.');

    // Clean and parse JSON
    const cleanText = rawText.replace(/```json|```/g, '').trim();
    const result    = JSON.parse(cleanText);

    // Send result back to browser
    res.json({ success: true, result });

  } catch (err) {
    console.error('Server error:', err.message);
    if (err instanceof SyntaxError) {
      return res.status(502).json({ error: 'Could not parse AI response. Please try again.' });
    }
    res.status(500).json({ error: 'Server error: ' + err.message });
  }
});

// For any other URL, serve the main HTML page
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ PhishGuard AI is running → http://0.0.0.0:${PORT}`);
});
