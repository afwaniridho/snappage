import 'react';

declare module 'react' {
  interface HTMLAttributes<T> {
    focusgroup?: string;
  }
  interface InputHTMLAttributes<T> {
    switch?: boolean | string;
  }
}
