# Changelog

## 1.1.0

Records `@format` and `@contentMediaType` on the fields of a property's object type, such as `href` in `tags: { label: string; href?: string }[]`, under `properties` in the property's `schema`, and under `items` for an array: `"schema": { "items": { "properties": { "href": { "format": "uri-reference" } } } }`. It follows interfaces (with the local interfaces they extend), type aliases and inline types declared in the property's own file, through arrays, `Array<T>`, `readonly` arrays and unions with `undefined` or `null`. Merging with a `schema` the manifest already has now includes nested keywords, keeping existing ones.

## 1.0.0

First release. Records `@slotAccepts` on a class as an `accepts` list on the slot it names, and `@format` and `@contentMediaType` on a property as a `schema` object on the member and its attribute. Never overwrites an existing field; hints are inherited, and a subclass can replace an inherited slot hint. Tags it can't use are skipped with a warning, which a `warn` option can handle. Works with `@custom-elements-manifest/analyzer` 0.10 and 0.11.
