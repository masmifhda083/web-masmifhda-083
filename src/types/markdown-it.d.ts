// Minimal local types for markdown-it (no @types package installed).
declare module "markdown-it" {
  interface MarkdownItOptions {
    html?: boolean;
    breaks?: boolean;
    linkify?: boolean;
    typographer?: boolean;
  }
  interface MarkdownIt {
    render(src: string): string;
  }
  function markdownit(options?: MarkdownItOptions): MarkdownIt;
  export default markdownit;
}
