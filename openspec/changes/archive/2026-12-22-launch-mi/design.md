## Context
全新專案。依使用者同意的限時聊天室與獨立金鑰設計，增加安全說明與 Docker 部署。

## Goals / Non-Goals
免帳號純文字，無歷史、無附件，暱稱不代表身分。

## Decisions
- 同一 Node.js 程序提供靜態檔案與 ws，單節點 Map 管理房間。採原生 DOM 避免額外框架。Caddy 獨立 TLS，容器不記錄聊天。
- 建立者隨機產生 256 位元邀請秘密置於 fragment。傳給 relay 的入場憑證是單向摘要，relay 另產生隨機房號。成員變動時暫停發送，重建獨立 MLS 群組。每端新建臨時 key package，邀請秘密 HMAC 驗證房號、代次與套件，首位在線者建立群組並發送 welcome。MLS 保護暱稱及訊息。
- WSS JSON，create/join 驗證後回傳身份及剩餘時間。roster 通知換組，package、welcome、data 依代次中繼，destroy 終止全房。只有目前成員能操作。心跳檢查失聯。重連不補訊息。

## Risks / Trade-offs
無法防止惡意網站程式、收件端保存、邀請外流或流量分析。ts-mls 未獨立稽核。主機可能有 swap。內部 CA 需裝置信任。當所有成員離線，寬限期間只保留入場摘要、房號與期限。重啟會清空所有房間。

## Migration Plan
獨立 compose 專案部署，測試後保留服務。回滾用 docker compose down，會結束現存房間。

## Wire contract and failure policy
JSON text limited to 65536 bytes. Every event has a t field. create and join carry proof (64 hex), join also carries room (32 hex). in returns room, id and left (ms). roster contains ordered ids and a fresh rev (32 hex). package, welcome and data carry rev and base64 body. package includes tag (base64 HMAC-SHA256 over group identity, sender and key package). Relay acknowledges accepted data with ack and integer seq. Relay supplies from, ignores stale revisions and reserves welcome for the first member. Clients validate group ID, exact roster and signature keys against authenticated packages. Fail closed after 15 seconds of incomplete setup. ping returns pong and left. destroy seals the room before closing sockets. Close 4000 means ended or invalid, 4003 invalid protocol, 4008 capacity or rate. Retry network losses only, up to 30 seconds.

## Operations
Only HTTPS 8443 exposed. Relay drops all capabilities, TLS keeps NET_BIND_SERVICE. No core dumps. Limit memory. Host lacks swap enforcement. Only TLS material persists. No HTML from users. Check dependencies and test deployment with distinct browser contexts. No independent audit claimed.
