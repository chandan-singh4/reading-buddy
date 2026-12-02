import { describe, expect, it } from 'vitest'

import { pdfPagesToBlocks, type PdfPage, type PdfTextItem } from './pdf-layout.ts'
import { assembleBook } from './assemble.ts'

const PAGE_WIDTH = 600
const PAGE_HEIGHT = 800
const BODY = 10
const LEFT = 50
const COLUMN_RIGHT = 550

/**
 * Place a line of text. `y` counts from the page top for readability here; PDF
 * coordinates run the other way, which is exactly what the parser has to cope
 * with, so we convert on the way in.
 */
function line(
  text: string,
  fromTop: number,
  options: { x?: number; size?: number; width?: number } = {},
): PdfTextItem {
  const size = options.size ?? BODY
  const x = options.x ?? LEFT
  return {
    str: text,
    x,
    y: PAGE_HEIGHT - fromTop,
    width: options.width ?? COLUMN_RIGHT - x,
    height: size,
  }
}

function page(items: PdfTextItem[]): PdfPage {
  return { width: PAGE_WIDTH, height: PAGE_HEIGHT, items }
}

function textsOf(pages: PdfPage[]): string[] {
  return pdfPagesToBlocks(pages).map((block) => block.text)
}

describe('pdfPagesToBlocks — lines', () => {
  it('reads down the page, not up, despite PDF coordinates', () => {
    expect(
      textsOf([page([line('Second.', 200, { width: 60 }), line('First.', 100, { width: 60 })])]),
    ).toEqual(['First.', 'Second.'])
  })

  it('joins fragments on the same baseline into one line', () => {
    const items: PdfTextItem[] = [
      { str: 'How', x: 50, y: 700, width: 30, height: BODY },
      { str: 'ever', x: 80, y: 700, width: 25, height: BODY },
      { str: 'so', x: 130, y: 700, width: 15, height: BODY },
    ]
    expect(textsOf([page(items)])).toEqual(['However so'])
  })

  it('ignores empty fragments', () => {
    const items: PdfTextItem[] = [
      { str: '   ', x: 50, y: 700, width: 5, height: BODY },
      { str: 'Real.', x: 60, y: 700, width: 30, height: BODY },
    ]
    expect(textsOf([page(items)])).toEqual(['Real.'])
  })

  it('returns nothing for a page with no text (a scanned image)', () => {
    expect(pdfPagesToBlocks([page([])])).toEqual([])
  })
})

describe('pdfPagesToBlocks — paragraphs', () => {
  it('reflows wrapped lines into one paragraph', () => {
    const blocks = pdfPagesToBlocks([
      page([line('The first line runs the full width', 100), line('and the second ends it.', 112)]),
    ])
    expect(blocks).toEqual([
      { kind: 'prose', text: 'The first line runs the full width and the second ends it.' },
    ])
  })

  it('splits on a wider vertical gap', () => {
    expect(
      textsOf([page([line('First paragraph.', 100), line('Second paragraph.', 140)])]),
    ).toEqual(['First paragraph.', 'Second paragraph.'])
  })

  it('splits on a first-line indent', () => {
    expect(
      textsOf([
        page([line('The opening paragraph wraps', 100), line('Indented start.', 112, { x: 70 })]),
      ]),
    ).toEqual(['The opening paragraph wraps', 'Indented start.'])
  })

  it('splits when the previous line stops short of the column edge', () => {
    expect(
      textsOf([
        page([
          line('A full-width line of running text', 100),
          line('short end.', 112, { width: 60 }),
          line('A new paragraph begins here now', 124),
        ]),
      ]),
    ).toEqual(['A full-width line of running text short end.', 'A new paragraph begins here now'])
  })

  it('heals a word hyphenated across a line break', () => {
    expect(
      textsOf([page([line('the story was uninter-', 100), line('rupted by anything at all', 112)])]),
    ).toEqual(['the story was uninterrupted by anything at all'])
  })

  /*
   * A bulleted list, as a word processor writes one into a PDF.
   *
   * The first line of an item starts at the bullet; every line after it hangs
   * further right, under the text. Geometry alone reads that as a new paragraph
   * each time, so the ACAMS study guide arrived with its sentences cut in half.
   */
  it('keeps a bullet together when its lines hang under the bullet', () => {
    expect(
      textsOf([
        page([
          line('A full line of ordinary prose that reaches the right edge.', 40),
          line('• Common predicate crimes, such as drug trafficking and fraud, generate', 100),
          line('illegal funds that are subject to laundering.', 112, { x: 70, width: 200 }),
        ]),
      ]),
    ).toEqual([
      'A full line of ordinary prose that reaches the right edge.',
      '• Common predicate crimes, such as drug trafficking and fraud, generate illegal funds that are subject to laundering.',
    ])
  })

  it('joins a line that runs on from one ending in an acronym', () => {
    expect(
      textsOf([
        page([
          line('A full line of ordinary prose that reaches the right edge.', 40),
          line('o Large illicit funds are split to avoid triggering AML', 100, { width: 300 }),
          line('reporting thresholds.', 112, { x: 70, width: 90 }),
        ]),
      ]),
    ).toEqual([
      'A full line of ordinary prose that reaches the right edge.',
      'o Large illicit funds are split to avoid triggering AML reporting thresholds.',
    ])
  })

  it('carries a sentence over a page turn', () => {
    expect(
      textsOf([
        page([line('Layering conceals the origin of the dirty', 700)]),
        page([line('money, such as through a holding company.', 100)]),
      ]),
    ).toEqual(['Layering conceals the origin of the dirty money, such as through a holding company.'])
  })

  it('still breaks after a line that ends its sentence', () => {
    expect(
      textsOf([
        page([
          line('A full line of ordinary prose that reaches the right edge.', 40),
          line('• Structuring, microstructuring, smurfing:', 100, { width: 200 }),
          line('o large illicit funds are split up.', 112, { x: 70, width: 160 }),
        ]),
      ]),
    ).toEqual([
      'A full line of ordinary prose that reaches the right edge.',
      '• Structuring, microstructuring, smurfing:',
      'o large illicit funds are split up.',
    ])
  })

  it('does not weld a line to text far up the page', () => {
    expect(
      textsOf([
        page([
          line('A full line of ordinary prose that reaches the right edge.', 40),
          line('The caption of a picture', 100, { width: 120 }),
          line('far below it continues nothing.', 300, { width: 150 }),
        ]),
      ]),
    ).toEqual([
      'A full line of ordinary prose that reaches the right edge.',
      'The caption of a picture',
      'far below it continues nothing.',
    ])
  })

  it('starts a new paragraph on a new page', () => {
    expect(
      textsOf([
        page([line('End of page one runs wide', 700)]),
        page([line('Start of page two runs wide', 100)]),
      ]),
    ).toEqual(['End of page one runs wide', 'Start of page two runs wide'])
  })
})

describe('pdfPagesToBlocks — headings', () => {
  it('infers headings from font size and ranks them', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('Big Title', 100, { size: 20, width: 100 }),
        line('Smaller Heading', 140, { size: 14, width: 120 }),
        line('Body text at the usual size here', 180),
      ]),
    ])
    expect(blocks).toEqual([
      { kind: 'heading', level: 1, text: 'Big Title' },
      { kind: 'heading', level: 2, text: 'Smaller Heading' },
      { kind: 'prose', text: 'Body text at the usual size here' },
    ])
  })

  it('detects a title that wraps onto a second line', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('Introduction to the Special Issue on', 100, { size: 16 }),
        line('Non-duality and Cross-Cultural Philosophy', 120, { size: 16 }),
        // Enough body text that the body size wins on character count, as it
        // always does in a real document.
        line('Ordinary body text follows here below', 200),
        line('and continues for several more lines yet', 212),
        line('so that it dominates the page by volume', 224),
        line('the way running text always does in print', 236),
      ]),
    ])
    expect(blocks[0]).toEqual({
      kind: 'heading',
      level: 1,
      text: 'Introduction to the Special Issue on Non-duality and Cross-Cultural Philosophy',
    })
  })

  /*
   * One tall fragment used to re-size its whole line. A list bullet set in a
   * symbol font was enough, and a line of body text came out as a title.
   */
  it('judges a line by the size most of it is set in, not its tallest glyph', () => {
    const blocks = pdfPagesToBlocks([
      page([
        {
          str: 'o',
          x: LEFT,
          y: PAGE_HEIGHT - 100,
          width: 8,
          height: BODY * 1.4,
        },
        {
          str: 'Large illicit funds are split into small transactions.',
          x: LEFT + 12,
          y: PAGE_HEIGHT - 100,
          width: 300,
          height: BODY,
        },
        line('A second line of ordinary prose, to give the page a body size.', 120),
      ]),
    ])
    expect(blocks.every((block) => block.kind === 'prose')).toBe(true)
  })

  it('never sets the leftover half of a sentence in heading type', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A paragraph of ordinary prose that fills the measure and then', 100),
        line('and this half runs on from it', 300, { size: 18, width: 260 }),
        line('A closing paragraph of ordinary prose, filling the measure again.', 500),
      ]),
    ])
    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'prose', 'prose'])
  })

  /*
   * The ACAMS study guide sets its second-level bullets a shade larger than its
   * prose. Three a page came out as titles.
   */
  it('never promotes a list item, however large it was set', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A paragraph of ordinary prose that fills the measure to its edge.', 100),
        line('o Criminals manipulate trade invoices to move funds.', 300, { size: 14, width: 300 }),
        line('• Market-based money laundering (MBML):', 400, { size: 14, width: 220 }),
        line('A closing paragraph of ordinary prose, filling the measure again.', 500),
      ]),
    ])
    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'prose', 'prose', 'prose'])
  })

  /*
   * The reader's ask: "dark bullets are the main heading and light bullets are
   * the contents within it". A filled bullet stands over the hollow ones under
   * it, and the app should show that the way the file does.
   */
  it('says which rung of a list each bullet stands on', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A paragraph of ordinary prose that fills the measure to its edge.', 40),
        line('• Structuring, microstructuring, smurfing:', 100, { width: 220 }),
        line('o Large illicit funds are split into small transactions.', 130, { width: 300 }),
        line('▪ A third rung, which a word processor writes as a square.', 160, { width: 310 }),
        line('An ordinary paragraph that carries no bullet at all, and runs on.', 190),
      ]),
    ])
    expect(blocks.map((block) => block.label)).toEqual([
      undefined,
      'bullet-1',
      'bullet-2',
      'bullet-3',
      undefined,
    ])
  })

  it('never promotes a whole sentence that ends in a full stop', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A paragraph of ordinary prose that fills the measure to its edge.', 100),
        line('Financial instruments create chains that mask fund origins.', 300, {
          size: 14,
          width: 320,
        }),
        line('A closing paragraph of ordinary prose, filling the measure again.', 500),
      ]),
    ])
    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'prose', 'prose'])
  })

  it('still promotes a short title that ends in a full stop', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A paragraph of ordinary prose that fills the measure to its edge.', 100),
        line('Chapter I.', 300, { size: 14, width: 70 }),
        line('A closing paragraph of ordinary prose, filling the measure again.', 500),
      ]),
    ])
    expect(blocks[1]).toEqual({ kind: 'heading', level: 1, text: 'Chapter I.' })
  })

  it('does not promote a long large-set block, such as a pull quote', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('A pull quote set large across the page that runs on', 100, { size: 16 }),
        line('and keeps going well past the length any real title', 120, { size: 16 }),
        line('would ever reach before it finally stops here', 140, { size: 16 }),
        line('Ordinary body text follows here below', 220),
      ]),
    ])
    expect(blocks.every((block) => block.kind === 'prose')).toBe(true)
  })

  it('treats the dominant size as body text even when headings outnumber it', () => {
    const blocks = pdfPagesToBlocks([
      page([
        line('Heading One', 100, { size: 18, width: 90 }),
        line(
          'A long stretch of ordinary prose that clearly dominates the page by character count',
          140,
        ),
      ]),
    ])
    expect(blocks[0].kind).toBe('heading')
    expect(blocks[1].kind).toBe('prose')
  })
})

describe('pdfPagesToBlocks — running headers and footers', () => {
  function bookPage(index: number): PdfPage {
    return page([
      line('The Journal of Examples', 20, { width: 150 }),
      line(`Body prose on page ${index} running the full width`, 300),
      line(`Page ${index}`, 770, { width: 40 }),
    ])
  }

  it('drops a header and footer that repeat across pages', () => {
    const texts = textsOf([bookPage(1), bookPage(2), bookPage(3), bookPage(4)])
    expect(texts.some((text) => text.includes('Journal of Examples'))).toBe(false)
    expect(texts.some((text) => text.startsWith('Page '))).toBe(false)
    expect(texts).toHaveLength(4)
  })

  it('keeps margin text that does not repeat', () => {
    const texts = textsOf([
      page([line('A one-off note in the margin', 20), line('Body one runs the full width', 300)]),
      page([line('The Journal of Examples', 20), line('Body two runs the full width', 300)]),
      page([line('The Journal of Examples', 20), line('Body three runs full width', 300)]),
    ])
    expect(texts.some((text) => text.includes('one-off note'))).toBe(true)
  })

  it('never strips furniture from a document too short to be sure', () => {
    const texts = textsOf([bookPage(1), bookPage(2)])
    expect(texts.some((text) => text.includes('Journal of Examples'))).toBe(true)
  })

  it('leaves body text alone even when it repeats', () => {
    const repeated = [1, 2, 3, 4].map(() =>
      page([line('An identical sentence in the middle of the page', 400)]),
    )
    expect(textsOf(repeated)).toHaveLength(4)
  })
})

describe('pdfPagesToBlocks — two-column layouts', () => {
  it('reads each column in full rather than interleaving them', () => {
    const left = [
      line('Left column line one here', 100, { x: 40, width: 220 }),
      line('Left column line two here', 120, { x: 40, width: 220 }),
    ]
    const right = [
      line('Right column line one here', 100, { x: 330, width: 220 }),
      line('Right column line two here', 120, { x: 330, width: 220 }),
    ]
    const extra = [
      line('Left column line three', 140, { x: 40, width: 220 }),
      line('Right column line three', 140, { x: 330, width: 220 }),
    ]

    const texts = textsOf([page([...left, ...right, ...extra])])
    const joined = texts.join(' ')
    expect(joined.indexOf('Left column line three')).toBeLessThan(
      joined.indexOf('Right column line one'),
    )
  })

  it('leaves a single-column page with a centred heading untouched', () => {
    const texts = textsOf([
      page([
        line('A Centred Heading', 100, { x: 200, size: 16, width: 200 }),
        line('Body text running the full page width here', 140),
        line('and continuing across a second line too', 152),
      ]),
    ])
    expect(texts[0]).toBe('A Centred Heading')
  })
})

describe('figures put back between the paragraphs', () => {
  /** One line, as pdf.js hands it over. */
  const at = (y: number, str: string) => ({ str, x: 72, y, width: 400, height: 12 })

  const pageOf = (items: ReturnType<typeof at>[]) => ({ width: 600, height: 800, items })

  it('puts a figure between the paragraph above it and the one below', () => {
    const pages = [pageOf([at(700, 'Above the plate.'), at(300, 'Below the plate.')])]
    const blocks = pdfPagesToBlocks(pages, [{ page: 1, bottom: 320, path: 'pdf/one.png' }])

    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'figure', 'prose'])
    expect(blocks[1]).toEqual({ kind: 'figure', text: '[Figure]', image: { src: 'pdf/one.png' } })
  })

  it('puts a plate on an earlier page before the text that follows it', () => {
    const pages = [pageOf([]), pageOf([at(700, 'The text after the plate.')])]
    const blocks = pdfPagesToBlocks(pages, [{ page: 1, bottom: 0, path: 'pdf/plate.png' }])
    expect(blocks.map((block) => block.kind)).toEqual(['figure', 'prose'])
  })

  it('keeps a figure below the last paragraph in the book', () => {
    const pages = [pageOf([at(700, 'The last words.')])]
    const blocks = pdfPagesToBlocks(pages, [{ page: 1, bottom: 100, path: 'pdf/last.png' }])
    expect(blocks.map((block) => block.kind)).toEqual(['prose', 'figure'])
  })

  it('reads two plates on one page down the page, not up it', () => {
    const pages = [pageOf([at(780, 'First.'), at(60, 'Last.')])]
    const blocks = pdfPagesToBlocks(pages, [
      { page: 1, bottom: 150, path: 'pdf/lower.png' },
      { page: 1, bottom: 600, path: 'pdf/upper.png' },
    ])
    const paths = blocks
      .filter((block) => block.kind === 'figure')
      .map((block) => (block as { image?: { src: string } }).image?.src)
    expect(paths).toEqual(['pdf/upper.png', 'pdf/lower.png'])
  })

  it('changes nothing about a PDF with no figures', () => {
    const pages = [pageOf([at(700, 'Just words.')])]
    expect(pdfPagesToBlocks(pages, [])).toEqual(pdfPagesToBlocks(pages))
  })
})

describe('pdfPagesToBlocks — a column of short lines', () => {
  /*
   * The regression: the column measure used to be seeded from the first line of
   * each paragraph, so a paragraph that *began* short compared that line with
   * itself. The short-line test could never fire and every following entry was
   * welded on. A real contents page — the Delphi Classics *Collected Works of
   * Hegel* — came out as four run-on paragraphs instead of fifteen entries.
   */
  it('keeps a contents list as one paragraph per entry', () => {
    const entries = [
      'The Books',
      'The Phenomenology of Spirit',
      'The Logic of Hegel',
      'The Criticism',
    ]
    expect(
      textsOf([
        page([
          // A long line somewhere on the page, so the column has a real measure.
          line('A full line of ordinary prose that reaches the right edge.', 40),
          ...entries.map((text, index) =>
            line(text, 120 + index * 14, { width: 60 + index * 20 }),
          ),
        ]),
      ]),
    ).toEqual(['A full line of ordinary prose that reaches the right edge.', ...entries])
  })

  it('still joins prose that wraps to the column edge', () => {
    expect(
      textsOf([
        page([
          line('A sentence that runs the whole width of the column and', 100),
          line('then wraps once before it ends here.', 114, { width: 180 }),
        ]),
      ]),
    ).toEqual(['A sentence that runs the whole width of the column and then wraps once before it ends here.'])
  })
})

describe('pdfPagesToBlocks — the PDF outline', () => {
  const two = (): PdfPage[] => [
    page([line('The Phenomenology of Spirit', 60, { size: 20, width: 300 })]),
    page([line('Preface', 60, { size: 14, width: 90 }), line('Ordinary prose.', 90, { width: 120 })]),
  ]

  it('promotes the page’s own title rather than printing it twice', () => {
    const blocks = pdfPagesToBlocks(two(), [], [
      { title: 'The Phenomenology of Spirit', page: 1, depth: 0 },
    ])
    expect(blocks[0]).toEqual({
      kind: 'heading',
      level: 1,
      text: 'The Phenomenology of Spirit',
    })
    expect(blocks.filter((b) => b.text === 'The Phenomenology of Spirit')).toHaveLength(1)
  })

  /*
   * The section before it ran over onto the page, so the title sat fourth, not
   * first. The narrow window missed it, a heading was inserted at the top, and
   * the reader met "Case example: Tamayo's money mules" standing over the tail
   * of the list before it.
   */
  it('finds a title that sits below the previous section’s run-over', () => {
    const blocks = pdfPagesToBlocks(
      [
        page([line('Volume One', 60, { size: 20, width: 200 })]),
        page([
          line('o The first leftover bullet of the section before this one.', 60, { width: 320 }),
          line('o The second leftover bullet of that same earlier section.', 90, { width: 320 }),
          line('o The third leftover bullet, still the earlier section’s.', 120, { width: 320 }),
          line('Case example: Tamayo’s money mules', 180, { size: 16, width: 260 }),
          line('Tamayo recruited mules through advertisements for work.', 220, { width: 300 }),
        ]),
      ],
      [],
      [
        { title: 'Volume One', page: 1, depth: 0 },
        { title: 'Case example: Tamayo’s money mules', page: 2, depth: 1 },
      ],
    )

    expect(blocks.map((block) => [block.kind, block.text])).toEqual([
      ['heading', 'Volume One'],
      ['prose', 'o The first leftover bullet of the section before this one.'],
      ['prose', 'o The second leftover bullet of that same earlier section.'],
      ['prose', 'o The third leftover bullet, still the earlier section’s.'],
      ['heading', 'Case example: Tamayo’s money mules'],
      ['prose', 'Tamayo recruited mules through advertisements for work.'],
    ])
  })

  it('nests a child under its volume', () => {
    const blocks = pdfPagesToBlocks(two(), [], [
      { title: 'The Phenomenology of Spirit', page: 1, depth: 0 },
      { title: 'Preface', page: 2, depth: 1 },
    ])
    expect(blocks.map((b) => [b.kind, 'level' in b ? b.level : null, b.text])).toEqual([
      ['heading', 1, 'The Phenomenology of Spirit'],
      ['heading', 2, 'Preface'],
      ['prose', null, 'Ordinary prose.'],
    ])
  })

  it('inserts a heading where the page does not say its own name', () => {
    const blocks = pdfPagesToBlocks(
      [page([line('Straight into the prose.', 60, { width: 200 })])],
      [],
      [{ title: 'Volume One', page: 1, depth: 0 }],
    )
    expect(blocks.map((b) => b.text)).toEqual(['Volume One', 'Straight into the prose.'])
    expect(blocks[0].kind).toBe('heading')
  })

  /*
   * The outline is a fact recorded in the file; a font size is a guess about
   * one. Blending them would let a large-set pull quote outrank a real chapter.
   */
  it('switches the font-size guess off entirely', () => {
    const blocks = pdfPagesToBlocks(
      [
        page([
          line('Volume One', 40, { size: 10, width: 80 }),
          line('A HUGE PULL QUOTE', 80, { size: 30, width: 300 }),
        ]),
      ],
      [],
      [{ title: 'Volume One', page: 1, depth: 0 }],
    )
    expect(blocks.map((b) => [b.kind, b.text])).toEqual([
      ['heading', 'Volume One'],
      ['prose', 'A HUGE PULL QUOTE'],
    ])
  })

  it('adds nothing when the file carries no outline', () => {
    // The guess still runs and nothing synthetic is spliced in: the same words,
    // in the same order, as before an outline was ever read.
    expect(pdfPagesToBlocks(two()).map((b) => b.text)).toEqual([
      'The Phenomenology of Spirit',
      'Preface',
      'Ordinary prose.',
    ])
  })
})

describe('pdfPagesToBlocks — headings the outline does not name', () => {
  /* The column has a real measure, so the centred test has margins to read. */
  const withProse = (extra: PdfTextItem[]): PdfPage[] => [
    page([
      line('A full line of prose that runs to the right edge of the column.', 40),
      ...extra,
      line('More prose, also running the whole width of the column here.', 200),
    ]),
  ]

  it('marks a centred line as a subheading, not as a division', () => {
    const centred = line('The Truth which Conscious Certainty Realizes', 120, {
      x: 200,
      width: 200,
    })
    const blocks = pdfPagesToBlocks(withProse([centred]), [], [
      { title: 'Somewhere else', page: 1, depth: 0 },
    ])
    const row = blocks.find((b) => b.text.startsWith('The Truth'))
    // Prose with a label: it is drawn as a heading and divides nothing, so it
    // can never become a chapter or move an anchor.
    expect(row).toEqual({
      kind: 'prose',
      label: 'subheading',
      text: 'The Truth which Conscious Certainty Realizes',
    })
  })

  it('leaves a block quote alone, indented but running to the measure', () => {
    const quote = line('An indented quotation that still reaches the right edge.', 120, {
      x: 90,
    })
    const blocks = pdfPagesToBlocks(withProse([quote]), [], [
      { title: 'Somewhere else', page: 1, depth: 0 },
    ])
    expect(blocks.find((b) => b.text.startsWith('An indented'))?.kind).toBe('prose')
    expect(blocks.find((b) => b.text.startsWith('An indented'))).not.toHaveProperty('label')
  })

  it('promotes a title the page sets over two lines, and prints it once', () => {
    const blocks = pdfPagesToBlocks(
      [
        page([
          line('IV. THE TRUTH WHICH CONSCIOUS CERTAINTY OF', 40, { x: 120, width: 300 }),
          line('SELF REALIZES', 60, { x: 220, width: 100 }),
          line('IN the kinds of certainty hitherto considered, the truth is.', 100),
        ]),
      ],
      [],
      [
        {
          title: 'IV. THE TRUTH WHICH CONSCIOUS CERTAINTY OF SELF REALIZES',
          page: 1,
          depth: 1,
        },
      ],
    )
    expect(blocks.map((b) => [b.kind, b.text])).toEqual([
      ['heading', 'IV. THE TRUTH WHICH CONSCIOUS CERTAINTY OF SELF REALIZES'],
      ['prose', 'IN the kinds of certainty hitherto considered, the truth is.'],
    ])
  })
})

describe('pdfPagesToBlocks — the links a PDF carries', () => {
  /*
   * A PDF link is a rectangle and a destination. It holds no text at all, so the
   * words under it have to be found from the page geometry — which is what
   * these check. `line()` places text at `x` with a given width, and the
   * rectangle is written in PDF space, where y counts up from the foot.
   */
  const y = (fromTop: number) => PAGE_HEIGHT - fromTop

  it('links exactly the words the rectangle covers', () => {
    // pdf.js reports a line in fragments, not whole. Two here, so the rectangle
    // has something to cover and something to leave alone.
    const blocks = pdfPagesToBlocks(
      [
        page([
          line('Read the', 100, { x: LEFT, width: 60 }),
          line('preface and then begin.', 100, { x: LEFT + 64, width: 200 }),
        ]),
      ],
      [],
      [],
      [{ page: 1, x0: LEFT, y0: y(100) - 4, x1: LEFT + 60, y1: y(100) + 10, url: 'https://x.test' }],
    )
    const [block] = blocks
    expect(block.links).toBeDefined()
    const link = block.links![0]
    // The range is a real slice of the text a reader sees, not the whole line.
    expect(block.text.slice(link.start, link.end)).toBe('Read the')
    expect(link.href).toBe('https://x.test')
  })

  it('turns a destination page into an anchor a reader can follow', () => {
    const book = assembleBook(
      pdfPagesToBlocks(
        [
          page([line('Go to the second volume.', 100, { width: 120 })]),
          page([line('The second volume begins here.', 100, { width: 150 })]),
        ],
        [],
        [],
        [{ page: 1, x0: LEFT, y0: y(100) - 4, x1: LEFT + 200, y1: y(100) + 10, targetPage: 2 }],
      ),
      { id: 'b', title: 'T', author: 'A', source: 'pdf', shelf: 'book', importedAt: '2026-08-26T00:00:00.000Z' } as never,
    )

    const all = book.sections.flatMap((section) => section.paragraphs)
    const from = all.find((paragraph) => paragraph.links)
    const to = all.find((paragraph) => paragraph.text.startsWith('The second volume'))
    expect(from?.links?.[0].anchor).toBe(to?.anchor)
    // Resolved links drop the raw destination, so nothing can follow both.
    expect(from?.links?.[0].url).toBeUndefined()
    // The ids used to resolve it never reach storage.
    expect(to?.ids).toBeUndefined()
  })

  it('drops a rectangle that covers no words', () => {
    const blocks = pdfPagesToBlocks(
      [page([line('Nothing is linked here.', 100)])],
      [],
      [],
      [{ page: 1, x0: 0, y0: y(400), x1: 20, y1: y(390), url: 'https://x.test' }],
    )
    expect(blocks[0].links).toBeUndefined()
  })

  it('adds nothing to a file with no links', () => {
    const blocks = pdfPagesToBlocks([page([line('Plain prose.', 100, { width: 80 })])])
    expect(blocks[0].links).toBeUndefined()
    expect(blocks[0].ids).toBeUndefined()
  })
})

describe('a contents page is not two columns', () => {
  /** Entry title on the left, page number on the right, as a contents page sets it. */
  const entry = (title: string, number: string, fromTop: number): PdfTextItem[] => [
    line(title, fromTop, { x: 60, width: title.length * 5 }),
    line(number, fromTop, { x: 520, width: 14 }),
  ]

  const contents = (): PdfPage =>
    page([
      ...entry('1 Introduction', '3', 100),
      ...entry('2 Trading Stories', '11', 112),
      ...entry('3 The Trading Industry', '32', 124),
      // Long enough to reach past the middle of the page.
      ...entry('10 Informed Traders and Market Efficiency', '222', 136),
      ...entry('11 Order Anticipators', '245', 148),
    ])

  it('keeps each entry with its own page number', () => {
    expect(textsOf([contents()])).toEqual([
      '1 Introduction 3',
      '2 Trading Stories 11',
      '3 The Trading Industry 32',
      '10 Informed Traders and Market Efficiency 222',
      '11 Order Anticipators 245',
    ])
  })

  it('does not hoist the entries that reach past the middle', () => {
    const texts = textsOf([contents()])
    expect(texts[0]).toBe('1 Introduction 3')
  })

  it('still splits a real two-column page, where both sides carry full lines', () => {
    const texts = textsOf([
      page([
        line('Left column line one goes here', 100, { x: 40, width: 220 }),
        line('Right column line one goes here', 100, { x: 330, width: 220 }),
        line('Left column line two goes here', 112, { x: 40, width: 220 }),
        line('Right column line two goes here', 112, { x: 330, width: 220 }),
        line('Left column line three.', 124, { x: 40, width: 220 }),
        line('Right column line three.', 124, { x: 330, width: 220 }),
      ]),
    ])
    const joined = texts.join(' | ')
    expect(joined.indexOf('Left column line three')).toBeLessThan(
      joined.indexOf('Right column line one'),
    )
  })
})

describe('drop caps', () => {
  /**
   * A drop cap, as a PDF records one: a single large letter whose baseline is
   * the *last* line it reaches down to, not the first.
   */
  const cap = (letter: string, fromTop: number): PdfTextItem => ({
    str: letter,
    x: LEFT,
    y: PAGE_HEIGHT - fromTop,
    width: 22,
    height: BODY * 3,
  })

  it('puts the letter back on the front of the word it opens', () => {
    const texts = textsOf([
      page([
        cap('M', 124),
        line('arkets are fascinating. They change as', 100, { x: 80, width: 300 }),
        line('prices adjust to new information, and as', 112, { x: 80, width: 300 }),
        line('new technologies evolve.', 124, { x: 80, width: 300 }),
      ]),
    ])
    expect(texts[0]).toBe(
      'Markets are fascinating. They change as prices adjust to new information, and as new technologies evolve.',
    )
  })

  it('keeps a large lone letter that opens no line', () => {
    const texts = textsOf([
      page([cap('A', 100), line('A paragraph well below it.', 300, { width: 200 })]),
    ])
    expect(texts).toEqual(['A', 'A paragraph well below it.'])
  })
})

describe('a stamp laid over the page', () => {
  const stamped = (fromTop: number, extra: PdfTextItem[] = []): PdfPage =>
    page([
      line('NEW STAMP', fromTop, { x: 150, size: BODY * 1.8, width: 110 }),
      line('A page of ordinary prose that runs on', 300, { width: 300 }),
      line('across several lines of body type, so', 312, { width: 300 }),
      line('the page counts as set in type rather', 324, { width: 300 }),
      line('than as a display page with air on it', 336, { width: 300 }),
      line('and nothing else at all to read here.', 348, { width: 300 }),
      ...extra,
    ])

  it('drops text that repeats, large and out of flow, across pages', () => {
    const texts = textsOf([stamped(100), stamped(500), stamped(60)])
    expect(texts.join(' ')).not.toContain('NEW STAMP')
  })

  it('keeps it when it only appears twice', () => {
    expect(textsOf([stamped(100), stamped(500)]).join(' ')).toContain('NEW STAMP')
  })

  it('keeps a repeated heading that has prose under it', () => {
    const chapterEnd = (): PdfPage =>
      page([
        line('Exercises', 100, { x: LEFT, size: BODY * 1.8, width: 90 }),
        line('1. The first question to answer here.', 120, { width: 300 }),
        line('2. The second question to answer now.', 132, { width: 300 }),
        line('3. The third question to answer next.', 144, { width: 300 }),
        line('4. The fourth question to answer last.', 156, { width: 300 }),
        line('5. The fifth question to answer, done.', 168, { width: 300 }),
      ])
    expect(textsOf([chapterEnd(), chapterEnd(), chapterEnd()]).join(' ')).toContain('Exercises')
  })
})

describe('a title hanging in the margin', () => {
  /** A chapter opener: the title stacked at the left, the prose beside it. */
  const opener = (): PdfPage =>
    page([
      line('Orders', 100, { x: 40, size: BODY * 1.8, width: 34 }),
      line('and', 120, { x: 40, size: BODY * 1.8, width: 19 }),
      line('Order', 140, { x: 40, size: BODY * 1.8, width: 29 }),
      line('Properties', 160, { x: 40, size: BODY * 1.8, width: 53 }),
      line('Orders are trade instructions. They say', 140, { x: 150, width: 300 }),
      line('what traders want to trade, and on what', 152, { x: 150, width: 300 }),
      line('terms they are willing to trade it. Traders', 164, { x: 150, width: 300 }),
      line('issue orders when they cannot be there', 176, { x: 150, width: 300 }),
      line('to negotiate their own trades.', 188, { x: 150, width: 240 }),
    ])

  it('reads the title whole, before the paragraph beside it', () => {
    const blocks = pdfPagesToBlocks([opener()])
    expect(blocks[0]).toEqual({ kind: 'heading', level: 1, text: 'Orders and Order Properties' })
    expect(blocks[1].text).toBe(
      'Orders are trade instructions. They say what traders want to trade, and on what terms they are willing to trade it. Traders issue orders when they cannot be there to negotiate their own trades.',
    )
  })
})

describe('headings have to read as words', () => {
  /** A scanned page: real prose, plus what the scanner read off the furniture. */
  const scanned = (junk: string): PdfPage =>
    page([
      line(junk, 100, { x: 40, size: BODY * 1.8, width: 30 }),
      line('A page of plain prose that runs on for', 200, { width: 300 }),
      line('two lines and ends with a full stop.', 212, { width: 300 }),
    ])

  const kindOf = (junk: string) => pdfPagesToBlocks([scanned(junk)])[0].kind

  it('drops scanner debris set in large type', () => {
    expect(kindOf('I>')).toBe('prose')
    expect(kindOf(',_, .')).toBe('prose')
    expect(kindOf('.8 - L.,')).toBe('prose')
    expect(kindOf('. . . 0 =')).toBe('prose')
    expect(kindOf('P')).toBe('prose')
  })

  it('keeps a bare chapter number, and a real title', () => {
    expect(kindOf('1')).toBe('heading')
    expect(kindOf('Dealers')).toBe('heading')
  })

  it('keeps a lone roman numeral out, because it is the commonest scanner mark', () => {
    expect(kindOf('II')).toBe('prose')
    expect(kindOf('I')).toBe('prose')
  })

  it('keeps roman numerals once the book shows it numbers that way', () => {
    const blocks = pdfPagesToBlocks(
      ['I', 'II', 'III'].map((numeral) =>
        page([
          line(numeral, 100, { x: 40, size: BODY * 1.8, width: 30 }),
          line('A page of plain prose that runs on for', 200, { width: 300 }),
          line('two lines and ends with a full stop.', 212, { width: 300 }),
        ]),
      ),
    )
    expect(blocks.filter((block) => block.kind === 'heading').map((block) => block.text)).toEqual([
      'I',
      'II',
      'III',
    ])
  })
})

describe('a line with a hole in it is a row', () => {
  it('ends the entry, even when it reaches the measure', () => {
    const texts = textsOf([
      page([
        line('Chapter one title', 100, { x: 60, width: 90 }),
        line('3', 100, { x: 500, width: 10 }),
        line('Chapter two title', 112, { x: 60, width: 90 }),
        line('11', 112, { x: 500, width: 14 }),
      ]),
    ])
    expect(texts).toEqual(['Chapter one title 3', 'Chapter two title 11'])
  })

  it('leaves ordinary prose alone', () => {
    const texts = textsOf([
      page([
        line('A sentence that carries on', 100, { width: 300 }),
        line('across a second line and stops.', 112, { width: 300 }),
      ]),
    ])
    expect(texts).toEqual(['A sentence that carries on across a second line and stops.'])
  })
})

describe('running heads, recognised by where they sit', () => {
  /** A page of prose, with whatever furniture the test puts around it. */
  const body = (): PdfTextItem[] => [
    line('A page of prose that carries on for', 120, { width: 300 }),
    line('several lines of ordinary body type', 132, { width: 300 }),
    line('so that the body size is never in', 144, { width: 300 }),
    line('any doubt at all on this page here,', 156, { width: 300 }),
    line('and the page is plainly set in type.', 168, { width: 300 }),
  ]

  /** Small type, high in the top margin, clear of the text. */
  const head = (text: string): PdfTextItem =>
    line(text, 50, { x: 300, size: 8, width: 120 })

  it('drops a head whose words change on every page', () => {
    const texts = textsOf([
      page([head('CHAPTER 1 INTRODUCTION • 5'), ...body()]),
      page([head('6 • TRADING AND EXCHANGES'), ...body()]),
      page([head('CHAPTER 2 TRADING STORIES • 13'), ...body()]),
      page([head('14 • TRADING AND EXCHANGES'), ...body()]),
    ])
    expect(texts.join(' ')).not.toContain('TRADING AND EXCHANGES')
    expect(texts.join(' ')).not.toContain('CHAPTER')
    expect(texts.join(' ')).toContain('A page of prose')
  })

  it('keeps a chapter title at the head of a page, because it is large', () => {
    const texts = textsOf([
      page([head('6 • TRADING AND EXCHANGES'), ...body()]),
      page([head('8 • TRADING AND EXCHANGES'), ...body()]),
      page([line('Brokers', 50, { size: 18, width: 70 }), ...body()]),
      page([head('12 • TRADING AND EXCHANGES'), ...body()]),
    ])
    expect(texts.join(' ')).not.toContain('TRADING AND EXCHANGES')
    expect(texts).toContain('Brokers')
  })

  it('keeps a note under a table, because the foot is not used page after page', () => {
    const note = line('Sources: Exchange fact books and personal correspondence.', 740, {
      size: 8,
      width: 300,
    })
    const texts = textsOf([
      page([head('6 • TRADING AND EXCHANGES'), ...body()]),
      page([head('8 • TRADING AND EXCHANGES'), ...body(), note]),
      page([head('10 • TRADING AND EXCHANGES'), ...body()]),
      page([head('12 • TRADING AND EXCHANGES'), ...body()]),
    ])
    expect(texts.join(' ')).toContain('Sources: Exchange fact books')
  })

  it('drops the page numbers when every page carries one', () => {
    const foot = (number: string) => line(number, 740, { x: 300, size: 8, width: 12 })
    const texts = textsOf([
      page([...body(), foot('11')]),
      page([...body(), foot('12')]),
      page([...body(), foot('13')]),
      page([...body(), foot('14')]),
    ])
    expect(texts.join(' ')).not.toContain('11')
    expect(texts.join(' ')).toContain('A page of prose')
  })

  it('leaves a book with no furniture alone', () => {
    const texts = textsOf([page(body()), page(body()), page(body())])
    expect(texts.join(' ')).toContain('A page of prose')
  })
})

describe('a chapter opener: the number, the title, and the scanner', () => {
  /** Five lines of prose in a column ending well short of the page edge. */
  const column = (): PdfTextItem[] => [
    line('Bubbles and crashes occur when prices', 200, { x: 50, width: 250 }),
    line('differ greatly from fundamental values,', 212, { x: 50, width: 250 }),
    line('and the wealth that these events make,', 224, { x: 50, width: 250 }),
    line('destroy and move about is enormous,', 236, { x: 50, width: 250 }),
    line('which is why they frighten people so.', 248, { x: 50, width: 250 }),
  ]

  /** The title, hung in the right-hand margin, one phrase to a line. */
  const hung = (text: string, fromTop: number): PdfTextItem =>
    line(text, fromTop, { x: 400, size: 18, width: text.length * 7 })

  it('reads the number and the title as one heading', () => {
    const blocks = pdfPagesToBlocks([
      page([hung('28', 100), hung('Bubbles and Crashes', 160), ...column()]),
    ])
    expect(blocks[0]).toEqual({ kind: 'heading', level: 1, text: '28 Bubbles and Crashes' })
  })

  it('steps over a mark the scanner read off the page', () => {
    const blocks = pdfPagesToBlocks([
      page([hung('13', 100), hung('I>', 130), hung('Dealers', 160), ...column()]),
    ])
    expect(blocks[0]).toEqual({ kind: 'heading', level: 1, text: '13 Dealers' })
  })

  it('reads a title hung in the left margin too', () => {
    const left = (text: string, fromTop: number): PdfTextItem =>
      line(text, fromTop, { x: 10, size: 18, width: 30 })
    const blocks = pdfPagesToBlocks([
      page([
        left('4', 100),
        left('Orders', 160),
        ...column().map((item) => ({ ...item, x: 100, width: 250 })),
      ]),
    ])
    expect(blocks[0]).toEqual({ kind: 'heading', level: 1, text: '4 Orders' })
  })

  it('leaves a numbered list alone, because a list is set in body type', () => {
    const texts = textsOf([
      page([
        line('1.', 100, { x: 50, width: 10 }),
        line('The first question to answer here.', 130, { x: 50, width: 200 }),
        ...column(),
      ]),
    ])
    expect(texts[0]).toBe('1.')
  })
})

describe('repairing a scanned heading against the book itself', () => {
  /** Prose that uses the right words often enough to be believed. */
  const dictionary = (word: string): PdfTextItem[] =>
    [0, 1, 2, 3, 4].map((at) =>
      line(`The study of ${word} and of markets generally`, 200 + at * 12, {
        x: 50,
        width: 250,
      }),
    )

  const headingOf = (damaged: string, word: string): string => {
    const blocks = pdfPagesToBlocks([
      page([
        line(damaged, 100, { x: 400, size: 18, width: 120 }),
        ...dictionary(word),
      ]),
    ])
    return String(blocks[0].text)
  }

  it('reads a display A that the scanner took for an fl ligature', () => {
    expect(headingOf('flrbitrageurs', 'arbitrageurs')).toBe('Arbitrageurs')
  })

  it('reads a V that the scanner took for a U', () => {
    expect(headingOf('Uolatility', 'volatility')).toBe('Volatility')
  })

  it('changes one letter, not every one of them', () => {
    expect(headingOf('Eualuation', 'evaluation')).toBe('Evaluation')
  })

  it('leaves a word the book itself uses', () => {
    expect(headingOf('Value', 'value')).toBe('Value')
    expect(headingOf('Under', 'under')).toBe('Under')
  })

  it('invents nothing the book never says', () => {
    expect(headingOf('Bidllisk', 'spreads')).toBe('Bidllisk')
    expect(headingOf('Uxylophone', 'markets')).toBe('Uxylophone')
  })
})

describe('scanner leavings inside a heading', () => {
  const column = (): PdfTextItem[] => [
    line('A page of prose that carries on for', 200, { x: 50, width: 250 }),
    line('several lines of ordinary body type', 212, { x: 50, width: 250 }),
    line('so that the page is plainly a page', 224, { x: 50, width: 250 }),
    line('of this book and not a display page', 236, { x: 50, width: 250 }),
    line('set about with air on every side.', 248, { x: 50, width: 250 }),
  ]

  const headingOf = (text: string): string =>
    String(
      pdfPagesToBlocks([
        page([line(text, 100, { x: 400, size: 18, width: 200 }), ...column()]),
      ])[0].text,
    )

  it('drops a mark standing between two words', () => {
    expect(headingOf('Part II I> The Benefits of Trade')).toBe('Part II The Benefits of Trade')
    expect(headingOf('6 N Order-driven markets')).toBe('6 Order-driven markets')
  })

  it('keeps a real one-letter word', () => {
    expect(headingOf('Once in a Lifetime')).toBe('Once in a Lifetime')
    expect(headingOf('What I Saw There')).toBe('What I Saw There')
  })

  it('never touches the first or last word', () => {
    expect(headingOf('N Trading Stories')).toBe('N Trading Stories')
    expect(headingOf('Trading Stories N')).toBe('Trading Stories N')
  })
})

describe('a gutter that is not at the middle of the page', () => {
  /** A boxed example in a narrow column down the left of the page. */
  const box = (): PdfTextItem[] =>
    [
      'Sally has 100 soybean',
      'futures contracts to sell at the',
      'market. She does not tell',
      'anyone about her order.',
      'Colin and Martin both want',
    ].map((text, at) => line(text, 100 + at * 12, { x: 30, size: 8, width: 110 }))

  /** The chapter's own prose, in a wide column beside it. */
  const prose = (): PdfTextItem[] =>
    [
      'A trading pit is a place on an exchange floor',
      'designated for trading a particular contract or',
      'set of related contracts. For actively traded',
      'contracts, the trading pits are depressions in',
      'the floor that have steps all around the sides.',
    ].map((text, at) => line(text, 100 + at * 12, { x: 200, width: 350 }))

  it('reads the box and the prose apart, not a line of each', () => {
    const texts = textsOf([page([...box(), ...prose()])])
    expect(texts[0]).toContain('Sally has 100 soybean futures contracts')
    expect(texts.join(' ')).toContain('A trading pit is a place on an exchange floor designated')
    expect(texts.join(' ')).not.toContain('soybean A trading')
  })

  it('leaves a page of running prose whole', () => {
    const texts = textsOf([
      page(
        [
          'A page of prose that carries on for a while,',
          'across several lines of ordinary body type,',
          'none of which leaves a channel down the page',
          'that could be mistaken for a gutter at all,',
          'and so the page is read as the one column.',
        ].map((text, at) => line(text, 100 + at * 12, { x: 50, width: 400 })),
      ),
    ])
    expect(texts).toHaveLength(1)
  })

  it('does not split a figure whose labels happen to leave a channel', () => {
    const labels = [
      ['Precommitted', 40, 100],
      ['Opportunistic', 40, 140],
      ['Informed', 40, 180],
      ['Value', 380, 100],
      ['Dealers', 380, 140],
      ['Brokers', 380, 180],
    ] as const
    const texts = textsOf([
      page(labels.map(([text, x, top]) => line(text, top, { x, width: text.length * 6 }))),
    ])
    expect(texts.join(' ')).toContain('Precommitted')
  })
})
