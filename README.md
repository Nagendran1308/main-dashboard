# Crisis Management Dashboard — Setup Guide

## Quick Start (3 steps)

### 1. Get your Anthropic API key
Sign up at https://console.anthropic.com and create an API key.

### 2. Set your API key

**Windows (Command Prompt):**
```
set ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxxxxxx
```

**Windows (PowerShell):**
```
$env:ANTHROPIC_API_KEY="sk-ant-xxxxxxxxxxxxxxxx"
```

**Mac / Linux:**
```
export ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxxxxxx
```

> OR open `proxy_server.py` and paste your key directly into line:
> `ANTHROPIC_KEY = "sk-ant-xxxxxxxxxxxxxxxx"`

---

### 3. Run the proxy and open the dashboard

```
python proxy_server.py
```

Then open your browser at: **http://localhost:3000**

---

## Why is the proxy needed?
Browsers block direct calls to `api.anthropic.com` from localhost due to
**CORS policy** (Cross-Origin Resource Sharing). The Python proxy runs
locally, forwards your request server-side (no CORS restriction), and
returns the AI response to the browser.

```
Browser (Angular UI)
      │
      │  POST /api/chat
      ▼
Python Proxy  (localhost:3000)
      │
      │  POST https://api.anthropic.com/v1/messages
      │  x-api-key: your-key  ← added server-side, never exposed in browser
      ▼
Anthropic Claude API
```

---

## AWS Production Deployment

Replace the local proxy with **API Gateway + Lambda**:

1. Create a Lambda function with this Python handler:
```python
import json, boto3

def lambda_handler(event, context):
    client = boto3.client('bedrock-runtime', region_name='us-east-1')
    body   = json.loads(event['body'])
    resp   = client.invoke_model(
        modelId = 'anthropic.claude-3-sonnet-20240229-v1:0',
        body    = json.dumps(body)
    )
    return {
        'statusCode': 200,
        'headers': {'Access-Control-Allow-Origin': '*'},
        'body': resp['body'].read().decode()
    }
```

2. Create an **API Gateway** (HTTP API) → route `POST /api/chat` → Lambda
3. In `app.js`, change the fetch URL to your API Gateway endpoint:
   ```
   fetch("https://xxxx.execute-api.ap-southeast-1.amazonaws.com/prod/api/chat", ...)
   ```

---

## File Structure
```
Main_Dashboard_AI_AWS/
├── main_dashboard.html   ← Main UI (HTML + AngularJS)
├── proxy_server.py       ← Local Python proxy (run this!)
├── js/
│   └── app.js            ← AngularJS controller + AI chat logic
├── css/
│   └── style.css         ← All styles including AI panel + AWS badges
├── icons/                ← Dashboard icon assets
└── location.json         ← State/district data
```
