import type { Plugin } from '@custom-elements-manifest/analyzer';

/** The kinds of content a slot can accept. */
export type SlotContentKind = 'text' | 'html';

/** The fields this plugin adds to a slot. */
export interface SlotContentHints {
  /** What the slot takes besides elements: plain text, formatted text, or either. */
  accepts?: SlotContentKind[];
}

/** The fields this plugin adds to a field member and its attribute. */
export interface PropertyContentHints {
  /** JSON Schema keywords describing the property's value. */
  schema?: {
    /** A JSON Schema `format`, such as `date`, `date-time`, `uri-reference` or `email`. */
    format?: string;
    /** A JSON Schema `contentMediaType`, such as `image/*` or `text/html`. */
    contentMediaType?: string;
  };
}

export interface ContentHintsOptions {
  /** Called with each warning about a tag the plugin can't use. Defaults to `console.warn`. */
  warn?: (message: string) => void;
}

/** Records `@slotAccepts`, `@format` and `@contentMediaType` JSDoc tags in the manifest. */
export function contentHintsPlugin(options?: ContentHintsOptions): Plugin;

export default contentHintsPlugin;
