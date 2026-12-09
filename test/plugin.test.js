import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, declaration, member } from './helpers.js';

const slot = (declaration, name) => declaration.slots?.find(item => item.name === name);
const attribute = (declaration, name) => declaration.attributes?.find(item => item.name === name);

/** Analyzes with the plugin, collecting its warnings instead of printing them. */
function analyzeWithWarnings(files, flags = {}) {
  const warnings = [];
  const manifest = analyze(files, { warn: message => warnings.push(message) }, flags);
  return { manifest, warnings };
}

const litElement = (classDoc, body = '') => `
import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';

/**
${classDoc}
 */
export class MyElement extends LitElement {
${body}
}

customElements.define('my-element', MyElement);
`;

test('the analyzer alone records no hints', () => {
  const manifest = analyze(
    litElement(' * @slot - The label.\n * @slotAccepts - text', '  /** @format date */\n  @property() date = "";'),
    {},
    { lit: true, plugin: false }
  );
  const el = declaration(manifest, 'MyElement');
  assert.equal(slot(el, '').accepts, undefined);
  assert.equal(member(el, 'date').schema, undefined);
});

test('@slotAccepts adds accepts to the default slot and to named slots', () => {
  const { manifest, warnings } = analyzeWithWarnings(
    litElement(` * @slot - The body.
 * @slot header - The heading.
 * @slot footer - The footer.
 * @slotAccepts - text html
 * @slotAccepts header text`),
    { lit: true }
  );
  const el = declaration(manifest, 'MyElement');
  assert.deepEqual(slot(el, '').accepts, ['text', 'html']);
  assert.deepEqual(slot(el, 'header').accepts, ['text']);
  assert.equal(slot(el, 'footer').accepts, undefined);
  assert.deepEqual(warnings, []);
});

test('kinds are recorded as text, then html, whatever their order and separators', () => {
  const { manifest } = analyzeWithWarnings(
    litElement(` * @slot - The body.
 * @slotAccepts - html, text`)
  );
  assert.deepEqual(slot(declaration(manifest, 'MyElement'), '').accepts, ['text', 'html']);
});

test('an unknown kind is ignored with a warning, and a tag with no known kind adds nothing', () => {
  const { manifest, warnings } = analyzeWithWarnings(
    litElement(` * @slot - The body.
 * @slot icon - An icon.
 * @slotAccepts - text markdown
 * @slotAccepts icon svg`)
  );
  const el = declaration(manifest, 'MyElement');
  assert.deepEqual(slot(el, '').accepts, ['text']);
  assert.equal(slot(el, 'icon').accepts, undefined);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /the default slot has kinds other than text and html: markdown/);
  assert.match(warnings[1], /the "icon" slot has kinds other than text and html: svg/);
});

test('a tag without a slot name, or for a slot the class lacks, warns', () => {
  const { manifest, warnings } = analyzeWithWarnings(
    litElement(` * @slot - The body.
 * @slotAccepts
 * @slotAccepts missing text`)
  );
  assert.equal(slot(declaration(manifest, 'MyElement'), '').accepts, undefined);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /no slot name/);
  assert.match(warnings[1], /a slot it doesn't have: the "missing" slot/);
});

test('@format and @contentMediaType add schema to the member and its attribute', () => {
  const { manifest } = analyzeWithWarnings(
    litElement(
      ' * An element.',
      `  /**
   * The image's URL.
   * @format uri-reference
   * @contentMediaType image/*
   */
  @property({ attribute: 'image-src' }) imageSrc = '';

  /** @format date */
  @property() date?: Date;

  /** No hints. */
  @property() label = '';`
    ),
    { lit: true }
  );
  const el = declaration(manifest, 'MyElement');
  const image = { format: 'uri-reference', contentMediaType: 'image/*' };
  assert.deepEqual(member(el, 'imageSrc').schema, image);
  assert.deepEqual(attribute(el, 'image-src').schema, image);
  assert.deepEqual(member(el, 'date').schema, { format: 'date' });
  assert.deepEqual(attribute(el, 'date').schema, { format: 'date' });
  assert.equal(member(el, 'label').schema, undefined);
  assert.equal(attribute(el, 'label').schema, undefined);
});

test('the member description leaves the tags out', () => {
  const { manifest } = analyzeWithWarnings(
    litElement(' * An element.', `  /**\n   * The image's URL.\n   * @format uri-reference\n   */\n  @property() src = '';`),
    { lit: true }
  );
  assert.equal(member(declaration(manifest, 'MyElement'), 'src').description, "The image's URL.");
});

test('a property with no attribute gets schema on the member only', () => {
  const { manifest } = analyzeWithWarnings(
    litElement(' * An element.', '  /** @format date */\n  @property({ attribute: false }) date?: Date;'),
    { lit: true }
  );
  const el = declaration(manifest, 'MyElement');
  assert.deepEqual(member(el, 'date').schema, { format: 'date' });
  assert.equal(el.attributes, undefined);
});

test('an empty tag adds nothing, and a method is ignored with a warning', () => {
  const { manifest, warnings } = analyzeWithWarnings(
    litElement(
      ' * An element.',
      `  /** @format */
  @property() empty = '';

  /** @format date */
  format() {}`
    ),
    { lit: true }
  );
  const el = declaration(manifest, 'MyElement');
  assert.equal(member(el, 'empty').schema, undefined);
  assert.equal(member(el, 'format', 'method').schema, undefined);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /MyElement\.format is a method/);
});

test('fields the manifest already has are kept', () => {
  const existing = {
    name: 'existing',
    analyzePhase({ ts, node, moduleDoc }) {
      if (ts.isClassDeclaration(node)) {
        const el = moduleDoc.declarations.find(item => item.name === 'MyElement');
        el.slots.find(item => item.name === '').accepts = ['html'];
        el.members.find(item => item.name === 'date').schema = { format: 'date-time' };
      }
    }
  };
  const source = litElement(
    ` * @slot - The body.
 * @slotAccepts - text`,
    `  /**
   * @format date
   * @contentMediaType text/plain
   */
  @property() date = '';`
  );
  const manifest = analyze(source, { warn: () => {} }, { lit: true, before: [existing] });
  const el = declaration(manifest, 'MyElement');
  assert.deepEqual(slot(el, '').accepts, ['html']);
  assert.deepEqual(member(el, 'date').schema, { format: 'date-time', contentMediaType: 'text/plain' });
});

test('works without --litelement, on a plain class field', () => {
  const { manifest } = analyzeWithWarnings(`
/**
 * @slot - The label.
 * @slotAccepts - text
 */
export class MyElement extends HTMLElement {
  /** @format email */
  email = '';
}

customElements.define('my-element', MyElement);
`);
  const el = declaration(manifest, 'MyElement');
  assert.deepEqual(slot(el, '').accepts, ['text']);
  assert.deepEqual(member(el, 'email').schema, { format: 'email' });
});

test('hints are inherited, and a subclass can replace an inherited slot hint', () => {
  const { manifest, warnings } = analyzeWithWarnings(
    {
      'src/base.ts': litElement(
        ` * @slot - The label.
 * @slot icon - An icon.
 * @slotAccepts - text
 * @slotAccepts icon html`,
        '  /** @format date */\n  @property() date = "";'
      ),
      'src/sub.ts': `
import { MyElement } from './base.js';

/**
 * @slotAccepts icon text
 */
export class MySub extends MyElement {}

customElements.define('my-sub', MySub);
`
    },
    { lit: true }
  );
  const base = declaration(manifest, 'MyElement', 'src/base.ts');
  const sub = declaration(manifest, 'MySub', 'src/sub.ts');
  assert.deepEqual(slot(sub, '').accepts, ['text']);
  assert.deepEqual(slot(sub, 'icon').accepts, ['text']);
  assert.deepEqual(slot(base, 'icon').accepts, ['html']);
  assert.deepEqual(member(sub, 'date').schema, { format: 'date' });
  assert.deepEqual(attribute(sub, 'date').schema, { format: 'date' });
  assert.deepEqual(warnings, []);
});

test("adds schema to a mixin's members", () => {
  const { manifest } = analyzeWithWarnings(`
export const Dated = (superClass) =>
  class extends superClass {
    /** @format date */
    date = '';
  };
`);
  assert.deepEqual(member(declaration(manifest, 'Dated'), 'date').schema, { format: 'date' });
});
