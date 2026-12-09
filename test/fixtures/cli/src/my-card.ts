import { LitElement, html } from 'lit';
import { property } from 'lit/decorators.js';

/**
 * A card.
 *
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

  render() {
    return html`<slot name="header"></slot><slot></slot>`;
  }
}

customElements.define('my-card', MyCard);
