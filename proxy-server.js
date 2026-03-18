/**
 * proxy-server.js
 * ─────────────────────────────────────────────────────
 * Local proxy that forwards requests from the Angular UI
 * to api.anthropic.com — solving the browser CORS block.
 *
 * HOW TO RUN:
 *   1. Install Node.js (https://nodejs.org) if not already installed
 *   2. Open a terminal in this folder
 *   3. Run:  node proxy-server.js
 *   4. Open your dashboard at:  http://localhost:3000
 *
 * PRODUCTION (AWS):
 *   Replace this proxy with an API Gateway + Lambda function.
 *   See README-AWS.md for full deployment instructions.
 * ─────────────────────────────────────────────────────
 */

const http      = require('http');
const https     = require('https');
const fs        = require('fs');
const path      = require('path');

// ── CONFIG ────────────────────────────────────────────
const PORT          = 3000;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || 'YOUR_API_KEY_HERE';
// Set your key either by editing above OR running:
//   ANTHROPIC_API_KEY=sk-ant-... node proxy-server.js
// ─────────────────────────────────────────────────────

const MIME_TYPES = {
    '.html': 'text/html',
    '.css' : 'text/css',
    '.js'  : 'application/javascript',
    '.json': 'application/json',
    '.png' : 'image/png',
    '.jpg' : 'image/jpeg',
    '.ico' : 'image/x-icon',
};

// ── HTTP SERVER ───────────────────────────────────────
const server = http.createServer(function(req, res) {

    // CORS headers for all responses
    res.setHeader('Access-Control-Allow-Origin',  '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, anthropic-version');

    // Handle preflight
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // ── /api/chat  →  forward to Anthropic ───────────
    if (req.method === 'POST' && req.url === '/api/chat') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            forwardToAnthropic(body, res);
        });
        return;
    }

    // ── Static file serving ───────────────────────────
    let filePath = req.url === '/' ? '/main_dashboard.html' : req.url;
    filePath = path.join(__dirname, filePath);

    fs.readFile(filePath, function(err, data) {
        if (err) {
            res.writeHead(404);
            res.end('Not found: ' + req.url);
            return;
        }
        const ext  = path.extname(filePath);
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        res.end(data);
    });
});

// ── FORWARD TO ANTHROPIC ──────────────────────────────
function forwardToAnthropic(bodyStr, clientRes) {
    const options = {
        hostname: 'api.anthropic.com',
        path:     '/v1/messages',
        method:   'POST',
        headers: {
            'Content-Type':      'application/json',
            'x-api-key':         ANTHROPIC_KEY,
            'anthropic-version': '2023-06-01',
            'Content-Length':    Buffer.byteLength(bodyStr)
        }
    };

    const proxyReq = https.request(options, function(proxyRes) {
        let data = '';
        proxyRes.on('data', chunk => { data += chunk; });
        proxyRes.on('end', () => {
            clientRes.writeHead(proxyRes.statusCode, {
                'Content-Type':                'application/json',
                'Access-Control-Allow-Origin': '*'
            });
            clientRes.end(data);
        });
    });

    proxyReq.on('error', function(err) {
        console.error('Proxy error:', err.message);
        clientRes.writeHead(500, { 'Content-Type': 'application/json' });
        clientRes.end(JSON.stringify({ error: { message: 'Proxy error: ' + err.message } }));
    });

    proxyReq.write(bodyStr);
    proxyReq.end();
}

// ── START ─────────────────────────────────────────────
server.listen(PORT, function() {
    console.log('');
    console.log('  ✅  Crisis Dashboard Proxy running!');
    console.log('');
    console.log('  🌐  Open your dashboard at:');
    console.log('');
})