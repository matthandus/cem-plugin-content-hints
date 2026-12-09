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

  const schema = {};
  for (const keyword of SCHEMA_KEYWORDS) {
    const [value] = tagsOf(ts, memberNode, keyword);
    if (value !== undefined && value !== '') {
      schema[keyword] = value;
    }
  }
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
    if (!ts.isMethodDeclaration(memberNode)) {
      return;
    }
    warn(`${declaration.name}.${name} is a method, so its @format and @contentMediaType were ignored.`);
    return;
  }

  addSchema(member, schema);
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
  target.schema = { ...schema, ...(target.schema ?? {}) };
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
