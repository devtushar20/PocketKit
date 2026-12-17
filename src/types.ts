export type Category = 'PDF' | 'Images' | 'Developer' | 'Data' | 'Text' | 'Business' | 'Security' | 'Media';

export interface Tool {
  /** URL-safe id, used in the route: #/tool/<id> */
  id: string;
  name: string;
  description: string;
  category: Category;
  keywords: string[];
  icon: string;
  /** Render the tool into `root`. May return a cleanup function. */
  mount(root: HTMLElement): void | (() => void);
}
