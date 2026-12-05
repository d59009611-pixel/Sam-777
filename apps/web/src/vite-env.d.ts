/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SHOP_PHONE?: string;
  readonly VITE_SHOP_TELEGRAM?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
