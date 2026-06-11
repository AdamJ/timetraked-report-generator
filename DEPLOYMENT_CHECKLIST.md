# Deployment Troubleshooting Checklist

## Environment-Specific Issues

### 1. Reverse Proxy / Web Server Limits

If deployed behind Nginx, Apache, or Cloudflare, check these limits:

**Nginx** - Add to nginx.conf:

```nginx
client_max_body_size 10M;
proxy_read_timeout 60s;
proxy_send_timeout 60s;
```

**Cloudflare** - Free tier has 100MB upload limit, but check timeout settings

**Apache** - Add to .htaccess or httpd.conf:

```apache
LimitRequestBody 10485760
Timeout 60
```

### 2. Node.js Process Memory

Production environments often have memory limits. Check:

```bash
# Set Node memory limit (e.g., 512MB)
NODE_OPTIONS="--max-old-space-size=512" node src/server.js
```

Add to your `package.json` start script:

```json
"start": "NODE_OPTIONS='--max-old-space-size=512' node src/server.js"
```

### 3. Platform-Specific Settings

**Render / Heroku / Railway:**

- Check request timeout limits (usually 30s default)
- Increase memory allocation in dashboard
- Check build logs for OOM (Out of Memory) errors

**Vercel / Netlify:**

- Serverless functions have 10s timeout on free tier
- Consider upgrading or switching to a different platform for PDF processing

**AWS / Google Cloud / Azure:**

- Check ALB/Load Balancer timeout settings
- Verify instance memory allocation
- Check CloudWatch/Stackdriver logs for OOM errors

### 4. Environment Variables

Create a `.env` file for production:

```bash
PORT=3000
NODE_ENV=production
MAX_FILE_SIZE=10485760  # 10MB in bytes
PDF_TIMEOUT=30000       # 30 seconds in milliseconds
```

## Debugging Steps

### Step 1: Check Server Logs

SSH into your production server or check platform logs:

```bash
# Look for these patterns:
# - "Processing PDF: [filename]" - confirms request reached server
# - "Error processing PDF:" - shows what failed
# - Memory errors / OOM kills
# - Timeout errors
```

### Step 2: Test with Small PDF

Upload a very small PDF (1-2 pages) to isolate:

- If small PDF works: **Memory/timeout issue with large files**
- If small PDF fails: **Configuration or code issue**

### Step 3: Check Response Headers

Open browser DevTools → Network tab → Upload PDF → Check:

- Response status code (500 = server error, 502/504 = proxy timeout)
- Response headers (Content-Type should be `application/json`)
- Response body (might show HTML error page instead of JSON)

### Step 4: Verify Upload Reaches Server

Add a simple test endpoint to verify server connectivity:

```javascript
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
```

Access: `https://weeklygenerator.productdesigns.net/api/health`

- If this works: Server is running, issue is with PDF upload
- If this fails: Deployment/routing issue

### Step 5: Compare Local vs Production

Run production build locally to test:

```bash
NODE_ENV=production npm start
```

If it works locally but fails in production:

- **Memory limits** on production server
- **Timeout settings** on reverse proxy/load balancer
- **File upload limits** on proxy/platform

## Quick Fixes

### Fix 1: Increase Timeout (Already Added)

The code now has a 30s timeout for PDF parsing and 60s for client fetch.

### Fix 2: Add Request Size Logging (Already Added)

Server now logs PDF file size to help identify large file issues.

### Fix 3: Better Error Messages (Already Added)

Client now detects non-JSON responses and shows specific error messages.

## Next Steps

1. **Deploy the updated code** with timeout and logging improvements
2. **Check production logs** when you upload a PDF
3. **Test with small PDF first** (1-2 pages)
4. **Share error logs** if issue persists

## Common Error Patterns

| Error                             | Likely Cause            | Solution                                    |
| --------------------------------- | ----------------------- | ------------------------------------------- |
| Empty response / JSON parse error | Server timeout or crash | Increase memory, reduce timeout, check logs |
| 502 Bad Gateway                   | Proxy timeout           | Increase nginx/proxy timeout                |
| 504 Gateway Timeout               | Server took too long    | Optimize PDF parsing, increase timeout      |
| Request Entity Too Large          | Upload size limit       | Increase client_max_body_size               |
| Memory errors in logs             | Insufficient RAM        | Increase Node memory limit                  |

## Platform-Specific Quick Links

- **Render**: Check "Logs" tab in dashboard
- **Heroku**: `heroku logs --tail -a your-app`
- **Vercel**: Function logs in deployment dashboard
- **Railway**: Deployment logs tab
- **DigitalOcean**: `/var/log/nginx/error.log` and app logs
