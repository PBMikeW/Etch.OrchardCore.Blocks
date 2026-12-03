import Header from '@editorjs/header';

/**
 * The stock header tool with line breaks allowed.
 *
 * @editorjs/header declares its sanitize rules as `{ level: false, text: {} }`,
 * so `<br>` (which the paragraph tool allows) is stripped from a header every
 * time editor.save() runs, i.e. on every form submit. Editor.js merges the
 * rules of every enabled inline tool (bold, italic, links, colour, font size…)
 * into each field's rule when `inlineToolbar` is on, so adding `br` here only
 * adds line breaks: the inline formatting headers keep is unchanged.
 */
export default class HeaderWithBreaks extends Header {
  static get sanitize() {
    return {
      level: false,
      text: {
        br: true,
      },
    };
  }
}
