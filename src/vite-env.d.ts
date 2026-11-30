/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Địa chỉ gốc của backend khi giao diện chạy ở tên miền khác (VD: https://nitc-api.up.railway.app). Bỏ trống = cùng tên miền. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
