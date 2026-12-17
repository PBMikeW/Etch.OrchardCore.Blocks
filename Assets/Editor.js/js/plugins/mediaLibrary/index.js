import bootstrap from 'bootstrap';
import $ from 'jquery';

import Ui from './ui';
import { isSvgAsset } from './asset';
import './index.css';
import { IconStretch, IconPicture } from '@codexteam/icons';

const selectors = {
  mediaApp: '#mediaApp',
  mediaFieldSelectButton: '.mediaFieldSelectButton',
  modalBody: '.modal-body',
  // OrchardCore's media app pager (OrchardCore.Media/Assets/js/app/
  // MediaApp/pager.js): every page link is `<a class="page-link" href="#">`.
  pagerLink: '#mediaApp a.page-link[href="#"]',
};

let pagerGuardAttached = false;

/**
 * Keep the media library's pager from jumping the page to the top.
 *
 * OrchardCore's pager links are `href="#"` with a Vue click handler that does
 * not prevent the default, so every Next, Previous or page number also
 * followed "#": the page under the modal scrolled to its top and the modal's
 * own list stayed where it was, scrolled down at the pager. Prevent the
 * navigation (Vue's handler still runs and changes the page), then show the
 * top of the new page: the modal scrolled to its top, or outside a modal the
 * media app brought into view. Capture phase on document, once per page, so
 * it covers the media app wherever it has been moved to and whichever field's
 * modal it is in.
 */
export function attachMediaPagerGuard() {
  if (pagerGuardAttached) {
    return;
  }

  pagerGuardAttached = true;

  document.addEventListener('click', (event) => {
    const link = event.target && event.target.closest ? event.target.closest(selectors.pagerLink) : null;

    if (!link) {
      return;
    }

    event.preventDefault();

    // After Vue has rendered the new page.
    requestAnimationFrame(() => showTopOfMediaApp(link.closest(selectors.mediaApp)));
  }, true);
}

function showTopOfMediaApp(app) {
  if (!app) {
    return;
  }

  const modal = app.closest('.modal');

  if (!modal) {
    app.scrollIntoView({ block: 'start' });
    return;
  }

  // Bootstrap scrolls the .modal itself, or the body of a scrollable dialog.
  modal.scrollTop = 0;
  const body = app.closest(selectors.modalBody);

  if (body) {
    body.scrollTop = 0;
  }
}

/**
 * One pick from a caller-supplied picker (the block-editor factory's
 * `pickMedia` option) as the { mediaPath, url } a media-library selection
 * gives. A plain string is a media-library path; its URL is the tenant's
 * media route, which is what OrchardCore's media app hands back for the same
 * asset. An object that already carries both is used as it is.
 */
function toPickedMedia(item, tenantPath) {
  if (item && typeof item === 'object' && item.mediaPath) {
    return { mediaPath: item.mediaPath, url: item.url || mediaUrl(item.mediaPath, tenantPath) };
  }
  if (typeof item !== 'string' || !item.trim()) {
    return null;
  }
  const mediaPath = item.trim().replace(/^\/+/, '');
  return { mediaPath, url: mediaUrl(mediaPath, tenantPath) };
}

function mediaUrl(mediaPath, tenantPath) {
  const encoded = mediaPath.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  return `${tenantPath || ''}/media/${encoded}`;
}

export default class MediaLibraryTool {
  static get pasteConfig() {
    return {
      patterns: {
        image: /https?:\/\/\S+\.(gif|jpe?g|tiff|png)$/i,
      },
      // The object form is a sanitize config: Editor.js strips every attribute
      // of a pasted tag it is not told to keep, so the plain 'IMG' form handed
      // onPaste an <img> with no src (and no alt) at all.
      tags: [{ img: { src: true, alt: true } }],
    };
  }

  static get toolbox() {
    return {
      title: 'Image',
      icon:
        '<svg width="17" height="15" viewBox="0 0 336 276" xmlns="http://www.w3.org/2000/svg"><path d="M291 150V79c0-19-15-34-34-34H79c-19 0-34 15-34 34v42l67-44 81 72 56-29 42 30zm0 52l-43-30-56 30-81-67-66 39v23c0 19 15 34 34 34h178c17 0 31-13 34-29zM79 0h178c44 0 79 35 79 79v118c0 44-35 79-79 79H79c-44 0-79-35-79-79V79C0 35 35 0 79 0z"/></svg>',
    };
  }

  constructor({ data, config, api, block }) {
    this.api = api;
    this.config = config || {};
    // The Block API for this block: the alt input lives in the settings popover,
    // outside the editor's content area, so its MutationObserver never sees a
    // keystroke there and the change is reported by hand (dispatchChange).
    this.block = block;

        this.data = {
            // The media path is what the published site renders from:
            // ImageParser.GetMediaUrl() maps it through the media store and
            // only falls back to `url` — preview query string and all — when
            // it is missing. It has to survive a re-edit, and this constructor
            // rebuilds `this.data` from scratch, so a block opened and saved
            // again dropped the path and left the site on the fallback.
            mediaPath: data.mediaPath || '',
            url: data.url || '',
            baseUrl: data.baseUrl || data.url,
            // Plain-text alt for the <img>. Blocks saved before the field existed
            // have none, and the site then falls back to the caption's text (and
            // to alt="" without one), exactly as it always has.
            alt: typeof data.alt === 'string' ? data.alt : '',
            caption: data.caption || '',
            stretched: data.stretched !== undefined ? data.stretched : false,
            alignment: data.alignment || 'center',
            profileObject: data.profileObject !== undefined ? data.profileObject : this.profiles[3],
            profile: data.profile !== undefined ? data.profile : this.profiles[3].name,
            linkUrl: data.linkUrl || '',
            linkNewTab: data.linkNewTab || false,
        };

        // Blocks saved before the preview URL was aligned with the site still
        // hold a `?width=N` max-width URL, so refresh the preview from the base
        // URL. Guarded on the saved profile actually being one this plugin
        // offers: only then is `?width=N&height=N&rmode=min` guaranteed to be
        // what the site renders. Legacy blocks that stored the whole profile
        // object are left alone.
        const savedProfile = this.profiles.find(item => item.name === this.data.profile);

        if (savedProfile && this.data.baseUrl) {
            this.data.url = this._previewUrl(this.data.baseUrl, savedProfile);
        }

    // The Bootstrap modal the media app is moved into: named by the factory's
    // `mediaModalHost`, or the `<id>-ModalBody` the Blocks edit views render.
    this.modalBodyElement = document.getElementById(
      this.config.mediaModalHost || `${this.config.id}-ModalBody`
    );

    // Natural size of the original asset, used by the profile picker to take
    // no-op profiles out of play. Null means "not known yet" -- before the
    // preview has loaded, and after a probe that failed -- and the picker reads
    // that as: no hint line, every profile selectable.
    this.originalSize = null;

    // The asset the measurement belongs to, or is in flight for. Keyed by URL so
    // an asset is measured at most once, and so a media swap mid-probe cannot
    // land a stale size on the new image.
    this.measuredUrl = '';
    this.previewListenerAttached = false;

    this.ui = new Ui(this.api, () => {
      this._openMediaLibrary();
    }, () => {
      this._openSettings();
    }, (direction) => {
      this._deleteBlock(direction);
    });
  }

  appendCallback() {
    this._openMediaLibrary();
  }

  onPaste(event) {
    switch (event.type) {
      case 'pattern':
        const src = event.detail.data;

                this._setMedia({
                    mediaPath: src,
                    url: src,
                });

                break;
            case 'tag':
                const imgTag = event.detail.data;

                this._setMedia({
                    mediaPath: imgTag.src,
                    url: imgTag.src,
                    // A pasted <img> may already say what it shows.
                    alt: imgTag.getAttribute('alt') || '',
                });

                break;
        }
    }

    render() {
        const element = this.ui.render(this.data);

        this._watchPreviewSize();

        return element;
    }

    renderSettings() {
        // -- Alt text: what a screen reader (and a search engine) is told the
        // image shows. First in the popover, so the "No alt text" prompt on the
        // block opens straight onto it. Plain text: the site attribute-encodes it.
        const altSection = document.createElement('div');
        altSection.className = 'media-library-alt-settings';

        const altInputId = `${this.config.id || 'editorjs'}-image-alt-${Math.random().toString(36).slice(2, 8)}`;

        const altLabel = document.createElement('label');
        altLabel.className = 'media-library-link-settings__label';
        altLabel.htmlFor = altInputId;
        altLabel.textContent = 'Alt text';

        const altInput = document.createElement('input');
        altInput.id = altInputId;
        altInput.className = 'media-library-link-settings__input media-library-alt-settings__input';
        altInput.type = 'text';
        altInput.value = this.data.alt || '';
        altInput.placeholder = 'Describe what the image shows';
        altInput.addEventListener('input', (e) => {
            this.data.alt = e.target.value;
            this._refreshAltHint();
            this._dispatchChange();
        });
        // Stops the bubble-phase block and popover handlers seeing keys typed
        // here. It cannot stop Editor.js's own document listener, which runs in
        // the capture phase before this one; that one is harmless here: its
        // Backspace/Delete path removes selected blocks only when the page has
        // no selection (a focused input always gives one), and its Enter path
        // returns while the settings popover is open. Checked on Editor.js
        // 2.31.6 in Chromium and Firefox: Backspace, Delete, Enter, Space,
        // arrows, Ctrl+Z and Ctrl+A edit the field and leave the blocks alone.
        altInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
        });

        const altHelp = document.createElement('div');
        altHelp.className = 'media-library-alt-settings__help';
        altHelp.textContent = 'Not shown on the page. Without it the caption is used; leave both empty only for a purely decorative image.';

        altSection.appendChild(altLabel);
        altSection.appendChild(altInput);
        altSection.appendChild(altHelp);

        // Opened from the block's "Add alt text" prompt: put the cursor in the field.
        if (this.focusAltOnSettings) {
            this.focusAltOnSettings = false;
            setTimeout(() => altInput.focus(), 0);
        }

        // -- Link settings section (URL + new tab checkbox) --
        const linkSection = document.createElement('div');
        linkSection.className = 'media-library-link-settings';

        const linkLabel = document.createElement('label');
        linkLabel.className = 'media-library-link-settings__label';
        linkLabel.textContent = 'Link URL';

        const linkInput = document.createElement('input');
        linkInput.className = 'media-library-link-settings__input';
        linkInput.type = 'url';
        linkInput.value = this.data.linkUrl || '';
        linkInput.placeholder = 'https://...';
        linkInput.addEventListener('input', (e) => {
            this.data.linkUrl = e.target.value;
        });
        // Same as the alt field above: stops bubble-phase handlers only; Editor.js's
        // capture-phase document listener leaves keys in this field alone.
        linkInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
        });

        const newTabLabel = document.createElement('label');
        newTabLabel.className = 'media-library-link-settings__checkbox';

        const newTabCheckbox = document.createElement('input');
        newTabCheckbox.type = 'checkbox';
        newTabCheckbox.checked = this.data.linkNewTab || false;
        newTabCheckbox.addEventListener('change', (e) => {
            this.data.linkNewTab = e.target.checked;
        });

        newTabLabel.appendChild(newTabCheckbox);
        newTabLabel.appendChild(document.createTextNode('Open in new tab'));

        linkSection.appendChild(linkLabel);
        linkSection.appendChild(linkInput);
        linkSection.appendChild(newTabLabel);

        // -- Action buttons (alignment, profile, stretch) --
        const alignments = [
            {
                name: 'left',
                icon: '<svg width="17" height="10" viewBox="0 0 17 10" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="2" height="10"/><rect x="4" y="2" width="13" height="6" rx="1"/></svg>',
            },
            {
                name: 'center',
                icon: '<svg width="17" height="10" viewBox="0 0 17 10" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="2" width="4" height="6" rx="1"/><rect x="6" y="0" width="5" height="10" rx="1"/><rect x="13" y="2" width="4" height="6" rx="1"/></svg>',
            },
            {
                name: 'right',
                icon: '<svg width="17" height="10" viewBox="0 0 17 10" xmlns="http://www.w3.org/2000/svg"><rect x="15" y="0" width="2" height="10"/><rect x="0" y="2" width="13" height="6" rx="1"/></svg>',
            },
        ];

        const alignmentActions = alignments.map(align => ({
            icon: align.icon,
            label: `Align ${align.name}`,
            onActivate: () => {
                this.data.alignment = align.name;
                this.ui.applyAlignment(this.data.alignment);
            },
            closeOnActivate: true,
            isActive: this.data.alignment === align.name,
        }));

        // -- Profile picker, capped at the original asset --
        // The site and this preview both resize with rmode=min, and ImageSharp
        // never upscales, so asking for a profile larger than the original's
        // SHORT side hands back the original pixels unchanged: the profile is a
        // no-op. Those profiles are shown but disabled, with the original's size
        // spelled out above the list so the ceiling is not a mystery.
        const ceiling = this.originalSize
            ? Math.min(this.originalSize.width, this.originalSize.height)
            : 0;

        const originalSizeItems = [];

        if (this.originalSize) {
            const originalSizeHint = document.createElement('div');

            originalSizeHint.className = 'media-library-original-size';
            // An entity rather than a literal multiplication sign keeps this
            // source ASCII; both numbers come from the image element, never from
            // anything a user typed.
            originalSizeHint.innerHTML = `Original: ${this.originalSize.width} &times; ${this.originalSize.height} px`;

            originalSizeItems.push({
                type: 'html',
                element: originalSizeHint,
            });
        }

        const profileActions = this.profiles.map(profile => {
            const isTooLarge = ceiling > 0 && profile.previewSize > ceiling;

            const action = {
                icon: profile.icon,
                label: `Profile: ${profile.name}`,
                onActivate: () => this.setProfile(profile),
                closeOnActivate: true,
                // A block already saved above the ceiling still shows as
                // selected: the ceiling guides the next pick, it is not a reason
                // to rewrite what is stored.
                isActive: this.currentProfile.name === profile.name,
                // Editor.js greys the item and Popover.handleItemClick returns
                // early on it, so onActivate can never fire.
                isDisabled: isTooLarge,
            };

            if (isTooLarge) {
                // `name` lands as data-item-name, which index.css keys off to
                // give the item its pointer back so this hint can appear.
                action.name = 'profile-too-large';
                action.hint = { title: 'Larger than the original image' };
            }

            return action;
        });

        const stretchedAction = {
            icon: IconStretch,
            label: 'Stretch image',
            onActivate: () => this._toggleTune('stretched'),
            closeOnActivate: true,
            isActive: this.data.stretched === true,
        };

        return [
            {
                type: 'html',
                element: altSection,
            },
            {
                type: 'html',
                element: linkSection,
            },
            { type: 'separator' },
            ...alignmentActions,
            ...originalSizeItems,
            ...profileActions,
            stretchedAction,
        ];
    }

    save() {
        this.data.caption = this.ui.getCaption();

        const output = { ...this.data };
        const alt = typeof output.alt === 'string' ? output.alt.trim() : '';

        // Only a block that has alt text stores the key, so a block nobody gave
        // alt text saves exactly the data it did before the field existed.
        if (alt) {
            output.alt = alt;
        } else {
            delete output.alt;
        }

        return output;
    }

    /**
     * Shows or hides the block's "No alt text" prompt: a flag, never a block on
     * saving. Only an image that is there and has neither alt text nor a
     * caption gets it.
     */
    _refreshAltHint() {
        this.ui.applyAltHint(this.data);
    }

    /**
     * Tells Editor.js this block changed, so onChange saves the document to the
     * form's hidden field (and the undo history records it). Needed for edits
     * made in the settings popover, which Editor.js does not observe.
     */
    _dispatchChange() {
        if (this.block && typeof this.block.dispatchChange === 'function') {
            this.block.dispatchChange();
        }
    }

    /**
     * Opens this block's settings popover with the cursor in the alt field.
     * Used by the "Add alt text" prompt on the block.
     */
    _openSettings() {
        const toolbar = this.api.toolbar;

        if (!toolbar || typeof toolbar.toggleBlockSettings !== 'function') {
            return;
        }

        // The settings popover opens for the editor's current block, and a click
        // on this button does not make its block current: put the caret in this
        // block's caption first, which does.
        const index = this._blockIndex();

        if (index >= 0 && this.api.caret && typeof this.api.caret.setToBlock === 'function') {
            this.api.caret.setToBlock(index, 'end');
        }

        this.focusAltOnSettings = true;

        // Editor.js places that caret on a 20ms debounce; open the popover after
        // it, so the focus renderSettings gives the alt field is not taken back.
        setTimeout(() => {
            toolbar.toggleBlockSettings(true);

            // renderSettings has run (and used the flag) if the popover opened.
            // If it did not, drop the flag so a later, unrelated settings open
            // does not pull the cursor into the alt field.
            this.focusAltOnSettings = false;
        }, 50);
    }

    /**
     * This block's index in its editor, or -1 when it cannot be told.
     */
    _blockIndex() {
        return this.block && this.block.id && typeof this.api.blocks.getBlockIndex === 'function'
            ? this.api.blocks.getBlockIndex(this.block.id)
            : -1;
    }

    /**
     * Removes this block (Delete or Backspace on the selected image) and puts
     * the caret where those keys leave it in text: Backspace on the block
     * before, Delete on the one that took this one's place. The page-wide undo
     * brings the block back, as for any other change.
     */
    _deleteBlock(direction) {
        const index = this._blockIndex();

        if (index < 0) {
            return;
        }

        this.api.blocks.delete(index);

        const count = this.api.blocks.getBlocksCount();

        if (!count || !this.api.caret || typeof this.api.caret.setToBlock !== 'function') {
            return;
        }

        if (direction === 'previous' && index > 0) {
            this.api.caret.setToBlock(index - 1, 'end');
        } else {
            this.api.caret.setToBlock(Math.min(index, count - 1), 'start');
        }
    }

    /**
     * Opens the Orchard Core media library.
     */
    _openMediaLibrary() {
        if (typeof this.config.pickMedia === 'function') {
            this._pickFromCallback();
            return;
        }

        const self = this;

        attachMediaPagerGuard();

        $(selectors.mediaApp)
            .detach()
            .appendTo($(this.modalBodyElement).find(selectors.modalBody));

        $(selectors.mediaApp).show();

        // One Bootstrap instance per modal element: a new one on every open
        // stacked another set of listeners on the same element each time.
        const modal = bootstrap.Modal.getOrCreateInstance($(this.modalBodyElement)[0]);
        modal.show();

        $(this.modalBodyElement)
            .find(selectors.mediaFieldSelectButton)
            .off('click')
            .on('click', async function () {
                if (window.mediaApp.selectedMedias.length) {
                    self._setMedia(window.mediaApp.selectedMedias[0]);
                }

                window.mediaApp.selectedMedias = [];

                modal.hide();
                return true;
            });
    }

    /**
     * Hands the pick to the caller's own picker instead of moving the
     * page's #mediaApp into this editor's modal, so a page that owns the media
     * app (the course studio) stays its only owner. The picker calls `select`
     * with media-library paths; the first one becomes this block's image.
     */
    _pickFromCallback() {
        this.config.pickMedia((paths) => {
            const first = Array.isArray(paths) ? paths[0] : paths;
            const media = toPickedMedia(first, this.config.tenantPath);

            if (media) {
                this._setMedia(media);
            }
        });
    }

    /**
     * Builds the `src` used for the editor preview.
     *
     * The published site renders this block through AssetProfileUrlAsync with
     * resizeMode Min (PropertyBrokersWeb.Theme/Views/Block-Image.cshtml), and
     * every profile this plugin offers is a square NxN media profile, so the
     * site asks the media middleware for `?width=N&height=N&rmode=min`.
     * Requesting the same thing here makes the preview the same pixels the
     * visitor gets; the old `?width=N` was a max-width resize, which produced a
     * noticeably smaller image for anything that is not portrait.
     *
     * Only the query string changes. The block still stores `mediaPath` (the
     * asset), `baseUrl` (the unresized URL) and `profile` (the profile name)
     * exactly as before, so the stored data stays backward compatible with
     * blocks saved by earlier versions. Nothing on the server reads this
     * query: ImageParser renders from `mediaPath` when it is there, and the
     * view (PropertyBrokersWeb.Theme/Views/Block-Image.cshtml) drops the query
     * with Split('?')[0] before asking for the profile URL — the parser itself
     * passes `url` through untouched, so a block that lost its `mediaPath`
     * would reach the view with this preview query still attached.
     */
    _previewUrl(url, profileObject) {
        const baseUrl = (url || '').split('?')[0];
        const previewSize = profileObject ? profileObject.previewSize : undefined;

        if (!baseUrl || !previewSize) {
            return url || '';
        }

        return `${baseUrl}?width=${previewSize}&height=${previewSize}&rmode=min`;
    }

    /**
     * Starts measuring the original asset behind the preview.
     *
     * Called after every render, because the preview <img> may already be
     * complete (cached src, or a re-render with an unchanged URL) and then no
     * load event is coming.
     */
    _watchPreviewSize() {
        const image = this.ui.nodes.image;

        if (!image) {
            return;
        }

        if (!this.previewListenerAttached) {
            this.previewListenerAttached = true;

            // The <img> element is reused for the life of the block, so one
            // listener covers every later profile change or media swap. A load
            // error simply never fires it, which leaves originalSize null.
            image.addEventListener('load', () => this._measureOriginal());
        }

        if (image.complete) {
            this._measureOriginal();
        }
    }

    /**
     * Is the chosen asset a vector?
     *
     * Prefers the media path the site renders from, then falls back to the asset
     * URL the way _measureOriginal does, and looks at the extension with any
     * query string dropped. The test itself lives in ./asset so the preview
     * (ui.js), which caps an SVG at the profile width, decides it the same way.
     */
    _isSvgAsset() {
        return isSvgAsset(this.data);
    }

    /**
     * Works out the original asset's natural size.
     *
     * The preview is the cheap route: the media middleware resizes with
     * rmode=min, which lands the short side on the size we asked for and never
     * upscales, so a preview whose short side came back under that size cannot
     * have been resized -- it IS the original, measured for free. Only a preview
     * that really was downscaled costs a second request.
     */
    _measureOriginal() {
        const image = this.ui.nodes.image;
        const assetUrl = (this.data.baseUrl || this.data.url || '').split('?')[0];

        if (!image || !assetUrl || this.measuredUrl === assetUrl) {
            return;
        }

        // An SVG has no pixel ceiling to find. The theme never puts one through
        // ImageSharp: it serves the file as it is and caps it in CSS at the
        // chosen profile's width, so every profile is meaningful and lossless.
        // The natural size a browser reports for a vector comes from its
        // width/height attributes or its viewBox -- a drawing coordinate space,
        // not a pixel limit -- so measuring it would only disable profiles that
        // work. Claim the URL so the probe never runs and leave the size
        // unknown, which the picker reads as: no hint line, nothing disabled.
        if (this._isSvgAsset()) {
            this.measuredUrl = assetUrl;
            this.originalSize = null;

            return;
        }

        const naturalWidth = image.naturalWidth;
        const naturalHeight = image.naturalHeight;

        // A broken preview reports 0x0; leave the size unknown and try again on
        // the next render rather than guessing.
        if (!naturalWidth || !naturalHeight) {
            return;
        }

        const requestedSize = this.currentProfile ? this.currentProfile.previewSize : 0;

        // The 1px allowance covers rounding in the resize: min mode aims the
        // short side at the requested size, it does not always hit it exactly.
        if (!requestedSize || Math.min(naturalWidth, naturalHeight) < requestedSize - 1) {
            this.measuredUrl = assetUrl;
            this.originalSize = { width: naturalWidth, height: naturalHeight };

            return;
        }

        this._probeOriginalSize(assetUrl);
    }

    /**
     * Loads the unresized asset off-screen purely to read its natural size.
     *
     * Claims measuredUrl up front so an asset is only ever probed once, and
     * discards a result that arrives after the block moved on to other media.
     */
    _probeOriginalSize(assetUrl) {
        this.measuredUrl = assetUrl;
        this.originalSize = null;

        const probe = new Image();

        probe.addEventListener('load', () => {
            if (this.measuredUrl !== assetUrl) {
                return;
            }

            this.originalSize = {
                width: probe.naturalWidth,
                height: probe.naturalHeight,
            };
        });

        // A failed probe leaves originalSize null, which the picker reads as
        // "unknown": no hint line, every profile selectable.
        probe.addEventListener('error', () => {
            if (this.measuredUrl !== assetUrl) {
                return;
            }

            this.originalSize = null;
        });

        probe.src = assetUrl;
    }

    /**
     * Updates block with selected media item.
     */
    _setMedia(media) {
        const url = this._previewUrl(media.url, this.data.profileObject);

        this.data = {
            caption: '',
            // Alt text describes an image, so a different image starts without
            // one (as it starts without a caption) unless it brings its own.
            alt: media.alt || '',
            mediaPath: media.mediaPath,
            url: url,
            baseUrl: media.url,
            alignment: this.data.alignment || 'center',
            profileObject: this.data.profileObject,
            profile: this.data.profileObject.name,
            linkUrl: this.data.linkUrl || '',
            linkNewTab: this.data.linkNewTab || false,
        };

        // Different asset, so the measured size no longer describes it.
        this.originalSize = null;
        this.measuredUrl = '';

        this.ui.render(this.data);
        this._watchPreviewSize();
    }

    /**
     * Manually saves editor state to the hidden field.
     * Needed because custom HTML settings inputs are outside the editor
     * content area, so EditorJS's MutationObserver doesn't detect changes.
     */
    _persistToHiddenField() {
        const instance = window.__editorJSInstances?.[this.config.id];
        if (instance?.editor) {
            instance.editor.save().then((outputData) => {
                const hiddenField = document.getElementById(instance.hiddenFieldId);
                if (hiddenField) {
                    hiddenField.value = JSON.stringify(outputData);
                }
            });
        }
    }

    _toggleTune(tune) {
        this.data[tune] = !this.data[tune];

        if (tune === 'stretched') {
            const blockId = this.api.blocks.getCurrentBlockIndex();

            // The only change to the SVG width cap's inputs that does not go
            // through Ui.render, and the cap hangs off exactly this flag: the
            // site drops the cap for a stretched SVG and puts it back when the
            // stretch comes off.
            this.ui.applySizeCap(this.data);

            setTimeout(() => {
                this.api.blocks.stretchBlock(blockId, this.data[tune]);
            }, 0);
        }
    }

    get currentProfile() {
        // Blocks saved by an earlier version of this plugin stored the whole
        // profile object under `profile` instead of just its name.
        const profileName = this.data.profile && typeof this.data.profile === 'object'
            ? this.data.profile.name
            : this.data.profile;

        let profile = this.profiles.find(item => item.name === profileName);

        if (!profile) {
            profile = this.profiles[3];
        }

        return profile;
    }

    setProfile(profileObject) {
        const currentUrl = this.data.baseUrl !== undefined ? this.data.baseUrl : this.data.url;
        const url = this._previewUrl(currentUrl, profileObject);

        this.data = {
            ...this.data,
            url: url,
            profile: profileObject.name,
            profileObject: profileObject,
        };

        this.ui.render(this.data);

        // Same asset, so a size already measured stands; this only picks up a
        // measurement that could not be taken from the previous preview.
        this._watchPreviewSize();
    }

    get profiles() {
        return [
            { name: '50x50', icon: IconPicture, previewSize: 50 },
            { name: '75x75', icon: IconPicture, previewSize: 75 },
            { name: '100x100', icon: IconPicture, previewSize: 100 },
            { name: '160x160', icon: IconPicture, previewSize: 160 },
            { name: '240x240', icon: IconPicture, previewSize: 240 },
            { name: '480x480', icon: IconPicture, previewSize: 480 },
            { name: '1024x1024', icon: IconPicture, previewSize: 1024 },
        ];
    }
}
