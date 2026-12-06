#!/usr/bin/env python3
"""Download TestFlight feedback (comments, device info and screenshots) into OUT_DIR."""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt

API = "https://api.appstoreconnect.apple.com/v1"


def token() -> str:
    key = open(os.environ["KEY_PATH"]).read()
    now = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"},
        key, algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


def get(path: str, **params) -> dict:
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {token()}"})
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        print(f"{path}: HTTP {e.code} {e.read().decode(errors='replace')[:300]}")
        return {"data": []}


def main() -> None:
    out = os.environ["OUT_DIR"]
    os.makedirs(out, exist_ok=True)
    apps = get("/apps", **{"filter[bundleId]": os.environ["BUNDLE_ID"]})["data"]
    if not apps:
        sys.exit("app not found")
    app_id = apps[0]["id"]
    entries = []
    for kind in ("betaFeedbackScreenshotSubmissions", "betaFeedbackCrashSubmissions"):
        data = get(f"/apps/{app_id}/{kind}", limit="50", include="build")
        builds = {i["id"]: i["attributes"].get("version") for i in data.get("included", []) if i["type"] == "builds"}
        for item in data["data"]:
            a = dict(item["attributes"])
            a.pop("email", None)  # keep tester emails out of the repo
            a["kind"] = kind
            a["id"] = item["id"]
            rel = item.get("relationships", {}).get("build", {}).get("data")
            a["build"] = builds.get(rel["id"]) if rel else None
            shots = []
            for n, s in enumerate(a.pop("screenshots", None) or []):
                name = f"{item['id']}-{n}.png"
                try:
                    urllib.request.urlretrieve(s["url"], os.path.join(out, name))
                    shots.append(name)
                except Exception as e:  # noqa: BLE001
                    print("screenshot download failed:", e)
            a["screenshotFiles"] = shots
            entries.append(a)
    entries.sort(key=lambda e: e.get("createdDate") or "", reverse=True)
    with open(os.path.join(out, "feedback.json"), "w") as f:
        json.dump(entries, f, indent=2)
    for e in entries:
        print(e.get("createdDate"), e["kind"], "build", e.get("build"), e.get("deviceModel"), e.get("osVersion"), "|", e.get("comment"))
    print(f"{len(entries)} feedback entries")


if __name__ == "__main__":
    main()
