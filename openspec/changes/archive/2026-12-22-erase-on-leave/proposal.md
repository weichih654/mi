## Why
使用者按下離開房間後，該分頁已無法撤回先前發言。離開前應自動通知在線成員刪除該分頁送出的文字和圖片。
## What Changes
離開按鈕會先完成既有的發言銷毀流程。
## Capabilities
### Modified Capabilities
- `room`: erase when explicitly leaving
## Impact
Client departure flow and browser regression tests.
