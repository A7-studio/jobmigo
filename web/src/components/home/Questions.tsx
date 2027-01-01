import { FAQ, FaqList } from '#/components/Faq'
import { H2, WRAP } from './Start'

/** The doubts that stop someone paying, in the order they come up. */
export const ASKED_FIRST = [
  'How do passes work?',
  'How can I pay?',
  'Can the AI make mistakes?',
  'Will Jobmigo apply to jobs for me?',
  'Do you guarantee an interview or a job?',
  'Is my CV private?',
]

export function Questions() {
  return (
    <section
      id="questions"
      aria-labelledby="questions-h"
      className="py-14 md:py-20"
    >
      <div
        className={`${WRAP} grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16`}
      >
        <h2 id="questions-h" className={H2}>
          Before you pay
        </h2>
        <FaqList
          items={ASKED_FIRST.flatMap((q) => FAQ.filter((f) => f.q === q))}
        />
      </div>
    </section>
  )
}
