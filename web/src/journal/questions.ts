/**
 * The questions a reading ended on (WP-69).
 *
 * The Counsel's last section is an H2 headed "Worth asking yourself" with two
 * or three questions under it. The reader wanted to answer them, so the screen
 * has to be able to offer each one on its own — which means pulling them back
 * out of the markdown the model wrote.
 *
 * ## This is not a markdown parser, and must not become one
 *
 * The same rule `plain.ts` sits under. It looks for one named heading and
 * reads the lines under it. `reader/markdown.tsx` renders markdown everywhere
 * there is room, and nothing here should ever grow to compete with it.
 *
 * ## Why it reads the heading by name
 *
 * The prompt in `api/tutor.ts` writes that heading in those words, and both
 * Unpack and the Counsel use it. A model that words it differently gives no
 * questions and costs the reader nothing: the "Say more" door is still there.
 */

/** The heading the questions sit under, as both prompts write it. */
const HEADING = 'worth asking yourself'

/** A reading with more than this many questions is a model that ran away. */
const LIMIT = 6

/**
 * Every question under "Worth asking yourself", in the order the model wrote
 * them.
 *
 * A line counts when it ends in a question mark. That is a deliberately plain
 * test: it takes the list items the prompt asks for, it takes a bare line the
 * model wrote instead, and it leaves out a sentence of lead-in that is not a
 * question at all.
 */
export function questionsIn(text: string): string[] {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => headingNamed(line) === HEADING)
  if (start === -1) return []

  const found: string[] = []
  for (const line of lines.slice(start + 1)) {
    // Another heading ends the section. The questions are the last block the
    // prompt asks for, but a model that adds one after must not leak into it.
    if (headingNamed(line) !== undefined) break
    const asked = question(line)
    if (asked) found.push(asked)
    if (found.length >= LIMIT) break
  }
  return found
}

/** The words of a heading line, folded for comparison, or undefined. */
function headingNamed(line: string): string | undefined {
  const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(line)
  return heading?.[1]?.trim().replace(/[:?.]+$/, '').toLowerCase()
}

/** One question, with its bullet or number taken off. Undefined if not one. */
function question(line: string): string | undefined {
  const bare = line
    .trim()
    // A dash, a star, or "1." — whichever the model reached for.
    .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
    // Bold or italic marks around the whole line, which some models add.
    .replace(/^\*{1,2}(.+?)\*{1,2}$/, '$1')
    .trim()
  return bare.endsWith('?') ? bare : undefined
}
