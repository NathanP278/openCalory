#!/usr/bin/env bash
# Deploy of the testing instance on srv (run by manage_repos with INSTANCE_* and COMPOSE_PROJECT_NAME).
# Production openCalory is deployed from PilarJ/opencalory-deploy, never from this repo, so any other instance is refused.
set -euo pipefail
cd "$(dirname "$0")"

if [ "${INSTANCE_NAME:-}" != "testing" ]; then
  echo "refusing to deploy instance '${INSTANCE_NAME:-}': only 'testing' runs from this repo (production: PilarJ/opencalory-deploy)" >&2
  exit 1
fi
if [ "${COMPOSE_PROJECT_NAME:-}" != "opencalory-testing" ]; then
  echo "refusing to deploy testing into compose project '${COMPOSE_PROJECT_NAME:-}': it must be exactly opencalory-testing" >&2
  exit 1
fi
if [ -z "${INSTANCE_PORT:-}" ]; then
  echo "INSTANCE_PORT is not set (port: in .deploys.yml)" >&2
  exit 1
fi

dc=(docker compose --project-name opencalory-testing -f docker-compose.testing.yml --env-file .env)
"${dc[@]}" build
"${dc[@]}" up -d
