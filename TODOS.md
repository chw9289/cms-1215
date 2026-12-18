# TODOS

## Token Dashboard

### 熱力圖改用按日彙總的專用查詢

**What:** 新增一個 repository 方法，以 `GROUP BY UsageDate` 只回傳每日花費，取代熱力圖目前用 `QueryAsync`（GroupByAgent = true）查 365 天明細、再在 C# 加總的做法。

**Why:** Admin 不篩選使用者時，365 天的明細列數是「使用者 × 專案 × 模型 × 代理類型 × 天數」，目前規模未知；資料量變大時熱力圖會拖慢 dashboard 載入。

**Context:** /plan-eng-review（2026-12-17）的效能審查和 outside voice 都認為 v1 用兩次 `QueryAsync` 可以接受（見 `docs/designs/token-usage-dashboard.md` 的 R20）。從 `src/CMS.API/Repositories/TokenUsageRepository.cs` 的 `QueryAsync` 開始，`IX_TokenUsage_DateUser` 已涵蓋所需欄位；`FakeTokenUsageRepository` 也要加對應實作。

**Pros:** 熱力圖查詢的回傳列數固定在 365 列以內。
**Cons:** 多一個 SQL 方法、fake 實作和測試。

**Effort:** S
**Priority:** P3
**Depends on:** dashboard 上線後觀察實際載入時間

## Design

### 建立 DESIGN.md（app 設計規範）

**What:** 跑 /design-consultation，為整個 app 建立 DESIGN.md：顏色 token、字級、間距、圖表配色與元件用法。

**Why:** Token 使用量總覽的配色（DR7）與字級（DR9）只定在 token-dashboard.scss，其他頁面無法共用；app 目前只有 76 行的 styles.scss。

**Context:** /plan-design-review（2026-12-17）記錄，見 docs/designs/token-usage-dashboard.md 的 Design review。做第二個圖表頁時，把 token-dashboard.scss 的 CSS 變數搬到全域。

**Pros:** 各頁視覺一致，後續設計審查有依據。
**Cons:** 需要一輪設計討論。

**Effort:** M
**Priority:** P3
**Depends on:** None

### 全域 .muted 顏色對比不足

**What:** 把 src/CMS.NG/src/styles.scss 的 .muted 從 #9ca3af 改成至少 #6b7280。

**Why:** #9ca3af 在白底上對比約 2.5:1，低於 WCAG AA 4.5:1；「載入中」「找不到資料」等提示都用它。

**Context:** /plan-design-review（2026-12-17）Pass 6 記錄。影響所有使用 .muted 的頁面，修改後要手動檢查既有畫面；可並入「建立 DESIGN.md」。

**Pros:** 一行 CSS 修好可讀性。
**Cons:** 影響全站，要檢查既有頁面。

**Effort:** S
**Priority:** P3
**Depends on:** None

## Completed
