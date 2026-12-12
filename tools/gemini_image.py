# Sends a prompt (and, if given, one picture) to Google's image model and saves what comes back.
import base64, json, os, sys, urllib.request, urllib.error
key = os.environ['GEMINI_API_KEY']
prompt = os.environ['PROMPT']; img = os.environ.get('IMAGE', '').strip(); model = os.environ.get('MODEL', '').strip()
os.makedirs('out', exist_ok=True)
def call(url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
    try:
        with urllib.request.urlopen(req, timeout=300) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        print('HTTP', e.code, e.read().decode()[:1500]); return None
ms = call('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200') or {}
names = [m['name'].split('/')[-1] for m in ms.get('models', []) if 'image' in m['name']]
print('image models:', names)
tries = [model] if model else [n for n in ['gemini-3-pro-image-preview', 'gemini-3.1-flash-image-preview', 'gemini-2.5-flash-image'] if n in names] or names
parts = [{'text': prompt}]
if img:
    mime = 'image/png' if img.lower().endswith('.png') else 'image/jpeg'
    parts.append({'inline_data': {'mime_type': mime, 'data': base64.b64encode(open(img, 'rb').read()).decode()}})
for m in tries:
    print('trying', m)
    r = call('https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent' % m,
             {'contents': [{'parts': parts}], 'generationConfig': {'responseModalities': ['TEXT', 'IMAGE']}})
    if not r: continue
    n = 0
    for c in r.get('candidates', []):
        for p in c.get('content', {}).get('parts', []):
            d = p.get('inlineData') or p.get('inline_data')
            if d:
                n += 1; ext = 'png' if 'png' in d.get('mimeType', d.get('mime_type', '')) else 'jpg'
                open('out/%s-%d.%s' % (m, n, ext), 'wb').write(base64.b64decode(d['data']))
            elif p.get('text'): print('text:', p['text'][:500])
    print('saved', n, 'from', m)
    if n: sys.exit(0)
sys.exit(1)
