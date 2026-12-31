import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import type { StoryReferenceOption, StoryUserRef } from './types';

export function buildStoryMentionSource(
  references: StoryReferenceOption[],
  members: StoryUserRef[]
) {
  return (context: CompletionContext): CompletionResult | null => {
    // Require start-of-line or leading whitespace to avoid triggering on emails (a@b.com)
    // or URL fragments (https://example.com#sec).
    const match = context.matchBefore(/(?:^|\s)[@#][A-Za-z0-9._-]*/);
    if (!match) return null;

    const triggerOffset = match.text.search(/[@#]/);
    if (triggerOffset < 0) return null;
    const from = match.from + triggerOffset;
    const tokenText = match.text.slice(triggerOffset);
    if (tokenText.length === 0 && !context.explicit) return null;

    const trigger = tokenText[0];

    if (trigger === '#') {
      if (references.length === 0) return null;
      return {
        from,
        options: references.map((item) => ({
          label: `#${item.ref}`,
          detail: item.subject,
          apply: `#${item.ref}`,
          type: 'constant',
        })),
      };
    }

    if (trigger === '@') {
      if (members.length === 0) return null;
      return {
        from,
        options: members.map((member) => ({
          label: `@${member.username}`,
          detail: member.fullName,
          apply: `@${member.username}`,
          type: 'variable',
        })),
      };
    }

    return null;
  };
}

export function createStoryAutocompleteExtension(
  references: StoryReferenceOption[],
  members: StoryUserRef[]
): Extension {
  return autocompletion({
    override: [buildStoryMentionSource(references, members)],
    activateOnTyping: true,
    closeOnBlur: true,
  });
}
