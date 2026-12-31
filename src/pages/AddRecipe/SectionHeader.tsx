import React, { FC } from 'react'

interface SectionHeaderProps {
  label: string
  // Most sections are required, so the few that aren't are the ones marked.
  optional?: boolean
  // Stable id so the section's control group can point back at this label via
  // aria-labelledby (FormField wires it).
  id?: string
}

// Section label styled as the recipe-page pattern: an orange uppercase label
// followed by a divider rule. Kept as an <h2> so screen-reader users can still
// navigate the form by heading.
const SectionHeader: FC<SectionHeaderProps> = ({ label, optional = false, id }) => (
  <h2 className='section-header' id={id}>
    <span className='text'>{label}</span>
    <span className='divider' aria-hidden='true' />
    {optional && <span className='optional'>Optional</span>}
  </h2>
)

export default SectionHeader
