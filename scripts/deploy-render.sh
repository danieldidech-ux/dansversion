#!/usr/bin/env bash
# Starts Render deploys through each service's private deploy hook.
# The hooks live only in GitHub secrets; without them this does nothing.
set -u
status=0
for name in RENDER_DEPLOY_HOOK_SITE RENDER_DEPLOY_HOOK_FEED; do
  hook="${!name:-}"
  if [ -z "$hook" ]; then echo "$name is not set; skipping."; continue; fi
  if curl -fsS -X POST --max-time 30 "$hook" >/dev/null; then echo "$name: deploy started."; else echo "$name: deploy request failed."; status=1; fi
done
exit $status
