# Changelog

## 1.0.0

First release. Records `@slotAccepts` on a class as an `accepts` list on the slot it names, and `@format` and `@contentMediaType` on a property as a `schema` object on the member and its attribute. Never overwrites an existing field; hints are inherited, and a subclass can replace an inherited slot hint. Tags it can't use are skipped with a warning, which a `warn` option can handle. Works with `@custom-elements-manifest/analyzer` 0.10 and 0.11.
