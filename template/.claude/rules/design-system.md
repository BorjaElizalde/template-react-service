---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
---
[//]: # (From the react-service template: change the template, not this copy.)

# Design system (tokens, typography, components)

The design tokens live in the `@theme` block of `src/shared/styles/global.css`: read it before
you style anything.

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

## Components

- `<Heading level={1|2|3}>` owns headings: lint bans a raw `<h1>`, `<h2>` or `<h3>`. Pick the
  level the document outline needs and let the size follow. When a surface needs another size,
  override it with a typography utility and keep the level
- Import an icon from the `icons` module only, never from the icon library
