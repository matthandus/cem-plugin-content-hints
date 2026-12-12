# cem-plugin-content-hints

A [Custom Elements Manifest Analyzer](https://custom-elements-manifest.open-wc.org/analyzer/getting-started/) plugin that records content hints from JSDoc: which slots take plain or formatted text, and what a property's value is, such as a date or an image URL. Page builders and component generators read them to offer the right field for a slot or a property, and to bind content to it.

## Why

A page builder places components and fills in their properties, and often lets editors bind a content field, such as a post's title, date or image, to a property. It matches fields to properties by their types, and it learns those from the manifest. Two things a manifest can't say on its own:

- **Which slots take text.** Web components put text in slots, such as a button's label or a card's body. A builder that fills slots only with other components can't offer such a slot as a text field, or bind a title to it, unless it knows the slot takes text, and whether formatted text is allowed.
- **What a string holds.** A TypeScript type says `string`, but not that the string is a date, a URL or an image's address, so a builder can't tell a date field or an image field fits it. The same goes for a string inside an object, such as each link in a list of tags.

With this plugin, the source says so in JSDoc:

```ts
/**
 * @slot - The card's body.
 * @slot header - The card's heading.
 * @slotAccepts - text html
 * @slotAccepts header text
 */
export class MyCard extends LitElement {
  /**
   * The card's image.
   * @format uri-reference
   * @contentMediaType image/*
   */
  @property({ attribute: 'image-src' }) imageSrc = '';
}
```

and the manifest records it:

```json
{
  "slots": [
    { "name": "", "description": "The card's body.", "accepts": ["text", "html"] },
    { "name": "header", "description": "The card's heading.", "accepts": ["text"] }
  ],
  "attributes": [
    {
      "name": "image-src",
      "fieldName": "imageSrc",
      "schema": { "format": "uri-reference", "contentMediaType": "image/*" }
    }
  ]
}
```

The member gets the same `schema` as its attribute.

## Install

```sh
npm install --save-dev cem-plugin-content-hints
```

## Usage

Add it to `custom-elements-manifest.config.js`:

```js
import { contentHintsPlugin } from 'cem-plugin-content-hints';

export default {
  plugins: [contentHintsPlugin()]
};
```

### `@slotAccepts <slot> <kinds>`

On the class, next to its `@slot` tags. The slot is named as in its `@slot` tag, with `-` for the default slot. The kinds are:

- `text`: plain text, such as a label. A builder can offer a text field, and its value is escaped.
- `html`: formatted text, such as a body. A builder can offer a rich text editor.
- `text html`: either, so a plain field (a summary) and a formatted one (a body) can both be bound.

The slot gets an `accepts` list, always in the order `text`, `html`. Leave a slot that holds other elements, such as a list of items or an icon, without a tag. Labels inside interactive elements, such as a button or a tab, should take `text` only: formatted text allows links, and a link inside a button is invalid HTML and breaks keyboard use.

### `@format` and `@contentMediaType`

On a property, with a [JSON Schema](https://json-schema.org/understanding-json-schema/reference/string) keyword's value, so a consumer can copy them into a schema as they are:

- `@format`: such as `date`, `date-time`, `time`, `email`, `uri` or `uri-reference`.
- `@contentMediaType`: such as `image/*`, `video/*` or `text/html`.

The member gets a `schema` object with them, and so does its attribute, matched by the attribute's `fieldName`.

### Hints on the fields of an object type

A property whose value is an object, or a list of objects, can carry hints for each field. Put `@format` and `@contentMediaType` on the field where its type is declared:

```ts
interface TagItem {
  label: string;
  /** @format uri-reference */
  href?: string;
}

export class MyTagGroup extends LitElement {
  @property({ type: Array }) tags: TagItem[] = [];
}
```

The property's `schema` records them under `properties`, by field name, and under `items` for an array, as in JSON Schema:

```json
"schema": { "items": { "properties": { "href": { "format": "uri-reference" } } } }
```

- **Types it follows:** interfaces, with the interfaces they extend, type aliases and inline types such as `{ label: string; href?: string }[]`, through `T[]`, `Array<T>`, `readonly T[]` and unions with `undefined` or `null`, and into nested objects.
- **Only types declared in the property's own file.** The analyzer gives plugins no type checker, so an imported type adds nothing. Declare the type next to the component, or repeat it there.
- **Put each tag on its own line.** TypeScript only attaches a JSDoc comment that starts a line, so `{ label: string; /** @format uri */ href?: string }` on one line records nothing.
- A property with tags of its own and on its fields gets both: `"schema": { "contentMediaType": "application/json", "items": { … } }`.

## How it applies hints

- **It never overwrites a field** the manifest already has, from the source or from another plugin. A `schema` it adds to is merged, keeping existing keywords, nested ones included.
- **Hints are inherited** with the slots, members and attributes they're on. A subclass's `@slotAccepts` for a slot it inherits replaces the inherited hint.
- **Only what the analyzer kept.** A member it leaves out, such as one marked `@internal`, stays out. Methods are ignored, with a warning.
- **Mixins** get `schema` on their members. The analyzer records no slots on mixins, so `@slotAccepts` has nothing to apply to there.
- **Tags it can't use are skipped with a warning:** an `@slotAccepts` without a slot name, for a slot the class doesn't have, or with a kind other than `text` and `html`. Pass `warn` to handle warnings yourself, such as to fail a build:

```js
contentHintsPlugin({
  warn: message => {
    throw new Error(message);
  }
});
```

It works with or without the analyzer's framework support, such as `--litelement`.

## For consumers

`accepts` and `schema` aren't part of the Custom Elements Manifest schema, so read them as optional. A tool that offers a slot's text as a property can write it as the slot's content when nothing else is placed in the slot. When both kinds are bound, formatted text with any text in it should take precedence over plain text, and content placed in the slot over both. [Custom Elements Manifest to SDC Generator](https://www.drupal.org/project/cem_sdc_generator), which generates Drupal components for Drupal Canvas, reads both fields this way.

## Compatibility

- `@custom-elements-manifest/analyzer` 0.10 and 0.11. It's tested against both.
- Node.js 22 and later. It's tested on 22, 24 and 26.

## License

MIT, see [LICENSE.md](LICENSE.md).
