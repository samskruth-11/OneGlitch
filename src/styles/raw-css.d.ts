// `import css from "./tokens.css?raw"` gives the file's text as a string.
// Vite (Storybook's builder) supports `?raw`; this tells TypeScript the type.
// Only Storybook files use it: the app itself never imports CSS as text.
declare module "*.css?raw" {
  const content: string;
  export default content;
}
