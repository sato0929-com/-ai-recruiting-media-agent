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
  secretmanager.googleapis.com storage.googleapis.com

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

step "7/7 アプリを組み立てて公開(数分かかります)"
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet >/dev/null
docker build -t "${IMAGE}" .
# 送信は一時的な通信エラーで失敗することがあるため、3回まで再試行する
for i in 1 2 3; do
  if docker push "${IMAGE}"; then break; fi
  if (( i == 3 )); then
    echo "イメージを送信できませんでした。少し待ってから、もう一度 bash deploy/setup.sh を実行してください。" >&2
    exit 1
  fi
  echo "  (送信に失敗したため、15秒後にやり直します… ${i}/3)"
  sleep 15
done

gcloud run deploy "${SERVICE}" \
  --image="${IMAGE}" \
  --region="${REGION}" \
  --service-account="${RUN_SA}" \
  --no-invoker-iam-check \
  --set-env-vars="EDITORIAL_GCS_BUCKET=${BUCKET}" \
  --set-secrets="${SECRETS}" \
  --memory=512Mi --cpu=1 \
  --min-instances=0 --max-instances=2 \
  --concurrency=20 --timeout=120

URL="$(gcloud run services describe "${SERVICE}" --region="${REGION}" --format='value(status.url)')"
printf '\n\033[1m公開しました\033[0m\n'
echo "URL: ${URL}"
echo "iPhone の Safari でこのURLを開き、パスワードでログインしてください。"
echo "共有ボタン →「ホーム画面に追加」で、アプリのように開けます。"
