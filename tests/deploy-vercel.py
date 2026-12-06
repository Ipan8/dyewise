#!/usr/bin/env python3
"""Deploy DyeWise (static site + api/gemini.js serverless proxy) to Vercel.
Flow (proven by the HSK deploy script in ~/workspace/hsk-horizon-01/app/):
  1. upload_file per file (base64 + sha1) via /opt/hatch/bin/vercel call-tool
  2. create_deployment with files=[{file, sha, size}] (target production)
Only site files are deployed (same set as the Day 1+2 deploy + api/ +
vercel.json + js/save.js). Tests/docs/logs/README/assets stay local.
Usage: python3 tests/deploy-vercel.py
"""
import base64, hashlib, json, os, subprocess, sys

VERCEL = "/opt/hatch/bin/vercel"
TEAM = "team_Yeq06FGN6WAArgrCwcsiUqrB"
PROJECT = "dyewise"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = [
    "index.html",
    "vercel.json",
    "css/style.css",
    "js/pattern.js",
    "js/recipe.js",
    "js/listing.js",
    "js/ai.js",
    "js/save.js",
    "js/app.js",
    "data/dyes.json",
    "data/techniques.json",
    "api/gemini.js",
    "assets/photos/landoo-spiral-01.jpg",
    "assets/photos/landoo-koala-02.jpg",
]


def call_tool(name, args):
    r = subprocess.run([VERCEL, "call-tool", "--name", name,
                        "--arguments-json", json.dumps(args)],
                       capture_output=True, text=True, timeout=300)
    try:
        return json.loads(r.stdout)
    except Exception:
        print("TOOL PARSE FAIL:", r.stdout[:500], r.stderr[:300])
        sys.exit(1)


def upload_ok(res):
    """True when the upload_file tool reports success.
    Old format: top-level {"ok": true}. Current format: the success flag
    is nested — {"content": [{"text": "{\"result\": {\"uploaded\": true}}"}]}.
    Accept either, so a format change can't abort a good deploy again."""
    if res.get("ok") is True:
        return True
    try:
        content = res.get("content") or []
        if content:
            inner = json.loads(content[0].get("text", "{}"))
            return (inner.get("result") or {}).get("uploaded") is True
    except Exception:
        pass
    return False


recs = []
for rel in FILES:
    fp = os.path.join(HERE, rel)
    data = open(fp, "rb").read()
    args = {"teamId": TEAM, "contentLength": len(data),
            "requestBody": base64.b64encode(data).decode(),
            "xVercelDigest": hashlib.sha1(data).hexdigest()}
    res = call_tool("upload_file", args)
    if not upload_ok(res):
        print("UPLOAD FAIL:", rel, json.dumps(res)[:800])
        sys.exit(1)
    recs.append({"file": rel, "sha": hashlib.sha1(data).hexdigest(),
                 "size": len(data)})
    print("uploaded:", rel, len(data), "bytes")

args = {"teamId": TEAM, "skipAutoDetectionConfirmation": "1", "requestBody": {
    "name": PROJECT, "project": PROJECT, "target": "production",
    "projectSettings": {"framework": None},
    "files": recs}}
res = call_tool("create_deployment", args)
print("create_deployment ok:", res.get("ok"))
print(json.dumps(res.get("result") or res.get("data") or res, indent=1)[:3000])
