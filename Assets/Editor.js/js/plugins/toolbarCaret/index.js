/**
 * Hides the block toolbar's buttons while the caret is in the block they sit on.
 *
 * The admin themes (flowpart-wysiwyg.scss in PropertyBrokersPortal.AdminTheme
 * and PropertyBrokersWeb.AdminTheme) pack the toolbar's buttons (+, move,
 * drag, settings, format painter, text style) at the right-hand end of the
 * block's first line, over the block, because the grid columns leave no
 * margin for Editor.js's own left-hand toolbar. Editor.js opens the toolbar
 * on the block that is clicked, so clicking into a paragraph to edit it put
 * the buttons over the end of the line about to be edited.
 *
 * While the caret is in the block the toolbar is on, the buttons are hidden.
 * `visibility` keeps their space, so the popovers anchored to them do not
 * move, and lets the text under them take the clicks. They come back when the
 * caret leaves that block, or when the pointer moves to another block and
 * Editor.js moves the toolbar there. Ctrl/Cmd + "/" still opens the settings
 * menu of the block being edited, and an open toolbox or settings menu is
 * never hidden. Image, embed and other blocks without editable text never
 * hold a caret, so their buttons always show.
 *
 * Which block the toolbar is on is read from where it is: Editor.js keeps
 * that block private (Toolbar.hoveredBlock) and places the toolbar at the
 * block's first line (Toolbar.moveAndOpen), so the toolbar's middle falls
 * inside that block's box and inside no other. Layout is read only when the
 * caret moves to another block or Editor.js moves, opens or closes the
 * toolbar, never per keystroke: with the caret in a block, moving the pointer
 * over other blocks costs one read per block crossed (1-3 ms each on a
 * 38-editor article, 18 Dec 2026).
 */

export const CARET_BLOCK_CLASS = 'pb-toolbar--caret-block';

// Editor.js names (2.31): the toolbar is a direct child of `.codex-editor`,
// and carries this class while it is shown.
const TOOLBAR = ':scope > .ce-toolbar';
const TOOLBAR_OPENED = 'ce-toolbar--opened';

let attached = false;
let observer = null;
let watched = null;

/**
 * The Editor.js block holding the caret, or null when the caret is not in
 * editable text. The text must also have focus: clicking an image focuses
 * it without moving the selection, which stays in the text left behind.
 */
export function caretBlock(selection, active) {
  const node = selection && selection.rangeCount > 0 ? selection.focusNode : null;
  const element = node && node.nodeType !== 1 ? node.parentElement : node;
  const focused = Boolean(element && active && active.contains(element));

  return focused && element.isContentEditable ? element.closest('.ce-block') : null;
}

/**
 * Whether the toolbar is open on `block`.
 */
export function toolbarOnBlock(toolbar, block) {
  if (!toolbar.classList.contains(TOOLBAR_OPENED)) {
    return false;
  }

  const bar = toolbar.getBoundingClientRect();
  const box = block.getBoundingClientRect();
  const middle = (bar.top + bar.bottom) / 2;

  return middle >= box.top && middle < box.bottom;
}

function toolbarOf(block) {
  const codexEditor = block ? block.closest('.codex-editor') : null;

  return codexEditor ? codexEditor.querySelector(TOOLBAR) : null;
}

function sync() {
  if (watched) {
    const { toolbar, block } = watched;
    toolbar.classList.toggle(CARET_BLOCK_CLASS, toolbarOnBlock(toolbar, block));
  }
}

function watch(block) {
  const toolbar = toolbarOf(block);
  const previous = watched ? watched.toolbar : null;

  if (previous && previous !== toolbar) {
    previous.classList.remove(CARET_BLOCK_CLASS);
    observer.disconnect();
  }

  watched = toolbar ? { toolbar, block } : null;

  if (toolbar && toolbar !== previous) {
    observer = observer || new MutationObserver(sync);
    observer.observe(toolbar, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  sync();
}

/**
 * The page's `selectionchange` and `focusin` handler: follows the caret from
 * block to block, and out of the text when something else takes focus.
 */
export function onCaretMoved() {
  const block = caretBlock(document.getSelection(), document.activeElement);
  const current = watched ? watched.block : null;

  if (block !== current) {
    watch(block);
  }
}

/**
 * Attaches the caret watcher once per page.
 */
export function attachToolbarCaret() {
  if (attached) {
    return;
  }

  attached = true;
  document.addEventListener('selectionchange', onCaretMoved);
  document.addEventListener('focusin', onCaretMoved);
}
