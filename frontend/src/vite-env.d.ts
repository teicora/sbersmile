/// <reference types="vite/client" />

import type { YMaps2Namespace } from './utils/ymaps';

interface RuntimeEnv {
  VITE_YANDEX_MAPS_API_KEY?: string;
}

declare global {
  interface Window {
    __ENV__?: RuntimeEnv;
    ymaps?: YMaps2Namespace;
  }
}
