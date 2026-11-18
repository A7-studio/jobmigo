import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BTN_PRIMARY } from '#/components/cv/parts'
import {
  SAVE_PROBLEM,
  fromForm,
  getDetails,
  putDetails,
  toForm,
} from '#/lib/extension-api'
import type { DetailsForm, FIELDS } from '#/lib/extension-api'

const INPUT =
  'min-h-11 w-full rounded-md border-[1.5px] border-border-strong bg-surface px-3 text-[15px] text-ink'

type Field = {
  key: (typeof FIELDS)[number]
  label: string
  hint?: string
  kind?: 'tel' | 'url' | 'yesno' | 'text'
}

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: 'Contact',
    fields: [
      { key: 'phone', label: 'Phone', kind: 'tel', hint: '+254 700 000 000' },
      { key: 'city', label: 'City', hint: 'Nairobi' },
      { key: 'country', label: 'Country', hint: 'Kenya' },
    ],
  },
  {
    title: 'Links',
    fields: [
      { key: 'linkedinUrl', label: 'LinkedIn', kind: 'url' },
      { key: 'websiteUrl', label: 'Website or portfolio', kind: 'url' },
      { key: 'githubUrl', label: 'GitHub', kind: 'url' },
    ],
  },
  {
    title: 'Your standard answers',
    fields: [
      {
        key: 'authorizedToWork',
        label: 'Where you can work',
        hint: 'For example: Kenya, and remote for any employer',
      },
      {
        key: 'needsSponsorship',
        label: 'Need visa sponsorship?',
        kind: 'yesno',
      },
      {
        key: 'willingToRelocate',
        label: 'Willing to relocate?',
        kind: 'yesno',
      },
      { key: 'noticePeriod', label: 'Notice period', hint: '30 days' },
      {
        key: 'salaryExpectation',
        label: 'Salary expectation',
        hint: 'Leave empty if you prefer not to say',
      },
      {
        key: 'howHeard',
        label: 'How did you hear about jobs',
        hint: 'Jobmigo',
      },
    ],
  },
]

/**
 * What application forms ask for that a CV does not hold. The person types every value;
 * nothing is guessed, and anything left empty stays empty on a form.
 */
export function ApplicationDetailsCard() {
  const client = useQueryClient()
  const saved = useQuery({
    queryKey: ['application-details'],
    queryFn: async () => {
      const result = await getDetails()
      if (!result.ok) throw new Error(result.code)
      return result.data
    },
    retry: false,
  })
  const [form, setForm] = useState<DetailsForm | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'invalid'>(
    'idle',
  )

  useEffect(() => {
    if (saved.data && form === null) setForm(toForm(saved.data))
  }, [saved.data, form])

  async function save() {
    if (!form) return
    setState('saving')
    const result = await putDetails(fromForm(form))
    if (result.ok) {
      client.setQueryData(['application-details'], result.data)
      setForm(toForm(result.data))
      setState('saved')
    } else {
      setState('invalid')
    }
  }

  return (
    <section
      aria-labelledby="details"
      className="rounded-2xl border border-border bg-surface p-5"
    >
      <h2 id="details" className="font-display text-lg font-bold text-ink">
        Application details
      </h2>
      <p className="mt-1 text-sm text-muted">
        Forms ask for these and a CV does not hold them. You type each one, and
        anything you leave empty stays empty on a form.
      </p>
      {saved.isError ? (
        <p role="alert" className="mt-3 text-sm text-alert-ink">
          We could not load your details.
        </p>
      ) : null}
      {form ? (
        <form
          className="mt-4 flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          {GROUPS.map((group) => (
            <fieldset key={group.title} className="flex flex-col gap-3">
              <legend className="text-xs font-bold tracking-wide text-faint uppercase">
                {group.title}
              </legend>
              {group.fields.map((field) => {
                const id = `detail-${field.key}`
                const onChange = (value: string) => {
                  setState('idle')
                  setForm({ ...form, [field.key]: value })
                }
                return (
                  <div key={field.key} className="flex flex-col gap-1">
                    <label htmlFor={id} className="text-sm font-bold text-ink">
                      {field.label}
                    </label>
                    {field.kind === 'yesno' ? (
                      <select
                        id={id}
                        className={INPUT}
                        value={form[field.key]}
                        onChange={(event) => onChange(event.target.value)}
                      >
                        <option value="">Not set</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    ) : (
                      <input
                        id={id}
                        className={INPUT}
                        type={field.kind === 'text' ? undefined : field.kind}
                        inputMode={field.kind === 'tel' ? 'tel' : undefined}
                        placeholder={field.hint}
                        maxLength={field.key === 'authorizedToWork' ? 600 : 200}
                        value={form[field.key]}
                        onChange={(event) => onChange(event.target.value)}
                      />
                    )}
                  </div>
                )
              })}
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className={BTN_PRIMARY}
              disabled={state === 'saving'}
            >
              {state === 'saving' ? 'Saving…' : 'Save details'}
            </button>
            <p role="status" className="text-sm text-muted">
              {state === 'saved' ? 'Saved.' : null}
              {state === 'invalid' ? (
                <span className="text-alert-ink">{SAVE_PROBLEM}</span>
              ) : null}
            </p>
          </div>
        </form>
      ) : saved.isPending ? (
        <div
          aria-busy="true"
          className="mt-4 h-24 animate-pulse rounded-md bg-surface-sunken"
        />
      ) : null}
    </section>
  )
}
