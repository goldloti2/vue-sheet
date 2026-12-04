# 編輯器的架構

編輯器的服務、介面與預覽之間的分工，以及檔案的讀寫與檢查的運作方式。畫面的用法見 [README.md](README.md)。

---

## 服務與介面

- `npm run editor` 啟動編輯器自己的 Vite dev server。介面與服務由這一個 dev server 提供。
- 服務是 Vite 的外掛，於 `configureServer` 中加上 `/api/` 的處理函數。處理函數以「方法 路徑」的表對應。
- 服務經由 Vite 的 HMR websocket 推送事件：檔案的變動、專案的檔案清單與各表的摘要、檢查的結果、預覽的狀態與輸出。
- 介面只經由 `src/api.ts` 呼叫服務，不自行 `fetch`。
- 路徑一律相對於 repo 的根目錄，以 `/` 分隔。

---

## 資料夾

| 位置 | 職責 |
| --- | --- |
| `server/` | 服務：檔案的範圍與讀寫、監看、language service、檢查、預覽的子程序、新增與刪除表、新增與刪除頁面、`Config.gs`、`config/app.ts` 與首頁的轉址的解析與修改 |
| `server/schema/` | schema 檔的解析與文字修改、`types.ts` 的讀取、`schemas` 的登記、key 的改名 |
| `shared/` | 服務與介面共用的資料形狀與純函數，例如 CSV 的解析、導覽的分組、欄位的修改的比較 |
| `src/` | 介面：Vue 元件、Pinia 的 store、composables |
| `preview/` | 注入預覽頁面的橋接程式 |
| `public/` | 編輯器的圖示 |
| `tests/` | Vitest 的測試 |

- `server/` 與 `shared/` 中由 Node 直接執行的檔案，只使用可移除的型別語法，相對路徑的匯入須寫副檔名。
- 介面的 store：
  - `files`：開過的檔案、未儲存的修改、儲存、連帶的修改、預覽的草稿
  - `problems`：問題分頁的各來源
  - `preview`：預覽的狀態與控制台

---

## 工具與框架的檔案

- 預覽與檢查所用的 `vite`、`typescript`、`eslint` 的設定與外掛、`vue-tsc`，一律以 `vue-build/package.json` 的位置解析，取自 `vue-build/node_modules`。
- 編輯器不匯入專案的檔案。
- 編輯器讀取的框架檔案：
  - `vue-build/src/schema/types.ts`：以 TypeScript 的 parser 讀取，不執行。取得欄位型別、各型別的設定與 `FormatRule` 的設定，以及欄位、`TableSchema`、`VirtualTableSchema` 與 `VirtualRule` 的各項設定的說明。
  - `vue-build/src/plugins/colors.ts`：以 Node 執行，取得共用色名於淺色與深色主題的色值。
  - `vue-build/src/components/ui/chart/chartConfig.ts`：以 TypeScript 的 parser 讀取 `CHART_PALETTE`，取得圖表的色盤。
  - `vue-build/template/table/`：新增表時複製的範本。虛擬表的範本位於其中的 `virtual/`。
  - `vue-build/template/pages/`：新增頁面時複製的範本。
- 型別的小視窗與條件式格式的設定，依 `types.ts` 的內容產生。框架新增設定時，表單自動多出該項（見 [forms.md](forms.md) 的「設定的輸入方式」）。

---

## 檔案的範圍

編輯器只讀寫以下的專案檔案。其他路徑的讀寫，服務一律拒絕。

- `vue-build/src/pages/` 中的 `.vue` 與 `.ts`。`pages/index.vue` 的轉址由服務以 `vue/compiler-sfc` 與 TypeScript 的 parser 讀取 `definePage`
- `vue-build/src/schema/tables/` 中的各表
- `vue-build/src/schema/index.ts`
- `vue-build/src/composables/actions/` 中的 `use表名Actions.ts`，`useTableActions.ts` 除外
- `vue-build/src/composables/actions/index.ts`
- `vue-build/src/config/navigation.ts`
- `vue-build/src/config/app.ts`：只修改各設定項的值。服務以 TypeScript 的 parser 讀取值與型別列出的選項，不執行
- `vue-build/src/services/mock/tables.ts`
- `vue-build/mock/` 中的 CSV
- `apps-script/Config.gs`

---

## 讀取與寫入

- 讀取時，服務回傳檔案的內容與內容的 hash。
- 寫入時，介面附上讀取時的 hash。檔案目前的 hash 不同時，服務不寫入，並回傳檔案目前的內容。
- 寫入前，服務以 vue-build 的 ESLint 設定修正格式，只寫入一次。修正後仍有的問題列於問題分頁。
- 服務以 chokidar 監看專案的資料夾。檔案在別處修改或刪除時，服務推送變動，介面依此更新記憶體中的內容。
  - 檔案沒有未儲存的修改時，介面改為顯示新的內容。
  - 檔案有未儲存的修改時，介面保留修改，並顯示提示。
- 新增或刪除檔案，或修改各表的 schema、`schemas` 的登記、測試資料的登記、CSV、`Config.gs` 與 `navigation.ts` 時，服務重送檔案清單、各表的摘要、`Config.gs` 的 `TABLES` 中的登記，以及導覽中的連結。
- 介面只為目前的檔案建立畫面。其他開過的檔案只保留資料：內容、讀取時的 hash、CodeMirror 的狀態、解析的結果。
- 檔案區開啟的對象為一個檔案，或一個頁面。頁面對應數個檔案，定義於 `shared/editorPages.ts`。
  - 開啟頁面時，介面讀入頁面的檔案中存在的檔案。
  - 儲存、放棄修改與導覽的未儲存標示，皆涵蓋頁面的所有檔案。
  - 只在頁面中修改的檔案（`app.ts`），開啟時改為開啟頁面。

---

## schema 檔的修改

- 服務以 TypeScript 的 parser 解析 schema 檔，找出 `Row` 介面與 `TableSchema<Row>` 或 `VirtualTableSchema<Row>` 物件。物件有 `rules` 時為虛擬表。
- 以字面值寫成的設定轉為表單的值。其他寫法保留原文，於表單中顯示為程式碼。
- 表單的每一次修改是一組修改項目，例如取代值、設定屬性、插入、刪除與移動陣列的項目。服務依序套用，每一項皆重新解析。任一項失敗時，整組都不套用。
- 新增與刪除欄位時，服務同時修改 `columns` 或 `virtualColumns` 與 `Row` 介面。值的型別取自 `types.ts` 的 `ColumnTypes`。虛擬欄位的成員加上 `readonly`。
- 刪除欄位時，服務一併刪除同一檔案中以字串寫成的引用，例如各清單、`labelColumn`、條件式格式的 `columns`，以及規則的 `values` 中此欄位的值。
- 修改 key 時，`Row` 成員的所有引用由 language service 找出，包括 `.vue` 檔。同一檔案中以字串寫成的 key 與規則的 `values` 的屬性名另行修改。
- 程式碼寫回 schema 前，服務先檢查語法。有語法錯誤時不寫回。
- schema 檔的修改皆為未儲存的修改，按「儲存」才寫入。

---

## 新增與刪除表

- 新增表時，服務複製 `vue-build/template/table/` 的 `schema.ts` 與 `use__Table__Actions.ts`：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `__table__`、`__Table__`、`tableLabel` 與主鍵字首。
  3. 刪除主鍵與稱呼以外的欄位。
  4. 建立只有表頭的 mock CSV。
  5. 登記於 `schemas`、`tableActions` 與測試資料的登記。`schemas` 中有虛擬表時，置於第一張虛擬表之前。`tableActions` 中置於最後。
  6. 登記於 `Config.gs` 的 `TABLES` 的最後。沒有 `Config.gs`，或 `TABLES` 不是以物件寫成時，不登記。
- 新增虛擬表時，服務改為複製 `vue-build/template/table/virtual/` 的兩個檔案：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `__table__`、`__Table__` 與 `tableLabel`。
  3. 刪除稱呼以外的欄位，`rules` 改為空的陣列，並刪除來源表的匯入與 getter。
  4. 登記於 `schemas` 與 `tableActions` 的最後。不建立 mock CSV，也不登記於測試資料與 `Config.gs`。
- 服務先算出全部的內容，任一項失敗時不寫入任何檔案。
- 刪除表時，服務刪除表的檔案與登記，包括 `Config.gs` 中的登記，以及 `navigation.ts` 中連結為被刪除的頁面的項目。範圍見 [forms.md](forms.md) 的「新增與刪除表」。刪除後，`pages/` 中變空的資料夾一併刪除。
- 新增表、刪除表與建立 CSV 皆立即寫入，不經過介面的未儲存修改。

---

## 新增頁面

- 新增列表頁時，服務複製 `vue-build/template/pages/` 的 `list.vue`，版面為 card 時複製 `card-list.vue`：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `__table__`、`<route>` 中的標題與 `item`。
  3. 以所選的欄位取代 `defineView` 或 `defineCardView` 的內容。留空的位置不寫入。
  4. 刪除表沒有的動作。
  5. 引用畫面另刪除整段 `<route>`，寫入 `_ref/`。
- 新增詳細頁時，服務複製 `detail.vue`，寫入 `[id]/`：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `__table__` 與 `<route>` 中的標題。
  3. 以所選的欄位取代標頭的 `defineView` 的內容。沒有標頭時，刪除 `defineView` 與 `DetailPage` 的 `header`。
  4. 刪除表沒有的動作。
  5. 有子表區塊時，依序產生新的展開頁（與新增展開頁的步驟 1 至 5 相同），再以加入子表區塊的程式在詳細頁中加入每一個區塊。使用現有的展開頁時，確認其中讀取這條關聯的 getter。
- 新增展開頁時，服務複製 `child-list.vue`，版面為 card 時複製 `child-card-list.vue`，寫入父表的 `[id]/`：
  1. 刪除開頭「複製到」的註解。
  2. 以子表取代 `__table__`，以父表取代 `__parent__`，以 ref 欄位取代 `__ref__`，並取代 `<route>` 中的標題與 `item`。
  3. 以所選的欄位取代 `defineView` 或 `defineCardView` 的內容。
  4. 刪除子表沒有的動作。
  5. 父表的 Row 介面沒有子列的 getter 時，加入 getter 的宣告與子表 Row 的型別匯入。
  6. 須加入子表區塊時，以 vue-build 的 `vue/compiler-sfc` 讀取父表的詳細頁，找出 `DetailPage` 與具名 slot `#$子表_欄位key` 的位置。`<script setup>` 的名稱以 TypeScript 的 parser 讀取。
- 新增圖表頁時，服務複製 `chart.vue`：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `__table__` 與 `<route>` 中的標題。引用畫面另刪除整段 `<route>`，寫入 `_ref/`。
  3. 刪除註解中說明範本的圖表的文字。
  4. 以小視窗的設定取代 `defineChart` 的第二個參數。只寫入與預設不同的項目。
  - 小視窗與服務以同一份規則檢查圖表的設定（`shared/chartPages.ts`）。
- 以現有的頁面新增頁籤頁時，服務複製 `tab-pages.vue`，寫入所選的資料夾：
  1. 刪除開頭「複製到」的註解。
  2. 取代 `<route>` 中的標題。引用畫面另刪除整段 `<route>`，寫入 `_ref/`。
  3. 以各頁面的匯入取代範本的頁面的匯入，以各頁籤的名稱取代 `:tabs`，以各頁籤的元素取代範本的元素。
  - 可以作為頁籤的頁面由服務讀取：模板以 `vue/compiler-sfc` 讀取，`defineProps`、`defineModel` 與 `useListPage` 以 TypeScript 的 parser 讀取。每個頁面另附唯一的 `useListPage` 的表與選填的 prop，供依欄位分頁籤選擇現有的列表。建立時再檢查一次。
- 依欄位新增頁籤頁時，服務先產生新的列表，再複製 `tab-list.vue`：
  1. 新的列表依版面複製 `_ref/list.vue` 或 `_ref/card-list.vue`，步驟與列表頁的 1 至 4 相同。再以所選的欄位取代範本的 `status`。
  2. 頁籤頁刪除開頭「複製到」的註解，以列出的表取代 `__table__`，並取代 `<route>` 中的標題。引用畫面另刪除整段 `<route>`，寫入 `_ref/`。
  3. 以列表的匯入取代範本的 `./_ref/` 的匯入，以所選的欄位取代元素的 prop。全部勾選且依 schema 的順序時，以所選的欄位取代 `optionsOf` 的欄位。其他情況刪除 `optionsOf`，`:tabs` 改為頁籤的名稱。
  - 列表頁與頁籤用列表共用版面與動作的處理（`server/listPages.ts`）。
  - 小視窗與服務以同一份規則檢查頁籤（`shared/tabPages.ts`）。
- 為列表頁加入頁籤頁時，請求與依欄位新增頁籤頁相同，列表改為複製原頁（`server/tabConversion.ts`）：
  1. 按鈕按下時，服務讀取原頁：以 `vue/compiler-sfc` 取出模板與兩個 `<script>`，以 TypeScript 的 parser 讀取 `useListPage`、`defineProps` 與最上層宣告的名稱。另找出匯入原頁的檔案。
  2. 列表為原頁的內容：刪除 `<route>`，相對路徑的匯入改為 `@/`，再加入 prop 與 `match` 的項目，位置由 TypeScript 的 parser 找出。
  3. 頁籤頁的步驟與依欄位新增頁籤頁相同。
  4. 頁籤頁的檔案為原頁時，匯入原頁的檔案中指向原頁的路徑改為列表的路徑。
  - 建立時再讀取一次原頁，並檢查全部的條件。
  - 匯入的掃描與路徑的對應由刪除頁面共用（`server/imports.ts`）。
- 引用畫面與頁籤頁的資料夾由小視窗送出。其他頁面位於表的資料夾。
- 先算出全部的內容，再寫入。
  - 依欄位新增頁籤頁時，依序寫入新的列表與頁籤頁。頁籤頁取代原頁時，最後寫入匯入原頁的檔案。原頁或匯入原頁的檔案在讀取後已在別處修改時，不寫入，回傳原因。
  - 新增展開頁時，依序寫入展開頁、父表的 schema 與詳細頁。父表的 schema 或詳細頁無法修改時，回傳原因，展開頁照常建立。
  - 新增詳細頁時，依序寫入新的展開頁、詳細頁與這張表的 schema。schema 無法修改時，回傳原因，頁面照常建立。
- 範本中找不到要修改的位置時，服務不寫入檔案。
- 表的動作取自 `use表名Actions` 回傳的物件，以 TypeScript 的 parser 讀取。
  - 表沒有登記於 `tableActions` 時，視為沒有任何動作。
  - 回傳的不是以物件直接寫成時，保留範本的全部動作。
  - 列表沒有 `new` 時，刪除 `fab`。沒有 `bulkDelete` 時，刪除 `app-bar` 與多選。
  - 卡片的動作中，表沒有的動作改為空位。
  - 詳細頁沒有 `edit` 時，刪除 `fab`。沒有 `delete` 時，刪除 `app-bar`。
  - 展開頁沒有 `new` 時，刪除 `fab`、新增的子列的預設值，以及 `useRecordPage` 的 `id`。
  - 頁面沒有使用任何動作時，刪除 `useActions`。
- 新增頁面立即寫入，不經過介面的未儲存修改。

## 刪除頁面

- 小視窗開啟時，服務算出要修改的檔案，刪除時重新計算一次：
  1. 讀取專案中 `vue-build/src/` 的 `.vue` 與 `.ts`。`.vue` 以 `vue/compiler-sfc` 取出 `<script>` 與 `<script setup>`，再以 TypeScript 的 parser 找出匯入的路徑，對應到檔案。
  2. 匯入此頁的 `.vue` 中，以 `vue/compiler-sfc` 找出此頁的元件的每一個用法。皆為 `ChildList` 中唯一的元素，且模板與 `<script setup>` 中沒有其他用法時，算出移除區塊與匯入後的內容。
  3. 不是子表區塊時，再找頁籤：唯一的用法位於 `TabPage` 的 default slot，以 `v-if` 比對頁籤時，算出移除元素、`:tabs` 中的名稱與匯入後的內容。`:tabs` 以 TypeScript 的 parser 讀取。其他匯入此頁的檔案只列出。
  4. 以刪除表時的方法，算出刪除連到此頁的項目後的 `navigation.ts`。
- 依序寫入移除子表區塊或頁籤的檔案與 `navigation.ts`，再刪除此頁與變空的資料夾。檔案在讀取後已在別處修改時，不寫入，回傳原因。
- 刪除頁面立即寫入，不經過介面的未儲存修改。

---

## 預覽

- 預覽是 vue-build 的 dev server，於子程序中執行。子程序以 vue-build 的 Vite 與 `vite.config.mts` 啟動，另加上預覽用的外掛。
- 一次只執行一個子程序。切換資料來源時，服務先停止舊的子程序。
- 資料來源與設定：
  - 本地測試：子程序的環境變數 `VITE_APPS_SCRIPT_URL` 為空字串，覆蓋 `.env` 的網址。
  - 線上測試：Vite 的 mode 為 `fake`，讀取 `vue-build/.env.fake.local`。
  - 線上正式：照常讀取 `vue-build/.env`。
- **草稿**：介面把未儲存的內容送給服務，服務經由 IPC 轉給子程序。子程序的外掛讀取有草稿的檔案時，改用草稿的內容，並觸發熱更新。子程序重新啟動時，服務再送一次全部的草稿。編輯器開啟時，介面清除上次留下的草稿。
- **橋接**：預覽的外掛於 `index.html` 注入 `preview/bridge.ts`。橋接程式以 `postMessage` 把 `console.warn`、`console.error`、未捕捉的錯誤與 Vite 的錯誤送給介面，並接收重新整理與換頁的指令。
  - 換頁時，橋接程式以網址動態匯入 App 的 router 與表的 store（`/src/router/index.ts`、`/src/stores/tables/index.ts`），與 App 使用同一份模組。網址須直接寫在 `import()` 中。第一次導覽完成後才換頁。
  - 換頁的要求經由介面的 `preview` store 送給預覽的元件，再由它送給橋接程式。
  - 網址還沒有對應的路由時，橋接程式把網址記入 `sessionStorage`。頁面於數秒內重新載入時，再前往該網址。

---

## 檢查

| 來源 | 時機 | 內容 |
| --- | --- | --- |
| **即時檢查** | 停止輸入後 | language service 以未儲存的內容檢查目前的檔案 |
| **ESLint** | 寫入時 | 修正格式後仍有的問題。檔案在別處修改後，不再符合內容的問題即移除 |
| **vue-tsc** | 背景常駐 | 以 watch 模式檢查 `vue-build/tsconfig.app.json` 涵蓋的檔案，不輸出檔案。每次檢查結束時，換成新的問題 |
| **Vite** | 預覽出錯時 | 預覽的 dev server 的錯誤。錯誤消除時移除 |

- **language service**：
  - 於 worker 中執行，型別檢查不佔用服務的執行緒。
  - 以 `vue-build/tsconfig.app.json` 建立專案，未儲存的內容取代磁碟上的檔案。
  - `.vue` 檔經由 vue-tsc 所用的 Vue 語言工具轉為 TypeScript，診斷與補全的位置對應回 `.vue` 的原文。
  - 提供診斷、補全與改名。
- **建置**：按下「vite build」時，服務於子程序中執行 vue-build 的建置，輸出串流至建置分頁。建置中時不重複執行。

---

## 測試

- 測試只讀寫暫存資料夾，不修改 repo 中的檔案。
- 需要 TypeScript、`types.ts` 或範本時，測試從 vue-build 讀取，只讀取。
- 需要專案時，測試於暫存資料夾建立一個小專案。language service 的測試把小專案的 `node_modules` 連結至 vue-build 的套件。
- vue-tsc 與建置以假的函數取代，不啟動子程序。key 改名的測試以假的函數取代 language service。
- store 的測試以假的模組取代 `src/api.ts`。解析由服務端的函數代替，服務的事件由測試直接送出。
