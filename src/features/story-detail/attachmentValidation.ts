export interface AttachmentValidationResult {
  ok: boolean;
  error?: string;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateAttachmentFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  maxUploadFileSize?: number | null
): AttachmentValidationResult {
  if (file.size === 0) {
    return {
      ok: false,
      error: `Unable to upload "${file.name}" because the file is empty. Choose a non-empty file and try again.`,
    };
  }

  if (
    typeof maxUploadFileSize === 'number' &&
    maxUploadFileSize > 0 &&
    file.size > maxUploadFileSize
  ) {
    return {
      ok: false,
      error: `"${file.name}" (${formatByteSize(file.size)}) exceeds the ${formatByteSize(maxUploadFileSize)} upload limit. Compress or resize the file and try again.`,
    };
  }

  return { ok: true };
}

export function isImageFile(file: Pick<File, 'name' | 'type'>): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(file.name);
}

export function sanitizeAltText(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  return withoutExt.replace(/[[\]]/g, '').trim() || 'attachment';
}

export function buildMarkdownAttachmentSyntax(
  name: string,
  url: string,
  isImage: boolean
): string {
  const safeName = sanitizeAltText(name);
  const safeUrl = url.replace(/[()]/g, (ch) => encodeURIComponent(ch));
  return isImage ? `![${safeName}](${safeUrl})` : `[${safeName}](${safeUrl})`;
}
