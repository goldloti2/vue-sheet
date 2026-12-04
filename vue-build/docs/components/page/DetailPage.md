# DetailPage

詳細頁的整頁版型，一次接好：
- 載入狀態
- 選用的標頭區塊
- 欄位區
- 左右滑動切換上一列、下一列。整頁時，App Bar 與底部之間的整個區域皆可滑動，欄位少時也一樣（高度見 [design/detail.md](../../design/detail.md#尺寸與樣式)）
- 底部的上一列、下一列箭頭
- 右下角的 FAB

頁面只須指定「哪張表、哪一列、有哪些動作」。

此元件搭配 `useRecordPage(table)` 使用，其回傳的 `id`、`row`、`loading`、`error` 直接對應此處的 prop。`useActions(table)` 取得的以列為參數的動作（編輯、刪除）直接交給 `fab`、`appBar` 與 `fieldActions`，由此元件綁定至這一列（見 [actions.md](../../topics/actions.md#各表的-use表名actions)）。

## Usage

範本見 `template/pages/detail.vue`。

## Props

| prop | 型別 | 說明 |
| --- | --- | --- |
| `table` | `TableKey` | **必填**，表的 key。顯示的欄位與順序依此表的 schema，上一列、下一列的順序與導覽也依此表。真實表與虛擬表皆可 |
| `id` | `string` | **必填**，網址上的那一列。dashboard 中為面板的 `scope` 剛好一列時的那一列，否則為空字串 |
| `row` | `Row \| null` | **必填**，`null` 時顯示「找不到這一列」。dashboard 中 `id` 為空字串時，改為只顯示欄位名稱，標頭與所有區塊皆不顯示 |
| `loading` | `boolean?` | 載入中 |
| `error` | `string \| null?` | 載入失敗的訊息 |
| `order` | `DetailOrderKey<Row>[]?` | 這一頁的欄位與區塊的順序，覆寫 schema 的 `detailOrder`（見下方「順序的決定方式」） |
| `fieldActions` | `FieldActions<Row>?` | 欄位 key → 以列為參數的動作，每一欄一個，整格可點擊（見 [actions.md](../../topics/actions.md#欄位動作)） |
| `editable` | `RowKey<Row>[]?` | 快速編輯的欄位：直接顯示為輸入元件，修改後即寫入（見 [DataDetail](../record/DataDetail.md#快速編輯)） |
| `layout` | `('side' \| 'stacked')?` | 這一頁欄位的排法，覆寫 `config/app.ts` 的 `detailFieldLayout`（見 [DetailField](../record/DetailField.md)） |
| `fab` | `RowAction<Row>[]?` | 右下角的 FAB，通常為編輯。每一項為動作、`null`，或接收一列並回傳動作的函式。函式綁定至目前的列，尚未載入時為 `null`。`null` 略過 |
| `appBar` | `RowAction<Row>[]?` | App Bar 右側的動作，通常為刪除。規則與 `fab` 相同。沒有提供時不登記 |
| `header` | `RowView<Row>?` | 選用，整頁最上方的標頭區塊（`defineView` 的回傳值），置於所有欄位與區塊之上，見 [DetailHeader](../record/DetailHeader.md) |

## Slots

| slot | scope | 說明 |
| --- | --- | --- |
| `$子表_欄位key` | `{ row }` | 子表區塊，置於順序中同名的位置。名稱即父列讀取子列的 getter，例如 `#$child_parent` |
| 其他名稱 | `{ row }` | 頁面自己的區塊，例如說明、圖表。以 `#名稱` 列入 `order`，置於該位置 |
| `default` | `{ row }` | 置於所有欄位與區塊的下方 |

所有 slot 皆於資料取得後才顯示，因此 `row` 不會是 `null`，型別隨 `:row` 而定。

### 順序的決定方式

順序為這一頁的 `order`，省略時為 schema 的 `detailOrder`，兩者皆省略時為 `columns` 的順序。順序中可以列出三種項目：
- **欄位的 key**：未列出的欄位不顯示
- **`$子表_欄位key`**：子表區塊的位置。schema 的 `detailOrder` 也可以列出，作為這張表所有詳細頁的預設位置
- **`#名稱`**：頁面自己的區塊的位置，只能列在頁面的 `order`

區塊的位置依以下規則決定：
- 順序中列出、但頁面沒有提供 slot 的區塊略過
- 頁面提供、但順序中沒有列出的具名 slot，依撰寫的順序置於欄位下方
- `default` 置於最後
- 標頭置於最上方，不受順序影響

## 備註

- **子表的放法**：具名 slot 中放一個 [ChildList](ChildList.md)，其中放置導入的展開頁。標題、顯示上限與「展開」以 `ChildList` 的 prop 指定，子列、版面與新增寫於展開頁
- **左右滑動與箭頭使用同一份順序**，即點擊一列時列表發布的順序（見 [RecordNav](../record/RecordNav.md)）。未經過列表頁、直接開啟網址時，兩者皆沒有上一列與下一列，也不顯示提示
- **切換列時留在同一個頁面**：只換網址中的 id。例如在 `/表名/:id/檔名` 中切換時，前往另一列的 `/表名/:id/檔名`
- **於 dashboard 的面板中**：左右滑動與箭頭只在面板展開時啟用，並改為移動來源列表的選取，不離開 dashboard。`scope` 為推導出的值時停用（見 [DashboardPage](../panel/DashboardPage.md#詳細面板)）
- **位於 dashboard 的面板中時，自動輸出顯示的那一列為面板的 `shown`**。只顯示欄位名稱時輸出零列（見 [DashboardPage](../panel/DashboardPage.md#面板的輸出)）
- 載入狀態由 [PageState](PageState.md) 顯示。`DataDetail` 只負責有資料時的欄位顯示
