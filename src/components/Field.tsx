import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import type { IconType } from 'react-icons'
import { FiEye, FiEyeOff } from 'react-icons/fi'

import { inputLg } from '../lib/ui'

/**
 * A labelled text input with its validation message.
 *
 * Written out three times in the sign-in form before this existed, and the
 * third copy had drifted: it set `aria-invalid` but rendered no message and
 * wired no `aria-describedby`, so a rejected address showed a red border and
 * no reason. Wiring the id here means the three cannot disagree again - the
 * association is not something a call site can forget.
 *
 * `useId` rather than a hand-written id: two Fields with the same label on one
 * screen would otherwise point at the same element.
 */
const LABEL = 'mb-[7px] block text-[13px] font-medium text-text-2'

/* not-italic because <em> is the right element for an inline emphasis the
   browser italicises by default; the meaning is wanted, the slant is not. */
const HINT = 'mt-[6px] block text-[12px] not-italic leading-[1.5] text-err'

export default function Field({
  label,
  error,
  action,
  registration,
  icon: Icon,
  ...input
}: {
  label: string
  /** The message to show. Its presence is what marks the field invalid. */
  error?: string
  /** Something to sit opposite the label, such as a "Forgot it?" link. */
  action?: ReactNode
  /** The result of react-hook-form's `register()`. */
  registration?: UseFormRegisterReturn
  /** Drawn inside the input, at the start - what the field is for at a glance. */
  icon?: IconType
} & InputHTMLAttributes<HTMLInputElement>) {
  const errorId = useId()
  const capsId = useId()
  // A password field can be revealed, and warns when Caps Lock is on - the
  // most common reason a correct password is rejected, and invisible when the
  // characters are masked.
  const secret = input.type === 'password'
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) =>
    setCaps(secret && e.getModifierState?.('CapsLock'))

  return (
    <label className="mb-[18px] block">
      <span className={LABEL + (action ? ' flex items-baseline justify-between gap-[10px]' : '')}>
        {label}
        {action}
      </span>
      <span className="relative block">
        {Icon && (
          <Icon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-[13px] size-[16px] -translate-y-1/2 text-text-muted"
          />
        )}
        <input
          {...registration}
          {...input}
          type={secret && shown ? 'text' : input.type}
          onKeyUp={onKey}
          onKeyDown={onKey}
          className={inputLg + (Icon ? ' pl-[40px]' : '') + (secret ? ' pr-[44px]' : '')}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [error ? errorId : '', caps ? capsId : ''].filter(Boolean).join(' ') || undefined
          }
        />
        {secret && (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            aria-pressed={shown}
            className="absolute top-1/2 right-[6px] grid size-[32px] -translate-y-1/2 cursor-pointer place-items-center rounded-s text-text-muted hover:text-text"
          >
            {shown ? <FiEyeOff aria-hidden /> : <FiEye aria-hidden />}
          </button>
        )}
      </span>
      {caps && (
        <em id={capsId} className="mt-[6px] block text-[12px] leading-[1.5] text-accent not-italic">
          Caps Lock is on.
        </em>
      )}
      {error && (
        <em id={errorId} className={HINT}>
          {error}
        </em>
      )}
    </label>
  )
}
