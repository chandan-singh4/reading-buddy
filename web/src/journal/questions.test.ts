// The questions a reading ended on.
//
// What matters here is that the screen can offer each question on its own, and
// that a model which words things its own way costs the reader nothing.
import { expect, it } from 'vitest'

import { questionsIn } from './questions.ts'

const READING = [
  '# A decision already made, looking for permission',
  '',
  'You wrote that you had "already booked it" before listing the reasons.',
  '',
  '## What stands out',
  '',
  '- You call it "just a trip" twice. Is it?',
  '',
  '## One opinion',
  '',
  'You are not weighing this. You are rehearsing a defence of it.',
  '',
  '## Worth asking yourself',
  '',
  '- What would you have to admit if you cancelled it?',
  '- Who are you arguing with in this entry?',
].join('\n')

it('takes the questions from the last section, and leaves the rest alone', () => {
  // A question under "What stands out" is the model making a point, not asking
  // the reader something. Only the last section is an invitation to answer.
  expect(questionsIn(READING)).toEqual([
    'What would you have to admit if you cancelled it?',
    'Who are you arguing with in this entry?',
  ])
})

it('stops at the next heading, so a later section cannot leak in', () => {
  const text = [
    '## Worth asking yourself',
    '',
    '- What are you avoiding?',
    '',
    '## One more thing',
    '',
    '- Did you sleep?',
  ].join('\n')

  expect(questionsIn(text)).toEqual(['What are you avoiding?'])
})

it('reads a numbered list, a starred list and a bare line the same way', () => {
  const text = [
    '## Worth asking yourself',
    '',
    '1. What are you avoiding?',
    '* Who told you that?',
    'What would change your mind?',
  ].join('\n')

  expect(questionsIn(text)).toEqual([
    'What are you avoiding?',
    'Who told you that?',
    'What would change your mind?',
  ])
})

it('leaves out a line of lead-in that is not a question', () => {
  const text = [
    '## Worth asking yourself',
    '',
    'Sit with these for a week.',
    '- What are you avoiding?',
  ].join('\n')

  expect(questionsIn(text)).toEqual(['What are you avoiding?'])
})

it('gives nothing when the model worded the heading its own way', () => {
  // Not a failure. The reader still has the plain "say more" door, and a
  // guessing parser would offer them a sentence that is not a question.
  const text = ['## Questions to sit with', '', '- What are you avoiding?'].join('\n')

  expect(questionsIn(text)).toEqual([])
})

it('ignores the heading’s own punctuation and case', () => {
  const text = ['## WORTH ASKING YOURSELF:', '', '- What are you avoiding?'].join('\n')

  expect(questionsIn(text)).toEqual(['What are you avoiding?'])
})

it('gives nothing for a reading with no such section at all', () => {
  expect(questionsIn('# One reading\n\nYou are rehearsing a defence of it.')).toEqual([])
})
