#!/usr/bin/env python3
"""Wait for the newest TestFlight build to finish Apple's processing and report its state.

Uses the same App Store Connect API key secrets as the TestFlight workflow. Prints the
build number, processing state and internal-testing state to the job summary.
"""
import json
import os
import sys
import time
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
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def summary(text: str) -> None:
    print(text)
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a") as f:
            f.write(text + "\n")


def main() -> None:
    apps = get("/apps", **{"filter[bundleId]": os.environ["BUNDLE_ID"]})["data"]
    if not apps:
        summary("No App Store Connect app found for " + os.environ["BUNDLE_ID"])
        sys.exit(1)
    app_id = apps[0]["id"]
    wanted = os.environ.get("BUILD", "").strip()
    deadline = time.time() + int(os.environ.get("WAIT_MINUTES", "40")) * 60
    while True:
        params = {"filter[app]": app_id, "sort": "-uploadedDate", "limit": "5", "include": "buildBetaDetail"}
        if wanted:
            params["filter[version]"] = wanted
        data = get("/builds", **params)
        if data["data"]:
            build = data["data"][0]
            attrs = build["attributes"]
            detail = next((i["attributes"] for i in data.get("included", []) if i["type"] == "buildBetaDetails"), {})
            state = attrs.get("processingState")
            internal = detail.get("internalBuildState")
            print(f"build {attrs.get('version')}: processing={state} internal={internal}", flush=True)
            if state in ("VALID", "FAILED", "INVALID") or time.time() > deadline:
                summary(f"Build {attrs.get('version')} uploaded {attrs.get('uploadedDate')}")
                summary(f"processingState: {state}")
                summary(f"internalBuildState: {internal}")
                summary(f"externalBuildState: {detail.get('externalBuildState')}")
                sys.exit(0 if state == "VALID" else 1)
        elif time.time() > deadline:
            summary("No matching build found yet.")
            sys.exit(1)
        time.sleep(60)


if __name__ == "__main__":
    main()
