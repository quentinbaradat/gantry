// Vite imports CSS with `?inline` as a string.
declare module '*.css?inline' {
  const css: string;
  export default css;
}
