/**
 * The hard half of PDF parsing, kept pure so it can be tested without pdf.js.
 *
 * A PDF does not contain paragraphs. It contains glyphs, each stamped at an
 * (x, y) coordinate, and nothing else. "This is a heading", "this line
 * continues the previous one", "this is a running footer" — none of that is
 * recorded anywhere. It has to be inferred from geometry, which is why this is
 * the lossiest parser we have and the only one with real heuristics in it.
 *
 * Everything here works on plain numbers, so every rule below is unit-testable
 * against synthetic input rather than a binary fixture.
 *
 * Known limits, honestly stated: heavily designed pages (marginalia, pull
 * quotes, tables, figure captions woven into text) will still come out imperfect.
 * The goal is a book that reads correctly top to bottom, not a facsimile.
 */

import type { Block, RawLink } from './assemble.ts'

/** One text fragment as pdf.js reports it. Origin is bottom-left. */
export interface PdfTextItem {
  str: string
  x: number
  y: number
  width: number
  /** Glyph height, which we use as the font size. */
  height: number
}

export interface PdfPage {
  width: number
  height: number
  items: PdfTextItem[]
}

/** A reconstructed line of text, with the geometry needed to group it. */
/** Where one run of glyphs landed: its characters, and its strip of page. */
interface Span {
  start: number
  end: number
  x0: number
  x1: number
}

interface Line {
  text: string
  /** One per fragment pdf.js reported, in reading order. */
  spans: Span[]
  x: number
  y: number
  /** Right-hand edge, used to tell a wrapped line from a paragraph's last line. */
  right: number
  /**
   * The right-hand edge of the *column* this line sits in — how far a full line
   * of this text reaches. A line that stops well short of it ended a paragraph
   * rather than wrapping.
   *
   * Stamped per column group, which is what makes the short-line test safe on a
   * two-column page: the left column's measure is its own, not the spread's.
   */
  measure: number
  /** The left edge of the same column. With `measure`, it gives the margins. */
  columnLeft: number
  /** The widest hole inside the line. See `ROW_GAP`. */
  gap: number
  /** Set when the line is display type hanging outside the text column. */
  marginal?: boolean
  fontSize: number
  page: number
}

// --- Tunables ---------------------------------------------------------------
// Expressed as multiples of font size so they hold at any zoom or page size.

/** Items whose baselines differ by less than this are on the same line. */
const LINE_TOLERANCE = 0.5
/** A vertical gap wider than this (times line height) starts a new paragraph. */
const PARAGRAPH_GAP = 1.6
/** An indent wider than this (times font size) starts a new paragraph. */
const INDENT = 0.8
/** A line ending this far short of the column edge is a paragraph's last line. */
const SHORT_LINE = 0.85
/**
 * A hole this wide inside a line, in multiples of its type size, makes it a row
 * rather than a sentence.
 *
 * A contents entry is a title, a stretch of nothing, and a page number. Set a
 * column of them and every line reaches the same right-hand edge, so the
 * short-line test — which asks whether a line stopped early — never fires, and
 * the whole contents page reflows into one paragraph: "1 Introduction 3 2
 * Trading Stories 11 3 The Trading Industry 32 …".
 *
 * The hole is what gives it away. Justification stretches the spaces in a line
 * of prose by a fraction of their width; it never leaves a gap several words
 * wide in the middle. A line with one of those is a row of a table, and a row
 * ends where it ends.
 */
const ROW_GAP = 4
/** Font this much larger than body text is a heading. */
const HEADING_RATIO = 1.15

/**
 * A centred line is a heading the size test cannot see.
 *
 * Plenty of books set a section title in the body face and centre it instead —
 * the *Phenomenology*'s part titles do exactly that. Size says nothing about
 * those lines; their position says everything.
 *
 * Two conditions, and both are needed. The line must stand clear of the
 * column's left edge, which rules out ordinary prose and a first-line indent.
 * And its two margins must be near enough equal, which rules out a block quote
 * — indented on the left, and running to the measure on the right.
 */
const CENTRED_INSET = 1.5
const CENTRED_SLACK = 2
/**
 * Headings may wrap — real titles routinely run to two lines — but not
 * further, and not for long. Length is the better discriminator against the
 * thing we're guarding against, which is a large-set pull quote: titles are
 * short, pull quotes are sentences.
 *
 * A title hanging in a margin is exempt, and has to be. The margin is a few
 * words wide, so the title is set one word to a line — "Bubbles, / Crashes, /
 * and / Circuit / Breakers" is five lines of a thirty-eight character title.
 * There the line count measures the width of the margin and nothing else.
 */
const MAX_HEADING_LINES = 2
const MAX_HEADING_CHARS = 120
/**
 * A line that opens a list item, however large it was set.
 *
 * The bullet glyphs, and the lowercase "o" that a word processor writes for a
 * second-level bullet. Deliberately not numbers or letters: "1." and "a)" open
 * plenty of real chapter titles.
 */
const LIST_MARKER = /^(?:[•◦▪‣·∙*]|o)\s/
/**
 * Which rung of a list a line stands on, by the mark it opens with.
 *
 * A word processor writes a filled bullet for the first level, a lowercase "o"
 * for the second and a filled square for the third, and it writes them as plain
 * characters in the text. The PDF keeps the characters and loses the list, so
 * the characters are all there is to read the list back from. Unknown marks
 * count as the first level, which is the one that costs least if it is wrong.
 */
const BULLET_LEVELS: ReadonlyArray<RegExp> = [/^[•·∙*]\s/, /^(?:o|◦)\s/, /^[▪‣]\s/]
/** Past this length, a trailing full stop means a sentence rather than a title. */
const HEADING_SENTENCE_CHARS = 40
/**
 * A heading is made of words. Scanner leavings are not.
 *
 * A scanned book carries an OCR text layer, and that layer reads the rules,
 * borders and decorations on the page as well as the prose. What comes back is
 * debris — `I>`, `,_, .`, `.8 - L.,`, `. . . 0 =` — set at whatever size the
 * scanner guessed, which is often large. Judged on size alone every one of
 * those becomes a title, and the contents list fills with lines that say
 * nothing.
 *
 * Two tests on the characters themselves. Most of a heading is letters and
 * digits, not punctuation. And a heading of one or two characters is a chapter
 * number and nothing else: a book opens a chapter on a bare "1" or "II", never
 * on a lone "P" or on a letter with a bracket stuck to it.
 */
const HEADING_WORD_SHARE = 0.6
const SHORT_HEADING = /^(?:\p{N}+|[IVXivx]{1,2})\.?$/u
const SHORT_HEADING_CHARS = 3
/**
 * A heading says a word, or it says a number. "P - p" says neither.
 *
 * The share test above counts characters, and it passes anything two thirds of
 * which happen to be letters or digits. "P - p" is two letters and a dash, so
 * it passed — and a heading divides the book, so that one scanner mark opened
 * a section of its own. Everything from there to the next real heading went
 * into it: three hundred paragraphs of the scanner's reading of a table, sat
 * in the contents list between chapter 3 and chapter 4, looking like somewhere
 * to go.
 *
 * So a heading must carry a run of letters long enough to be a word, or be a
 * bare number — a chapter opener sets "1" or "II" and nothing else.
 */
const HEADING_HAS_WORD = /\p{L}{3,}/u
const HEADING_IS_NUMBER = /^(?:\p{N}+|[IVXLCDMivxlcdm]+)[.:]?$/u
/**
 * A lone roman numeral is a letter until the book shows it is a number.
 *
 * Books do number their chapters I, II, III, and a bare "I" standing over a
 * chapter is a real heading in those. But "I" is also the commonest thing a
 * scanner reads off a vertical rule, and one of them had opened a section in
 * the middle of chapter 7 and taken the rest of the chapter into it.
 *
 * The book itself settles it. A numbering scheme comes in a series: a book
 * that numbers this way has them all the way down. One on its own is a mark on
 * the page. Digits are exempt — "4" over a chapter opener needs no corroboration.
 */
const ROMAN_ALONE = /^[IVXLCDMivxlcdm]+[.:]?$/u
const ROMAN_SERIES = 3
/** A running header/footer must repeat on at least this share of pages. */
const REPEAT_SHARE = 0.5
/** …and on at least this many pages, so a 2-page document can't trigger it. */
const REPEAT_MINIMUM = 3
/** Fraction of page height at top and bottom where furniture lives. */
const MARGIN_BAND = 0.12

// --- Lines ------------------------------------------------------------------

/**
 * Join fragments into a line. pdf.js splits text at every styling or kerning
 * change, so "however" can arrive as "how" + "ever" — but a genuine word gap
 * shows up as horizontal distance, which is what we test.
 */
function joinItems(items: PdfTextItem[]): { text: string; spans: Span[]; gap: number } {
  const spans: Span[] = []
  let text = ''
  let previousRight: number | null = null
  let widest = 0

  for (const item of items) {
    if (!item.str) continue
    const piece = item.str.replace(/\s+/g, ' ')
    if (previousRight !== null) {
      const gap = item.x - previousRight
      widest = Math.max(widest, gap)
      const needsSpace = gap > item.height * 0.2 && !/\s$/.test(text) && !/^\s/.test(piece)
      if (needsSpace) text += ' '
    }
    const start = text.length
    text += piece
    // Where this fragment's characters ended up, and the strip of page they
    // were printed on. A link annotation is a rectangle and nothing else, so
    // this is the only way to say which words it covers.
    spans.push({ start, end: text.length, x0: item.x, x1: item.x + item.width })
    previousRight = item.x + item.width
  }

  const lead = text.length - text.trimStart().length
  if (lead > 0) {
    for (const span of spans) {
      span.start = Math.max(0, span.start - lead)
      span.end = Math.max(0, span.end - lead)
    }
  }

  return { text: text.trim(), spans, gap: widest }
}

/**
 * The size most of a line's characters are set in.
 *
 * The largest fragment used to win, which was wrong in a way that showed. A
 * line carries more than its prose: a list bullet in a symbol font, a drop cap,
 * a superscript marker, a stray run left behind by a word processor. Any one of
 * those, reported a shade taller, re-sized the whole line — and the heading
 * test downstream then read a line of body text as a title, mid-sentence.
 *
 * Weighting by character count puts the prose back in charge: the bullet is one
 * character and the sentence is seventy. Ties go to the larger size, which is
 * what a line of genuinely mixed sizes should be judged on.
 */
function dominantSize(items: PdfTextItem[]): number {
  const weights = new Map<number, number>()
  for (const item of items) {
    const length = item.str.trim().length
    if (length === 0) continue
    weights.set(item.height, (weights.get(item.height) ?? 0) + length)
  }

  let best = 0
  let bestWeight = -1
  for (const [size, weight] of weights) {
    if (weight > bestWeight || (weight === bestWeight && size > best)) {
      best = size
      bestWeight = weight
    }
  }
  return best > 0 ? best : Math.max(...items.map((item) => item.height))
}

/**
 * Is this item the big opening letter of a chapter?
 *
 * A drop cap is one letter set three or four lines deep at the start of a
 * paragraph. The PDF does not say so. It records one glyph, very tall, sitting
 * on the baseline of the *last* line it reaches down to — so sorting by y puts
 * the "M" of "Markets" two lines below the word it belongs to. The reader then
 * opens the chapter on "arkets are fascinating", and meets the M again, adrift,
 * in the middle of the next sentence.
 *
 * One letter only. Two-letter caps exist, but so do real one-word lines, and a
 * wrong guess here moves characters into a sentence that never had them.
 */
const DROP_CAP_RATIO = 1.6

function isDropCap(item: PdfTextItem, bodySize: number): boolean {
  const text = item.str.trim()
  return text.length === 1 && /\p{L}/u.test(text) && item.height >= bodySize * DROP_CAP_RATIO
}

/**
 * The line a drop cap opens, or nothing when no line fits.
 *
 * Two tests, both read off the cap's own box. The line has to start inside the
 * letter's vertical reach — between its baseline and its full height above it —
 * and it has to begin just to the right of the letter, in the channel the cap
 * indents the text into. Of the lines that qualify, the cap belongs to the
 * topmost: that is where the word starts.
 */
function dropCapLine(cap: PdfTextItem, lines: Line[]): Line | null {
  const capRight = cap.x + cap.width
  let best: Line | null = null

  for (const line of lines) {
    const withinReach = line.y >= cap.y - cap.height * 0.1 && line.y <= cap.y + cap.height
    const startsBeside = line.x >= cap.x + cap.width * 0.5 && line.x <= capRight + line.fontSize * 2
    if (!withinReach || !startsBeside) continue
    if (!best || line.y > best.y) best = line
  }

  return best
}

/** Put a drop cap back on the front of the line it opens. */
function joinDropCap(cap: PdfTextItem, line: Line): void {
  const head = cap.str.trim()
  for (const span of line.spans) {
    span.start += head.length
    span.end += head.length
  }
  line.spans.unshift({ start: 0, end: head.length, x0: cap.x, x1: cap.x + cap.width })
  // No space: the cap is the word's first letter, not a word of its own.
  line.text = head + line.text
  // The paragraph starts at the cap, not at the channel the cap indents into.
  line.x = Math.min(line.x, cap.x)
}

/**
 * Two kinds of type on one baseline are two pieces of text, not one line.
 *
 * Books hang a chapter title in the margin beside the opening paragraph. The
 * last line of the title and the first line of the prose then sit on the same
 * baseline, and grouping by baseline alone welds them: "Industry This chapter
 * provides a brief survey…". The title loses its last word and the paragraph
 * gains one.
 *
 * Both halves of the test are needed. A sharp jump in type size on its own is
 * not enough — a footnote marker, a small-cap opening, a fraction all do that
 * inside one line. A wide empty channel on its own is not enough either — a
 * contents entry's leader dots make one. Together they mean two blocks of text
 * that happen to share a baseline.
 *
 * A narrower channel will do when the two runs do not quite share a baseline
 * either. Where the title hangs in the outside margin the channel is only a
 * word wide, and "and" and "Circuit" were being welded into the prose beside
 * them — the title lost two words and the paragraph gained them. Two runs set
 * on genuinely the same line sit on the same baseline to a fraction of a
 * point, which is what keeps a raised footnote marker attached: it is raised,
 * but there is no channel in front of it at all.
 */
const TYPE_BREAK_RATIO = 1.6
const TYPE_BREAK_GAP = 2
const TYPE_BREAK_NARROW = 0.8
const TYPE_BREAK_BASELINE = 0.2

function cutByType(band: PdfTextItem[]): PdfTextItem[][] {
  if (band.length < 2) return [band]

  const ordered = [...band].sort((a, b) => a.x - b.x)
  const cuts: PdfTextItem[][] = [[ordered[0]!]]

  for (let at = 1; at < ordered.length; at += 1) {
    const item = ordered[at]!
    const before = ordered[at - 1]!
    const smaller = Math.min(item.height, before.height)
    const larger = Math.max(item.height, before.height)
    const gap = item.x - (before.x + before.width)

    const step = Math.abs(item.y - before.y)
    const apart =
      gap >= smaller * TYPE_BREAK_GAP ||
      (gap >= smaller * TYPE_BREAK_NARROW && step > smaller * TYPE_BREAK_BASELINE)

    if (smaller > 0 && larger >= smaller * TYPE_BREAK_RATIO && apart) {
      cuts.push([item])
    } else {
      cuts.at(-1)!.push(item)
    }
  }

  return cuts
}

/** Group a set of items into lines, in reading order. */
function toLines(items: PdfTextItem[], pageNumber: number): Line[] {
  if (items.length === 0) return []

  // Held back from line grouping, then put on the front of the line each one
  // opens. See `isDropCap`.
  const bodySize = dominantSize(items)
  const caps = items.filter((item) => isDropCap(item, bodySize))
  const rest = caps.length > 0 ? items.filter((item) => !caps.includes(item)) : items
  if (rest.length === 0) return toLines(caps, pageNumber)

  // Descending y: PDF's origin is the bottom-left, so the top of the page is
  // the *largest* y. Reading order is therefore high y to low.
  const sorted = [...rest].sort((a, b) => b.y - a.y || a.x - b.x)

  const bands: PdfTextItem[][] = []
  for (const item of sorted) {
    const current = bands.at(-1)
    const reference = current?.[0]
    if (reference && Math.abs(reference.y - item.y) <= reference.height * LINE_TOLERANCE) {
      current.push(item)
    } else {
      bands.push([item])
    }
  }

  const groups = bands.flatMap(cutByType)

  const lines = groups
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.x - b.x)
      const { text, spans, gap } = joinItems(ordered)
      if (!text) return null

      return {
        text,
        spans,
        x: ordered[0].x,
        y: ordered[0].y,
        right: Math.max(...ordered.map((item) => item.x + item.width)),
        // Both filled in below, once every line in this column is known.
        measure: 0,
        columnLeft: 0,
        gap,
        fontSize: dominantSize(ordered),
        page: pageNumber,
      } satisfies Line
    })
    .filter((line): line is Line => line !== null)

  for (const cap of caps) {
    const line = dropCapLine(cap, lines)
    // A cap with no line beside it was never a cap. Give it back as its own
    // line, in its place, rather than dropping a letter out of the book.
    if (line) joinDropCap(cap, line)
    else lines.push(...toLines([cap], pageNumber))
  }
  if (caps.length > 0) lines.sort((one, two) => two.y - one.y || one.x - two.x)

  /*
   * How far a full line reaches in this column.
   *
   * It has to be measured across the whole column, and it cannot be measured
   * one paragraph at a time. That was the defect this replaces: the measure was
   * seeded from the first line of each paragraph, so a paragraph that *began*
   * with a short line compared that line against itself, the short-line test
   * could never fire, and every following line was welded on. A contents page —
   * a column of short entries, the first of them short — came out as four long
   * paragraphs instead of fifteen entries.
   */
  const measure = Math.max(...lines.map((line) => line.right))
  const columnLeft = Math.min(...lines.map((line) => line.x))
  for (const line of lines) {
    line.measure = measure
    line.columnLeft = columnLeft
  }

  return lines
}

// --- Columns ----------------------------------------------------------------

/**
 * How much of the page's width each side must cover to count as a column.
 *
 * Counting items is not enough, and a contents page proves it. Set the entry
 * titles down the left and the page numbers down the right, and the numbers
 * look exactly like a column: dozens of items, all clearly right of centre,
 * nothing straddling the middle. Split there and the book gets a page of
 * titles followed by a page of bare numbers, with the longest titles — the only
 * ones that reach past the centre — hoisted above both.
 *
 * Width tells the two apart. A real second column of prose carries full lines,
 * so it covers something near half the page. A column of page numbers covers a
 * few per cent of it. Two columns of text comfortably clear this bar; a leader
 * column cannot come close.
 */
const COLUMN_SHARE = 0.15
/** How deep the search for a gutter may go. Three columns is already unusual. */
const COLUMN_DEPTH = 2
/**
 * How many runs of real words each side must hold.
 *
 * A column of prose has lines of prose in it. Without this a figure divides
 * into columns: its labels are scattered across the page with clear air
 * between them, which is exactly what a gutter looks like from the outside.
 * The difference is what sits in them — a column carries running lines, a
 * figure carries a word or two at a time.
 */
const COLUMN_WORDS = 3
/** How long a run of text must be to count as a line of a column. */
const COLUMN_LINE_CHARS = 16

/** How many of these items are a run of words long enough to be a line. */
function wordy(items: PdfTextItem[]): number {
  let found = 0
  for (const item of items) {
    const text = item.str.trim()
    if (text.length >= COLUMN_LINE_CHARS && isWords(text)) found += 1
  }
  return found
}

/** How far a set of items reaches from its leftmost edge to its rightmost. */
function reach(items: PdfTextItem[]): number {
  if (items.length === 0) return 0
  const from = Math.min(...items.map((item) => item.x))
  const to = Math.max(...items.map((item) => item.x + item.width))
  return to - from
}

/**
 * Split a page into reading groups, detecting a two-column layout.
 *
 * This has to happen *before* lines are formed, not after. The two columns of a
 * spread share the same baselines, so grouping by y first would weld "the left
 * column says" and "the right column says" into a single line — the classic
 * "every other clause is from the wrong column" corruption that makes academic
 * PDFs unreadable.
 *
 * The test is deliberately strict: text must sit clearly on one side or the
 * other of the page's centre, with almost nothing straddling it. A single-column
 * page with a centred heading fails that test and is left whole, which is the
 * safe outcome.
 */
/**
 * Where the gutter runs, or nothing when the page has none.
 *
 * The split used to be assumed to fall at the middle of the page, and a great
 * many pages do not divide there. The one that found this sets a boxed example
 * in a narrow column down the left and the chapter's prose in a wide column
 * beside it — the gutter is a third of the way across. Measured at the middle,
 * every line of the main column straddled the split, so the page was read as
 * one column and the reader got the box and the chapter a line at a time:
 * "A trading / 40 contracts. He is currently / pit is a place on an exchange
 * floor designated".
 *
 * So the gutter is looked for instead of assumed. Every right-hand edge on the
 * page is a candidate, and the one that leaves the fewest lines straddling it
 * wins. The tests that follow are the old ones, and they are what keep a page
 * with no gutter whole: both sides must hold several lines, almost nothing may
 * cross, and each side must be wide enough to carry prose.
 */
function gutterOf(items: PdfTextItem[], pageWidth: number): number | null {
  const edges = [...new Set(items.map((item) => item.x + item.width))].sort((a, b) => a - b)

  let best: number | null = null
  let fewest = Number.POSITIVE_INFINITY

  for (const edge of edges) {
    const left = items.filter((item) => item.x + item.width <= edge)
    const right = items.filter((item) => item.x >= edge)
    const across = items.length - left.length - right.length
    if (across >= fewest) continue

    if (left.length < 3 || right.length < 3) continue
    // Both sides have to be text. See `COLUMN_WORDS`.
    if (wordy(left) < COLUMN_WORDS || wordy(right) < COLUMN_WORDS) continue
    // Full-width headings are expected; a page mostly made of them is not two
    // columns, it is one column with centred text.
    if (across > items.length * 0.2) continue
    // …and each side has to be wide enough to hold prose. See `COLUMN_SHARE`.
    if (reach(left) < pageWidth * COLUMN_SHARE) continue
    if (reach(right) < pageWidth * COLUMN_SHARE) continue

    best = edge
    fewest = across
  }

  return best
}

function splitColumns(
  items: PdfTextItem[],
  pageWidth: number,
  depth = COLUMN_DEPTH,
): PdfTextItem[][] {
  if (items.length < 6 || depth <= 0) return [items]

  const gutter = gutterOf(items, pageWidth)
  if (gutter === null) return [items]

  const left = items.filter((item) => item.x + item.width <= gutter)
  const right = items.filter((item) => item.x >= gutter)
  const spanning = items.filter((item) => item.x + item.width > gutter && item.x < gutter)

  // Full-width text (a title, a spanning figure caption) reads before either
  // column, which is where it almost always sits on a real page. Each column is
  // then searched again, because a page set in three is still a page.
  return [
    spanning,
    ...splitColumns(left, pageWidth, depth - 1),
    ...splitColumns(right, pageWidth, depth - 1),
  ].filter((group) => group.length > 0)
}

/**
 * Read a chapter title out of the margin before the prose beside it.
 *
 * A common opener: the chapter title set large, stacked one word to a line,
 * hanging in the left margin, with the first paragraph starting to the right
 * of it and running *level with it*. Reading order by baseline alone then
 * deals the two together, a title word at a time — "Orders", "and", "Order",
 * the first half of the paragraph, "Properties", the rest of it.
 *
 * The column test cannot help: a stack of single words is far too narrow to
 * count as a column, and loosening it there would split every contents page
 * off its page numbers again.
 *
 * So it is read as what it is — display type standing entirely outside the
 * text column. Those lines come first, in their own order, and the prose
 * follows whole. A page with no prose on it is left alone: on a part title
 * everything is display type, and there is no margin to be outside of.
 */
function liftMarginTitles(lines: Line[]): Line[] {
  if (lines.length < 2) return lines

  const bodySize = bodyFontSize(lines)
  const prose = lines.filter((line) => !isDisplay(line, bodySize))
  if (prose.length < SET_IN_TYPE) return lines

  /*
   * Where the text column stands, by the middle line rather than the furthest.
   *
   * The edges used to be the furthest left and right of any prose line, and a
   * scanned page always has one stray mark further out than the text — a speck
   * read as a letter, a page number the foot test left behind. One of those
   * pushed the edge past the margin and the whole rule fell silent.
   */
  const textLeft = middle(prose.map((line) => line.x))
  const textRight = middle(prose.map((line) => line.right))

  // Either margin. A chapter opener hangs its title on the outside edge, so
  // the title is on the left of a left-hand page and the right of a right-hand
  // one — and this book turned out to do both.
  const marginal = (line: Line): boolean =>
    isDisplay(line, bodySize) && (line.right < textLeft || line.x > textRight)
  if (!lines.some(marginal)) return lines

  for (const line of lines) if (marginal(line)) line.marginal = true
  return [...lines.filter(marginal), ...lines.filter((line) => !marginal(line))]
}

/** The middle value, which a stray mark at either end cannot move. */
function middle(values: number[]): number {
  const sorted = [...values].sort((one, two) => one - two)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

// --- Running headers and footers --------------------------------------------

/** Normalise page furniture so "Page 3" and "Page 4" count as the same line. */
function furnitureKey(text: string): string {
  return text.replace(/\d+/g, '#').trim().toLowerCase()
}

/**
 * Drop lines that repeat in the top or bottom margin across most pages: journal
 * names, book titles, page numbers. Left in, they interrupt the prose every few
 * hundred words and get permanently anchored as if they were content.
 */
function stripFurniture(lines: Line[], pages: PdfPage[]): Line[] {
  if (pages.length < REPEAT_MINIMUM) return lines

  const pagesSeen = new Map<string, Set<number>>()
  for (const line of lines) {
    const page = pages[line.page - 1]
    if (!page) continue

    const band = page.height * MARGIN_BAND
    const inMargin = line.y > page.height - band || line.y < band
    if (!inMargin) continue

    const key = furnitureKey(line.text)
    if (!key) continue
    const seen = pagesSeen.get(key) ?? new Set<number>()
    seen.add(line.page)
    pagesSeen.set(key, seen)
  }

  const repeated = new Set(
    [...pagesSeen.entries()]
      .filter(
        ([, seen]) => seen.size >= REPEAT_MINIMUM && seen.size >= pages.length * REPEAT_SHARE,
      )
      .map(([key]) => key),
  )
  if (repeated.size === 0) return lines

  return lines.filter((line) => {
    const page = pages[line.page - 1]
    if (!page) return true
    const band = page.height * MARGIN_BAND
    const inMargin = line.y > page.height - band || line.y < band
    return !(inMargin && repeated.has(furnitureKey(line.text)))
  })
}

/**
 * A running head the repeat test cannot see.
 *
 * `stripFurniture` above asks whether the same words come back on half the
 * pages. A great many books never give it that. This one gives it neither
 * half:
 *
 * - The left-hand head is the book's title and the right-hand head is the
 *   chapter's, so each lands on about *half* the pages. The title head covered
 *   41% of this book and missed the bar by nine points.
 * - The chapter head names its own chapter, so the words change every chapter.
 *   It covered 2% at best and could never pass on any bar.
 *
 * The reader met the result in the middle of a paragraph — "…Morris Mendelson
 * viii • ACKNOWLEDGMENTS" — because a line carried over a page turn joins the
 * paragraph it continues, and the head sits at the join.
 *
 * So this asks about the *position* instead of the words, which is how a person
 * recognises a running head without reading it:
 *
 * 1. It is the outermost line in the top or bottom margin band.
 * 2. It stands clear of the text — a gap wider than a line of body type.
 * 3. It is set in body size or smaller. This is what keeps a chapter opener
 *    safe: a title at the head of a page is detached too, but it is large.
 * 4. It is a label, not a sentence.
 *
 * And the band only counts when the book does it **page after page**. That last
 * test is what separates a running foot from a table's source note, which is
 * also small, also detached and also at the foot — but only under a table. The
 * feet of this book qualified on 9% of pages and were left alone; its heads
 * qualified on 90% and went.
 *
 * Only pages set in type are asked, and only they are counted. A page holding
 * a line or two has margins everywhere and says nothing about where this book
 * puts its furniture — judge a note on one of those and it looks exactly like
 * a running head.
 */
const RUNNING_SHARE = 0.5
/** How far a running head stands clear of the text, in body-type sizes. */
const RUNNING_DETACHED = 1.6
/** Past this length a line in the margin is prose that ran into it. */
const RUNNING_CHARS = 80

/** Is this line a label standing clear of the text, in the margin? */
function standsApart(line: Line, neighbour: Line, bodySize: number): boolean {
  if (line.fontSize > bodySize) return false
  if (line.text.length > RUNNING_CHARS) return false
  return Math.abs(line.y - neighbour.y) > bodySize * RUNNING_DETACHED
}

/** Drop the running heads and feet a book repeats by position. */
function stripRunningHeads(lines: Line[], pages: PdfPage[]): Line[] {
  if (pages.length < REPEAT_MINIMUM) return lines

  const bodySize = bodyFontSize(lines)
  if (bodySize <= 0) return lines

  const byPage = new Map<number, Line[]>()
  for (const line of lines) byPage.set(line.page, [...(byPage.get(line.page) ?? []), line])

  const heads = new Set<Line>()
  const feet = new Set<Line>()
  let asked = 0
  for (const [number, onPage] of byPage) {
    const page = pages[number - 1]
    if (!page || onPage.length < SET_IN_TYPE) continue
    asked += 1
    const band = page.height * MARGIN_BAND

    // Down the page: PDF's origin is the bottom-left, so this is top to bottom.
    const down = [...onPage].sort((one, two) => two.y - one.y)
    const top = down[0]!
    const bottom = down.at(-1)!

    if (top.y > page.height - band && standsApart(top, down[1]!, bodySize)) heads.add(top)
    if (bottom !== top && bottom.y < band && standsApart(bottom, down.at(-2)!, bodySize)) {
      feet.add(bottom)
    }
  }

  if (asked < REPEAT_MINIMUM) return lines

  const enough = asked * RUNNING_SHARE
  const drop = new Set<Line>()
  if (heads.size >= enough) for (const line of heads) drop.add(line)
  if (feet.size >= enough) for (const line of feet) drop.add(line)
  if (drop.size === 0) return lines

  return lines.filter((line) => !drop.has(line))
}

// --- Stamps -----------------------------------------------------------------

/**
 * A stamp is not a running head, and the margin test cannot see it.
 *
 * Scan shops and archives stamp their files. The one that prompted this writes
 * "NEW STAMP" in 18-point type on nine pages of a 657-page book — over a
 * contents page, in the white space under a paragraph, across a part title.
 * `stripFurniture` lets it through twice over: it lands nowhere near the
 * margins, and nine pages is far short of the half the running-head test
 * demands. So it arrives as the largest text on those pages, becomes a title,
 * and the reader's contents list says NEW STAMP four times.
 *
 * Three things separate a stamp from text that merely repeats:
 *
 * 1. It is short, and it repeats word for word.
 * 2. It is set larger than the body. Small repeated lines are the book's own —
 *    a recurring label in a table, a note under a figure.
 * 3. It is **out of flow on a page that is set in type**. This is the test that
 *    does the work, and both halves of it matter.
 *
 *    Out of flow means nothing lines up with it: whatever shares its height
 *    sits off to one side, and whatever sits under it is half a page away. A
 *    real repeated heading — "Exercises" at the end of every chapter — fails
 *    that at once, because it has prose a line or two under it.
 *
 *    Set in type means the page is a page of the book, not a display page. A
 *    half-title carries three lines in large type with air around them, so
 *    *everything* on it is out of flow — and the book's own title, which
 *    stands on the half-title and on the title page both, would be read as a
 *    stamp and deleted. Display pages therefore do not vote.
 *
 * A line has to fail on most of its pages, not on one, so a genuine heading
 * that happens to end a page once is safe.
 */
const STAMP_CHARS = 40
/** How far above or below a line its neighbour sits, in multiples of its size. */
const IN_FLOW_NEAR = 0.9
const IN_FLOW_FAR = 2.6
/** Lines of body type that make a page a page of the book, not a display page. */
const SET_IN_TYPE = 5

/** Is there text directly above or below this item, a normal line's step away? */
function inFlow(item: PdfTextItem, onPage: readonly PdfTextItem[]): boolean {
  return onPage.some((other) => {
    if (other === item) return false
    const gap = Math.abs(other.y - item.y)
    if (gap < item.height * IN_FLOW_NEAR || gap > item.height * IN_FLOW_FAR) return false
    // Directly above or below, not alongside.
    return other.x < item.x + item.width && other.x + other.width > item.x
  })
}

/**
 * Drop stamped-on text: the same large line, over and over, in no column.
 *
 * Done on the glyphs, before anything is grouped into lines. A stamp is drawn
 * over the finished page, so it can land on the same baseline as the book's
 * own text — on one page here it shares a baseline with a chapter number, and
 * removing it line by line would have left "3 NEW STAMP" behind as the
 * chapter's title.
 */
function stripStamps(pages: PdfPage[]): PdfPage[] {
  if (pages.length < REPEAT_MINIMUM) return pages

  const body = itemBodySize(pages)
  if (body <= 0) return pages
  const big = (item: PdfTextItem): boolean => item.height > body * HEADING_RATIO

  const seen = new Map<string, { pages: Set<number>; loose: number; total: number }>()
  pages.forEach((page, index) => {
    // A display page does not vote. See `SET_IN_TYPE`.
    if (page.items.filter((item) => !big(item)).length < SET_IN_TYPE) return

    for (const item of page.items) {
      const key = item.str.trim()
      if (!key || key.length > STAMP_CHARS || !big(item)) continue

      const record = seen.get(key) ?? { pages: new Set<number>(), loose: 0, total: 0 }
      record.pages.add(index)
      record.total += 1
      if (!inFlow(item, page.items)) record.loose += 1
      seen.set(key, record)
    }
  })

  const stamps = new Set(
    [...seen.entries()]
      .filter(([, record]) => record.pages.size >= REPEAT_MINIMUM && record.loose > record.total / 2)
      .map(([key]) => key),
  )
  if (stamps.size === 0) return pages

  return pages.map((page) => ({
    ...page,
    items: page.items.filter((item) => !stamps.has(item.str.trim())),
  }))
}

/** The body type size, read off the glyphs rather than off finished lines. */
function itemBodySize(pages: readonly PdfPage[]): number {
  const weights = new Map<number, number>()
  for (const page of pages) {
    for (const item of page.items) {
      const length = item.str.trim().length
      if (length === 0) continue
      const size = Math.round(item.height * 2) / 2
      weights.set(size, (weights.get(size) ?? 0) + length)
    }
  }

  let best = 0
  let bestWeight = -1
  for (const [size, weight] of weights) {
    if (weight > bestWeight) {
      best = size
      bestWeight = weight
    }
  }
  return best
}

/** Does this line read as words rather than scanner debris? See `SHORT_HEADING`. */
function isWords(text: string): boolean {
  const solid = [...text].filter((character) => !/\s/.test(character))
  if (solid.length === 0) return false

  if (solid.length < SHORT_HEADING_CHARS) return SHORT_HEADING.test(text.trim())

  const letters = solid.filter((character) => /[\p{L}\p{N}]/u.test(character)).length
  if (letters < solid.length * HEADING_WORD_SHARE) return false

  // …and it has to say something. See `HEADING_HAS_WORD`.
  const trimmed = text.trim()
  return HEADING_HAS_WORD.test(trimmed) || HEADING_IS_NUMBER.test(trimmed)
}

// --- Body font size ---------------------------------------------------------

/**
 * The most common font size, weighted by how much text is set in it. Weighting
 * matters: a document can easily have more heading *lines* than body lines on a
 * title page, but body text always wins on character count.
 */
function bodyFontSize(lines: Line[]): number {
  const weights = new Map<number, number>()
  for (const line of lines) {
    const size = Math.round(line.fontSize * 2) / 2
    weights.set(size, (weights.get(size) ?? 0) + line.text.length)
  }

  let best = 0
  let bestWeight = -1
  for (const [size, weight] of weights) {
    if (weight > bestWeight) {
      best = size
      bestWeight = weight
    }
  }
  return best
}

// --- Paragraphs -------------------------------------------------------------

interface Paragraph {
  text: string
  fontSize: number
  lineCount: number
  /** Where it began: the page, and the baseline of its first line. */
  page: number
  y: number
  /** Left edge of the paragraph's first line, and of its column. */
  x: number
  columnLeft: number
  /** Right edge of the widest line in it, and of its column. */
  right: number
  measure: number
  /** Set when it was lifted out of a margin. See `liftMarginTitles`. */
  marginal?: boolean
  /**
   * The lines this paragraph was reflowed from, each with the offset at which
   * its text begins. A link is a rectangle on one line; this is what turns that
   * rectangle back into a character range in the paragraph a reader sees.
   */
  parts: { line: Line; offset: number }[]
}

/**
 * A sentence does not stop in the middle.
 *
 * Every test below this comment is geometric, and geometry lies on a page with
 * lists on it. A bulleted item hangs its continuation lines further right than
 * its first line, so the indent test calls the second line a new paragraph. An
 * item whose first line falls short of the measure trips the short-line test
 * the same way. The sentence then arrives at the reader cut in half, and the
 * half that was left over gets judged on its own as a possible heading.
 *
 * The words themselves settle it. A line that ends with no sentence-ending mark
 * has not finished, and a line that opens with a lowercase letter has not
 * started. Where both hold, the two lines are one sentence whatever the margins
 * say, and the geometric tests are overruled.
 *
 * Deliberately narrow. It reads only the characters at the join, so a line that
 * ends in a full stop, a colon or a bullet's own punctuation still breaks, and
 * so does a next line that opens with a capital, a numeral or a bullet glyph.
 */
const ENDS_SENTENCE = /[.!?…:;»"”'’)\]]$/
const OPENS_LOWER = /^\p{Ll}/u

/**
 * Is this line set in display type — a title, not prose?
 *
 * Only meaningful once the body size is known, so it answers no when it is not.
 */
function isDisplay(line: Line, bodySize: number): boolean {
  return bodySize > 0 && line.fontSize > bodySize * HEADING_RATIO
}

/** Did this line stop before its sentence did? */
function runsOn(text: string): boolean {
  return text.length > 0 && !ENDS_SENTENCE.test(text)
}

/**
 * How far apart two lines may sit and still be read as one sentence.
 *
 * A ceiling, not a rule of its own. Without it a line could be welded to text
 * halfway up the page — a caption, a stranded footnote — on nothing but a
 * missing full stop.
 */
const CONTINUATION_REACH = PARAGRAPH_GAP * 2

/** Join a wrapped line onto the paragraph, healing hyphenation across breaks. */
function appendLine(text: string, next: string): string {
  if (/[-‐]$/.test(text)) return `${text.slice(0, -1)}${next}`
  return `${text} ${next}`
}

function toParagraphs(lines: Line[], bodySize = 0): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let current: Paragraph | null = null
  let previous: Line | null = null

  for (const line of lines) {
    // Near enough to be read as one run of text. Across a page break there is
    // no distance to measure, and a sentence carried over a page is still one
    // sentence, so the page turn counts as near.
    const within =
      previous !== null &&
      (line.page !== previous.page ||
        previous.y - line.y <= previous.fontSize * CONTINUATION_REACH)

    // The words say these two lines are one sentence. See `runsOn` above.
    const continues =
      previous !== null && within && runsOn(previous.text) && OPENS_LOWER.test(line.text)

    const breaks =
      previous === null ||
      // A markedly different size is a different kind of text entirely, and no
      // reading of the words can argue with it.
      Math.abs(line.fontSize - previous.fontSize) > previous.fontSize * 0.15 ||
      (!continues &&
        (line.page !== previous.page ||
          // Extra leading between lines.
          previous.y - line.y > previous.fontSize * PARAGRAPH_GAP ||
          // A first-line indent.
          line.x > previous.x + previous.fontSize * INDENT ||
          // The previous line stopped well short of the column edge, so it
          // ended a paragraph rather than wrapping. The edge is the column's
          // own measure — see `Line.measure`.
          //
          // Display type is exempt. A line of a chapter title is short because
          // the title is short, not because the paragraph ended, so measuring
          // it against the width of the prose below broke every stacked title
          // into one paragraph per line — and the contents list then read
          // "The", "Trading", "Industry".
          (!isDisplay(previous, bodySize) && previous.right < previous.measure * SHORT_LINE) ||
          // One of the two lines is a row of a table, not a sentence. See `ROW_GAP`.
          previous.gap > previous.fontSize * ROW_GAP ||
          line.gap > line.fontSize * ROW_GAP))

    if (breaks || current === null) {
      current = {
        text: line.text,
        fontSize: line.fontSize,
        lineCount: 1,
        page: line.page,
        y: line.y,
        x: line.x,
        columnLeft: line.columnLeft,
        right: line.right,
        measure: line.measure,
        ...(line.marginal ? { marginal: true } : {}),
        parts: [{ line, offset: 0 }],
      }
      paragraphs.push(current)
    } else {
      // Where this line's first character lands once it is joined on. The two
      // cases are `appendLine`'s two cases: a healed hyphen eats a character,
      // and every other join adds a space.
      const before = current.text
      const offset = /[-‐]$/.test(before) ? before.length - 1 : before.length + 1
      current.text = appendLine(before, line.text)
      current.lineCount += 1
      current.right = Math.max(current.right, line.right)
      current.parts.push({ line, offset })
    }

    previous = line
  }

  return paragraphs
}

/**
 * A chapter number and the chapter's name are one heading.
 *
 * A chapter opener sets the number on its own line, a good space above the
 * title, both in the same display type in the same margin. Geometry reads that
 * space as the end of a paragraph, so the contents list came out as "10", then
 * "Informed Traders and Market Efficiency", then "12", then "Bluffers and…" —
 * every chapter twice, and the bare number saying nothing at all.
 *
 * The join is deliberately narrow. The first paragraph must be *only* a
 * number — a figure, a roman numeral, or a part's "Part IV" — and the second
 * must be display type of the same size on the same page. Body type never
 * qualifies, so a numbered list is untouched.
 */
const NUMBER_ALONE = /^(?:part\s+)?[0-9ivxlc]+[.:]?$/i
/** How much two display sizes may differ and still be the same heading. */
const SAME_TYPE = 0.2

function joinNumberedTitles(paragraphs: Paragraph[], bodySize: number): Paragraph[] {
  if (bodySize <= 0) return paragraphs

  const display = (paragraph: Paragraph): boolean =>
    paragraph.fontSize > bodySize * HEADING_RATIO

  const fits = (number: Paragraph, title: Paragraph): boolean =>
    number.page === title.page &&
    display(number) &&
    display(title) &&
    NUMBER_ALONE.test(number.text) &&
    !NUMBER_ALONE.test(title.text) &&
    Math.abs(number.fontSize - title.fontSize) <= number.fontSize * SAME_TYPE

  /*
   * The scanner's leavings do not come between them.
   *
   * On half the openers in the book that prompted this, the text layer holds a
   * mark read off the page's rule — "I>", "N", "D" — standing between the
   * number and the title. It is not words, and it is not the title, so the
   * search steps over it and leaves it where it is.
   */
  const debris = (paragraph: Paragraph, number: Paragraph): boolean =>
    paragraph.page === number.page && !isWords(paragraph.text)

  const taken = new Set<Paragraph>()
  const joined: Paragraph[] = []
  for (let at = 0; at < paragraphs.length; at += 1) {
    const number = paragraphs[at]!
    if (taken.has(number)) continue
    joined.push(number)
    if (!display(number) || !NUMBER_ALONE.test(number.text)) continue

    let ahead = at + 1
    while (ahead < paragraphs.length && debris(paragraphs[ahead]!, number)) ahead += 1
    const title = paragraphs[ahead]
    if (!title || !fits(number, title)) continue

    // One space joins them, so every offset in the second half moves by that
    // much. A link is a character range, and this is where the range would be
    // lost if the shift were skipped.
    const shift = number.text.length + 1
    number.text = `${number.text} ${title.text}`
    number.lineCount += title.lineCount
    number.right = Math.max(number.right, title.right)
    for (const part of title.parts) {
      number.parts.push({ line: part.line, offset: part.offset + shift })
    }
    taken.add(title)
  }

  return joined
}

// --- Repairing a scanned heading --------------------------------------------

/**
 * What a scanner misreads in display type, and how to know when it has.
 *
 * A scanned book's text layer is the scanner's reading of the page, and the
 * big type on a chapter opener is where it reads worst. This book's contents
 * list said "flcknowledgments", "Ualue Traders", "Uolatility" and "Performance
 * Eualuation" — a display "A" taken for the "fl" ligature, and a "V" taken for
 * a "U", which is what the two look like in an old face.
 *
 * Correcting a scan is guesswork, and guesswork that rewrites a book is not
 * worth having. So the guess is checked against the book itself: a word is
 * only repaired when the repaired form is a word this book uses **in its body
 * text**, and the damaged form is not. The body is set small and reads
 * cleanly, which is the whole reason it can serve as the dictionary.
 *
 * That check is what makes this safe. "flow" is a word the book uses, so it is
 * never touched. "under" is a word the book uses, so it is never touched.
 * Nothing can be invented, because nothing is accepted that the book does not
 * already say somewhere else.
 *
 * Counted, not merely looked up. A book's own contents page is set small
 * enough to pass for body text and carries the same damage as the openers —
 * "Uolatility" sits in this one's — so a plain lookup finds the broken word in
 * the dictionary and leaves it broken. The repair has to be the commoner of
 * the two by some distance: "volatility" appears hundreds of times, the
 * misreading twice.
 *
 * One letter at a time, never all of them: "Eualuation" has two "u"s and only
 * the first is wrong, so replacing both would give "Evalvation" and the check
 * would — correctly — throw it away.
 *
 * Headings only. The body does not need it and must not be rewritten on a
 * guess, however well checked.
 */
const WORD_RUN = /\p{L}+/gu

function misreadings(word: string): string[] {
  const tries: string[] = []
  if (/^fl/.test(word)) tries.push(`A${word.slice(2)}`)
  for (let at = 0; at < word.length; at += 1) {
    const letter = word[at]
    if (letter !== 'U' && letter !== 'u') continue
    tries.push(`${word.slice(0, at)}${letter === 'U' ? 'V' : 'v'}${word.slice(at + 1)}`)
  }
  return tries
}

/** How often a repaired word must appear before it is trusted at all. */
const ENOUGH_EVIDENCE = 3

/** Every word the book sets in body type, counted. That text is the one we trust. */
function proseWords(lines: readonly Line[], bodySize: number): Map<string, number> {
  const words = new Map<string, number>()
  for (const line of lines) {
    if (isDisplay(line, bodySize)) continue
    for (const match of line.text.matchAll(WORD_RUN)) {
      const word = match[0].toLowerCase()
      words.set(word, (words.get(word) ?? 0) + 1)
    }
  }
  return words
}

/**
 * Scanner leavings standing between the words of a heading.
 *
 * The text layer holds marks read off the rules and decorations on the page —
 * "I>", "N", "D", "1>" — and on a chapter opener one often lands between the
 * number and the title, so the contents list reads "13 I> Dealers".
 *
 * Only a token with another token on each side of it goes, which is what keeps
 * a real title whole: "Trade" at the end of "The Benefits of Trade" is never
 * considered, and neither is "Part" at the start. And a lone "A" or "I" stays,
 * because those are words.
 */
const DEBRIS_MARK = /[^\p{L}\p{N}'’,.:;&/()\-–—]/u
const REAL_LETTER = /^[AaI]$/

function isDebrisToken(token: string): boolean {
  if (DEBRIS_MARK.test(token)) return true
  return token.length === 1 && /\p{L}/u.test(token) && !REAL_LETTER.test(token)
}

/** Put a scanned heading back together, as far as the book's own words allow. */
function repairHeading(text: string, words: ReadonlyMap<string, number>): string {
  const tokens = text.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return text

  const kept = tokens.filter(
    (token, at) => at === 0 || at === tokens.length - 1 || !isDebrisToken(token),
  )

  const seen = (word: string): number => words.get(word.toLowerCase()) ?? 0

  const mended = kept.map((token) =>
    token.replace(WORD_RUN, (word) => {
      const as_written = seen(word)
      let best = word
      let bestSeen = Math.max(as_written, ENOUGH_EVIDENCE - 1)
      for (const candidate of misreadings(word)) {
        if (seen(candidate) > bestSeen) {
          best = candidate
          bestSeen = seen(candidate)
        }
      }
      return best
    }),
  )

  return mended.join(' ')
}

// --- Public API -------------------------------------------------------------

/**
 * Turn pdf.js page output into a block stream: lines rebuilt, columns ordered,
 * running furniture removed, paragraphs reflowed, headings inferred from size.
 */
/**
 * A rendered band, ready to be put back in the text it was found in.
 *
 * `pdfFigures.ts` found it, `pdfRender.ts` drew it, and this is the only thing
 * the layout pass is told about either: where it sat, and what to call it.
 */
export interface PdfFigure {
  page: number
  /** The band's lower edge, counting up from the foot of the page. */
  bottom: number
  /** The asset path its picture is stored under. */
  path: string
}

/**
 * One entry of the PDF's own bookmark tree, resolved to a page.
 *
 * This is the only structural truth a PDF ever carries. Everything else in this
 * file is inference from geometry; an outline entry is the publisher saying, in
 * the file, "this page begins this division". Where a book has one, it wins.
 */
export interface PdfOutlineEntry {
  title: string
  /** 1-based, matching `PdfPage` order. */
  page: number
  /** 0 for a top-level entry, 1 for its children, and so on. */
  depth: number
}

/** Compare two titles the way a reader would: case and spacing do not count. */
function titleKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^a-z0-9']+/g, ' ')
    .trim()
}

/**
 * Put the outline's divisions into the paragraph stream.
 *
 * Two ways in, and the order matters:
 *
 * 1. **Promote.** The page usually prints the division's title as its first
 *    words. Turning that paragraph into the heading keeps the book's own words
 *    and avoids printing the title twice.
 * 2. **Insert.** Where the page does not say its own name — a volume that opens
 *    straight into prose — the heading is added before the page's first
 *    paragraph. The reader gains a line the page never had, which is the lesser
 *    fault: without it the division has no name to tap.
 *
 * Every other paragraph is left as prose. Once an outline exists, the font-size
 * guess is not consulted at all — see `pdfPagesToBlocks`.
 */
function applyOutline(
  paragraphs: Paragraph[],
  outline: readonly PdfOutlineEntry[],
): Map<Paragraph, number> {
  const levels = new Map<Paragraph, number>()
  const inserted = new Map<number, PdfOutlineEntry[]>()

  // First paragraph of each page, so an entry can find where its page starts.
  const opensPage = new Map<number, number>()
  paragraphs.forEach((paragraph, at) => {
    if (!opensPage.has(paragraph.page)) opensPage.set(paragraph.page, at)
  })

  for (const entry of outline) {
    const level = Math.min(entry.depth + 1, 6)
    const start = opensPage.get(entry.page)
    const wanted = titleKey(entry.title)

    /*
     * Look anywhere on the page the entry names.
     *
     * This used to read the first three paragraphs only, on the reasoning that
     * a title matched deep in the prose would promote a sentence that merely
     * quotes it. The match is on the *whole* paragraph, though, so a sentence
     * quoting a title never matches it — it is longer. What the narrow window
     * cost was real: where the section before it ran over onto the page, the
     * title sat fourth or fifth, the match failed, and a heading was inserted
     * at the top of the page instead. The reader then met a division's name
     * standing over the tail end of the division before it.
     */
    let promoted: Paragraph | null = null
    if (start !== undefined && wanted.length > 0) {
      for (let at = start; at < paragraphs.length; at += 1) {
        const paragraph = paragraphs[at]
        if (paragraph.page !== entry.page) break
        if (levels.has(paragraph)) continue

        if (titleKey(paragraph.text) === wanted) {
          promoted = paragraph
          break
        }

        /*
         * A title set over two lines.
         *
         * A display title is routinely broken where the designer wanted it,
         * and the two halves are two paragraphs here because the first stops
         * well short of the measure. Neither half matches the outline alone,
         * so without this the entry found nothing, inserted a heading of its
         * own, and the reader met the title three times: once inserted, then
         * both halves as prose underneath it.
         */
        const next = paragraphs[at + 1]
        if (next && next.page === entry.page && !levels.has(next)) {
          if (titleKey(`${paragraph.text} ${next.text}`) === wanted) {
            paragraph.text = `${paragraph.text} ${next.text}`
            paragraphs.splice(at + 1, 1)
            promoted = paragraph
            break
          }
        }
      }
    }

    if (promoted) {
      levels.set(promoted, level)
    } else {
      const list = inserted.get(entry.page) ?? []
      list.push(entry)
      inserted.set(entry.page, list)
    }
  }

  /*
   * Where each page starts, worked out again. A two-line title promoted above
   * removed a paragraph, so the indices taken before that pass are stale.
   */
  opensPage.clear()
  paragraphs.forEach((paragraph, at) => {
    if (!opensPage.has(paragraph.page)) opensPage.set(paragraph.page, at)
  })

  // The synthetic headings, spliced in from the back so the indices hold.
  const pages = [...inserted.keys()].sort((a, b) => b - a)
  for (const page of pages) {
    const at = opensPage.get(page)
    if (at === undefined) continue
    const made = (inserted.get(page) ?? []).map((entry) => {
      const paragraph: Paragraph = {
        text: entry.title,
        // No geometry: this line was never on the page. A zero font size keeps
        // it out of `bodyFontSize` and out of every look-like-a-heading test,
        // which is right — it *is* a heading, on the outline's authority.
        fontSize: 0,
        lineCount: 1,
        page: entry.page,
        y: 0,
        x: 0,
        columnLeft: 0,
        right: 0,
        measure: 0,
        parts: [],
      }
      levels.set(paragraph, Math.min(entry.depth + 1, 6))
      return paragraph
    })
    paragraphs.splice(at, 0, ...made)
  }

  return levels
}

/**
 * Is this paragraph a centred line standing on its own?
 *
 * Length is checked as well as position. A centred *sentence* is an epigraph or
 * a verse line, not a title, and the same limits the size test uses apply here
 * for the same reason.
 */
function looksCentred(paragraph: Paragraph): boolean {
  if (paragraph.lineCount > MAX_HEADING_LINES) return false
  if (paragraph.text.length > MAX_HEADING_CHARS) return false

  const size = paragraph.fontSize
  if (size <= 0) return false

  const leftGap = paragraph.x - paragraph.columnLeft
  const rightGap = paragraph.measure - paragraph.right
  if (leftGap < size * CENTRED_INSET) return false

  return Math.abs(leftGap - rightGap) < size * CENTRED_SLACK
}

/**
 * One link annotation, as the file records it.
 *
 * A PDF link is a rectangle with a destination. It carries no text: the words
 * under it are whatever happens to be printed there, which is why this has to be
 * matched back to the page geometry rather than read off.
 */
export interface PdfLinkArea {
  page: number
  /** In PDF space: origin bottom-left, so `y1` is the *top* of the box. */
  x0: number
  y0: number
  x1: number
  y1: number
  /** Somewhere else in this file. */
  targetPage?: number
  /** Somewhere outside it. */
  url?: string
}

/** The id given to the paragraph that opens a page something links to. */
function pageId(page: number): string {
  return `pdf-page-${page}`
}

/**
 * Turn link rectangles into character ranges.
 *
 * The destination is the easy half. The hard half is *which words* — a rectangle
 * says nothing about text, so the line it sits on is found by its baseline, and
 * the words are the fragments whose own strip of page overlaps it.
 *
 * A link whose rectangle matches no text is dropped. That is the honest outcome:
 * a link with no words to tap cannot be drawn, and inventing a range would put a
 * tappable stretch somewhere the file never asked for one.
 */
function attachLinks(
  paragraphs: Paragraph[],
  areas: readonly PdfLinkArea[],
): { links: Map<Paragraph, RawLink[]>; ids: Map<Paragraph, string[]> } {
  const links = new Map<Paragraph, RawLink[]>()
  const ids = new Map<Paragraph, string[]>()

  for (const area of areas) {
    const href = area.url ?? (area.targetPage === undefined ? null : `#${pageId(area.targetPage)}`)
    if (!href) continue

    for (const paragraph of paragraphs) {
      let found = false
      for (const part of paragraph.parts) {
        if (part.line.page !== area.page) continue
        // The baseline sits inside the box. A rectangle is drawn round the
        // whole line, so its foot is at or just below where the glyphs stand.
        if (part.line.y < area.y0 - part.line.fontSize || part.line.y > area.y1) continue

        const covered = part.line.spans.filter((span) => span.x1 > area.x0 && span.x0 < area.x1)
        if (covered.length === 0) continue

        const start = Math.min(...covered.map((span) => span.start)) + part.offset
        const end = Math.max(...covered.map((span) => span.end)) + part.offset
        if (end <= start) continue

        const list = links.get(paragraph) ?? []
        list.push({ start, end, href })
        links.set(paragraph, list)
        found = true
        break
      }
      if (found) break
    }
  }

  /*
   * Give every page something points at a name to be pointed at.
   *
   * `parse/links.ts` resolves a link by looking its destination up among the
   * ids blocks carry, so a destination with no id resolves to nothing and the
   * link is dropped as inert. The first paragraph on the page is the closest
   * thing a PDF has to the place a page-level destination means.
   */
  const wanted = new Set(
    areas.map((area) => area.targetPage).filter((page): page is number => page !== undefined),
  )
  for (const page of wanted) {
    const opener = paragraphs.find((paragraph) => paragraph.page === page)
    if (!opener) continue
    ids.set(opener, [...(ids.get(opener) ?? []), pageId(page)])
  }

  return { links, ids }
}

export function pdfPagesToBlocks(
  pages: PdfPage[],
  figures: readonly PdfFigure[] = [],
  outline: readonly PdfOutlineEntry[] = [],
  areas: readonly PdfLinkArea[] = [],
): Block[] {
  const clean = stripStamps(
    pages.map((page) => ({
      ...page,
      items: page.items.filter((item) => item.str.trim() !== ''),
    })),
  )
  const lines = clean.flatMap((page, index) =>
    liftMarginTitles(
      splitColumns(page.items, page.width).flatMap((group) => toLines(group, index + 1)),
    ),
  )
  const content = stripRunningHeads(stripFurniture(lines, pages), pages)
  if (content.length === 0) return []

  const body = bodyFontSize(content)
  const paragraphs = joinNumberedTitles(toParagraphs(content, body), body)

  /*
   * The publisher's own answer, where the file carries one.
   *
   * A PDF outline names every division and the page it opens on. That is not a
   * heuristic, it is a fact recorded in the file, so where it exists the
   * font-size guess below is switched off entirely rather than blended with it.
   * Blending would let a large-set pull quote outrank a real chapter, and a
   * 6,500-page collected works has plenty of both.
   */
  const fromOutline = outline.length > 0 ? applyOutline(paragraphs, outline) : null

  /*
   * The file's own links, matched to the words they cover.
   *
   * After the outline, because promoting a two-line title joins two paragraphs
   * into one and moves every offset in it.
   */
  const { links: linksIn, ids: idsIn } = attachLinks(paragraphs, areas)

  // Rank the heading sizes present, largest first, so the biggest text in the
  // document becomes level 1 and the next size down level 2. The assembler then
  // maps whatever it finds onto chapters and sections.
  /*
   * A heading does not begin in the middle of a sentence.
   *
   * The last defence, and it reads the words rather than the page. Where a
   * paragraph break survives everything above — a page turn, a size the file
   * reports wrongly — the leftover half of a sentence still arrives here as a
   * paragraph of its own, and the size test will happily set it in heading
   * type. The reader then meets a sentence that turns into a title halfway
   * through, which is the one thing no real book does.
   *
   * So: a paragraph that opens with a lowercase letter, after a paragraph that
   * ended with no sentence-ending mark, is prose. Nothing else about it is
   * changed — it stays its own paragraph, it just stops pretending.
   */
  const midSentence = new Set<Paragraph>()
  paragraphs.forEach((paragraph, index) => {
    const before = index > 0 ? paragraphs[index - 1] : null
    if (before && runsOn(before.text) && OPENS_LOWER.test(paragraph.text)) {
      midSentence.add(paragraph)
    }
  })

  /*
   * A guessed heading has to read like a heading.
   *
   * Everything above this line judges a paragraph by its type size, and type
   * size is the one thing a PDF reports badly. A study guide set its sub-bullets
   * a shade larger than its prose, and three bullets a page came out as titles.
   *
   * Two things a heading is not, and both are read off the words:
   *
   * A heading is not a list item. A line that opens with a bullet — a real
   * bullet glyph, or the lowercase "o" a word processor uses for a second-level
   * one — is an item in a list, whatever size it was set in.
   *
   * A heading is not a sentence. Titles do not end in a full stop. The length
   * test keeps the short exceptions a reader expects: "Preface." and
   * "Chapter I." still pass, a line of a hundred characters ending in a full
   * stop does not.
   *
   * This touches guesses only. Where the file carries an outline, the outline's
   * own divisions are set before any of this and are never reconsidered.
   */
  /*
   * A series of roman numerals is a numbering scheme; one is a mark on the
   * page. See `ROMAN_ALONE`.
   *
   * Counted among the lines set in display type only. A scanned book is full
   * of stray "I" and "i" at body size, read off rules and borders, and
   * counting those found a numbering scheme in every scan there is.
   */
  const romans = paragraphs.filter(
    (one) => one.fontSize > body * HEADING_RATIO && ROMAN_ALONE.test(one.text.trim()),
  ).length
  const numbered = romans >= ROMAN_SERIES

  const readsAsHeading = (text: string): boolean => {
    if (LIST_MARKER.test(text)) return false
    if (/\.$/.test(text) && text.length > HEADING_SENTENCE_CHARS) return false
    if (!isWords(text)) return false
    if (!numbered && ROMAN_ALONE.test(text.trim())) return false
    return true
  }

  const canBeHeading = (paragraph: Paragraph): boolean =>
    !midSentence.has(paragraph) && readsAsHeading(paragraph.text)

  const couldBeHeading = (paragraph: Paragraph): boolean =>
    canBeHeading(paragraph) &&
    (paragraph.marginal === true || paragraph.lineCount <= MAX_HEADING_LINES) &&
    paragraph.text.length <= MAX_HEADING_CHARS &&
    paragraph.fontSize > body * HEADING_RATIO

  const headingSizes = [
    ...new Set(
      paragraphs.filter(couldBeHeading).map((p) => Math.round(p.fontSize * 2) / 2),
    ),
  ].sort((a, b) => b - a)

  const dress = (paragraph: Paragraph, block: Block): Block => {
    const links = linksIn.get(paragraph)
    const ids = idsIn.get(paragraph)
    if (!links && !ids) return block
    return { ...block, ...(links ? { links } : {}), ...(ids ? { ids } : {}) }
  }

  /*
   * A bullet keeps its place in the list it came from.
   *
   * The reader asked for the app to read like the file: a filled bullet stands
   * over the hollow ones under it. Making those lines *headings* was the wrong
   * tool — a heading divides the book, so a page of bullets would become a page
   * of sections and shred the chapter rail. A label changes how a line is set
   * and nothing else, which is exactly the amount of structure a bullet has.
   *
   * The marker itself stays in the text. It is the book's own character, the
   * file prints it, and taking it out would alter the words every stored
   * highlight is matched against.
   */
  const bulletLabel = (text: string): string | undefined => {
    if (!LIST_MARKER.test(text)) return undefined
    const level = BULLET_LEVELS.findIndex((mark) => mark.test(text))
    return `bullet-${level < 0 ? 1 : level + 1}`
  }

  const asProse = (paragraph: Paragraph): Block => {
    const label = bulletLabel(paragraph.text)
    return label ? { kind: 'prose', label, text: paragraph.text } : { kind: 'prose', text: paragraph.text }
  }

  // See `repairHeading`. Built from `lines`, not `content`, so the running
  // heads count: they are set in body type and they carry words the prose may
  // never repeat — "ACKNOWLEDGMENTS" among them.
  const words = proseWords(lines, body)
  const headingText = (paragraph: Paragraph): string => repairHeading(paragraph.text, words)

  const blockOf = (paragraph: Paragraph): Block => {
    if (fromOutline) {
      const level = fromOutline.get(paragraph)
      if (level !== undefined) {
        return { kind: 'heading', level, text: headingText(paragraph) }
      }

      /*
       * A line the outline does not name, set larger than the body.
       *
       * The outline stops at the divisions a publisher thought worth listing.
       * Below them a book still has headings — the title standing over a
       * chapter's fourth part, set apart on the page — and with the outline in
       * charge those were coming out as ordinary prose, indistinguishable from
       * the paragraph above.
       *
       * They are marked as subheadings, not as headings. That is the whole
       * point: a `label` changes how the line is drawn and nothing else, so a
       * line that merely *looks* important can never become a chapter or a
       * section and cannot move an anchor. The outline stays the only thing
       * that divides the book.
       */
      const bigger =
        couldBeHeading(paragraph) && headingSizes.includes(Math.round(paragraph.fontSize * 2) / 2)

      if (bigger || (canBeHeading(paragraph) && looksCentred(paragraph))) {
        return { kind: 'prose', label: 'subheading', text: paragraph.text }
      }

      return asProse(paragraph)
    }

    const size = Math.round(paragraph.fontSize * 2) / 2
    const rank = headingSizes.indexOf(size)
    if (couldBeHeading(paragraph) && rank !== -1) {
      return { kind: 'heading', level: Math.min(rank + 1, 6), text: headingText(paragraph) }
    }
    // PDF carries no structural markup, so everything else is prose. *Tables*
    // are still geometry here, not tags, and recognising them would mean
    // another round of heuristics on an already-lossy pass.
    //
    // Figures are the exception, and only because they are not recognised
    // either: `pdfFigures.ts` finds a tall band of the page with no text in it
    // and photographs it, which is a fact about the page rather than a judgment
    // about its contents. They arrive here already found and already drawn.
    return asProse(paragraph)
  }

  return withFigures(paragraphs, figures, (paragraph) => dress(paragraph, blockOf(paragraph)))
}

/**
 * The paragraphs with the pictures put back between them.
 *
 * A figure belongs where the reader met it: after the last paragraph that began
 * above it on the page, and before the first that begins below. Both are
 * decided in PDF coordinates, where a *larger* `y` is further up the page.
 *
 * A figure whose page holds no text at all — a full-page plate — has no
 * paragraph to sit after. It goes in when the reading reaches that page, which
 * is the first paragraph on any later page.
 */
function withFigures(
  paragraphs: readonly Paragraph[],
  figures: readonly PdfFigure[],
  blockOf: (paragraph: Paragraph) => Block,
): Block[] {
  if (figures.length === 0) return paragraphs.map(blockOf)

  const waiting = [...figures].sort((one, two) =>
    one.page === two.page ? two.bottom - one.bottom : one.page - two.page,
  )
  const blocks: Block[] = []
  let at = 0

  const figureBlock = (figure: PdfFigure): Block => ({
    kind: 'figure',
    text: '[Figure]',
    image: { src: figure.path },
  })

  for (const paragraph of paragraphs) {
    while (
      at < waiting.length &&
      (waiting[at]!.page < paragraph.page ||
        (waiting[at]!.page === paragraph.page && waiting[at]!.bottom >= paragraph.y))
    ) {
      blocks.push(figureBlock(waiting[at]!))
      at += 1
    }
    blocks.push(blockOf(paragraph))
  }

  // Anything below the last paragraph in the book — a plate on the final page.
  for (; at < waiting.length; at += 1) blocks.push(figureBlock(waiting[at]!))

  return blocks
}
