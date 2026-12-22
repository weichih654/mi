# mi · 限時密談

內網站台 https://172.17.74.112:8443/ 。建房後用「複製邀請連結」分享，網址列會隱藏入場秘密。重新整理會清空畫面，需用完整邀請重新加入。每房至多 20 人，建房可選 5、15、30 分鐘或 1、2 小時，預設 2 小時，建立後不可延長，空房保留 60 秒。任何成員都能按銷毀並確認。右上角「為什麼安全？」說明保護範圍。

## 信任與限制

- 使用新版支援 X25519 及 Ed25519 的瀏覽器。內網 Caddy 簽發 IP 憑證。透過可信任的管道取得、核對公開 CA 憑證，依組織規範設定信任。信任根憑證會授予該 CA 簽發網站憑證的能力。不要略過憑證警告。此工作區的公開憑證在 .local/mi-ca.crt，不進 Git。
- 每個房間以瀏覽器的隨機 256 位元秘密邀請。伺服器收到入場摘要，沒有用於驗證成員套件的秘密。暱稱、訊息由 ts-mls 加密。成員名單變動就用全新裝置套件重建獨立 MLS 群組，首位連線者協調，所有裝置驗證群組與成員。舊群組金鑰不交給新成員。現有畫面保留已解密的舊訊息。換組期間暫停傳送，未收到中繼確認會提示重送。確認不代表已讀。重新加入仍須換組。新舊群組之間沒有歷史補送。
- 適用於信任網頁程式和成員的情境。暱稱不證明身分。持有完整連結可加入或銷毀。無法清除他人副本，也無法防止網站遭竄改。ts-mls 與本專案組合未經獨立安全稽核。
- 伺服器能觀察 IP、時間、大小與成員變動。無資料庫或聊天日誌，僅在記憶體轉送。主機有 swap，核心不支援 Docker swap 限制。無法保證密文及中繼資訊絕不落盤，也不保證裝置記憶體物理抹除。

## 本機開發

使用 Node.js 24 及 Chrome。先執行 npm ci、npm run build、npm test。以 node server.js 啟動，在 http://localhost:8080 開啟。另一個終端執行 npm run e2e。測試用 Playwright 瀏覽器會忽略內部憑證錯誤，需另行驗證 TLS。

## 112 部署

部署目錄為 weichih654@172.17.74.112 的 ~/mi。執行 sh deploy.sh 會上傳白名單檔案並以 Docker Compose 建置啟動。更換 relay 會結束現存房間。不要在使用期間重建。Caddyfile 採 bind mount，僅改代理設定時須另行重啟 tls。Caddy 使用 host 網路監聽 8443，relay 僅映射至 127.0.0.1:18443。兩服務唯讀根檔案系統、停用 Docker 日誌及 core dump，TLS 憑證保留在 mi_ca volume。該主機啟用 no-new-privileges 時無法啟動，未使用此選項。

```sh
ssh weichih654@172.17.74.112 'cd mi && docker compose ps'
mkdir -p .local
ssh weichih654@172.17.74.112 'docker exec mi-tls-1 cat /data/caddy/pki/authorities/local/root.crt' > .local/mi-ca.crt
openssl x509 -in .local/mi-ca.crt -noout -fingerprint -sha256
curl --cacert .local/mi-ca.crt -I https://172.17.74.112:8443/
SITE=https://172.17.74.112:8443 npm run e2e
```

停機時可在遠端專案目錄執行 docker compose down。房間無法復原。保留 CA volume 以免已信任的憑證失效。
