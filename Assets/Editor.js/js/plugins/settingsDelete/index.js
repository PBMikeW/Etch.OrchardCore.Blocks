/**
 * One-click Delete in the block settings menu.
 *
 * Editor.js's own Delete tune asks twice: the first click only turns the item
 * into "Click to delete", and the block goes on the second. It also sits last,
 * after every tool setting and tune, so on an image block (alt text, link,
 * three alignments, seven sizes, stretch, alignment, anchor, padding) it was
 * below the fold of a 640px menu: scroll, click, click again. The page-wide
 * undo (plugins/crossWidgetUndo, Ctrl+Z and the Undo button) brings a deleted
 * block back, so the confirmation guards nothing the editor cannot already
 * undo.
 *
 * Here the first click deletes. CSS (../../../css/index.scss) keeps the item
 * at the edge of the menu nearest the gear button, so it needs no scrolling
 * either; that is CSS because Editor.js measures a clone of the popover
 * appended to document.body to place it, and the rule does not alter its
 * height.
 *
 * Editor.js handles the item's click in a bubble-phase listener on the
 * popover. Ours is capture phase on document, so it runs first, deletes the
 * block the menu belongs to and stops the event before Editor.js can start
 * its confirmation. Enter on the item (the menu's own keyboard navigation) is
 * taken the same way: Editor.js's keyboard listener is registered when the
 * menu opens, after this one, which is registered once per page.
 *
 * The block deleted is the editor's current block, which is the one the menu
 * was opened for: that is what Editor.js's own tune deletes (DeleteTune calls
 * `api.blocks.delete()` with no index).
 */

// Editor.js names (2.31): the built-in tune's item name, the settings
// popover's place in the toolbar, and the keyboard-focus class of an item.
const DELETE_ITEM = '.ce-popover-item[data-item-name="delete"]';
const SETTINGS_POPOVER = '.ce-settings > .ce-popover';
const FOCUSED = 'ce-popover-item--focused';
const OPENED = 'ce-popover--opened';

let attached = false;

/**
 * The Editor.js instance whose settings menu holds `item`, from the page
 * registry the factory keeps (window.__editorJSInstances, keyed by holder id).
 * The holder is the `.codex-editor` element's parent.
 */
export function editorForItem(item) {
  const codexEditor = item && item.closest ? item.closest('.codex-editor') : null;
  const holder = codexEditor ? codexEditor.parentElement : null;
  const registry = window.__editorJSInstances;
  const entry = holder && holder.id && registry ? registry[holder.id] : null;

  return entry && entry.editor ? entry.editor : null;
}

/**
 * The Delete item an event is aimed at, if any: the item clicked, or for
 * Enter the item the menu's keyboard navigation has focused.
 */
export function deleteItemFor(event) {
  const target = event.target;

  if (!target || !target.closest) {
    return null;
  }

  if (event.type === 'click') {
    const item = target.closest(DELETE_ITEM);

    return item && item.closest(SETTINGS_POPOVER) ? item : null;
  }

  if (event.type === 'keydown' && event.key === 'Enter') {
    return focusedDeleteItem(event);
  }

  return null;
}

/**
 * For Enter: the Delete item, if the open menu's keyboard navigation has
 * focused it. The keys come from the block's text (the menu moves a class,
 * not the focus), so Enter in one of the menu's own fields, such as the alt
 * text, or while an IME is composing, is left alone.
 */
function focusedDeleteItem(event) {
  const target = event.target;

  if (event.isComposing || target.closest('.ce-popover')) {
    return null;
  }

  const codexEditor = target.closest('.codex-editor');
  const popover = codexEditor ? codexEditor.querySelector(SETTINGS_POPOVER) : null;
  const item = popover && popover.classList.contains(OPENED) ? popover.querySelector(DELETE_ITEM) : null;

  return item && item.classList.contains(FOCUSED) ? item : null;
}

/**
 * Delete the current block of the editor `item` belongs to and close its
 * toolbar, as Editor.js's tune does on its second click. Returns false, and
 * leaves the event to Editor.js, when there is no editor or no current block.
 */
export function deleteFromItem(item) {
  const editor = editorForItem(item);

  if (!editor || !editor.blocks || typeof editor.blocks.getCurrentBlockIndex !== 'function') {
    return false;
  }

  const index = editor.blocks.getCurrentBlockIndex();

  if (index < 0) {
    return false;
  }

  editor.blocks.delete(index);

  if (editor.toolbar && typeof editor.toolbar.close === 'function') {
    editor.toolbar.close();
  }

  return true;
}

function onDeleteIntent(event) {
  const item = deleteItemFor(event);

  if (!item || !deleteFromItem(item)) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

/**
 * Register once per page. Safe to call from every editor instance.
 */
export function attachSettingsDelete() {
  if (attached) {
    return;
  }

  attached = true;
  document.addEventListener('click', onDeleteIntent, true);
  document.addEventListener('keydown', onDeleteIntent, true);
}
