import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import type { StoryReferenceOption, StoryUserRef } from './types';

export function buildStoryMentionSource(
  references: StoryReferenceOption[],
  members: StoryUserRef[]
) {
  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[@#][A-Za-z0-9._-]*/);
    if (!word) return null;
    if (word.from === word.to && !context.explicit) return null;

    const trigger = word.text[0];

    if (trigger === '#') {
      if (references.length === 0) return null;
      return {
        from: word.from,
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
        from: word.from,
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
