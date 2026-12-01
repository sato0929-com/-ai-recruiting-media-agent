#!/usr/bin/env bash
# LIFTER Editorial を Google Cloud Run に公開する(初回セットアップ兼、更新時の再デプロイ)。
# Google Cloud Console の Cloud Shell で、editorial フォルダから実行する:
#   bash deploy/setup.sh
# 何度実行しても安全(作成済みのものは作り直さない)。手順の説明は docs/setup/07_editorial_cloud_run.md。
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-recruiting-media-agent}"
REGION="${REGION:-asia-northeast1}"          # 東京
SERVICE="editorial"
REPO="editorial"
BUCKET="${PROJECT_ID}-editorial"             # 保存データ置き場(非公開)
RUN_SA_NAME="editorial-run"
RUN_SA="${RUN_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_NAME="editorial-build"
BUILD_SA="${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_BUCKET="${PROJECT_ID}-editorial-build"  # Cloud Build に渡すソースの一時置き場
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/app:$(date +%Y%m%d-%H%M%S)"

cd "$(dirname "$0")/.."
if [[ ! -f package.json || ! -f Dockerfile ]]; then
  echo "editorial フォルダの中で実行してください。" >&2
  exit 1
fi

step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }

# 作成直後のサービスアカウントは Google Cloud 全体に行き渡るまで数十秒〜数分かかるため、
# 権限付与が「存在しない」で失敗したら待ってやり直す。
retry() {
  local n=0
  until "$@" >/dev/null 2>&1; do
    n=$((n + 1))
    if (( n >= 12 )); then
      echo "うまくいきませんでした。1分ほど待ってから、もう一度 bash deploy/setup.sh を実行してください。" >&2
      "$@"   # エラー内容を表示して終了
      return 1
    fi
    echo "  (アカウントの準備を待っています… ${n}/12)"
    sleep 10
  done
}

step "1/7 プロジェクトを選択: ${PROJECT_ID}"
gcloud config set project "${PROJECT_ID}" >/dev/null

step "2/7 必要な機能(API)を有効化"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com storage.googleapis.com cloudbuild.googleapis.com

step "3/7 アプリのイメージ置き場(Artifact Registry)"
if ! gcloud artifacts repositories describe "${REPO}" --location="${REGION}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${REPO}" --repository-format=docker \
    --location="${REGION}" --description="LIFTER Editorial"
fi
# 古いイメージは直近3つだけ残して自動削除(保管料を抑える)
POLICY_FILE="$(mktemp)"
cat > "${POLICY_FILE}" <<'JSON'
[
  {"name": "keep-recent", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 3}},
  {"name": "delete-old", "action": {"type": "Delete"}, "condition": {"tagState": "any", "olderThan": "1d"}}
]
JSON
gcloud artifacts repositories set-cleanup-policies "${REPO}" --location="${REGION}" \
  --policy="${POLICY_FILE}" >/dev/null 2>&1 \
  || echo "(古いイメージの自動削除の設定はスキップしました。動作には影響ありません)"
rm -f "${POLICY_FILE}"

step "4/7 保存データの置き場(非公開の Cloud Storage バケット): gs://${BUCKET}"
if ! gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${BUCKET}" --location="${REGION}" \
    --uniform-bucket-level-access --public-access-prevention
fi
# 誤って消したときに戻せるよう、過去の版を30日間残す
gcloud storage buckets update "gs://${BUCKET}" --versioning >/dev/null
LIFECYCLE_FILE="$(mktemp)"
cat > "${LIFECYCLE_FILE}" <<'JSON'
{"rule": [{"action": {"type": "Delete"}, "condition": {"daysSinceNoncurrentTime": 30}}]}
JSON
gcloud storage buckets update "gs://${BUCKET}" --lifecycle-file="${LIFECYCLE_FILE}" >/dev/null
rm -f "${LIFECYCLE_FILE}"

step "5/7 アプリ専用のサービスアカウント(このバケットと秘密情報だけ使える)"
if ! gcloud iam service-accounts describe "${RUN_SA}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${RUN_SA_NAME}" --display-name="LIFTER Editorial (Cloud Run)"
fi
retry gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${RUN_SA}" --role="roles/storage.objectUser"

step "6/7 パスワードとAPIキー(Secret Manager に保存。画面やログには表示しません)"
secret_exists() { gcloud secrets describe "$1" >/dev/null 2>&1; }
create_secret() { printf '%s' "$2" | gcloud secrets create "$1" --replication-policy=automatic --data-file=- >/dev/null; }
grant_secret() {
  retry gcloud secrets add-iam-policy-binding "$1" --member="serviceAccount:${RUN_SA}" \
    --role="roles/secretmanager.secretAccessor"
}

if ! secret_exists editorial-password; then
  while true; do
    read -r -s -p "ログイン用のパスワードを決めてください(12文字以上): " PW1; echo
    read -r -s -p "もう一度入力してください: " PW2; echo
    if [[ "${PW1}" != "${PW2}" ]]; then echo "一致しません。もう一度。"; continue; fi
    if (( ${#PW1} < 12 )); then echo "12文字以上にしてください。"; continue; fi
    break
  done
  create_secret editorial-password "${PW1}"
  unset PW1 PW2
  echo "パスワードを保存しました。"
else
  echo "パスワードは設定済みです(変更方法は手順書を参照)。"
fi
grant_secret editorial-password

if ! secret_exists editorial-session-secret; then
  create_secret editorial-session-secret "$(openssl rand -hex 32)"
fi
grant_secret editorial-session-secret

SECRETS="EDITORIAL_PASSWORD=editorial-password:latest,EDITORIAL_SESSION_SECRET=editorial-session-secret:latest"

optional_secret() { # $1=secret名 $2=環境変数名 $3=説明
  if ! secret_exists "$1"; then
    read -r -s -p "$3(なければそのまま Enter): " VALUE; echo
    if [[ -n "${VALUE}" ]]; then
      create_secret "$1" "${VALUE}"
      echo "保存しました。"
    fi
    unset VALUE
  fi
  if secret_exists "$1"; then
    grant_secret "$1"
    SECRETS="${SECRETS},$2=$1:latest"
  fi
}
optional_secret editorial-anthropic-api-key ANTHROPIC_API_KEY "Claude の APIキー(コメント案の自動生成用)"
optional_secret editorial-x-bearer-token X_BEARER_TOKEN "X API の Bearer Token(X投稿の検索用・従量課金)"

step "7/7 アプリを組み立てて公開(Google Cloud の中で組み立てます。5〜10分かかります)"
# 組み立て専用のサービスアカウント(ソースの読み取り・ログ出力・イメージ保存だけ)
if ! gcloud iam service-accounts describe "${BUILD_SA}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${BUILD_SA_NAME}" --display-name="LIFTER Editorial (Cloud Build)"
fi
if ! gcloud storage buckets describe "gs://${BUILD_BUCKET}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${BUILD_BUCKET}" --location="${REGION}" \
    --uniform-bucket-level-access --public-access-prevention
  # 送ったソースは7日で自動削除
  BUILD_LIFECYCLE="$(mktemp)"
  echo '{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 7}}]}' > "${BUILD_LIFECYCLE}"
  gcloud storage buckets update "gs://${BUILD_BUCKET}" --lifecycle-file="${BUILD_LIFECYCLE}" >/dev/null
  rm -f "${BUILD_LIFECYCLE}"
fi
retry gcloud storage buckets add-iam-policy-binding "gs://${BUILD_BUCKET}" \
  --member="serviceAccount:${BUILD_SA}" --role="roles/storage.objectViewer"
retry gcloud artifacts repositories add-iam-policy-binding "${REPO}" --location="${REGION}" \
  --member="serviceAccount:${BUILD_SA}" --role="roles/artifactregistry.writer"
retry gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${BUILD_SA}" --role="roles/logging.logWriter" --condition=None

gcloud builds submit . \
  --config=deploy/cloudbuild.yaml \
  --substitutions="_IMAGE=${IMAGE}" \
  --service-account="projects/${PROJECT_ID}/serviceAccounts/${BUILD_SA}" \
  --gcs-source-staging-dir="gs://${BUILD_BUCKET}/source" \
  --region="${REGION}"

ENV_VARS="EDITORIAL_GCS_BUCKET=${BUCKET}"
# 記事のAI Web検索だけ別のモデルにしたい場合: EDITORIAL_SEARCH_MODEL=claude-sonnet-5-5 bash deploy/setup.sh
if [[ -n "${EDITORIAL_SEARCH_MODEL:-}" ]]; then ENV_VARS="${ENV_VARS},EDITORIAL_SEARCH_MODEL=${EDITORIAL_SEARCH_MODEL}"; fi
# AIによる記事のWeb検索(有料)を使う場合だけ: EDITORIAL_AI_SEARCH=on bash deploy/setup.sh
if [[ "${EDITORIAL_AI_SEARCH:-}" == "on" ]]; then ENV_VARS="${ENV_VARS},EDITORIAL_AI_SEARCH=on"; fi

gcloud run deploy "${SERVICE}" \
  --image="${IMAGE}" \
  --region="${REGION}" \
  --service-account="${RUN_SA}" \
  --no-invoker-iam-check \
  --set-env-vars="${ENV_VARS}" \
  --set-secrets="${SECRETS}" \
  --memory=512Mi --cpu=1 \
  --min-instances=0 --max-instances=2 \
  --concurrency=20 --timeout=300

URL="$(gcloud run services describe "${SERVICE}" --region="${REGION}" --format='value(status.url)')"
printf '\n\033[1m公開しました\033[0m\n'
echo "URL: ${URL}"
echo "iPhone の Safari でこのURLを開き、パスワードでログインしてください。"
echo "共有ボタン →「ホーム画面に追加」で、アプリのように開けます。"
