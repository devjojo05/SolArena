interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_NETWORK?: string;
  readonly VITE_GITHUB_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
