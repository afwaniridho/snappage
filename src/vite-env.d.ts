/// <reference types="vite/client" />

declare module 'input-switch-polyfill';

declare module '*?script' {
  const path: string;
  export default path;
}
