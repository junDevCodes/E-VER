declare module "*.md" {
  const content: string;
  export default content;
}

interface Window {
  __PUBLIC_ENV?: Record<string, string>;
}
