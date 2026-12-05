import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Combobox, type ComboboxOption } from './Combobox'

const OPTIONS: ComboboxOption[] = [
  { id: 'a', label: 'Dra. Laura Méndez', detail: 'Pediatra' },
  { id: 'b', label: 'Dra. Sofía Ruiz', detail: 'Alergóloga' },
  { id: 'c', label: 'Dr. Iván Robles' },
]

function Harness({ onSelect = () => {}, options = OPTIONS }: { onSelect?: (o: ComboboxOption) => void; options?: ComboboxOption[] }) {
  const [text, setText] = useState('')
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <label htmlFor="d">Doctor</label>
      <Combobox
        id="d"
        value={text}
        onChange={setText}
        onSelect={(o) => {
          setText(o.label)
          onSelect(o)
        }}
        options={options}
        listLabel="Doctores de tu directorio"
        inputClassName="field"
      />
    </form>
  )
}

describe('Combobox', () => {
  it('is a combobox with a list that stays closed until the parent types', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox', { name: 'Doctor' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    await userEvent.type(input, 'Dra')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', screen.getByRole('listbox', { name: 'Doctores de tu directorio' }).id)
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  it('highlights the first option and moves with the arrows, wrapping around', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    await userEvent.type(input, 'D')
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowUp}{ArrowUp}')
    expect(screen.getAllByRole('option')[2]).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[2].id)
  })

  it('Enter takes the highlighted option and does not submit the form', async () => {
    const onSelect = vi.fn()
    render(<Harness onSelect={onSelect} />)
    await userEvent.type(screen.getByRole('combobox'), 'D{ArrowDown}{Enter}')
    expect(onSelect).toHaveBeenCalledWith(OPTIONS[1])
    expect(screen.getByRole('combobox')).toHaveValue('Dra. Sofía Ruiz')
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false')
  })

  it('the Enter that commits an IME composition does not take an option, also the one Safari sends after compositionend', async () => {
    vi.useFakeTimers()
    try {
      const onSelect = vi.fn()
      render(<Harness onSelect={onSelect} />)
      const input = screen.getByRole('combobox')
      fireEvent.change(input, { target: { value: 'ド' } })
      fireEvent.compositionStart(input)
      fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
      fireEvent.compositionEnd(input)
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
      expect(onSelect).not.toHaveBeenCalled()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5)
      })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onSelect).toHaveBeenCalledWith(OPTIONS[0])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a click takes an option without losing the field first', async () => {
    const onSelect = vi.fn()
    render(<Harness onSelect={onSelect} />)
    await userEvent.type(screen.getByRole('combobox'), 'D')
    await userEvent.click(screen.getByRole('option', { name: /Iván Robles/ }))
    expect(onSelect).toHaveBeenCalledWith(OPTIONS[2])
  })

  it('what is typed is always accepted: Escape and leaving close the list and keep the text', async () => {
    const onSelect = vi.fn()
    render(<Harness onSelect={onSelect} />)
    const input = screen.getByRole('combobox')
    await userEvent.type(input, 'Dr. Escrito a mano{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveValue('Dr. Escrito a mano')
    await userEvent.type(input, '!')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    await userEvent.tab()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveValue('Dr. Escrito a mano!')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('with no suggestions the list is never open and Enter does what it did (submits the form)', async () => {
    const submit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    render(
      <form onSubmit={submit}>
        <Combobox id="d" value="x" onChange={() => {}} onSelect={() => {}} options={[]} listLabel="Doctores" inputClassName="f" />
      </form>,
    )
    await userEvent.type(screen.getByRole('combobox'), '{Enter}')
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false')
    expect(submit).toHaveBeenCalled()
  })

  it('the arrow down opens the list again after Escape; the options show their second line', async () => {
    render(<Harness />)
    const input = screen.getByRole('combobox')
    await userEvent.type(input, 'D{Escape}{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Pediatra')).toBeInTheDocument()
  })

  it('reports an invalid field and the description it is tied to', () => {
    render(<Combobox id="d" value="" onChange={() => {}} onSelect={() => {}} options={[]} listLabel="L" inputClassName="f" invalid describedBy="why" disabled placeholder="p" maxLength={5} />)
    const input = screen.getByRole('combobox')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'why')
    expect(input).toBeDisabled()
    expect(input).toHaveAttribute('maxlength', '5')
  })
})
