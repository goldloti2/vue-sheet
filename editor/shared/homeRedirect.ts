// vue-build/src/pages/index.vue 的轉址：definePage 的 redirect，服務與介面共用
import type { ConfigValue } from './configGs.ts'

export const HOME_FILE = 'vue-build/src/pages/index.vue'

export interface HomeRedirectModel {
  /** 轉址的網址。null 為不轉址。definePage 不是以字面值寫成時為原文 */
  redirect: ConfigValue<string | null>
}

export interface HomeRedirectEditRequest {
  text: string
  /** 轉址的網址。null 為不轉址 */
  redirect: string | null
}

export interface HomeRedirectEditResult {
  text: string
  model: HomeRedirectModel
}
