#!/bin/sh
set -eu

# This script runs on App EC2 and reads the release archive from stdin.
: "${DOCKERHUB_NAMESPACE:?Set DOCKERHUB_NAMESPACE}"
: "${RELEASE_SHA:?Set RELEASE_SHA}"

app_root=/opt/ledger-app
release_dir="$app_root/jenkins-releases/$RELEASE_SHA"
sudo -n test -s "$app_root/.env"
sudo -n install -d -m 0755 "$release_dir"
sudo -n tar -xf - -C "$release_dir"

compose() {
    sudo -n env \
        "LEDGER_WEB_IMAGE=$DOCKERHUB_NAMESPACE/ledger-web:$RELEASE_SHA" \
        "LEDGER_API_IMAGE=$DOCKERHUB_NAMESPACE/ledger-api:$RELEASE_SHA" \
        docker compose --project-name ledger-app --env-file "$app_root/.env" \
        -f "$release_dir/compose.yaml" -f "$release_dir/compose.deploy.yaml" "$@"
}

compose pull web api
compose up -d --no-build --wait --wait-timeout 180
curl -fsS --retry 5 --retry-connrefused --max-time 5 http://127.0.0.1:8080/api/readyz
