// @vitest-environment jsdom
//
// The genre card's "By books | By hours" toggle.

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it } from 'vitest'

import GenreBars from './GenreBars.tsx'

afterEach(cleanup)

it('re-sorts the bars by hours, and shows hours', () => {
  render(
    <MemoryRouter>
      <GenreBars
        genres={[
          { name: 'Economics', books: 2 },
          { name: 'Religion', books: 1 },
        ]}
        books={[]}
        uncounted={0}
        fiction={0}
        nonfiction={3}
        minutes={new Map([
          ['Economics', 300],
          ['Religion', 708],
        ])}
      />
    </MemoryRouter>,
  )

  const names = () => screen.getAllByRole('button', { expanded: false }).map((b) => b.textContent)
  expect(names()).toEqual(['Economics2', 'Religion1'])

  fireEvent.click(screen.getByRole('button', { name: 'By hours' }))
  expect(names()).toEqual(['Religion12h', 'Economics5h'])
})
