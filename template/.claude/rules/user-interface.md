---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
  - "src/**/messages*.ts"
---
[//]: # (From the react-service template: change the template, not this copy.)

# User interface (accessibility, touch, capitalization)

## Accessibility

- Prefer a native semantic element and its behavior to ARIA
- Every interactive control has an accessible name: visible text first, and for an icon-only
  control an `aria-label`
- Name each landmark when the page has several of one type
- The heading level states the document outline. The size is a separate choice
- Content that is hidden from sight also leaves the tab order and the accessibility tree. When
  focused content collapses or goes away, move the focus to the control or the place that follows
- Every pointer interaction has a keyboard equivalent, and every mouse idiom a touch equivalent:
  a tap outside or a close control for a click outside, focus or tap for content shown on hover,
  and tap to select for a chart tooltip
- State an interaction's condition with `aria-expanded`, `aria-pressed`, `aria-selected`,
  `aria-invalid` or the native `disabled`, never with style alone

## Touch and reach

- An interactive target is at least 44×44 CSS px on mobile
- A primary action sits within the thumb's reach where the flow allows it
- Safe-area insets protect fixed navigation and content at the screen's edge

## Capitalization

- Title Case, with each major word capitalized, for page and section titles, button labels,
  navigation items, tab labels and empty-state titles: "Add Account", "Save Changes"
- Sentence case, with only the first word capitalized, for form labels, placeholders, error
  messages and help text: "Email address", "Passwords do not match"
- Content a user created keeps the capitals the user typed
