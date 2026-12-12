/**
 * The kinds of content a slot can accept, in the order they're recorded.
 */
const KINDS = ['text', 'html'];

/**
 * The property tags this plugin reads, which are JSON Schema keywords.
 */
const SCHEMA_KEYWORDS = ['format', 'contentMediaType'];

/**
 * Records content hints from JSDoc in the Custom Elements Manifest.
 *
 * Page builders and component generators read the manifest to offer a
 * component's slots and properties for editing, and to bind content to them.
 * Two things a manifest can't say on its own:
 *
 * - Which slots take text. `@slotAccepts <slot> <kinds>` on the class, with
 *   `-` for the default slot and `text`, `html` or both as the kinds, adds an
 *   `accepts` list to the slot: `"accepts": ["text", "html"]`.
 * - What a string property holds. `@format` and `@contentMediaType` on the
 *   property add a `schema` object to the member and to its attribute:
 *   `"schema": { "format": "uri-reference", "contentMediaType": "image/*" }`.
 *   On a field of an object type declared in the same file, as an interface,
 *   a type alias or an inline type, they're recorded under `properties`, and
 *   under `items` for an array of them:
 *   `"schema": { "items": { "properties": { "href": { "format": "uri-reference" } } } }`.
 *
 * A field the manifest already has is never overwritten. Hints are recorded
 * on the class that declares them and are inherited with its slots and
 * members. A subclass's `@slotAccepts` for a slot it inherits replaces the
 * inherited hint.
 *
 * @param {import('./index.js').ContentHintsOptions} [options]
 * @returns {import('@custom-elements-manifest/analyzer').Plugin}
 */
export function contentHintsPlugin(options = {}) {
  const warn = options.warn ?? (message => console.warn(`[cem-plugin-content-hints] ${message}`));

  // Slot hints whose slot the declaring class doesn't list itself, such as an
  // inherited slot, keyed by module path and declaration name. They're applied
  // once inheritance has run.
  const pendingSlots = new Map();

  return {
    name: 'cem-plugin-content-hints',

    analyzePhase({ ts, node, moduleDoc }) {
      const found = classOf(ts, node, moduleDoc);
      if (!found) {
        return;
      }

      const declaration = moduleDoc.declarations?.find(item => item.name === found.name);
      if (!declaration) {
        return;
      }

      const pending = recordSlotHints(ts, found.docNode, declaration, warn);
      if (pending.length) {
        pendingSlots.set(key(moduleDoc.path, declaration.name), pending);
      }

      for (const memberNode of found.classNode.members ?? []) {
        recordMemberHints(ts, memberNode, declaration, warn);
      }
    },

    packageLinkPhase({ customElementsManifest }) {
      for (const module of customElementsManifest.modules ?? []) {
        for (const declaration of module.declarations ?? []) {
          for (const { slot: name, kinds } of pendingSlots.get(key(module.path, declaration.name)) ?? []) {
            const index = declaration.slots?.findIndex(item => item.name === name) ?? -1;
            if (index !== -1) {
              const slot = declaration.slots[index];
              // A subclass's own hint wins over the one it inherited. The slot
              // is replaced, not changed, in case it's the parent's object.
              if (slot.inheritedFrom) {
                declaration.slots[index] = { ...slot, accepts: kinds };
              } else {
                addAccepts(slot, kinds);
              }
            } else {
              warn(`${declaration.name} has @slotAccepts for a slot it doesn't have: ${slotLabel(name)}.`);
            }
          }

          // An attribute gets the schema of the property it reflects, after
          // inheritance, so inherited attributes get it too.
          for (const attribute of declaration.attributes ?? []) {
            const member = attribute.fieldName
              ? declaration.members?.find(item => item.name === attribute.fieldName && item.kind === 'field')
              : undefined;
            if (member?.schema) {
              addSchema(attribute, member.schema);
            }
          }
        }
      }
    }
  };
}

export default contentHintsPlugin;

/**
 * Finds the class a node declares: a class declaration, or the class a mixin
 * returns.
 */
function classOf(ts, node, moduleDoc) {
  if (ts.isClassDeclaration(node)) {
    return node.name ? { name: node.name.getText(), classNode: node, docNode: node } : undefined;
  }

  if (ts.isFunctionDeclaration(node) || ts.isVariableStatement(node)) {
    const name = ts.isFunctionDeclaration(node)
      ? node.name?.getText()
      : node.declarationList.declarations[0]?.name?.getText();
    const isMixin = moduleDoc?.declarations?.some(item => item.kind === 'mixin' && item.name === name);
    const classNode = isMixin ? findClass(ts, node) : undefined;
    // The mixin's JSDoc is on the function or variable, not the class.
    return classNode ? { name, classNode, docNode: node } : undefined;
  }

  return undefined;
}

/**
 * Adds `accepts` to the slots a class's `@slotAccepts` tags name.
 *
 * @returns {{ slot: string, kinds: string[] }[]} The hints whose slot the
 *   declaration doesn't list yet, to apply after inheritance.
 */
function recordSlotHints(ts, docNode, declaration, warn) {
  const pending = [];

  for (const tag of tagsOf(ts, docNode, 'slotAccepts')) {
    const [slotName, ...words] = tag.split(/[\s,]+/).filter(Boolean);
    if (!slotName) {
      warn(`${declaration.name} has an @slotAccepts tag with no slot name. Use - for the default slot.`);
      continue;
    }

    const name = slotName === '-' ? '' : slotName;
    const unknown = words.filter(word => !KINDS.includes(word));
    const kinds = KINDS.filter(kind => words.includes(kind));
    if (unknown.length) {
      warn(`${declaration.name}'s @slotAccepts for ${slotLabel(name)} has kinds other than text and html: ${unknown.join(', ')}.`);
    }
    if (!kinds.length) {
      continue;
    }

    const slot = declaration.slots?.find(item => item.name === name);
    if (slot) {
      addAccepts(slot, kinds);
    } else {
      pending.push({ slot: name, kinds });
    }
  }

  return pending;
}

/**
 * Adds `schema` to the member a property's `@format` and `@contentMediaType`
 * tags are on.
 */
function recordMemberHints(ts, memberNode, declaration, warn) {
  if (!memberNode.name) {
    return;
  }

  const own = keywordsOf(ts, memberNode);
  const typeNode = ts.isPropertyDeclaration(memberNode) || ts.isGetAccessorDeclaration(memberNode) ? memberNode.type : undefined;
  const nested = typeNode ? typeHints(ts, typeNode, new Set()) : undefined;
  const schema = mergeSchema(nested ?? {}, own);
  if (!Object.keys(schema).length) {
    return;
  }

  const name = memberNode.name.getText();
  const isStatic = (memberNode.modifiers ?? []).some(modifier => modifier.kind === ts.SyntaxKind.StaticKeyword);
  const member = declaration.members?.find(
    item => item.name === name && item.kind === 'field' && Boolean(item.static) === isStatic
  );

  // A member the analyzer left out, such as an @internal one, stays out.
  if (!member) {
    if (!ts.isMethodDeclaration(memberNode) || !Object.keys(own).length) {
      return;
    }
    warn(`${declaration.name}.${name} is a method, so its @format and @contentMediaType were ignored.`);
    return;
  }

  addSchema(member, schema);
}

/**
 * Reads the schema keyword tags on a node into an object.
 */
function keywordsOf(ts, node) {
  const schema = {};
  for (const keyword of SCHEMA_KEYWORDS) {
    const [value] = tagsOf(ts, node, keyword);
    if (value !== undefined && value !== '') {
      schema[keyword] = value;
    }
  }
  return schema;
}

/**
 * Collects the hints on the fields of a property's type: `properties` for an
 * object type, `items` for an array. Types are followed only within the
 * property's own file, since the analyzer gives plugins no type checker.
 *
 * @param {Set<string>} seen The local types already being followed, so a type
 *   that refers to itself ends.
 * @returns {object | undefined} The hints, or undefined when there are none.
 */
function typeHints(ts, typeNode, seen) {
  if (ts.isParenthesizedTypeNode(typeNode)) {
    return typeHints(ts, typeNode.type, seen);
  }

  // `readonly T[]`.
  if (ts.isTypeOperatorNode(typeNode) && typeNode.operator === ts.SyntaxKind.ReadonlyKeyword) {
    return typeHints(ts, typeNode.type, seen);
  }

  // `T | undefined` and `T | null` describe T.
  if (ts.isUnionTypeNode(typeNode)) {
    const types = typeNode.types.filter(type => !isNullish(ts, type));
    return types.length === 1 ? typeHints(ts, types[0], seen) : undefined;
  }

  if (ts.isArrayTypeNode(typeNode)) {
    return wrap('items', typeHints(ts, typeNode.elementType, seen));
  }

  if (ts.isTypeLiteralNode(typeNode)) {
    return fieldHints(ts, typeNode.members, seen);
  }

  if (ts.isTypeReferenceNode(typeNode) && ts.isIdentifier(typeNode.typeName)) {
    const name = typeNode.typeName.text;
    if ((name === 'Array' || name === 'ReadonlyArray') && typeNode.typeArguments?.length === 1) {
      return wrap('items', typeHints(ts, typeNode.typeArguments[0], seen));
    }
    return localTypeHints(ts, name, typeNode.getSourceFile(), seen);
  }

  return undefined;
}

/**
 * Collects the hints on a type declared in a file: an interface, with the
 * fields of the local interfaces it extends, or a type alias.
 */
function localTypeHints(ts, name, sourceFile, seen) {
  if (seen.has(name)) {
    return undefined;
  }
  const declaration = sourceFile.statements.find(
    statement =>
      (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name.text === name
  );
  if (!declaration) {
    return undefined;
  }

  const inner = new Set(seen).add(name);
  if (ts.isTypeAliasDeclaration(declaration)) {
    return typeHints(ts, declaration.type, inner);
  }

  let hints = {};
  for (const clause of declaration.heritageClauses ?? []) {
    for (const base of clause.types) {
      if (ts.isIdentifier(base.expression)) {
        hints = mergeSchema(hints, localTypeHints(ts, base.expression.text, sourceFile, inner) ?? {});
      }
    }
  }
  // The interface's own fields win over the ones it extends.
  hints = mergeSchema(hints, fieldHints(ts, declaration.members, inner) ?? {});
  return Object.keys(hints).length ? hints : undefined;
}

/**
 * Collects the hints on an object type's fields, as `properties`.
 */
function fieldHints(ts, members, seen) {
  const properties = {};
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) {
      continue;
    }
    const nested = member.type ? typeHints(ts, member.type, seen) : undefined;
    const schema = mergeSchema(nested ?? {}, keywordsOf(ts, member));
    if (Object.keys(schema).length) {
      properties[member.name.text] = schema;
    }
  }
  return wrap('properties', Object.keys(properties).length ? properties : undefined);
}

function isNullish(ts, typeNode) {
  return (
    typeNode.kind === ts.SyntaxKind.UndefinedKeyword ||
    (ts.isLiteralTypeNode(typeNode) && typeNode.literal.kind === ts.SyntaxKind.NullKeyword)
  );
}

function wrap(keyword, value) {
  return value === undefined ? undefined : { [keyword]: value };
}

/**
 * Merges two schemas, nested objects included. Where both have a value, the
 * second one's wins.
 */
function mergeSchema(base, over) {
  const merged = { ...base };
  for (const [keyword, value] of Object.entries(over)) {
    merged[keyword] = isPlainObject(value) && isPlainObject(merged[keyword]) ? mergeSchema(merged[keyword], value) : value;
  }
  return merged;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads the text of each JSDoc tag with a name on a node, trimmed and with
 * its lines joined.
 */
function tagsOf(ts, node, tagName) {
  return ts
    .getJSDocTags(node)
    .filter(tag => tag.tagName.text === tagName)
    .map(tag => (ts.getTextOfJSDocComment(tag.comment) ?? '').replace(/\s+/g, ' ').trim());
}

function addAccepts(slot, kinds) {
  if (slot.accepts === undefined) {
    slot.accepts = kinds;
  }
}

function addSchema(target, schema) {
  // A copy, so an attribute doesn't share nested objects with its member.
  target.schema = mergeSchema(structuredClone(schema), target.schema ?? {});
}

function slotLabel(name) {
  return name === '' ? 'the default slot' : `the "${name}" slot`;
}

function key(path, name) {
  return `${path}\u0000${name}`;
}

function findClass(ts, node) {
  let found;
  const visit = child => {
    if (found) {
      return;
    }
    if (ts.isClassDeclaration(child) || ts.isClassExpression(child)) {
      found = child;
      return;
    }
    ts.forEachChild(child, visit);
  };
  ts.forEachChild(node, visit);
  return found;
}
