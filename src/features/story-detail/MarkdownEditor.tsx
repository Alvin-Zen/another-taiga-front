import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view';
import { minimalSetup } from 'codemirror';
import { Eye, Columns2, Pencil, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button, Icon } from '../../components/ui';
import {
  buildMarkdownAttachmentSyntax,
  formatByteSize,
  isImageFile,
  validateAttachmentFile,
} from './attachmentValidation';
import { createStoryAutocompleteExtension } from './markdownAutocomplete';
import { sanitizePreviewUrl } from './markdownSanitize';
import type { StoryAttachment, StoryReferenceOption, StoryUserRef } from './types';

export type MarkdownViewMode = 'edit' | 'split' | 'preview';

export interface MarkdownEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  onUploadAttachment?: (file: File) => Promise<StoryAttachment>;
  maxUploadFileSize?: number | null;
  references?: StoryReferenceOption[];
  members?: StoryUserRef[];
  placeholder?: string;
  disabled?: boolean;
  defaultViewMode?: MarkdownViewMode;
  ariaLabel?: string;
}

function detectLineSeparator(text: string): '\r\n' | '\n' {
  if (text.includes('\r\n') && !text.replace(/\r\n/g, '').includes('\n')) {
    return '\r\n';
  }
  return '\n';
}

export function MarkdownEditor({
  value,
  onChange,
  onUploadAttachment,
  maxUploadFileSize = null,
  references = [],
  members = [],
  placeholder = 'Add description in Markdown. Use # for references, @ for mentions, or paste images.',
  disabled = false,
  defaultViewMode = 'edit',
  ariaLabel = 'Story description editor',
}: MarkdownEditorProps) {
  const [viewMode, setViewMode] = useState<MarkdownViewMode>(defaultViewMode);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onUploadRef = useRef(onUploadAttachment);
  const maxSizeRef = useRef(maxUploadFileSize);
  const lastExternalValueRef = useRef(value);
  const hasLocalEditRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onUploadRef.current = onUploadAttachment;
  }, [onUploadAttachment]);

  useEffect(() => {
    maxSizeRef.current = maxUploadFileSize;
  }, [maxUploadFileSize]);

  const insertTextAtCursor = useCallback((snippet: string) => {
    const view = viewRef.current;
    if (!view) {
      onChangeRef.current(`${lastExternalValueRef.current}${snippet}`);
      return;
    }
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
      userEvent: 'input.paste',
    });
    view.focus();
  }, []);

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const uploader = onUploadRef.current;
      if (!uploader) {
        setUploadError('File uploads are unavailable here. Save the story first and try again.');
        return;
      }

      setUploadError(null);
      setIsUploading(true);

      try {
        for (const file of files) {
          const check = validateAttachmentFile(file, maxSizeRef.current);
          if (!check.ok) {
            setUploadError(check.error ?? 'Unable to upload file.');
            return;
          }
          const attachment = await uploader(file);
          const syntax = buildMarkdownAttachmentSyntax(
            attachment.name || file.name,
            attachment.url,
            isImageFile(file)
          );
          insertTextAtCursor(syntax);
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Network error';
        setUploadError(`Unable to upload attachment (${reason}). Check your connection and try again.`);
      } finally {
        setIsUploading(false);
      }
    },
    [insertTextAtCursor]
  );

  const handleFilesRef = useRef(handleFiles);
  useEffect(() => {
    handleFilesRef.current = handleFiles;
  }, [handleFiles]);

  const autocompleteExtension = useMemo(
    () => createStoryAutocompleteExtension(references, members),
    [references, members]
  );

  useEffect(() => {
    if (viewMode === 'preview') return;
    const host = editorHostRef.current;
    if (!host) return;

    const lineSeparator = detectLineSeparator(lastExternalValueRef.current);

    const state = EditorState.create({
      doc: lastExternalValueRef.current,
      extensions: [
        minimalSetup,
        markdown(),
        autocompleteExtension,
        EditorState.lineSeparator.of(lineSeparator),
        EditorState.readOnly.of(disabled),
        EditorView.editable.of(!disabled),
        EditorView.lineWrapping,
        cmPlaceholder(placeholder),
        EditorView.contentAttributes.of({
          'aria-label': ariaLabel,
          'data-testid': 'story-markdown-input',
        }),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => false,
          },
        ]),
        EditorView.domEventHandlers({
          paste(event) {
            const clipboardFiles = Array.from(event.clipboardData?.files ?? []);
            if (clipboardFiles.length === 0) return false;
            event.preventDefault();
            void handleFilesRef.current(clipboardFiles);
            return true;
          },
          drop(event) {
            const droppedFiles = Array.from(event.dataTransfer?.files ?? []);
            if (droppedFiles.length === 0) return false;
            event.preventDefault();
            void handleFilesRef.current(droppedFiles);
            return true;
          },
        }),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          // Only mutate external value on real edits, keeping untouched buffers byte-identical.
          hasLocalEditRef.current = true;
          const next = update.state.doc.toString();
          lastExternalValueRef.current = next;
          onChangeRef.current(next);
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [ariaLabel, autocompleteExtension, disabled, placeholder, viewMode]);

  // Synchronize external resets (e.g., Cancel, server rebase, switching stories)
  // without mutating an untouched raw buffer.
  useEffect(() => {
    if (value === lastExternalValueRef.current) return;
    lastExternalValueRef.current = value;
    hasLocalEditRef.current = false;

    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;

    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
    });
  }, [value]);

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    void handleFiles(selected);
  };

  return (
    <div className="sd-editor" data-view-mode={viewMode}>
      <div className="sd-editor-toolbar">
        <div className="sd-editor-tabs" role="tablist" aria-label="Description mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'edit'}
            className="sd-editor-tab"
            data-active={viewMode === 'edit' ? 'true' : 'false'}
            onClick={() => setViewMode('edit')}
          >
            <Icon icon={Pencil} size={13} textWeight={500} />
            <span>Write</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'split'}
            className="sd-editor-tab"
            data-active={viewMode === 'split' ? 'true' : 'false'}
            onClick={() => setViewMode('split')}
          >
            <Icon icon={Columns2} size={13} textWeight={500} />
            <span>Split</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'preview'}
            className="sd-editor-tab"
            data-active={viewMode === 'preview' ? 'true' : 'false'}
            onClick={() => setViewMode('preview')}
          >
            <Icon icon={Eye} size={13} textWeight={500} />
            <span>Preview</span>
          </button>
        </div>

        <div className="sd-editor-actions">
          {maxUploadFileSize !== null && maxUploadFileSize > 0 ? (
            <span className="sd-editor-hint tabular-nums">
              Max {formatByteSize(maxUploadFileSize)}
            </span>
          ) : null}
          {onUploadAttachment ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,.md,.csv,.json"
                className="sd-sr-only"
                onChange={handleFileInputChange}
                aria-label="Choose attachment file"
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled || isUploading}
                leadingIcon={<Icon icon={Upload} size={13} textWeight={500} />}
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploading ? 'Uploading…' : 'Attach'}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {uploadError ? (
        <div role="alert" className="sd-inline-error">
          {uploadError}
        </div>
      ) : null}

      <div className="sd-editor-body">
        {viewMode !== 'preview' ? (
          <div className="sd-editor-pane">
            <div ref={editorHostRef} className="sd-cm-host" />
          </div>
        ) : null}

        {viewMode !== 'edit' ? (
          <div className="sd-preview-pane scroll-contain" data-testid="story-markdown-preview">
            {value.length > 0 ? (
              <div className="sd-prose">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  urlTransform={(url, key) =>
                    sanitizePreviewUrl(url, key === 'src' ? 'image' : 'link')
                  }
                  components={{
                    a: ({ href, children }) => {
                      const safeHref = href ? sanitizePreviewUrl(href, 'link') : '';
                      if (!safeHref) {
                        return <span>{children}</span>;
                      }
                      const isExternal = /^https?:\/\//i.test(safeHref);
                      return (
                        <a
                          href={safeHref}
                          target={isExternal ? '_blank' : undefined}
                          rel={isExternal ? 'noopener noreferrer' : undefined}
                        >
                          {children}
                        </a>
                      );
                    },
                    img: ({ src, alt }) => {
                      const safeSrc = src ? sanitizePreviewUrl(src, 'image') : '';
                      if (!safeSrc) return null;
                      return (
                        <img
                          src={safeSrc}
                          alt={alt ?? ''}
                          className="media-outline sd-prose-image"
                        />
                      );
                    },
                  }}
                >
                  {value}
                </ReactMarkdown>
              </div>
            ) : (
              <p className="sd-empty-copy">
                No description yet. Switch to Write to add requirements, notes, or images.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
