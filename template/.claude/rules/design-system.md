---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
  - "src/**/messages*.ts"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Design system (visual language, accessibility, copy)

The design tokens live in the `@theme` block of `src/shared/styles/global.css`: read it before
you style anything. Reusable components live in `@shared/components/`, and `@shared/icons` is the
only module an icon is imported from.

`react-service/design-tokens` bans the classes below by their names. Which token fits is a
judgment no lint rule makes, so review checks it.

## Styling

- Use semantic tokens only, such as `bg-primary`, `text-positive` or `border-error`
- Never hardcode a color: no `#hex`, no `rgb()`, no Tailwind palette class such as
  `text-blue-500`, no `white` or `black`, and no arbitrary color value such as `bg-[#fff]`
- Use the utility Tailwind generates from the `@theme` variable, never the variable itself:
  `text-ink`, not `text-[var(--color-ink)]`
- A tint is a `color-mix()` over a token in `global.css`, never a new `rgba()` literal
- The radius is one token, `rounded-base`, with its directional forms such as `rounded-t-base`.
  `rounded-full` is only for an element that is a circle, such as a dot, an avatar or a spinner.
  `rounded-none` and its directional forms only join a segment to a larger control. Lint bans
  every other radius class

## Color

- A color that appears both as a shape and as a word has two grades. The mark grade is for fills,
  borders, icons and chart marks. The text grade, named with the `-deep` suffix, has a contrast
  of at least 4.5:1 on the canvas, and is for words and for a fill that carries canvas-colored
  text
- A colored word takes the text grade, never the mark grade

## Typography

- Use the typography utilities that `global.css` defines. Each sets the font family, size, weight
  and line height, and no color
- Lint bans Tailwind's raw sizes (`text-sm`, `text-lg`) and weights (`font-bold`)
- Text takes its color from the body. Override it with a text color token

## Accessibility

- Prefer a native semantic element and its behavior to ARIA
- Every interactive control has an accessible name: visible text first, and for an icon-only
  control a localized `aria-label`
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
- Safe-area utilities protect fixed navigation and content at the screen's edge

## Internationalization

- User-facing copy lives in the shared messages catalog or a feature's. An accessible name or
  description is user-facing copy too. `react-service/no-literal-string` checks this on each
  surface where the project's ESLint config turns it on
- Technical identifiers, URLs, format tokens, units and content a user created are not
  translated. A proper noun stays literal only when it is the same in every locale: the rule's
  `properNouns` option lists those
- A module of rich content for one locale is itself a catalog, and may hold literal JSX
- Keep a sentence whole, unless markup forces fragments. Fragments must still compose in every
  language
- A formatter takes the user's locale. Never hardcode a locale, and never fall back to the
  browser's locale for a date, a number or a currency the user reads

## Capitalization

- Title Case, with each major word capitalized, for page and section titles, button labels,
  navigation items, tab labels and empty-state titles: "Add Account", "Save Changes"
- Sentence case, with only the first word capitalized, for form labels, placeholders, error
  messages and help text: "Email address", "Passwords do not match"
- Content a user created keeps the capitals the user typed

## Components

- Look in `@shared/components/` before you build a component
- Import icons from `@shared/icons` only, never from the icon library
