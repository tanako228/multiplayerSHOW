#!/bin/bash
# Один раз: свой сертификат для подписи Mac-версии (бесплатно, без Apple Developer).
# Запуск в Git Bash: bash mac/make-cert.sh <папка вне проекта>
# Получатся два файла — их содержимое вставить в GitHub → Settings → Secrets and variables → Actions:
#   MAC_CERT_P12.txt      → секрет MAC_CERT_P12
#   MAC_CERT_PASSWORD.txt → секрет MAC_CERT_PASSWORD
# Файлы сохранить: потеряется сертификат — разрешения на Mac придётся дать ещё раз. В проект и в GitHub файлами не класть.
set -euo pipefail
umask 077
OUT="${1:?укажите папку вне проекта}"
mkdir -p "$OUT"; cd "$OUT"
[ -e MAC_CERT_P12.txt ] && { echo "Сертификат уже есть в этой папке — новый не делаю."; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/c.cnf" <<'C'
[req]
distinguished_name = dn
x509_extensions = v3
prompt = no
[dn]
CN = multiplayerSHOW Code Signing
[v3]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
subjectKeyIdentifier = hash
C
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 7300 -config "$T/c.cnf" -keyout "$T/k.pem" -out "$T/c.pem" 2>/dev/null
openssl rand -hex 24 | tr -d '\r\n' > MAC_CERT_PASSWORD.txt
# -legacy: security в macOS не читает новый формат OpenSSL 3
openssl pkcs12 -export -legacy -inkey "$T/k.pem" -in "$T/c.pem" -name "multiplayerSHOW Code Signing" \
  -passout file:MAC_CERT_PASSWORD.txt -out "$T/c.p12"
openssl base64 -A -in "$T/c.p12" > MAC_CERT_P12.txt
echo "Готово: $(pwd)"
