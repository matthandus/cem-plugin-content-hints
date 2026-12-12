import type { Plugin } from '@custom-elements-manifest/analyzer';

/** The kinds of content a slot can accept. */
export type SlotContentKind = 'text' | 'html';

/** The fields this plugin adds to a slot. */
export interface SlotContentHints {
  /** What the slot takes besides elements: plain text, formatted text, or either. */
  accepts?: SlotContentKind[];
}

/** JSON Schema keywords describing a value, and the values inside it. */
export interface ContentHintsSchema {
  /** A JSON Schema `format`, such as `date`, `date-time`, `uri-reference` or `email`. */
  format?: string;
  /** A JSON Schema `contentMediaType`, such as `image/*` or `text/html`. */
  contentMediaType?: string;
  /** For an object type: the hints on its fields, by field name. */
  properties?: Record<string, ContentHintsSchema>;
  /** For an array: the hints on its items. */
  items?: ContentHintsSchema;
}

/** The fields this plugin adds to a field member and its attribute. */
export interface PropertyContentHints {
  /** JSON Schema keywords describing the property's value. */
  schema?: ContentHintsSchema;
}

export interface ContentHintsOptions {
  /** Called with each warning about a tag the plugin can't use. Defaults to `console.warn`. */
  warn?: (message: string) => void;
}

/** Records `@slotAccepts`, `@format` and `@contentMediaType` JSDoc tags in the manifest. */
export function contentHintsPlugin(options?: ContentHintsOptions): Plugin;

export default contentHintsPlugin;
